/* Aplica las migraciones pendientes de la carpeta /drizzle.
   Drizzle guarda en la tabla __drizzle_migrations cuáles ya corrieron,
   así cada migración se aplica una sola vez. */
import "dotenv/config";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";

const migrationsFolder = "./drizzle";

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new Pool({ connectionString: url });
    await migratePg(drizzlePg(pool), { migrationsFolder });
    await pool.end();
    console.log("✅ Migraciones aplicadas en PostgreSQL");
  } else {
    const cliente = new PGlite(process.env.PGLITE_DIR ?? "./.pglite");
    await migratePglite(drizzlePglite(cliente), { migrationsFolder });
    await cliente.close();
    console.log("✅ Migraciones aplicadas en PGlite (.pglite)");
  }
}

main().catch((error) => {
  console.error("❌ Error al migrar:", error);
  process.exit(1);
});
