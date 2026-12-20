import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import Product from "../src/models/Product";
import { startDb, stopDb, clearDb, authToken, api, makeProduct } from "./helpers";

let token: string;
beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
   await clearDb();
   token = await authToken();
});

describe("stock: ajustes manuales", () => {
   it("suma y resta unidades de varios productos", async () => {
      const a = await makeProduct(10);
      const b = await makeProduct(5, { weight: 5 });
      const res = await api()
         .patch("/api/products/addStock")
         .set({ Authorization: `Bearer ${token}` })
         .send([
            { id: a._id, stock: 5 },
            { id: b._id, stock: -2 },
         ]);
      expect(res.status).toBe(200);
      expect((await Product.findById(a._id))!.stock).toBe(15);
      expect((await Product.findById(b._id))!.stock).toBe(3);
   });

   it("requiere autenticación", async () => {
      const a = await makeProduct(10);
      const res = await api().patch("/api/products/addStock").send([{ id: a._id, stock: 5 }]);
      expect(res.status).toBe(401);
      expect((await Product.findById(a._id))!.stock).toBe(10);
   });
});
