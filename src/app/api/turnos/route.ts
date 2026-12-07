/* /api/turnos
   GET  ?fecha=AAAA-MM-DD → agenda del día (requiere sesión: 401 si no hay)
   POST { profesionalId, inicio, nombre, email, … } → crea un turno (201) */
import { usuarioActual } from "@/auth";
import { errorJson, errorValidacion } from "@/lib/api";
import { hoyAR } from "@/lib/fechas";
import { agendaDelDia, crearTurno } from "@/lib/turnos";
import { FechaSchema, NuevoTurnoSchema } from "@/lib/validaciones";

export async function GET(request: Request) {
  if (!(await usuarioActual())) return errorJson(401, "Iniciá sesión para ver la agenda");

  const fecha = FechaSchema.safeParse(new URL(request.url).searchParams.get("fecha") ?? hoyAR(new Date()));
  if (!fecha.success) return errorValidacion(fecha.error);

  const agenda = await agendaDelDia(fecha.data);
  return Response.json({ fecha: fecha.data, total: agenda.length, turnos: agenda });
}

export async function POST(request: Request) {
  const cuerpo = await request.json().catch(() => null);
  if (!cuerpo) return errorJson(400, "El cuerpo tiene que ser JSON");

  const datos = NuevoTurnoSchema.safeParse(cuerpo);
  if (!datos.success) return errorValidacion(datos.error);

  const resultado = await crearTurno(datos.data, new Date());
  if (!resultado.ok) return errorJson(resultado.status, resultado.error);
  return Response.json(resultado.datos, { status: 201, headers: { location: `/turno/${resultado.datos.id}` } });
}
