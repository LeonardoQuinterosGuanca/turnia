/* =========================================================
   CONEXIÓN A LA BASE DE DATOS
   - Con DATABASE_URL (Neon / cualquier PostgreSQL): usa node-postgres.
   - Sin DATABASE_URL: usa PGlite, un PostgreSQL real compilado a
     WebAssembly que guarda los datos en la carpeta .pglite.
     Así el proyecto corre en tu PC sin instalar nada.
   ========================================================= */
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

function crearDb(): Db {
  const url = process.env.DATABASE_URL;
  if (url) {
    // Pool: reutiliza conexiones en lugar de abrir una nueva por consulta
    const pool = new Pool({ connectionString: url, max: 5 });
    return drizzlePg(pool, { schema });
  }
  // PGlite abre la carpeta apenas se crea. Durante el build, Next importa este
  // archivo en varios procesos a la vez: si todos abrieran .pglite se pisarían.
  // Por eso el cliente es "perezoso": recién se crea en la primera consulta.
  let instancia: PGlite | undefined;
  const clientePerezoso = new Proxy({} as PGlite, {
    get(_, propiedad) {
      instancia ??= new PGlite(process.env.PGLITE_DIR ?? "./.pglite");
      const valor = Reflect.get(instancia, propiedad, instancia);
      return typeof valor === "function" ? valor.bind(instancia) : valor;
    },
  });
  // Las dos variantes comparten la misma API de consultas de Drizzle
  return drizzlePglite({ client: clientePerezoso, schema }) as unknown as Db;
}

// En desarrollo, Next recarga los módulos al guardar: guardamos la conexión
// en globalThis para no abrir una nueva en cada recarga.
const global = globalThis as unknown as { __turniaDb?: Db };
export const db: Db = global.__turniaDb ?? crearDb();
if (process.env.NODE_ENV !== "production") global.__turniaDb = db;

export { schema };
