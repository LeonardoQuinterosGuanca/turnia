/* =========================================================
   GUION DE RESPALDO (sin IA)
   Si Gemini no está configurado o se terminó el cupo gratis del día,
   Lía sigue atendiendo con este guion: una conversación con pasos
   fijos que entiende las frases más comunes ("el jueves a las 5",
   "con la dentista", "ana punto perez arroba gmail punto com").

   Funciona por "slot filling": de cada frase saca todos los datos que
   puede (profesional, día, hora) y pregunta solo lo que falta.
   El estado viaja en cada pedido, así el servidor no guarda nada.
   La base de datos se recibe por parámetro (Consultorio): así se
   puede testear con datos falsos.
   ========================================================= */
import { z } from "zod";
import { aInstante, diaSemana, fechaLarga, sumarDias } from "@/lib/fechas";
import type { TurnoCreado } from "./herramientas";

export const EstadoGuionSchema = z.object({
  paso: z.enum(["datos", "hora", "nombre", "email", "confirmar", "listo"]),
  profesionalId: z.string().max(64).optional(),
  fecha: z.string().max(10).optional(),
  sugerida: z.string().max(10).optional(), // día que ofreció Lía, por si el paciente dice "sí"
  hora: z.string().max(5).optional(),
  nombre: z.string().max(80).optional(),
  email: z.string().max(120).optional(),
});
export type EstadoGuion = z.infer<typeof EstadoGuionSchema>;
export const ESTADO_INICIAL: EstadoGuion = { paso: "datos" };

export type ProfesionalGuion = { id: string; nombre: string; especialidad: string; dias: number[] };
export type Consultorio = {
  hoy: string; // AAAA-MM-DD en Argentina
  profesionales: ProfesionalGuion[];
  horariosLibres(profesionalId: string, fecha: string): Promise<{ libres: string[]; nota?: string }>;
  reservar(datos: { profesional_id: string; fecha: string; hora: string; nombre: string; email: string }): Promise<
    { ok: true; turno: TurnoCreado } | { ok: false; error: string }
  >;
};
export type RespuestaGuion = { texto: string; estado: EstadoGuion; turno?: TurnoCreado };

const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DIAS_TILDE = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NUMEROS: Record<string, number> = { una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };

// Palabras que la gente usa en vez del nombre de la especialidad
const SINONIMOS: [RegExp, string][] = [
  [/dentist|muela|diente|odont|caries|ortodonc/, "odont"],
  [/pediat|nene|nena|bebe|hij[oa]|chico|nino|nina/, "pediat"],
  [/kinesi|kine\b|espalda|rodilla|contractura|lesion/, "kinesi"],
  [/clinic|medico general|medica general|chequeo|control|resfri|fiebre|gripe/, "clinic"],
  [/dermat|piel|lunar|acne/, "dermat"],
  [/cardio|corazon|presion/, "cardio"],
  [/psico|terapia|ansiedad/, "psico"],
  [/oftalm|ojo|vista/, "oftalm"],
];

