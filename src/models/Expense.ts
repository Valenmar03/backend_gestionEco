// models/Expense.ts
import mongoose, { Schema, Document} from "mongoose";
import { CATEGORIAS_COSTOS_FIJOS } from "../utils/expenseCategories";

export interface IExpense extends Document {
   description: string; // "Concepto" en la pantalla de Costos fijos
   beneficiario?: string; // proveedor o beneficiario del pago
   amount: number; // número positivo
   date: Date; // cuándo corresponde el gasto (ej: 2025-08-01)
   category?: string; // una de CATEGORIAS_COSTOS_FIJOS (los registros viejos se migran con scripts/migrarCostosFijos.ts)
   categoriaOriginal?: string; // texto libre anterior, solo lo completa la migración
   notes?: string; // opcional
}

const ExpenseSchema: Schema = new Schema(
   {
      description: { type: String, required: true, trim: true },
      amount: { type: Number, required: true, min: 0 },
      date: { type: String, required: true },
      beneficiario: { type: String, trim: true },
      category: { type: String, trim: true, enum: CATEGORIAS_COSTOS_FIJOS },
      categoriaOriginal: { type: String, trim: true },
      notes: { type: String, trim: true },
   },
   { timestamps: true }
);

const Expense = mongoose.model<IExpense>("Expense", ExpenseSchema)
export default Expense
