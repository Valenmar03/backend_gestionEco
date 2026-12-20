import type { Request, Response } from "express";
import Sales from "../models/Sales";
import Client, { IClient } from "../models/Client";
import { Document, PopulatedDoc } from "mongoose";
import {
   SaleError,
   buildLines,
   computeTotals,
   dateRangeFilter,
   parseFecha,
   realNet,
   releaseStock,
   reserveStock,
   withRealNet,
} from "../utils/sales";

const handleError = (res: Response, error: any, fallback: string) => {
   if (error instanceof SaleError) {
      res.status(error.status).send(error.message);
      return;
   }
   res.status(500).json({ status: "error", message: error?.message || fallback });
};

const formatClient = (client: IClient) => ({
   clientId: client._id as PopulatedDoc<IClient & Document>,
   name: client.name,
   phoneNumber: client.phoneNumber,
   address: client.address,
   cuil: client.cuil,
   cp: client.cp,
   province: client.province,
   city: client.city,
});

export class SalesController {
   static monthRange = (month: string) => {
      // month = "YYYY-MM"
      const [y, m] = month.split("-").map(Number);
      const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
      const end = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)); // último día del mes
      return { start, end };
   };

   static createSale = async (req: Request, res: Response) => {
      try {
         const { client, products, iva, discount, type, fecha } = req.body;

         const clientExists = await Client.findById(client?._id ?? client);
         if (!clientExists) {
            res.status(404).send("Cliente no encontrado");
            return;
         }

         // 1) Validar todo antes de tocar el stock
         const lines = await buildLines(
            products.map((p: { product: string; quantity: number }) => ({
               productId: p.product,
               quantity: p.quantity,
            })),
            type
         );

         // 2) Descontar stock de todos los productos o de ninguno
         await reserveStock(lines);

         const { subtotal, total } = computeTotals(lines, iva, discount);

         try {
            await new Sales({
               client: formatClient(clientExists),
               products: lines,
               type,
               subtotal,
               total,
               iva,
               discount,
               fecha: fecha ? parseFecha(fecha) : new Date(),
            }).save();
         } catch (error) {
            // Si la venta no se pudo guardar, devolver el stock
            await releaseStock(lines);
            throw error;
         }

         res.send("Venta creada correctamente");
      } catch (error) {
         handleError(res, error, "Hubo un error al crear la venta");
      }
   };

   static getAllSales = async (req: Request, res: Response) => {
      try {
         const { month } = req.query as { month?: string };
         let filter: any = {};
         if (month) {
            const { start, end } = SalesController.monthRange(month);
            Object.assign(filter, dateRangeFilter(start, end));
         }
         const sales = (await Sales.find(filter)).map(withRealNet);
         sales.sort(
            (a, b) =>
               new Date(b.fecha).getTime() - new Date(a.fecha).getTime() ||
               new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
         );

         res.json(sales);
      } catch (error) {
         handleError(res, error, "Hubo un error al obtener las ventas");
      }
   };

   static getSaleById = async (req: Request, res: Response) => {
      try {
         const sale = await Sales.findById(req.params.id);
         if (!sale) {
            res.status(404).send("Venta no encontrada");
            return;
         }
         res.send(withRealNet(sale));
      } catch (error) {
         handleError(res, error, "Hubo un error al obtener la venta");
      }
   };

   static getSalesByType = async (req: Request, res: Response) => {
      try {
         const { month } = req.query as { month?: string };
         let filter: any = {};

         if (month) {
            const { start, end } = SalesController.monthRange(month);
            Object.assign(filter, dateRangeFilter(start, end));
         }

         const sales = await Sales.find(filter);

         const result = {
            wholesale: { qty: 0, total: { gross: 0, net: 0 } },
            retail: { qty: 0, total: { gross: 0, net: 0 } },
            mercadoLibre: { qty: 0, total: { gross: 0, net: 0 } },
         };

         for (const sale of sales) {
            const bucket = result[sale.type as keyof typeof result];
            if (!bucket) continue;
            bucket.qty += 1;
            bucket.total.gross += sale.total?.gross || 0;
            // Ganancia sin IVA, también para ventas viejas
            bucket.total.net += realNet(sale);
         }

         res.json(result);
      } catch (error) {
         handleError(res, error, "Hubo un error al obtener las ventas");
      }
   };

   static updateSaleClient = async (req: Request, res: Response) => {
      try {
         const sale = await Sales.findById(req.params.id);
         if (!sale) {
            res.status(404).send("Venta no encontrada");
            return;
         }

         // La ruta valida "clientId"; se acepta "client" por compatibilidad
         const clientId = req.body.clientId ?? req.body.client;
         const clientExists = await Client.findById(clientId);
         if (!clientExists) {
            res.status(404).send("Cliente no encontrado");
            return;
         }

         sale.client = formatClient(clientExists);
         await sale.save();
         res.send("Venta actualizada correctamente");
      } catch (error) {
         handleError(res, error, "Hubo un error al actualizar la venta");
      }
   };

   static updateSaleProducts = async (req: Request, res: Response) => {
      try {
         const sale = await Sales.findById(req.params.id);
         if (!sale) {
            res.status(404).send("Venta no encontrada");
            return;
         }

         const oldItems = sale.products.map((p) => ({
            productId: p.productId,
            quantity: p.quantity,
         }));

         // Validar los productos nuevos antes de tocar el stock
         const lines = await buildLines(req.body.products, sale.type);

         // Devolver el stock viejo y descontar el nuevo; si falla, volver atrás
         await releaseStock(oldItems);
         try {
            await reserveStock(lines);
         } catch (error) {
            await reserveStock(oldItems).catch(() => undefined);
            throw error;
         }

         const { subtotal, total } = computeTotals(lines, sale.iva, sale.discount);
         sale.set({ products: lines, subtotal, total });

         try {
            await sale.save();
         } catch (error) {
            await releaseStock(lines);
            await reserveStock(oldItems).catch(() => undefined);
            throw error;
         }

         res.send("Venta actualizada correctamente");
      } catch (error) {
         handleError(res, error, "Hubo un error al actualizar la venta");
      }
   };

   static updateSalePricings = async (req: Request, res: Response) => {
      try {
         const sale = await Sales.findById(req.params.id);
         if (!sale) {
            res.status(404).send("Venta no encontrada");
            return;
         }

         const { iva, discount, type, fecha } = req.body;

         // Si cambia el canal, se recalculan los precios con el margen del canal nuevo.
         // Las cantidades no cambian, así que el stock no se toca.
         const lines =
            type !== sale.type
               ? await buildLines(
                    sale.products.map((p) => ({
                       productId: p.productId,
                       quantity: p.quantity,
                    })),
                    type
                 )
               : sale.products.map((p: any) => ({
                    productId: p.productId,
                    product: p.product,
                    quantity: p.quantity,
                    unitPrice: p.unitPrice,
                    cost: p.cost,
                 }));

         const { subtotal, total } = computeTotals(lines, iva, discount);
         sale.set({ type, products: lines, subtotal, total, iva, discount });
         if (fecha) sale.fecha = parseFecha(fecha);
         await sale.save();

         res.send("Venta actualizada correctamente");
      } catch (error) {
         handleError(res, error, "Hubo un error al actualizar la venta");
      }
   };

   static deleteSale = async (req: Request, res: Response) => {
      try {
         const sale = await Sales.findByIdAndDelete(req.params.id);
         if (!sale) {
            res.status(404).send("Venta no encontrada");
            return;
         }

         await releaseStock(
            sale.products.map((p) => ({ productId: p.productId, quantity: p.quantity }))
         );

         res.send("Venta eliminada correctamente");
      } catch (error) {
         handleError(res, error, "Hubo un error al eliminar la venta");
      }
   };
}
