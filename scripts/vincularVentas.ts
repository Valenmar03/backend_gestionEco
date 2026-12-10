/**
 * Vincula las líneas de ventas viejas con el catálogo (productId).
 *
 *   Diagnóstico en seco (no escribe nada):   npm run vincular-ventas
 *   Migración real (después del backup):     npm run vincular-ventas -- --apply --backup-hecho
 *
 * ANTES DE LA MIGRACIÓN REAL: hacer un backup de la base (mongodump o snapshot de Atlas).
 * El script se conecta a DATABASE_URL del .env; revisá a qué base apunta antes de correrlo.
 * Las líneas sin coincidencia única se informan y NO se tocan.
 */
import "dotenv/config";
import mongoose from "mongoose";
import { planLinking } from "../src/utils/linkSales";

async function main() {
   const apply = process.argv.includes("--apply");
   if (apply && !process.argv.includes("--backup-hecho")) {
      console.error("Para aplicar hay que confirmar que hiciste backup: agregá --backup-hecho");
      process.exit(1);
   }
   if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");

   await mongoose.connect(process.env.DATABASE_URL);
   const db = mongoose.connection.db!;
   console.log(`Base: ${mongoose.connection.name} · modo: ${apply ? "APLICAR" : "EN SECO (no se escribe nada)"}`);

   const catalog = (await db.collection("products").find().toArray()) as any[];
   const sales = (await db.collection("sales").find().toArray()) as any[];
   const { summary, changes, problems } = planLinking(sales, catalog);

   console.table(summary);
   if (changes.length) {
      console.log("\nCambios (venta · línea · nombre actual → nombre del catálogo):");
      for (const c of changes) console.log(`${c.saleId} · ${c.lineIndex} · "${c.oldLabel}" → "${c.newLabel}"`);
   }
   if (problems.length) {
      console.log("\nSIN RESOLVER (revisar a mano):");
      for (const p of problems) console.log(`${p.saleId} · línea ${p.lineIndex} · "${p.label}" · ${p.status}`);
   }

   if (apply) {
      let n = 0;
      for (const c of changes) {
         const r = await db.collection("sales").updateOne(
            { _id: c.saleId },
            { $set: { [`products.${c.lineIndex}.productId`]: c.productId, [`products.${c.lineIndex}.product`]: c.newLabel } }
         );
         n += r.modifiedCount;
      }
      console.log(`\nLíneas actualizadas: ${n}`);
   } else {
      console.log("\nEn seco: no se modificó nada. Para aplicar: npm run vincular-ventas -- --apply --backup-hecho");
   }
   await mongoose.disconnect();
}

main().catch((e) => {
   console.error(e);
   process.exit(1);
});
