import { defineConfig } from "vitest/config";

export default defineConfig({
   test: {
      include: ["tests/**/*.test.ts"],
      environment: "node",
      testTimeout: 30_000,
      hookTimeout: 120_000,
      // una instancia de Mongo en memoria por archivo
      fileParallelism: false,
   },
});
