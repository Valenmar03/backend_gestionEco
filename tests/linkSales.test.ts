import { describe, it, expect } from "vitest";
import { planLinking } from "../src/utils/linkSales";

const catalog = [
   { _id: "p1", type: "Insecticida", weight: 0.2, haveWeight: true },
   { _id: "p2", type: "Insecticida", weight: 5, haveWeight: true },
   { _id: "p3", type: "Aceite", weight: 500, haveWeight: false },
];

describe("vincular ventas viejas al catálogo", () => {
   it("vincula por nombre aunque cambie mayúsculas, espacios o puntos", () => {
      const r = planLinking(
         [{ _id: "s1", products: [{ product: "insecticida x 0.2kg" }, { product: "Aceite x 500 ml" }] }],
         catalog
      );
      expect(r.changes.map((c) => c.productId)).toEqual(["p1", "p3"]);
      expect(r.changes[0].newLabel).toBe("Insecticida x 0.2Kg.");
   });

   it("no toca las líneas que ya tienen un productId válido", () => {
      const r = planLinking([{ _id: "s1", products: [{ productId: "p2", product: "cualquier cosa" }] }], catalog);
      expect(r.summary.ok).toBe(1);
      expect(r.changes).toHaveLength(0);
   });

   it("re-vincula un productId que ya no existe si el nombre coincide", () => {
      const r = planLinking([{ _id: "s1", products: [{ productId: "borrado", product: "Insecticida x 5Kg." }] }], catalog);
      expect(r.changes[0].productId).toBe("p2");
   });

   it("no adivina: sin coincidencia o ambigua se informa y no se cambia", () => {
      const dup = [...catalog, { _id: "p4", type: "insecticida", weight: 5, haveWeight: true }];
      const r = planLinking(
         [{ _id: "s1", products: [{ product: "Fungicida x 1Kg." }, { product: "Insecticida x 5Kg." }] }],
         dup
      );
      expect(r.changes).toHaveLength(0);
      expect(r.problems.map((p) => p.status)).toEqual(["sin_match", "ambiguo"]);
   });

   it("distingue 0.2 de 5 (no confunde pesos parecidos)", () => {
      const r = planLinking([{ _id: "s1", products: [{ product: "Insecticida x 5Kg." }] }], catalog);
      expect(r.changes[0].productId).toBe("p2");
   });

   it("no confunde 2.5 con 25", () => {
      const c = [
         { _id: "a", type: "Tierra", weight: 2.5, haveWeight: true },
         { _id: "b", type: "Tierra", weight: 25, haveWeight: true },
      ];
      const r = planLinking([{ _id: "s", products: [{ product: "Tierra x 25Kg." }, { product: "Tierra x 2,5 kg" }] }], c);
      expect(r.changes.map((x) => x.productId)).toEqual(["b", "a"]);
   });
});
