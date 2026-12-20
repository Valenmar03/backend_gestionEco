import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import Product from "../src/models/Product";
import Sales from "../src/models/Sales";
import { startDb, stopDb, clearDb, authToken, api, makeClient, makeProduct } from "./helpers";

let token: string;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
   await clearDb();
   token = await authToken();
});

const createSale = async (body: any) => api().post("/api/sales").set(auth()).send(body);

describe("ventas: montos", () => {
   it("calcula precio por canal, descuento e IVA sobre el precio ya descontado", async () => {
      const client = await makeClient();
      const product = await makeProduct(10); // costo 100, minorista +100% => precio 200
      const res = await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 3 }],
         iva: true,
         discount: 10,
         type: "retail",
      });
      expect(res.status).toBe(200);

      const sale = (await Sales.findOne())!;
      expect(sale.subtotal.gross).toBe(600); // 3 x 200
      expect(sale.subtotal.net).toBe(300); // 3 x (200-100)
      // descuento 10% => 540; IVA 21% sobre 540 => 653.4
      expect(sale.total.gross).toBeCloseTo(653.4, 2);
      // la ganancia no incluye el IVA: 300 - 60 de descuento
      expect(sale.total.net).toBeCloseTo(240, 2);
   });

   it("sin IVA el total es el precio descontado", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 1 }],
         iva: false,
         discount: 0,
         type: "wholesale", // 100 * 1.5 = 150
      });
      const sale = (await Sales.findOne())!;
      expect(sale.total.gross).toBe(150);
      expect(sale.total.net).toBe(50);
   });
});

describe("ventas: stock", () => {
   it("descuenta stock al vender", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 4 }],
         iva: false,
         discount: 0,
         type: "retail",
      });
      expect((await Product.findById(product._id))!.stock).toBe(6);
   });

   it("es todo o nada: si un producto no tiene stock, no se descuenta ninguno y no se crea la venta", async () => {
      const client = await makeClient();
      const a = await makeProduct(10);
      const b = await makeProduct(1, { weight: 5 });
      const res = await createSale({
         client: { _id: client._id },
         products: [
            { product: a._id, quantity: 3 },
            { product: b._id, quantity: 2 }, // hay solo 1
         ],
         iva: false,
         discount: 0,
         type: "retail",
      });
      expect(res.status).toBe(400);
      expect((await Product.findById(a._id))!.stock).toBe(10);
      expect((await Product.findById(b._id))!.stock).toBe(1);
      expect(await Sales.countDocuments()).toBe(0);
   });

   it("el mismo producto repetido se suma al validar stock", async () => {
      const client = await makeClient();
      const product = await makeProduct(5);
      const res = await createSale({
         client: { _id: client._id },
         products: [
            { product: product._id, quantity: 3 },
            { product: product._id, quantity: 3 },
         ],
         iva: false,
         discount: 0,
         type: "retail",
      });
      expect(res.status).toBe(400);
      expect((await Product.findById(product._id))!.stock).toBe(5);
   });

   it("al borrar una venta devuelve el stock", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 4 }],
         iva: false,
         discount: 0,
         type: "retail",
      });
      const sale = (await Sales.findOne())!;
      const res = await api().delete(`/api/sales/${sale._id}`).set(auth());
      expect(res.status).toBe(200);
      expect((await Product.findById(product._id))!.stock).toBe(10);
   });

   it("al editar los productos devuelve el stock viejo y descuenta el nuevo", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 4 }],
         iva: false,
         discount: 0,
         type: "retail",
      });
      const sale = (await Sales.findOne())!;
      const res = await api()
         .patch(`/api/sales/${sale._id}/products`)
         .set(auth())
         .send({ products: [{ productId: product._id, quantity: 7 }] });
      expect(res.status).toBe(200);
      expect((await Product.findById(product._id))!.stock).toBe(3);
   });

   it("si la edición no tiene stock suficiente, la venta y el stock quedan como estaban", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 4 }],
         iva: false,
         discount: 0,
         type: "retail",
      });
      const sale = (await Sales.findOne())!;
      const res = await api()
         .patch(`/api/sales/${sale._id}/products`)
         .set(auth())
         .send({ products: [{ productId: product._id, quantity: 11 }] });
      expect(res.status).toBe(400);
      expect((await Product.findById(product._id))!.stock).toBe(6);
      expect((await Sales.findById(sale._id))!.products[0].quantity).toBe(4);
   });

   it("rechaza cantidades en 0 o negativas", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      const res = await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: -2 }],
         iva: false,
         discount: 0,
         type: "retail",
      });
      expect(res.status).toBe(400);
      expect((await Product.findById(product._id))!.stock).toBe(10);
   });
});

