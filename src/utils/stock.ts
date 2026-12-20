import { Types } from "mongoose";
import Product from "../models/Product";
import MovimientoStock, { TipoMovimiento } from "../models/MovimientoStock";

/**
 * ÚNICO lugar por el que se cambia el stock. Cada cambio queda registrado como
 * MovimientoStock (tipo, cantidad con signo, motivo, usuario, referencia).
 */

export class StockError extends Error {
   status: number;
   constructor(message: string, status = 400) {
      super(message);
      this.status = status;
   }
}

export type StockItem = { productId: any; quantity: number }; // quantity con signo
export type StockContext = {
   tipo: TipoMovimiento;
   motivo?: string;
   user?: { _id?: any; userName?: string } | null;
   referencia?: { tipo: string; id: any };
   /** Al devolver stock de ventas viejas, ignora productos que ya no existen. */
   ignoreMissing?: boolean;
};

export const productLabel = (p: { type: string; weight: number; haveWeight: boolean }) =>
   `${p.type} x ${p.weight}${p.haveWeight ? "Kg." : "mL."}`;

/** Suma cantidades del mismo producto y descarta las que quedan en 0. */
export function groupByProduct(items: StockItem[]) {
   const map = new Map<string, number>();
   for (const i of items) {
      if (!i.productId) continue;
      const id = i.productId.toString();
      map.set(id, (map.get(id) ?? 0) + i.quantity);
   }
   return [...map.entries()]
      .filter(([, quantity]) => quantity !== 0)
      .map(([productId, quantity]) => ({ productId, quantity }));
}

/** Diferencia (nuevo − viejo) por producto, para editar una venta. */
export function stockDiff(oldItems: StockItem[], newItems: StockItem[]): StockItem[] {
   return groupByProduct([
      ...oldItems.map((i) => ({ productId: i.productId, quantity: i.quantity })), // lo viejo vuelve (+)
      ...newItems.map((i) => ({ productId: i.productId, quantity: -i.quantity })), // lo nuevo sale (−)
   ]);
}

export type StockChange = { applied: { productId: string; quantity: number }[]; movementIds: any[] };

/** Deshace un cambio ya aplicado (inverso del stock y borra sus movimientos). */
export async function undoStockChange(change: StockChange) {
   for (const a of change.applied) {
      await Product.updateOne({ _id: a.productId }, { $inc: { stock: -a.quantity } });
   }
   if (change.movementIds.length) await MovimientoStock.deleteMany({ _id: { $in: change.movementIds } });
}

/**
 * Aplica cambios de stock (quantity > 0 suma, < 0 resta) de todos los productos o de ninguno.
 * Una resta solo se aplica si hay stock suficiente: el stock nunca queda negativo.
 */
export async function changeStock(items: StockItem[], ctx: StockContext): Promise<StockChange> {
   const change: StockChange = { applied: [], movementIds: [] };

   for (const { productId, quantity } of groupByProduct(items)) {
      const filter: any = { _id: productId };
      if (quantity < 0) filter.stock = { $gte: -quantity };

      const updated = await Product.findOneAndUpdate(filter, { $inc: { stock: quantity } }, { new: true });
      if (!updated) {
         const product = await Product.findById(productId);
         if (!product && quantity > 0 && ctx.ignoreMissing) continue;
         await undoStockChange(change);
         throw new StockError(
            product ? `${productLabel(product)} no tiene stock suficiente` : "Producto no encontrado",
            product ? 400 : 404
         );
      }
      change.applied.push({ productId, quantity });

      try {
         const mov = await MovimientoStock.create({
            product: new Types.ObjectId(productId),
            productLabel: productLabel(updated),
            tipo: ctx.tipo,
            cantidad: quantity,
            stockResultante: updated.stock,
            motivo: ctx.motivo,
            usuario: ctx.user ? { id: ctx.user._id, userName: ctx.user.userName } : undefined,
            referencia: ctx.referencia
               ? { tipo: ctx.referencia.tipo, id: ctx.referencia.id }
               : undefined,
         });
         change.movementIds.push(mov._id);
      } catch (error) {
         await undoStockChange(change);
         throw error;
      }
   }
   return change;
}
