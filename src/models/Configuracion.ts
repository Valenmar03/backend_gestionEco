import mongoose, { Schema, Document } from "mongoose";

export interface IConfiguracion extends Document {
   iibbPorcentaje: number;
   validezPresupuestoDias: number;
}

// Documento único (singleton) con la configuración del negocio.
const ConfiguracionSchema: Schema = new Schema(
   {
      iibbPorcentaje: { type: Number, default: 0, min: 0, max: 100 },
      validezPresupuestoDias: { type: Number, default: 7, min: 1 },
   },
   { timestamps: true }
);

const Configuracion = mongoose.model<IConfiguracion>("Configuracion", ConfiguracionSchema);
export default Configuracion;
