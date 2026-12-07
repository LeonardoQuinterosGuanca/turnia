/* =========================================================
   LÓGICA DE TURNOS (capa de datos)
   Todo lo que toca la base pasa por acá. Las server actions y las
   API routes llaman a estas funciones: así la regla de negocio
   (por ejemplo, "no se puede reservar un feriado") vive en un solo lugar.
   ========================================================= */
import "server-only";
import { and, asc, count, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { pacientes, profesionales, turnos, webhookEventos, type EstadoTurno } from "@/db/schema";
import { aInstante, esSlotValido, fechaAR, generarSlots, sumarDias, type Slot } from "./fechas";
import { feriadoDe } from "./feriados";
import type { EventoPago, NuevoTurno } from "./validaciones";

export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string; status: number };

/** Rango [00:00, 24:00) de un día de Argentina */
function rangoDelDia(fecha: string) {
  return { desde: aInstante(fecha, "00:00"), hasta: aInstante(sumarDias(fecha, 1), "00:00") };
}

/** Postgres avisa con el código 23505 cuando se rompe un índice único */
function esViolacionUnica(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

/* ---------- Profesionales ---------- */

export function listarProfesionales() {
  return db.select().from(profesionales).where(eq(profesionales.activo, true)).orderBy(asc(profesionales.especialidad));
}

export async function obtenerProfesional(id: string) {
  const [pro] = await db.select().from(profesionales).where(eq(profesionales.id, id));
  return pro;
}

/* ---------- Disponibilidad ---------- */

export async function disponibilidad(
  profesionalId: string,
  fecha: string,
  ahora: Date,
): Promise<Resultado<{ fecha: string; feriado: string | null; slots: Slot[] }>> {
  const pro = await obtenerProfesional(profesionalId);
  if (!pro || !pro.activo) return { ok: false, error: "Profesional no encontrado", status: 404 };

  const { desde, hasta } = rangoDelDia(fecha);
  // Las dos consultas son independientes: las corremos en paralelo
  const [ocupados, feriado] = await Promise.all([
    db
      .select({ inicio: turnos.inicio })
      .from(turnos)
      .where(
        and(
          eq(turnos.profesionalId, profesionalId),
          gte(turnos.inicio, desde),
          lt(turnos.inicio, hasta),
          ne(turnos.estado, "cancelado"),
        ),
      ),
    feriadoDe(fecha),
  ]);

  const slots = generarSlots({
    fecha,
    agenda: pro,
    ocupados: ocupados.map((o) => o.inicio),
    ahora,
    esFeriado: Boolean(feriado),
  });
  return { ok: true, datos: { fecha, feriado: feriado?.nombre ?? null, slots } };
}

/* ---------- Reservar ---------- */

export async function crearTurno(input: NuevoTurno, ahora: Date): Promise<Resultado<{ id: string }>> {
  const pro = await obtenerProfesional(input.profesionalId);
  if (!pro || !pro.activo) return { ok: false, error: "El profesional no está disponible", status: 404 };

  const inicio = new Date(input.inicio);
  const feriado = await feriadoDe(fechaAR(inicio));
  // Nunca confiamos en el cliente: volvemos a validar el horario en el servidor
  if (!esSlotValido(inicio, pro, ahora, Boolean(feriado))) {
    return { ok: false, error: feriado ? `Ese día es feriado (${feriado.nombre})` : "Ese horario no es válido", status: 422 };
  }

  try {
    // Transacción: o se guardan el paciente y el turno, o no se guarda nada
    const id = await db.transaction(async (tx) => {
      // "Upsert": si el email ya existe, actualiza los datos en lugar de duplicar
      const [paciente] = await tx
        .insert(pacientes)
        .values({ nombre: input.nombre, email: input.email, telefono: input.telefono })
        .onConflictDoUpdate({
          target: pacientes.email,
          set: { nombre: input.nombre, telefono: sql`coalesce(excluded.telefono, ${pacientes.telefono})` },
        })
        .returning({ id: pacientes.id });

      const [turno] = await tx
        .insert(turnos)
        .values({
          profesionalId: pro.id,
          pacienteId: paciente.id,
          inicio,
          fin: new Date(inicio.getTime() + pro.duracionMin * 60_000),
          motivo: input.motivo,
        })
        .returning({ id: turnos.id });
      return turno.id;
    });
    return { ok: true, datos: { id } };
  } catch (error) {
    // El índice único parcial frena las reservas simultáneas del mismo horario
    if (esViolacionUnica(error)) return { ok: false, error: "Ese horario se acaba de ocupar. Elegí otro.", status: 409 };
    throw error;
  }
}

/* ---------- Consultas del panel ---------- */

/** Detalle de un turno con su profesional y su paciente (JOIN de 3 tablas) */
export async function obtenerTurno(id: string) {
  const [fila] = await db
    .select({
      id: turnos.id,
      inicio: turnos.inicio,
      fin: turnos.fin,
      estado: turnos.estado,
      pagado: turnos.pagado,
      motivo: turnos.motivo,
      paciente: pacientes.nombre,
      email: pacientes.email,
      profesional: profesionales.nombre,
      especialidad: profesionales.especialidad,
      precioSena: profesionales.precioSena,
    })
    .from(turnos)
    .innerJoin(pacientes, eq(turnos.pacienteId, pacientes.id))
    .innerJoin(profesionales, eq(turnos.profesionalId, profesionales.id))
    .where(eq(turnos.id, id));
  return fila;
}

/** Agenda de un día: todos los turnos con los datos del paciente y del profesional */
export function agendaDelDia(fecha: string) {
  const { desde, hasta } = rangoDelDia(fecha);
  return db
    .select({
      id: turnos.id,
      inicio: turnos.inicio,
      estado: turnos.estado,
      pagado: turnos.pagado,
      motivo: turnos.motivo,
      paciente: pacientes.nombre,
      email: pacientes.email,
      telefono: pacientes.telefono,
      profesional: profesionales.nombre,
      especialidad: profesionales.especialidad,
    })
    .from(turnos)
    .innerJoin(pacientes, eq(turnos.pacienteId, pacientes.id))
    .innerJoin(profesionales, eq(turnos.profesionalId, profesionales.id))
    .where(and(gte(turnos.inicio, desde), lt(turnos.inicio, hasta)))
    .orderBy(asc(turnos.inicio), asc(profesionales.nombre));
}

/** Resumen del día: cantidad de turnos por estado (GROUP BY) */
export async function resumenDelDia(fecha: string) {
  const { desde, hasta } = rangoDelDia(fecha);
  const filas = await db
    .select({ estado: turnos.estado, total: count() })
    .from(turnos)
    .where(and(gte(turnos.inicio, desde), lt(turnos.inicio, hasta)))
    .groupBy(turnos.estado);
  const resumen: Record<EstadoTurno, number> = { pendiente: 0, confirmado: 0, atendido: 0, cancelado: 0 };
  for (const f of filas) resumen[f.estado] = Number(f.total);
  return resumen;
}

export async function cambiarEstadoTurno(id: string, estado: EstadoTurno) {
  try {
    const filas = await db.update(turnos).set({ estado }).where(eq(turnos.id, id)).returning({ id: turnos.id });
    return filas.length > 0 ? ({ ok: true } as const) : ({ ok: false, error: "Turno no encontrado" } as const);
  } catch (error) {
    // Reactivar un turno cancelado cuyo horario ya volvió a ocuparse
    if (esViolacionUnica(error)) return { ok: false, error: "Ese horario ya tiene otro turno activo" } as const;
    throw error;
  }
}

export function ultimosEventos(limite = 6) {
  return db.select().from(webhookEventos).orderBy(desc(webhookEventos.recibidoEn)).limit(limite);
}

/* ---------- Webhook de pagos ---------- */

/** Procesa un evento de pago una sola vez (idempotencia) */
export async function procesarEventoPago(evento: EventoPago): Promise<{ duplicado: boolean; aplicado: boolean }> {
  return db.transaction(async (tx) => {
    // Si el id del evento ya existe, onConflictDoNothing no inserta nada → es un reintento
    const insertados = await tx
      .insert(webhookEventos)
      .values({ id: evento.id, tipo: evento.tipo, turnoId: evento.datos.turnoId, payload: evento })
      .onConflictDoNothing()
      .returning({ id: webhookEventos.id });
    if (insertados.length === 0) return { duplicado: true, aplicado: false };

    if (evento.tipo !== "pago.aprobado") return { duplicado: false, aplicado: false };
    const actualizados = await tx
      .update(turnos)
      .set({ pagado: true, estado: "confirmado" })
      .where(and(eq(turnos.id, evento.datos.turnoId), ne(turnos.estado, "cancelado")))
      .returning({ id: turnos.id });
    return { duplicado: false, aplicado: actualizados.length > 0 };
  });
}
