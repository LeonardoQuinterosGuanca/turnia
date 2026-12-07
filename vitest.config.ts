import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// El mismo alias "@/" que usa Next (tsconfig.json → paths)
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"] },
});
