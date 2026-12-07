/* GET /api/disponibilidad?profesionalId=…&fecha=AAAA-MM-DD
   → horarios del día, marcando cuáles están libres y si es feriado */
import { z } from "zod";
import { errorJson, errorValidacion } from "@/lib/api";
import { disponibilidad } from "@/lib/turnos";
import { FechaSchema } from "@/lib/validaciones";

const QuerySchema = z.object({ profesionalId: z.uuid("profesionalId inválido"), fecha: FechaSchema });

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = QuerySchema.safeParse(params);
  if (!query.success) return errorValidacion(query.error);

  const resultado = await disponibilidad(query.data.profesionalId, query.data.fecha, new Date());
  if (!resultado.ok) return errorJson(resultado.status, resultado.error);
  return Response.json(resultado.datos, { headers: { "cache-control": "no-store" } });
}
