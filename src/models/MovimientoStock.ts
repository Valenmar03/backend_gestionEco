import mongoose, { Schema, Document, Types } from "mongoose";

export const tiposMovimiento = [
   "venta", // salida por una venta
   "anulacion_venta", // vuelve stock al borrar una venta
   "edicion_venta", // diferencia al editar los productos de una venta
   "recepcion", // ingreso de un pedido recibido
   "correccion", // corrección manual (exige motivo)
] as const;
export type TipoMovimiento = (typeof tiposMovimiento)[number];

export interface IMovimientoStock extends Document {
   product: Types.ObjectId;
   productLabel: string;
   tipo: TipoMovimiento;
   cantidad: number; // con signo: + entra, - sale
   stockResultante: number;
   motivo?: string;
   usuario?: { id?: Types.ObjectId; userName?: string };
   referencia?: { tipo: string; id: Types.ObjectId };
}

const MovimientoStockSchema: Schema = new Schema(
   {
      product: { type: Schema.Types.ObjectId, ref: "Product", required: true, index: true },
      productLabel: { type: String, required: true },
      tipo: { type: String, enum: tiposMovimiento, required: true },
      cantidad: { type: Number, required: true },
      stockResultante: { type: Number, required: true },
      motivo: { type: String, trim: true },
      usuario: { id: { type: Schema.Types.ObjectId, ref: "User" }, userName: String },
      referencia: { tipo: String, id: Schema.Types.ObjectId },
   },
   { timestamps: true }
);

const MovimientoStock = mongoose.model<IMovimientoStock>("MovimientoStock", MovimientoStockSchema);
export default MovimientoStock;
