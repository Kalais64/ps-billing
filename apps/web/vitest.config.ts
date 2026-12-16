import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    testTimeout: 30_000,
    env: { MIGRATIONS_DIR: path.resolve(import.meta.dirname, "../../supabase"), PAYMENT_PROVIDER: "mock" },
  },
});
