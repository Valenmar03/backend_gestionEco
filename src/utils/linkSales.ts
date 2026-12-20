/**
 * Lógica pura para vincular las líneas de ventas viejas con el catálogo de productos.
 * La usan los scripts de scripts/ y los tests; no toca la base.
 */

export type CatalogProduct = { _id: any; type: string; weight: number; haveWeight: boolean };
export type SaleLike = { _id: any; products: { productId?: any; product?: string }[] };

/** Misma etiqueta que arma utils/sales.ts al crear una venta. */
export const catalogLabel = (p: CatalogProduct) =>
   `${p.type} x ${p.weight}${p.haveWeight ? "Kg." : "mL."}`;

/** Normaliza nombres para comparar: minúsculas, sin tildes, sin espacios ni puntos de más. */
export const normalizeLabel = (label: string) =>
   (label ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\s+/g, "")
      .replace(/,/g, ".") // 2,5 = 2.5 (el punto decimal se conserva: 2.5 no es 25)
      .replace(/\.$/, "") // punto final de "Kg."
      .replace(/kgs?$/, "kg");

export type LineResult =
   | { status: "ok" } // ya tiene productId válido
   | { status: "link"; productId: any; newLabel: string; reason: "sin_id" | "id_inexistente" }
   | { status: "ambiguo"; candidates: any[] }
   | { status: "sin_match" };

export function resolveLine(
   line: { productId?: any; product?: string },
   catalog: CatalogProduct[]
): LineResult {
   const byId = new Map(catalog.map((p) => [String(p._id), p]));
   if (line.productId && byId.has(String(line.productId))) return { status: "ok" };

   const reason = line.productId ? "id_inexistente" : "sin_id";
   const wanted = normalizeLabel(line.product ?? "");
   const matches = wanted ? catalog.filter((p) => normalizeLabel(catalogLabel(p)) === wanted) : [];

   if (matches.length === 1) {
      return { status: "link", productId: matches[0]._id, newLabel: catalogLabel(matches[0]), reason };
   }
   if (matches.length > 1) return { status: "ambiguo", candidates: matches.map((m) => m._id) };
   return { status: "sin_match" };
}

export function planLinking(sales: SaleLike[], catalog: CatalogProduct[]) {
   const summary = { ventas: sales.length, lineas: 0, ok: 0, vincular: 0, ambiguo: 0, sin_match: 0 };
   const changes: { saleId: any; lineIndex: number; productId: any; newLabel: string; oldLabel?: string }[] = [];
   const problems: { saleId: any; lineIndex: number; label?: string; status: string }[] = [];

   for (const sale of sales) {
      sale.products.forEach((line, lineIndex) => {
         summary.lineas++;
         const r = resolveLine(line, catalog);
         if (r.status === "ok") summary.ok++;
         else if (r.status === "link") {
            summary.vincular++;
            changes.push({ saleId: sale._id, lineIndex, productId: r.productId, newLabel: r.newLabel, oldLabel: line.product });
         } else {
            summary[r.status]++;
            problems.push({ saleId: sale._id, lineIndex, label: line.product, status: r.status });
         }
      });
   }
   return { summary, changes, problems };
}
