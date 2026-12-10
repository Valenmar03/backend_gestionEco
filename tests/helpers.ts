import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import app from "../src/server";
import User from "../src/models/User";
import Client from "../src/models/Client";
import Product from "../src/models/Product";
import { generateJWT } from "../src/utils/jwt";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

let mongo: MongoMemoryServer;

export async function startDb() {
   mongo = await MongoMemoryServer.create();
   await mongoose.connect(mongo.getUri());
}

export async function stopDb() {
   await mongoose.disconnect();
   await mongo.stop();
}

export async function clearDb() {
   await Promise.all(
      Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))
   );
}

export async function authToken() {
   const user = await User.create({ userName: "test", password: "x" });
   return generateJWT({ id: user._id });
}

export const api = () => request(app);

export async function makeClient() {
   return Client.create({
      name: "Cliente Test",
      phoneNumber: "1111",
      address: "Calle 1",
      cuil: "20-1-1",
   } as any);
}

/** Producto con costo 100 y márgenes 50% mayorista / 100% minorista / 150% ML. */
export async function makeProduct(stock = 10, overrides: Record<string, any> = {}) {
   return Product.create({
      type: "Insecticida",
      haveWeight: true,
      weight: 1,
      stock,
      cost: 100,
      revenuePercentage: { wholesale: 0.5, retail: 1, mercadoLibre: 1.5 },
      ...overrides,
   });
}
