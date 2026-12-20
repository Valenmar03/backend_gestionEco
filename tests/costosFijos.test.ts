import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import Expense from "../src/models/Expense";
import { mapearCategoria } from "../src/utils/expenseCategories";
import { startDb, stopDb, clearDb, authToken, api } from "./helpers";

describe("migración de categorías viejas", () => {
   it("mapea textos libres comunes a las 6 categorías", () => {
      const casos: [string, string][] = [
         ["Alquiler del depósito", "Alquiler"],
         ["Sueldos", "Sueldos y honorarios"],
         ["Honorarios contador", "Sueldos y honorarios"],
         ["Luz y gas", "Servicios"],
         ["Internet", "Servicios"],
         ["Combustible", "Vehículo y logística"],
         ["Transporte", "Vehículo y logística"],
         ["Monotributo", "Impuestos y tasas"],
         ["Ingresos Brutos", "Impuestos y tasas"],
         ["Alquiler", "Alquiler"],
      ];
      for (const [vieja, nueva] of casos) expect(mapearCategoria(vieja).categoria, vieja).toBe(nueva);
   });

   it("lo desconocido va a Otros y queda marcado para revisar", () => {
      expect(mapearCategoria("Cosas varias")).toEqual({ categoria: "Otros", seguro: false });
      expect(mapearCategoria(undefined)).toEqual({ categoria: "Otros", seguro: false });
      expect(mapearCategoria("Otros")).toEqual({ categoria: "Otros", seguro: true });
   });

   it("no confunde palabras que solo contienen otra (p. ej. 'gastos' no es 'gas')", () => {
      expect(mapearCategoria("Gastos varios").seguro).toBe(false);
   });
});

describe("costos fijos (API)", () => {
   let token: string;
   beforeAll(startDb);
   afterAll(stopDb);
   beforeEach(async () => {
      await clearDb();
      token = await authToken();
   });
   const auth = () => ({ Authorization: `Bearer ${token}` });
   const base = { description: "Alquiler depósito", amount: 100000, date: "2026-12-01" };

   it("guarda concepto, beneficiario y categoría", async () => {
      const res = await api().post("/api/expenses").set(auth()).send({ ...base, category: "Alquiler", beneficiario: "Inmobiliaria Sur" });
      expect(res.status).toBe(201);
      expect(await Expense.findOne()).toMatchObject({ description: "Alquiler depósito", beneficiario: "Inmobiliaria Sur", category: "Alquiler" });
   });

   it("rechaza categorías fuera de las 6", async () => {
      const res = await api().post("/api/expenses").set(auth()).send({ ...base, category: "Cualquiera" });
      expect(res.status).toBe(400);
      expect(await Expense.countDocuments()).toBe(0);
   });

   it("el total del mes suma los costos fijos del mes", async () => {
      await api().post("/api/expenses").set(auth()).send({ ...base, category: "Alquiler" });
      await api().post("/api/expenses").set(auth()).send({ ...base, amount: 50000, category: "Servicios" });
      const res = await api().get("/api/expenses/summary?month=2026-12").set(auth());
      expect(res.body.totalGastos).toBe(150000);
   });
});
