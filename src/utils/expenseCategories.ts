/** Categorías fijas de Costos fijos (antes "Gastos", con categoría de texto libre). */
export const CATEGORIAS_COSTOS_FIJOS = [
   "Alquiler",
   "Sueldos y honorarios",
   "Servicios",
   "Vehículo y logística",
   "Impuestos y tasas",
   "Otros",
] as const;
export type CategoriaCostoFijo = (typeof CATEGORIAS_COSTOS_FIJOS)[number];

const normalize = (s: string) =>
   (s ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .trim();

// Palabras cortas (gas, luz, tasa…) deben ser la palabra completa (con plural);
// las largas alcanzan como comienzo de palabra (transport → transporte).
const coincide = (texto: string, palabra: string) =>
   new RegExp(palabra.length <= 5 ? `(^|[^a-z])${palabra}s?($|[^a-z])` : `(^|[^a-z])${palabra}`).test(texto);

// El orden importa: gana la primera regla que coincide.
const RULES: { categoria: CategoriaCostoFijo; palabras: string[] }[] = [
   { categoria: "Alquiler", palabras: ["alquiler", "expensa", "renta"] },
   { categoria: "Sueldos y honorarios", palabras: ["sueldo", "salario", "honorario", "contador", "jornal", "empleado", "personal"] },
   { categoria: "Impuestos y tasas", palabras: ["impuesto", "tasa", "monotributo", "iibb", "ingresos brutos", "afip", "arca", "municipal", "iva"] },
   { categoria: "Vehículo y logística", palabras: ["transporte", "flete", "combustible", "nafta", "gasoil", "vehiculo", "logistica", "viatico", "peaje", "camioneta", "envio", "correo", "auto"] },
   { categoria: "Servicios", palabras: ["servicio", "luz", "gas", "agua", "internet", "telefono", "celular", "electric", "software", "hosting", "abono", "seguro"] },
];

/**
 * Traduce una categoría vieja (texto libre) a una de las 6 fijas.
 * `seguro: false` indica que no hubo coincidencia y se mandó a "Otros": hay que revisarla.
 */
export function mapearCategoria(vieja: string | undefined | null): { categoria: CategoriaCostoFijo; seguro: boolean } {
   const n = normalize(vieja ?? "");
   const exacta = CATEGORIAS_COSTOS_FIJOS.find((c) => normalize(c) === n);
   if (exacta) return { categoria: exacta, seguro: true };
   for (const r of RULES) {
      if (r.palabras.some((p) => coincide(n, p))) return { categoria: r.categoria, seguro: true };
   }
   return { categoria: "Otros", seguro: n === "otros" || n === "otro" };
}
