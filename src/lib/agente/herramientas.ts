/* =========================================================
   HERRAMIENTAS DEL AGENTE DE VOZ (tool use)
   El modelo (Gemini) no toca la base de datos: decide QUÉ herramienta usar y con
   qué datos, y este archivo la ejecuta con la misma lógica que usa
   la web (lib/turnos.ts). Todo lo que manda el modelo se valida con
   Zod antes de ejecutarse: es entrada no confiable, igual que un form.
   ========================================================= */
import "server-only";
import type { FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { aInstante, fechaLarga, hoyAR } from "@/lib/fechas";
import type { Consultorio } from "./guion";
import { crearTurno, disponibilidad, listarProfesionales, obtenerProfesional } from "@/lib/turnos";
import { FechaSchema, NuevoTurnoSchema, erroresPorCampo } from "@/lib/validaciones";

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const HORA = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida (HH:MM)");

/** Definiciones que ve el modelo: nombre, para qué sirve y qué datos lleva */
export const HERRAMIENTAS: FunctionDeclaration[] = [
  {
    name: "listar_profesionales",
    description:
      "Lista los profesionales del consultorio con su id, especialidad, días y horario de atención, duración del turno y seña. Usala antes de consultar horarios si no sabés el id del profesional.",
    parametersJsonSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "consultar_disponibilidad",
    description:
      "Devuelve los horarios libres de un profesional en una fecha. Si la fecha es feriado o el profesional no atiende ese día, la lista viene vacía con el motivo. Nunca ofrezcas un horario que no haya salido de esta herramienta.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        profesional_id: { type: "string", description: "id (uuid) que devolvió listar_profesionales" },
        fecha: { type: "string", description: "Fecha en formato AAAA-MM-DD" },
      },
      required: ["profesional_id", "fecha"],
      additionalProperties: false,
    },
  },
  {
    name: "reservar_turno",
    description:
      "Reserva el turno. Usala SOLO después de que el paciente confirmó en voz alta el profesional, el día, la hora, su nombre y su email. Devuelve el id del turno o un error para explicarle al paciente.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        profesional_id: { type: "string", description: "id (uuid) del profesional" },
        fecha: { type: "string", description: "AAAA-MM-DD" },
        hora: { type: "string", description: "HH:MM, uno de los horarios libres" },
        nombre: { type: "string", description: "Nombre y apellido del paciente" },
        email: { type: "string", description: "Email del paciente, ya normalizado (ej: ana.perez@gmail.com)" },
        motivo: { type: "string", description: "Motivo de la consulta, si lo dijo" },
      },
      required: ["profesional_id", "fecha", "hora", "nombre", "email"],
      additionalProperties: false,
    },
  },
];

const DisponibilidadInput = z.object({ profesional_id: z.uuid("profesional_id inválido"), fecha: FechaSchema });
const ReservaInput = z.object({
  profesional_id: z.uuid("profesional_id inválido"),
  fecha: FechaSchema,
  hora: HORA,
  nombre: z.string(),
  email: z.string(),
  motivo: z.string().optional(),
});

/** Evento que además de responderle al modelo, se le avisa a la interfaz */
export type TurnoCreado = { id: string; profesional: string; especialidad: string; dia: string; hora: string };

export type ResultadoHerramienta = { contenido: string; esError: boolean; turno?: TurnoCreado };

const error = (mensaje: string): ResultadoHerramienta => ({ contenido: mensaje, esError: true });
const ok = (datos: unknown): ResultadoHerramienta => ({ contenido: JSON.stringify(datos), esError: false });

export async function ejecutarHerramienta(nombre: string, input: unknown, ahora: Date): Promise<ResultadoHerramienta> {
  switch (nombre) {
    case "listar_profesionales": {
      const lista = await listarProfesionales();
      return ok(
        lista.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          especialidad: p.especialidad,
          atiende: p.dias.map((d) => DIAS[d]).join(", "),
          horario: `${p.horaInicio} a ${p.horaFin}`,
          duracion_min: p.duracionMin,
          sena: pesos.format(p.precioSena),
        })),
      );
    }

    case "consultar_disponibilidad": {
      const datos = DisponibilidadInput.safeParse(input);
      if (!datos.success) return error(`Datos inválidos: ${JSON.stringify(erroresPorCampo(datos.error))}`);
      const r = await disponibilidad(datos.data.profesional_id, datos.data.fecha, ahora);
      if (!r.ok) return error(r.error);
      const libres = r.datos.slots.filter((s) => s.libre).map((s) => s.hora);
      const dia = fechaLarga(aInstante(datos.data.fecha, "12:00"));
      let nota: string | undefined;
      if (r.datos.feriado) nota = `Es feriado: ${r.datos.feriado}`;
      else if (r.datos.slots.length === 0) nota = "El profesional no atiende ese día o ya pasó el horario";
      else if (libres.length === 0) nota = "No quedan horarios libres ese día";
      return ok({ fecha: datos.data.fecha, dia, libres, nota });
    }

    case "reservar_turno": {
      const datos = ReservaInput.safeParse(input);
      if (!datos.success) return error(`Datos inválidos: ${JSON.stringify(erroresPorCampo(datos.error))}`);
      const { profesional_id, fecha, hora, nombre, email, motivo } = datos.data;
      // Mismo esquema que la web y la API REST: nombre y email se validan igual
      const turno = NuevoTurnoSchema.safeParse({
        profesionalId: profesional_id,
        inicio: aInstante(fecha, hora).toISOString(),
        nombre,
        email,
        motivo: motivo ? `${motivo} (reservado por voz)` : "Reservado por voz",
      });
      if (!turno.success) return error(`Datos inválidos: ${JSON.stringify(erroresPorCampo(turno.error))}`);
      const r = await crearTurno(turno.data, ahora);
      if (!r.ok) return error(r.error);
      const pro = await obtenerProfesional(profesional_id);
      const creado: TurnoCreado = {
        id: r.datos.id,
        profesional: pro?.nombre ?? "",
        especialidad: pro?.especialidad ?? "",
        dia: fechaLarga(aInstante(fecha, hora)),
        hora,
      };
      return { contenido: JSON.stringify({ reservado: true, turno_id: r.datos.id, estado: "pendiente de pago de seña" }), esError: false, turno: creado };
    }

    default:
      return error(`Herramienta desconocida: ${nombre}`);
  }
}

/** El consultorio real para el guion de respaldo: mismas consultas y validaciones que las herramientas */
export async function crearConsultorio(ahora: Date): Promise<Consultorio> {
  const profesionales = await listarProfesionales();
  return {
    hoy: hoyAR(ahora),
    profesionales: profesionales.map((p) => ({ id: p.id, nombre: p.nombre, especialidad: p.especialidad, dias: p.dias })),
    async horariosLibres(profesionalId, fecha) {
      const r = await ejecutarHerramienta("consultar_disponibilidad", { profesional_id: profesionalId, fecha }, ahora);
      if (r.esError) return { libres: [], nota: r.contenido };
      const datos = JSON.parse(r.contenido) as { libres: string[]; nota?: string };
      return { libres: datos.libres, nota: datos.nota };
    },
    async reservar(datos) {
      const r = await ejecutarHerramienta("reservar_turno", datos, ahora);
      if (r.turno) return { ok: true, turno: r.turno };
      return { ok: false, error: r.contenido.startsWith("Datos inválidos") ? "alguno de los datos no es válido" : r.contenido };
    },
  };
}
