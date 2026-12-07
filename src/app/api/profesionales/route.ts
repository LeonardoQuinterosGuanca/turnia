/* GET /api/profesionales → lista de profesionales activos */
import { connection } from "next/server";
import { listarProfesionales } from "@/lib/turnos";

export async function GET() {
  await connection(); // datos de la base: se calculan en cada pedido
  const lista = await listarProfesionales();
  return Response.json(
    lista.map(({ id, nombre, especialidad, dias, horaInicio, horaFin, duracionMin, precioSena }) => ({
      id,
      nombre,
      especialidad,
      dias,
      horaInicio,
      horaFin,
      duracionMin,
      precioSena,
    })),
  );
}
