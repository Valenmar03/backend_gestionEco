import Product from "../models/Product";
import { StockError, productLabel } from "./stock";
import type { TypeOfSale } from "../models/Sales";

export const IVA_RATE = 0.21;

// Los errores de venta y de stock se manejan igual en los controladores.
export class SaleError extends StockError {}

export type SaleLine = {
   productId: any;
   product: string;
   quantity: number;
   unitPrice: number;
   cost: number;
};

/**
 * Calcula subtotal y total de una venta.
 * - El descuento se aplica sobre el subtotal.
 * - El IVA se calcula sobre el precio ya descontado.
 * - La ganancia (net) NO incluye el IVA: es plata que se le debe a AFIP.
 */
export function computeTotals(lines: SaleLine[], iva: boolean, discount: number) {
   const gross = lines.reduce((acc, l) => acc + l.unitPrice * l.quantity, 0);
   const net = lines.reduce((acc, l) => acc + (l.unitPrice - l.cost) * l.quantity, 0);

   const discountAmount = (discount / 100) * gross;
   const taxable = gross - discountAmount;

   return {
      subtotal: { gross, net },
      total: {
         gross: iva ? taxable * (1 + IVA_RATE) : taxable,
         net: net - discountAmount,
      },
   };
}

/**
 * Ganancia real de una venta a partir de los datos guardados.
 * Sirve también para ventas viejas, que guardaban el IVA sumado a la ganancia.
 */
export function realNet(sale: {
   subtotal?: { gross?: number; net?: number };
   discount?: number;
}) {
   const gross = sale.subtotal?.gross ?? 0;
   const net = sale.subtotal?.net ?? 0;
   return net - ((sale.discount ?? 0) / 100) * gross;
}

/**
 * Fecha de una venta. Si llega solo con el día ("2026-04-01") se toma el mediodía en
 * Buenos Aires (UTC-3): con medianoche UTC caería a las 21 h del día anterior.
 */
export function parseFecha(value: string | Date): Date {
   if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return new Date(`${value}T12:00:00-03:00`);
   }
   return new Date(value);
}

/** Devuelve la venta como objeto plano con total.net corregido y fecha efectiva. */
export function withRealNet(sale: any) {
   const obj = typeof sale?.toObject === "function" ? sale.toObject() : sale;
   return {
      ...obj,
      fecha: obj.fecha ?? obj.createdAt,
      total: { ...obj.total, net: realNet(obj) },
   };
}

/**
 * Rango [inicio, fin] de un mes "YYYY-MM" en horario de Buenos Aires (UTC-3, sin horario
 * de verano). Con UTC una venta de las 22 h del último día caía en el mes siguiente.
 */
export function monthRangeBA(month: string) {
   const [y, m] = month.split("-").map(Number);
   const OFFSET_H = 3;
   const start = new Date(Date.UTC(y, m - 1, 1, OFFSET_H, 0, 0, 0));
   const end = new Date(Date.UTC(y, m, 1, OFFSET_H, 0, 0, 0) - 1);
   return { start, end };
}

/** Filtro de Mongo por rango de fechas; las ventas sin `fecha` usan createdAt. */
export function dateRangeFilter(start: Date, end: Date) {
   const range = { $gte: start, $lte: end };
   return {
      $or: [
         { fecha: range },
         { fecha: { $exists: false }, createdAt: range },
      ],
   };
}

/** Arma las líneas de la venta con el precio del canal. No toca el stock. */
export async function buildLines(
   items: { productId: any; quantity: number }[],
   type: TypeOfSale
): Promise<SaleLine[]> {
   const lines: SaleLine[] = [];
   for (const item of items) {
      const quantity = Number(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
         throw new SaleError("Las cantidades deben ser mayores a 0");
      }
      const product = await Product.findById(item.productId);
      if (!product) {
         throw new SaleError("Error al procesar los productos. Producto no encontrado", 404);
      }
      lines.push({
         productId: product._id,
         product: productLabel(product),
         unitPrice: product.cost + product.cost * product.revenuePercentage[type],
         quantity,
         cost: product.cost,
      });
   }
   return lines;
}
