/* =========================================================
   FECHAS Y HORARIOS
   Argentina usa UTC−3 todo el año (sin horario de verano), así que
   trabajamos con un desfasaje fijo. Las fechas "de calendario" viajan
   como texto 'AAAA-MM-DD' y los instantes como Date (UTC por dentro).
   Son funciones puras: fáciles de testear (ver tests/fechas.test.ts).
   ========================================================= */

export const OFFSET = "-03:00";
export const ZONA = "America/Argentina/Buenos_Aires";
const MS_MIN = 60_000;

/** Fecha de hoy en Argentina, como 'AAAA-MM-DD' */
export function hoyAR(ahora: Date): string {
  return new Date(ahora.getTime() - 3 * 60 * MS_MIN).toISOString().slice(0, 10);
}

/** Suma (o resta) días a una fecha 'AAAA-MM-DD' */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Día de la semana: 0 = domingo … 6 = sábado */
export function diaSemana(fecha: string): number {
  return new Date(`${fecha}T12:00:00Z`).getUTCDay();
}

/** Convierte fecha + hora de Argentina en un instante (Date) */
export function aInstante(fecha: string, hhmm: string): Date {
  return new Date(`${fecha}T${hhmm}:00${OFFSET}`);
}

/** Hora de Argentina 'HH:MM' de un instante */
export function horaAR(instante: Date): string {
  return new Intl.DateTimeFormat("es-AR", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(instante);
}

/** Fecha de Argentina 'AAAA-MM-DD' de un instante */
export function fechaAR(instante: Date): string {
  return hoyAR(instante);
}

/** "martes 9 de diciembre" */
export function fechaLarga(instante: Date): string {
  return new Intl.DateTimeFormat("es-AR", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long" }).format(instante);
}

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function aHHMM(minutos: number): string {
  return `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
}

export type Agenda = { dias: number[]; horaInicio: string; horaFin: string; duracionMin: number };
export type Slot = { inicio: string; hora: string; libre: boolean };

/**
 * Genera los horarios de un día para un profesional.
 * - Si el día no es laborable o es feriado, devuelve [].
 * - Marca como ocupados los horarios que ya tienen turno.
 * - No ofrece horarios que ya pasaron.
 */
export function generarSlots(params: {
  fecha: string;
  agenda: Agenda;
  ocupados: Date[];
  ahora: Date;
  esFeriado?: boolean;
}): Slot[] {
  const { fecha, agenda, ocupados, ahora, esFeriado } = params;
  if (esFeriado || !agenda.dias.includes(diaSemana(fecha))) return [];

  const ocupadosMs = new Set(ocupados.map((d) => d.getTime()));
  const slots: Slot[] = [];
  const fin = aMinutos(agenda.horaFin);
  for (let m = aMinutos(agenda.horaInicio); m + agenda.duracionMin <= fin; m += agenda.duracionMin) {
    const hora = aHHMM(m);
    const inicio = aInstante(fecha, hora);
    if (inicio.getTime() <= ahora.getTime()) continue;
    slots.push({ inicio: inicio.toISOString(), hora, libre: !ocupadosMs.has(inicio.getTime()) });
  }
  return slots;
}

/** ¿Ese instante es un horario válido de la agenda? (lo usa el servidor al reservar) */
export function esSlotValido(instante: Date, agenda: Agenda, ahora: Date, esFeriado = false): boolean {
  const fecha = fechaAR(instante);
  return generarSlots({ fecha, agenda, ocupados: [], ahora, esFeriado }).some(
    (s) => new Date(s.inicio).getTime() === instante.getTime(),
  );
}