/** Minúsculas, sin tildes y sin signos: "¿Mañana?" → "manana" */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[¿?¡!,;"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const esSi = (t: string) => /\b(si|dale|ok|okay|confirmo|confirmalo|correcto|perfecto|exacto|de una|reservalo|reserva|claro|bueno|joya|genial|me sirve)\b/.test(t);
export const esNo = (t: string) => /\b(no|cambiar|cambia|otro dia|otra hora|mejor otro|mejor otra)\b/.test(t);

/** Busca un profesional por apellido/nombre o por especialidad (o un sinónimo) */
export function buscarProfesional(t: string, profesionales: ProfesionalGuion[]): ProfesionalGuion | undefined {
  for (const p of profesionales) {
    const palabras = normalizar(p.nombre)
      .split(" ")
      .filter((w) => w.length >= 4);
    if (palabras.some((w) => new RegExp(`\\b${w}\\b`).test(t))) return p;
  }
  for (const p of profesionales) {
    const esp = normalizar(p.especialidad);
    if (t.includes(esp.slice(0, 6))) return p;
    for (const [regex, raiz] of SINONIMOS) if (esp.startsWith(raiz) && regex.test(t)) return p;
  }
  return undefined;
}

/** "hoy", "mañana", "el jueves", "el 15", "15 de diciembre", "15/12" → 'AAAA-MM-DD' */
export function interpretarFecha(t: string, hoy: string, { soloPalabras = false } = {}): string | undefined {
  if (/\bpasado manana\b/.test(t)) return sumarDias(hoy, 2);
  if (/\bhoy\b/.test(t)) return hoy;
  // "mañana" es el día siguiente, salvo "a la mañana" / "por la mañana"
  if (/(?<!\b(la|las|de|en) )\bmanana\b/.test(t)) return sumarDias(hoy, 1);

  const [anio, mes, dia] = hoy.split("-").map(Number);
  // Arma la fecha; si ya pasó este año, es la del año que viene ("5 de enero" dicho en diciembre)
  const armar = (d: number, m: number, a = anio): string | undefined => {
    if (m < 1 || m > 12) return undefined;
    const f = `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (new Date(`${f}T12:00:00Z`).getUTCDate() !== d) return undefined; // 31/11 no existe
    if (f >= hoy) return f;
    return a === anio ? armar(d, m, anio + 1) : undefined;
  };

  if (!soloPalabras) {
    const barra = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
    if (barra) return armar(Number(barra[1]), Number(barra[2]));
    const deMes = t.match(new RegExp(`\\b(\\d{1,2}) de (${MESES.join("|")})\\b`));
    if (deMes) return armar(Number(deMes[1]), MESES.indexOf(deMes[2]) + 1);
    // "el jueves 10" o "el 10": día del mes (este mes, o el que viene si ya pasó)
    const numero = t.match(new RegExp(`\\b(?:el|${DIAS.join("|")}) (\\d{1,2})\\b(?!:| ?h| y media)`));
    if (numero) {
      const d = Number(numero[1]);
      if (d >= 1 && d <= 31) return d >= dia ? armar(d, mes) : mes === 12 ? armar(d, 1, anio + 1) : armar(d, mes + 1);
    }
  }
  const nombreDia = t.match(new RegExp(`\\b(${DIAS.join("|")})\\b`));
  if (nombreDia) {
    // El próximo día con ese nombre (si hoy es jueves, "el jueves" es el de la semana que viene)
    const objetivo = DIAS.indexOf(nombreDia[1]);
    const diferencia = (objetivo - diaSemana(hoy) + 7) % 7 || 7;
    return sumarDias(hoy, diferencia);
  }
  return undefined;
}

export type HoraPedida = { hora?: string; pedida?: string; preferencia?: "manana" | "tarde" };

/** Interpreta la hora entre los horarios libres. Con estricto, solo acepta "a las X" o "X:XX"
 *  (para no confundir "el 10" de una fecha con las 10). */
export function interpretarHora(t: string, libres: string[], { estricto = false } = {}): HoraPedida {
  const preferencia = /\b(a|por) la manana\b|temprano/.test(t) ? "manana" : /\b(a|por) la tarde\b|tardecita/.test(t) ? "tarde" : undefined;
  if (/\b(cualquier|el primero|la primera|lo antes posible|el que sea|el mas temprano|lo mas temprano)/.test(t)) {
    const opciones = filtrarPorPreferencia(libres, preferencia);
    return { hora: opciones[0], preferencia };
  }

  const conPalabras = t.replace(new RegExp(`\\b(las?) (${Object.keys(NUMEROS).join("|")})\\b`, "g"), (_, art, n) => `${art} ${NUMEROS[n]}`);
  const patron = estricto
    ? /\ba (?:las?|eso de las) (\d{1,2})(?:[:.](\d{2}))?|\b(\d{1,2})[:.](\d{2})\b/
    : /\b(\d{1,2})(?:[:.](\d{2}))?\b/;
  const m = conPalabras.match(patron);
  if (!m) return { preferencia };
  let h = Number(m[1] ?? m[3]);
  let min = Number(m[2] ?? m[4] ?? 0);
  if (/y media/.test(conPalabras)) min = 30;
  else if (/y cuarto/.test(conPalabras)) min = 15;
  if (h > 23 || min > 59) return { preferencia };
  const tarde = /de la tarde|de la noche|\bpm\b/.test(t) || preferencia === "tarde";
  const formato = (hh: number) => `${String(hh).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  // "a las 5" casi siempre es de la tarde: probamos primero la opción que existe
  const candidatas = h <= 12 ? (tarde || h < 8 ? [h + 12, h] : [h, h + 12]) : [h];
  for (const c of candidatas) if (c <= 23 && libres.includes(formato(c))) return { hora: formato(c), preferencia };
  h = candidatas[0] > 23 ? h : candidatas[0];
  return { pedida: formato(h), preferencia };
}

function filtrarPorPreferencia(libres: string[], preferencia?: "manana" | "tarde") {
  if (!preferencia) return libres;
  const filtrados = libres.filter((h) => (preferencia === "manana" ? h < "13:00" : h >= "13:00"));
  return filtrados.length ? filtrados : libres;
}

/** "ana punto perez arroba gmail punto com" → "ana.perez@gmail.com" */
export function interpretarEmail(texto: string): string | undefined {
  const t = normalizar(texto)
    .replace(/\b(mi|el|es|email|e-mail|mail|correo|electronico|seria|tengo|este)\b/g, " ")
    .replace(/\bguion bajo\b/g, "_")
    .replace(/\bguion( medio)?\b/g, "-")
    .replace(/\barroba\b/g, "@")
    .replace(/\bpunto\b/g, ".")
    .replace(/\s+/g, "");
  return t.match(/[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/)?.[0];
}

/** "me llamo ana pérez" → "Ana Pérez". Pide al menos nombre y apellido. */
export function interpretarNombre(texto: string): string | undefined {
  const limpio = texto
    .replace(/[¿?¡!.,;:"]/g, " ")
    .replace(/^\s*(hola\s+)?(me llamo|mi nombre es|soy|es)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const palabras = limpio.split(" ").filter(Boolean);
  if (palabras.length < 2 || palabras.length > 5 || /\d/.test(limpio)) return undefined;
  return palabras.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(" ");
}

// --- Frases ---
const diaLargo = (fecha: string) => fechaLarga(aInstante(fecha, "12:00")).replace(",", "");
/** "09:30" → "9 y media", "17:00" → "17": así lo dice la voz */
export function horaHablada(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return m === 0 ? `${h}` : m === 30 ? `${h} y media` : m === 15 ? `${h} y cuarto` : `${h}:${String(m).padStart(2, "0")}`;
}
const enumerar = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`);
const emailHablado = (email: string) => email.replace(/@/g, " arroba ").replace(/\./g, " punto ");
const primerNombre = (nombre?: string) => nombre?.split(" ")[0] ?? "";

function preguntarProfesional(c: Consultorio): string {
  const especialidades = [...new Set(c.profesionales.map((p) => p.especialidad.toLowerCase()))];
  return `Tenemos turnos de ${enumerar(especialidades)}. ¿Con cuál querés sacar turno?`;
}

/** Busca el próximo día con horarios libres (hasta dos semanas) */
async function proximoDiaLibre(c: Consultorio, pro: ProfesionalGuion, desde: string): Promise<string | undefined> {
  for (let i = 1; i <= 14; i++) {
    const f = sumarDias(desde, i);
    if (!pro.dias.includes(diaSemana(f))) continue;
    if ((await c.horariosLibres(pro.id, f)).libres.length > 0) return f;
  }
  return undefined;
}

/** Con los datos que ya hay, decide qué preguntar (o qué ofrecer) */
async function siguientePaso(e: EstadoGuion, t: string, c: Consultorio): Promise<RespuestaGuion> {
  const pro = c.profesionales.find((p) => p.id === e.profesionalId);
  if (!pro) return { texto: preguntarProfesional(c), estado: { ...e, paso: "datos" } };

  if (!e.fecha) {
    const dias = enumerar(pro.dias.map((d) => DIAS_TILDE[d]));
    return { texto: `${pro.nombre} atiende los ${dias}. ¿Qué día te queda bien?`, estado: { ...e, paso: "datos" } };
  }

  if (!e.hora) {
    const { libres, nota } = await c.horariosLibres(pro.id, e.fecha);
    if (libres.length === 0) {
      const motivo = nota?.startsWith("Es feriado") ? `El ${diaLargo(e.fecha)} es feriado.` : `El ${diaLargo(e.fecha)} no hay turnos con ${pro.nombre}.`;
      const alternativa = await proximoDiaLibre(c, pro, e.fecha);
      return alternativa
        ? { texto: `${motivo} El próximo día con lugar es el ${diaLargo(alternativa)}. ¿Te sirve?`, estado: { ...e, fecha: undefined, sugerida: alternativa, paso: "datos" } }
        : { texto: `${motivo} ¿Qué otro día te queda bien?`, estado: { ...e, fecha: undefined, paso: "datos" } };
    }
    const pedido = interpretarHora(t, libres, { estricto: e.paso !== "hora" });
    if (pedido.hora) return siguientePaso({ ...e, hora: pedido.hora }, "", c);
    // Ya le habíamos ofrecido horarios y no dijo ninguno: en vez de repetir, le damos un ejemplo
    if (e.paso === "hora" && !pedido.pedida && !pedido.preferencia) {
      return { texto: `Para seguir necesito que elijas un horario, por ejemplo: a las ${horaHablada(libres[0])}.`, estado: e };
    }
    const opciones = filtrarPorPreferencia(libres, pedido.preferencia).slice(0, 3).map(horaHablada);
    const aviso = pedido.pedida ? `A las ${horaHablada(pedido.pedida)} no tengo lugar. ` : "";
    const mas = libres.length > opciones.length ? ", entre otros" : "";
    return {
      texto: `${aviso}El ${diaLargo(e.fecha)} tengo a las ${enumerar(opciones)}${mas}. ¿Cuál preferís?`,
      estado: { ...e, paso: "hora" },
    };
  }

  if (!e.nombre) return { texto: "Perfecto. ¿Me decís tu nombre y apellido?", estado: { ...e, paso: "nombre" } };
  if (!e.email) return { texto: `Gracias, ${primerNombre(e.nombre)}. ¿Cuál es tu email?`, estado: { ...e, paso: "email" } };

  return {
    texto: `Te confirmo: turno con ${pro.nombre} el ${diaLargo(e.fecha)} a las ${horaHablada(e.hora)}, a nombre de ${e.nombre}, con el email ${emailHablado(e.email)}. ¿Lo reservo?`,
    estado: { ...e, paso: "confirmar" },
  };
}

/** Un turno de la conversación: recibe el estado y lo que dijo el paciente, devuelve qué contestar */
export async function responderGuion(previo: EstadoGuion, texto: string, c: Consultorio): Promise<RespuestaGuion> {
  const t = normalizar(texto);
  // Después de reservar, otro pedido arranca un turno nuevo (recordando nombre y email)
  let e: EstadoGuion = previo.paso === "listo" ? { paso: "datos", nombre: previo.nombre, email: previo.email } : { ...previo };

  if (/\b(empezar|arrancar) de (nuevo|cero)\b|\breinici/.test(t)) {
    return { texto: `Dale, empezamos de nuevo. ${preguntarProfesional(c)}`, estado: ESTADO_INICIAL };
  }
  if (/urgencia|emergencia|me descompuse|dolor de pecho|no puedo respirar/.test(t)) {
    return { texto: "Si es una urgencia, llamá al 107 o andá a la guardia más cercana. Si querés, sigo con tu turno.", estado: e };
  }
  if (/\b(que|quien) sos\b|\bsos (una )?(ia|robot|persona)\b/.test(t)) {
    return { texto: "Soy Lía, una asistente virtual de demostración del proyecto Turnia. Te ayudo a sacar un turno.", estado: e };
  }

  switch (e.paso) {
    case "confirmar": {
      if (esNo(t)) return { texto: "Dale, cambiemos. ¿Qué día te queda mejor?", estado: { ...e, fecha: undefined, hora: undefined, paso: "datos" } };
      if (!esSi(t)) return { texto: "¿Confirmo el turno? Decime sí o no.", estado: e };
      const r = await c.reservar({ profesional_id: e.profesionalId!, fecha: e.fecha!, hora: e.hora!, nombre: e.nombre!, email: e.email! });
      if (r.ok) {
        return {
          texto: `¡Listo, ${primerNombre(e.nombre)}! Tu turno quedó reservado. En la pantalla tenés el comprobante para pagar la seña y confirmarlo.`,
          estado: { ...e, paso: "listo" },
          turno: r.turno,
        };
      }
      const siguiente = await siguientePaso({ ...e, hora: undefined, paso: "hora" }, "", c);
      return { ...siguiente, texto: `No pude reservarlo: ${r.error.toLowerCase()}. ${siguiente.texto}` };
    }
    case "nombre": {
      const nombre = interpretarNombre(texto);
      if (!nombre) return { texto: "Decime tu nombre y apellido, por favor.", estado: e };
      return siguientePaso({ ...e, nombre }, "", c);
    }
    case "email": {
      const email = interpretarEmail(texto);
      if (!email) return { texto: "No entendí bien el email. Decímelo de nuevo, por ejemplo: ana punto perez arroba gmail punto com.", estado: e };
      return siguientePaso({ ...e, email }, "", c);
    }
    default: {
      // Saca todos los datos que pueda de la frase
      const pro = buscarProfesional(t, c.profesionales);
      if (pro && pro.id !== e.profesionalId) e = { ...e, profesionalId: pro.id, hora: undefined };
      const fecha = interpretarFecha(t, c.hoy, { soloPalabras: e.paso === "hora" }) ?? (e.sugerida && esSi(t) ? e.sugerida : undefined);
      if (fecha && fecha !== e.fecha) e = { ...e, fecha, hora: undefined };
      e = { ...e, sugerida: undefined };
      return siguientePaso(e, t, c);
    }
  }
}
