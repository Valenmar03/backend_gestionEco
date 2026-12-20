/**
 * Migra las categorías de texto libre de "Gastos" a las 6 categorías fijas de Costos fijos.
 *
 *   En seco (no escribe nada):             npm run migrar-costos-fijos
 *   Migración real (después del backup):   npm run migrar-costos-fijos -- --apply --backup-hecho
 *
 * ANTES DE LA MIGRACIÓN REAL: backup de la base (mongodump o snapshot de Atlas) y revisar
 * a qué base apunta DATABASE_URL. La categoría vieja se guarda en `categoriaOriginal`.
 * Las que no se reconocen van a "Otros" y el diagnóstico las marca con "?" para revisarlas.
 */
import "dotenv/config";
import mongoose from "mongoose";
import { mapearCategoria, CATEGORIAS_COSTOS_FIJOS } from "../src/utils/expenseCategories";

async function main() {
   const apply = process.argv.includes("--apply");
   if (apply && !process.argv.includes("--backup-hecho")) {
      console.error("Para aplicar hay que confirmar que hiciste backup: agregá --backup-hecho");
      process.exit(1);
   }
   if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");

   await mongoose.connect(process.env.DATABASE_URL);
   const col = mongoose.connection.db!.collection("expenses");
   console.log(`Base: ${mongoose.connection.name} · modo: ${apply ? "APLICAR" : "EN SECO (no se escribe nada)"}`);

   const docs = await col.find().toArray();
   const resumen = new Map<string, { nueva: string; seguro: boolean; cantidad: number; monto: number }>();
   const cambios: { _id: any; vieja: string | undefined; nueva: string }[] = [];

   for (const d of docs) {
      const vieja = d.category as string | undefined;
      const { categoria, seguro } = mapearCategoria(vieja);
      const key = vieja ?? "(vacía)";
      const r = resumen.get(key) ?? { nueva: categoria, seguro, cantidad: 0, monto: 0 };
      r.cantidad++;
      r.monto += d.amount ?? 0;
      resumen.set(key, r);
      if (!(CATEGORIAS_COSTOS_FIJOS as readonly string[]).includes(vieja ?? "")) {
         cambios.push({ _id: d._id, vieja, nueva: categoria });
      }
   }

   console.log(`\nGastos: ${docs.length} · a migrar: ${cambios.length}\n`);
   console.log("Categoría vieja → categoría nueva (cantidad · monto):");
   for (const [vieja, r] of [...resumen.entries()].sort((a, b) => b[1].cantidad - a[1].cantidad)) {
      console.log(`${r.seguro ? "  " : "? "}"${vieja}" → ${r.nueva}  (${r.cantidad} · $${r.monto})`);
   }
   console.log('\nLas filas con "?" no se reconocieron y van a "Otros": revisalas antes de aplicar.');

   if (apply) {
      let n = 0;
      for (const c of cambios) {
         const r = await col.updateOne(
            { _id: c._id },
            { $set: { category: c.nueva, ...(c.vieja ? { categoriaOriginal: c.vieja } : {}) } }
         );
         n += r.modifiedCount;
      }
      console.log(`\nGastos actualizados: ${n}`);
   } else {
      console.log("\nEn seco: no se modificó nada. Para aplicar: npm run migrar-costos-fijos -- --apply --backup-hecho");
   }
   await mongoose.disconnect();
}

main().catch((e) => {
   console.error(e);
   process.exit(1);
});
