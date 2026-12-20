import type { Request, Response } from "express";
import Product from "../models/Product";
import { Types } from "mongoose";
import MovimientoStock from "../models/MovimientoStock";
import { StockError, changeStock } from "../utils/stock";

export class ProductController {
   static createProduct = async (req: Request, res: Response) => {
      try {
         const {type, weight} = req.body;
   
         const productExists = await Product.findOne({ type, weight })

         if (productExists) {
            const error = new Error("Ya existe un producto con el mismo nombre y peso")
            res.status(400).send(error.message);
            return
         }

         const product = new Product(req.body)
         await product.save();
         res.send("Producto creado correctamente");
      } catch (error) {
         res.status(500).json({
            status: "error",
            message: error.message,
         });
      }
   };

   static getAllProducts = async (req: Request, res: Response) => {
      try {
         const products = await Product.find();
         res.send(products);
      } catch (error) {
         res.status(500).json({
            status: "error",
            message: "Hubo un error al obtener el productos",
         });
      }
   };

   static getProductById = async (req: Request, res: Response) => {
      try {
         const { id } = req.params;
         const product = await Product.findById(id);

         if (!product) {
            const error = new Error("Producto no encontrado");
            res.status(404).send(error.message);
            return;
         }

         res.send({ status: "success", payload: product });
      } catch (error) {
         res.status(500).json({
            status: "error",
            message: "Hubo un error al obtener el producto",
         });
      }
   };

   static updateProduct = async (req: Request, res: Response) => {
      try {
         const { id } = req.params;
         const { weight, type } = req.body;

         const product = await Product.findById(id);
         if (!product) {
            const error = new Error("Producto no encontrado");
            res.status(404).send(error.message);
            return;
         }

         const productExists = await Product.findOne({ type, weight })
         if (productExists && productExists._id.toString() !== id) {
            const error = new Error("Ya existe un producto con el mismo nombre y peso")
            res.status(400).send(error.message);
            return
         }

         await Product.updateOne({_id: id}, {$set: req.body})

         res.send({
            status: "success",
            message: "Producto actualizado correctamente",
         });
      } catch (error) {
         res.status(500).json({
            status: "error",
            message: "Hubo un error al actualizar el producto",
         });
      }
   };

   static deleteProduct = async (req: Request, res: Response) => {
      try {
         const { id } = req.params;
         const product = await Product.findByIdAndDelete(id);

         if (!product) {
            const error = new Error("Producto no encontrado");
            res.status(404).send(error.message);
            return;
         }

         res.send({
            status: "success",
            message: "Producto eliminado correctamente",
         });
      } catch (error) {
         res.status(500).json({
            status: "error",
            message: "Hubo un error al eliminar el producto",
         });
      }
   };

   /**
    * Cambia el stock de uno o varios productos. Body:
    *  { tipo: "recepcion" | "correccion", motivo?: string, items: [{ id, stock }] }
    * `stock` es la diferencia (+ suma, − resta). La corrección exige motivo.
    * Se acepta también el formato viejo (un array solo), que cuenta como recepción.
    */
   static modifyStock = async (req: Request, res: Response) => {
      try {
         const body = req.body;
         const legacy = Array.isArray(body);
         const items = legacy ? body : body?.items;
         const tipo = legacy ? "recepcion" : body?.tipo;
         const motivo = typeof body?.motivo === "string" ? body.motivo.trim() : "";

         if (!Array.isArray(items) || items.length === 0) {
            res.status(400).send("Debe enviar un array de productos válido");
            return;
         }
         if (tipo !== "recepcion" && tipo !== "correccion") {
            res.status(400).send("Tipo de movimiento no válido");
            return;
         }
         if (tipo === "correccion" && !motivo) {
            res.status(400).send("Debe indicar el motivo de la corrección");
            return;
         }

         const invalid = items.some(
            (i: any) => !Types.ObjectId.isValid(i?.id) || !Number.isFinite(Number(i?.stock))
         );
         if (invalid) {
            res.status(400).send("Id o cantidad no válidos");
            return;
         }
         if (tipo === "recepcion" && items.some((i: { stock: number }) => Number(i.stock) <= 0)) {
            res.status(400).send("En una recepción las cantidades deben ser mayores a 0");
            return;
         }

         await changeStock(
            items.map((i: { id: string; stock: number }) => ({ productId: i.id, quantity: Number(i.stock) })),
            { tipo, motivo: motivo || (tipo === "recepcion" ? "Pedido recibido" : undefined), user: req.user }
         );

         res.send({
            status: "success",
            message: "Stock actualizado correctamente",
         });
      } catch (error) {
         if (error instanceof StockError) {
            res.status(error.status).send(error.message);
            return;
         }
         res.status(500).json({
            status: "error",
            message: "Hubo un error al actualizar el stock",
         });
      }
   };

   static getStockMovements = async (req: Request, res: Response) => {
      try {
         const { product, limit } = req.query as { product?: string; limit?: string };
         const filter: any = {};
         if (product) filter.product = product;
         const movements = await MovimientoStock.find(filter)
            .sort({ createdAt: -1 })
            .limit(Math.min(Number(limit) || 200, 500));
         res.json(movements);
      } catch (error) {
         res.status(500).json({ status: "error", message: "Hubo un error al obtener los movimientos" });
      }
   };
}
