import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import Product from "../src/models/Product";
import Sales from "../src/models/Sales";
import MovimientoStock from "../src/models/MovimientoStock";
import { startDb, stopDb, clearDb, authToken, api, makeClient, makeProduct } from "./helpers";

let token: string;
const auth = () => ({ Authorization: `Bearer ${token}` });
beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
   await clearDb();
   token = await authToken();
});

const sell = async (productId: any, quantity: number) => {
   const client = await makeClient();
   return api()
      .post("/api/sales")
      .set(auth())
      .send({ client: { _id: client._id }, products: [{ product: productId, quantity }], iva: false, discount: 0, type: "retail" });
};

describe("movimientos de stock", () => {
   it("una venta registra la salida con usuario, stock resultante y referencia a la venta", async () => {
      const p = await makeProduct(10);
      await sell(p._id, 4);
      const sale = (await Sales.findOne())!;
      const movs = await MovimientoStock.find();
      expect(movs).toHaveLength(1);
      expect(movs[0]).toMatchObject({ tipo: "venta", cantidad: -4, stockResultante: 6, usuario: { userName: "test" } });
      expect(String(movs[0].referencia!.id)).toBe(String(sale._id));
   });

   it("una venta rechazada por falta de stock no deja movimientos", async () => {
      const p = await makeProduct(2);
      const res = await sell(p._id, 5);
      expect(res.status).toBe(400);
      expect(await MovimientoStock.countDocuments()).toBe(0);
   });

   it("editar una venta registra solo la diferencia", async () => {
      const p = await makeProduct(10);
      await sell(p._id, 4);
      const sale = (await Sales.findOne())!;
      await api().patch(`/api/sales/${sale._id}/products`).set(auth()).send({ products: [{ productId: p._id, quantity: 7 }] });
      const edit = await MovimientoStock.findOne({ tipo: "edicion_venta" });
      expect(edit).toMatchObject({ cantidad: -3, stockResultante: 3 });
      expect((await Product.findById(p._id))!.stock).toBe(3);
   });

   it("editar sin cambiar cantidades no mueve stock ni registra nada", async () => {
      const p = await makeProduct(10);
      await sell(p._id, 4);
      const sale = (await Sales.findOne())!;
      await api().patch(`/api/sales/${sale._id}/products`).set(auth()).send({ products: [{ productId: p._id, quantity: 4 }] });
      expect(await MovimientoStock.countDocuments({ tipo: "edicion_venta" })).toBe(0);
      expect((await Product.findById(p._id))!.stock).toBe(6);
   });

   it("borrar una venta registra la devolución", async () => {
      const p = await makeProduct(10);
      await sell(p._id, 4);
      const sale = (await Sales.findOne())!;
      await api().delete(`/api/sales/${sale._id}`).set(auth());
      expect(await MovimientoStock.findOne({ tipo: "anulacion_venta" })).toMatchObject({ cantidad: 4, stockResultante: 10 });
   });

   it("borrar una venta con un producto que ya no existe igual devuelve el resto", async () => {
      const a = await makeProduct(10);
      const b = await makeProduct(10, { weight: 5 });
      const client = await makeClient();
      await api().post("/api/sales").set(auth()).send({
         client: { _id: client._id },
         products: [{ product: a._id, quantity: 2 }, { product: b._id, quantity: 3 }],
         iva: false, discount: 0, type: "retail",
      });
      await Product.deleteOne({ _id: b._id });
      const sale = (await Sales.findOne())!;
      const res = await api().delete(`/api/sales/${sale._id}`).set(auth());
      expect(res.status).toBe(200);
      expect((await Product.findById(a._id))!.stock).toBe(10);
   });
});

describe("corregir stock", () => {
   const correct = (body: any) => api().patch("/api/products/addStock").set(auth()).send(body);

   it("exige motivo y no toca el stock si falta", async () => {
      const p = await makeProduct(10);
      const res = await correct({ tipo: "correccion", items: [{ id: p._id, stock: -3 }] });
      expect(res.status).toBe(400);
      expect((await Product.findById(p._id))!.stock).toBe(10);
      expect(await MovimientoStock.countDocuments()).toBe(0);
   });

   it("con motivo cambia el stock y lo registra", async () => {
      const p = await makeProduct(10);
      const res = await correct({ tipo: "correccion", motivo: "Conteo físico", items: [{ id: p._id, stock: -3 }] });
      expect(res.status).toBe(200);
      expect((await Product.findById(p._id))!.stock).toBe(7);
      expect(await MovimientoStock.findOne()).toMatchObject({
         tipo: "correccion", cantidad: -3, stockResultante: 7, motivo: "Conteo físico", usuario: { userName: "test" },
      });
   });

   it("no deja el stock en negativo y revierte todo el lote", async () => {
      const a = await makeProduct(10);
      const b = await makeProduct(1, { weight: 5 });
      const res = await correct({
         tipo: "correccion", motivo: "Ajuste",
         items: [{ id: a._id, stock: 5 }, { id: b._id, stock: -2 }],
      });
      expect(res.status).toBe(400);
      expect((await Product.findById(a._id))!.stock).toBe(10);
      expect((await Product.findById(b._id))!.stock).toBe(1);
      expect(await MovimientoStock.countDocuments()).toBe(0);
   });

   it("el formato viejo (array) cuenta como recepción y queda registrado", async () => {
      const p = await makeProduct(10);
      await correct([{ id: p._id, stock: 5 }]);
      expect(await MovimientoStock.findOne()).toMatchObject({ tipo: "recepcion", cantidad: 5, stockResultante: 15 });
   });

   it("el historial se puede listar por producto", async () => {
      const a = await makeProduct(10);
      const b = await makeProduct(10, { weight: 5 });
      await correct([{ id: a._id, stock: 1 }, { id: b._id, stock: 1 }]);
      const res = await api().get(`/api/products/stock/movements?product=${a._id}`).set(auth());
      expect(res.body).toHaveLength(1);
   });

   it("una recepción no acepta cantidades negativas ni en 0 y no toca el stock", async () => {
      const p = await makeProduct(10);
      for (const body of [
         { tipo: "recepcion", items: [{ id: p._id, stock: -3 }] },
         { tipo: "recepcion", items: [{ id: p._id, stock: 0 }] },
         [{ id: p._id, stock: -3 }], // formato viejo = recepción
      ]) {
         const res = await api().patch("/api/products/addStock").set(auth()).send(body);
         expect(res.status).toBe(400);
      }
      expect((await Product.findById(p._id))!.stock).toBe(10);
      expect(await MovimientoStock.countDocuments()).toBe(0);
   });

   it("formato viejo con un id inválido devuelve 400, no 500", async () => {
      const res = await api().patch("/api/products/addStock").set(auth()).send([{ id: "abc", stock: 1 }]);
      expect(res.status).toBe(400);
   });
});
