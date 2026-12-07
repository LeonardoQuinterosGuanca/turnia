// Configuración de drizzle-kit: genera las migraciones SQL a partir del esquema
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle", // acá quedan los archivos .sql de cada migración
});
