/* =========================================================
   FERIADOS (API de terceros: ArgentinaDatos)
   https://api.argentinadatos.com/v1/feriados/{año}
   - "use cache" + cacheLife('days'): se consulta como mucho una vez por día.
   - Si la API falla, se reintenta; si sigue fallando, la app sigue
     funcionando sin feriados en lugar de romperse.
   ========================================================= */
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { fetchConReintentos } from "./reintentos";

// Validamos la respuesta: nunca confiamos a ciegas en datos externos
const FeriadosSchema = z.array(
  z.object({
    fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    nombre: z.string(),
    tipo: z.string(),
  }),
);

export type Feriado = z.infer<typeof FeriadosSchema>[number];

async function feriadosDelAnio(anio: number): Promise<Feriado[]> {
  "use cache";
  cacheLife("days");
  cacheTag(`feriados-${anio}`);
  const res = await fetchConReintentos(`https://api.argentinadatos.com/v1/feriados/${anio}`, {
    headers: { accept: "application/json" },
  });
  return FeriadosSchema.parse(await res.json());
}

/** Feriados de uno o más años. Nunca tira error: si la API no responde, devuelve []. */
export async function obtenerFeriados(anios: number[]): Promise<Feriado[]> {
  const resultados = await Promise.allSettled(anios.map(feriadosDelAnio));
  return resultados.flatMap((r) => {
    if (r.status === "fulfilled") return r.value;
    console.error("[feriados] No se pudieron obtener los feriados:", r.reason);
    return [];
  });
}

export async function feriadoDe(fecha: string): Promise<Feriado | undefined> {
  const feriados = await obtenerFeriados([Number(fecha.slice(0, 4))]);
  return feriados.find((f) => f.fecha === fecha);
}
