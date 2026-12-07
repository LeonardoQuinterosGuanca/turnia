/* =========================================================
   VALIDACIONES CON ZOD
   El mismo esquema valida los datos que llegan por la API REST,
   por los formularios (server actions) y por los webhooks.
   ========================================================= */
import { z } from "zod";

export const FechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (AAAA-MM-DD)");

export const NuevoTurnoSchema = z.object({
  profesionalId: z.uuid("Elegí un profesional"),
  inicio: z.iso.datetime({ message: "Elegí un horario" }),
  nombre: z.string("Ingresá tu nombre completo").trim().min(2, "Ingresá tu nombre completo").max(80),
  email: z.string("Ingresá un email válido").trim().toLowerCase().pipe(z.email("Ingresá un email válido")),
  telefono: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((v) => v || undefined),
  motivo: z
    .string()
    .trim()
    .max(300, "Máximo 300 caracteres")
    .optional()
    .transform((v) => v || undefined),
});
export type NuevoTurno = z.infer<typeof NuevoTurnoSchema>;

export const CambioEstadoSchema = z.object({
  turnoId: z.uuid(),
  estado: z.enum(["pendiente", "confirmado", "atendido", "cancelado"]),
});

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida (HH:MM)");

export const NuevoProfesionalSchema = z
  .object({
    nombre: z.string().trim().min(3, "Ingresá el nombre").max(80),
    especialidad: z.string().trim().min(3, "Ingresá la especialidad").max(60),
    horaInicio: hora,
    horaFin: hora,
    duracionMin: z.coerce.number().int().min(10).max(120),
    precioSena: z.coerce.number().int().min(0).max(1_000_000),
    dias: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Elegí al menos un día"),
  })
  .refine((p) => p.horaInicio < p.horaFin, { message: "La hora de fin debe ser posterior al inicio", path: ["horaFin"] });

// Evento que manda la "pasarela de pagos" al webhook
export const EventoPagoSchema = z.object({
  id: z.string().min(1),
  tipo: z.enum(["pago.aprobado", "pago.rechazado"]),
  creado: z.number(),
  datos: z.object({ turnoId: z.uuid(), monto: z.number().int().nonnegative() }),
});
export type EventoPago = z.infer<typeof EventoPagoSchema>;

/** Convierte los errores de Zod en { campo: "mensaje" } para mostrarlos en el formulario */
export function erroresPorCampo(error: z.ZodError): Record<string, string> {
  const errores: Record<string, string> = {};
  for (const issue of error.issues) {
    const campo = String(issue.path[0] ?? "general");
    errores[campo] ??= issue.message;
  }
  return errores;
}
