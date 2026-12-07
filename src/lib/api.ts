/* Respuestas JSON uniformes para la API REST */
import type { z } from "zod";
import { erroresPorCampo } from "./validaciones";

export function errorJson(status: number, error: string, detalles?: Record<string, string>) {
  return Response.json({ error, ...(detalles && { detalles }) }, { status });
}

export function errorValidacion(error: z.ZodError) {
  return errorJson(400, "Datos inválidos", erroresPorCampo(error));
}
