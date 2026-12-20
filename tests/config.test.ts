import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { startDb, stopDb, clearDb, authToken, api } from "./helpers";

let token: string;
beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
   await clearDb();
   token = await authToken();
});
const auth = () => ({ Authorization: `Bearer ${token}` });

describe("configuración", () => {
   it("devuelve valores por defecto: validez 7 días", async () => {
      const res = await api().get("/api/config").set(auth());
      expect(res.status).toBe(200);
      expect(res.body.validezPresupuestoDias).toBe(7);
      expect(res.body.iibbPorcentaje).toBe(0);
   });

   it("guarda IIBB y validez y los devuelve", async () => {
      await api().put("/api/config").set(auth()).send({ iibbPorcentaje: 3.5, validezPresupuestoDias: 15 });
      const res = await api().get("/api/config").set(auth());
      expect(res.body).toEqual({ iibbPorcentaje: 3.5, validezPresupuestoDias: 15 });
   });

   it("rechaza valores inválidos", async () => {
      expect((await api().put("/api/config").set(auth()).send({ iibbPorcentaje: 120 })).status).toBe(400);
      expect((await api().put("/api/config").set(auth()).send({ validezPresupuestoDias: 0 })).status).toBe(400);
   });
});