describe("ventas: cambio de canal y fecha", () => {
   it("al cambiar el canal recalcula precios y no toca el stock", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 2 }],
         iva: false,
         discount: 0,
         type: "retail", // 200 c/u
      });
      const sale = (await Sales.findOne())!;
      await api()
         .patch(`/api/sales/${sale._id}/pricing`)
         .set(auth())
         .send({ iva: false, discount: 0, type: "mercadoLibre" }); // 250 c/u
      const updated = (await Sales.findById(sale._id))!;
      expect(updated.total.gross).toBe(500);
      expect((await Product.findById(product._id))!.stock).toBe(8);
   });

   it("usa la fecha de venta cargada y filtra por mes con ella", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 1 }],
         iva: false,
         discount: 0,
         type: "retail",
         fecha: "2026-03-15T15:00:00.000Z",
      });
      const inMarch = await api().get("/api/sales?month=2026-03").set(auth());
      const inDec = await api().get("/api/sales?month=2026-12").set(auth());
      expect(inMarch.body).toHaveLength(1);
      expect(inDec.body).toHaveLength(0);
   });

   it("las ventas viejas sin fecha usan createdAt", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 1 }],
         iva: false,
         discount: 0,
         type: "retail",
      });
      // simular una venta anterior a este cambio: sin campo fecha
      const created = new Date("2026-02-10T15:00:00.000Z");
      await Sales.collection.updateOne({}, { $unset: { fecha: "" }, $set: { createdAt: created } });
      const res = await api().get("/api/sales?month=2026-02").set(auth());
      expect(res.body).toHaveLength(1);
      expect(new Date(res.body[0].fecha).toISOString()).toBe(created.toISOString());
   });
});

describe("ventas: filtro por mes en horario de Buenos Aires", () => {
   const sellAt = async (fecha: string) => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 1 }],
         iva: false,
         discount: 0,
         type: "retail",
         fecha,
      });
   };

   it("una venta del último día del mes a las 22 h (Buenos Aires) queda en ese mes", async () => {
      await sellAt("2026-03-31T22:00:00-03:00"); // 01:00 UTC del 1 de abril
      expect((await api().get("/api/sales?month=2026-03").set(auth())).body).toHaveLength(1);
      expect((await api().get("/api/sales?month=2026-04").set(auth())).body).toHaveLength(0);
   });

   it("una venta a las 00:30 del día 1 (Buenos Aires) queda en el mes nuevo", async () => {
      await sellAt("2026-04-01T00:30:00-03:00");
      expect((await api().get("/api/sales?month=2026-03").set(auth())).body).toHaveLength(0);
      expect((await api().get("/api/sales?month=2026-04").set(auth())).body).toHaveLength(1);
   });
});

describe("ventas: fecha solo con el día", () => {
   it("se toma como mediodía de Buenos Aires: 1 de abril queda en abril", async () => {
      const client = await makeClient();
      const product = await makeProduct(10);
      await createSale({
         client: { _id: client._id },
         products: [{ product: product._id, quantity: 1 }],
         iva: false,
         discount: 0,
         type: "retail",
         fecha: "2026-04-01",
      });
      const res = await api().get("/api/sales?month=2026-04").set(auth());
      expect(res.body).toHaveLength(1);
      expect(new Date(res.body[0].fecha).toISOString()).toBe("2026-04-01T15:00:00.000Z");
      expect((await api().get("/api/sales?month=2026-03").set(auth())).body).toHaveLength(0);
   });
});
