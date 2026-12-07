/* =========================================================
   POST /api/voz  →  un turno de la conversación con Lía
   Recibe { historial, texto, guion? } y responde en streaming (NDJSON).

   El "loop del agente" (Gemini, plan gratis):
   1. Se le manda a Gemini la conversación + las herramientas.
   2. Si responde texto, se reenvía al navegador a medida que llega.
   3. Si pide una herramienta (functionCall), el servidor la ejecuta, le
      devuelve el resultado (functionResponse) y vuelve al paso 1.
   4. Termina cuando responde sin pedir herramientas.

   Respaldo: si Gemini no está configurado, se terminó el cupo gratis
   o falla, la conversación sigue con el guion sin IA (lib/agente/guion.ts).
   ========================================================= */
import { ApiError, FinishReason, GoogleGenAI, type Content, type GenerateContentConfig, type Part } from "@google/genai";
import { z } from "zod";
import { errorJson } from "@/lib/api";
import type { EventoVoz, TurnoCreado } from "@/lib/agente/eventos";
import { ESTADO_INICIAL, EstadoGuionSchema, responderGuion, type EstadoGuion } from "@/lib/agente/guion";
import { crearConsultorio, ejecutarHerramienta, HERRAMIENTAS } from "@/lib/agente/herramientas";
import { ipDe, Limitador } from "@/lib/agente/limites";
import { contextoDelDia, INSTRUCCIONES } from "@/lib/agente/prompt";
import { obtenerFeriados } from "@/lib/feriados";

// Flash-Lite del plan gratis. El 3.1 empieza a responder en ~0,5 s (medido); el 3.5 tardaba
// hasta 5 s. Si uno está saturado (503) o sin cupo (429), se prueba el otro: cada modelo
// tiene su propio cupo gratis.
const MODELOS = [process.env.GEMINI_MODEL || "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"];
const MAX_VUELTAS = 6; // tope de idas y vueltas con herramientas por mensaje

// Por visitante: 20 mensajes cada 10 minutos. En total: 400 por día.
const porVisitante = new Limitador({ maximo: 20, ventanaMs: 10 * 60_000 });
const global = new Limitador({ maximo: 400, ventanaMs: 24 * 60 * 60_000 });

// El historial viaja por el navegador: lo validamos como cualquier entrada externa
const Parte = z.looseObject({
  text: z.string().max(4000).optional(),
  thought: z.boolean().optional(),
  thoughtSignature: z.string().max(50_000).optional(), // hay que devolverla tal cual llegó
  functionCall: z.looseObject({ name: z.string().max(64) }).optional(),
  functionResponse: z.looseObject({ name: z.string().max(64) }).optional(),
});
const PedidoSchema = z.object({
  historial: z.array(z.object({ role: z.enum(["user", "model"]), parts: z.array(Parte).min(1).max(20) })).max(60),
  texto: z.string().trim().min(1, "Mensaje vacío").max(500, "Mensaje demasiado largo"),
  guion: EstadoGuionSchema.nullish(), // si viene, la conversación ya está en modo guion
});

let cliente: GoogleGenAI | null = null;
// Sin reintentos automáticos: el SDK reintenta hasta 5 veces con esperas de hasta 60 s,
// y en una charla por voz es mejor pasar enseguida al otro modelo (o al guion).
const obtenerCliente = (apiKey: string) =>
  (cliente ??= new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 }, timeout: 10_000 } })); // 10 s es el mínimo que acepta la API

export async function POST(request: Request) {
  const crudo = await request.text();
  if (crudo.length > 150_000) return errorJson(413, "La conversación es demasiado larga. Empezá una nueva.");
  let json: unknown;
  try {
    json = JSON.parse(crudo);
  } catch {
    return errorJson(400, "El cuerpo tiene que ser JSON");
  }
  const pedido = PedidoSchema.safeParse(json);
  if (!pedido.success) return errorJson(400, pedido.error.issues[0]?.message ?? "Pedido inválido");
  const { texto, guion } = pedido.data;
  const historial = pedido.data.historial as Content[];
  if (historial.length > 0 && historial.at(-1)?.role !== "model") return errorJson(400, "Historial inválido");

  const ip = ipDe(request);
  if (!porVisitante.permitir(ip)) {
    const espera = porVisitante.esperaSeg(ip);
    return errorJson(429, `Llegaste al límite de la demo. Probá de nuevo en ${Math.ceil(espera / 60)} minutos.`);
  }
  if (!global.permitir("total")) return errorJson(429, "La demo llegó a su límite diario. Volvé mañana.");

  const ahora = new Date();
  const apiKey = process.env.GEMINI_API_KEY;
  const codificador = new TextEncoder();

  const salida = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enviar = (e: EventoVoz) => controller.enqueue(codificador.encode(JSON.stringify(e) + "\n"));

      /** Contesta con el guion sin IA y le pasa su estado al navegador */
      const conGuion = async (estado: EstadoGuion) => {
        const r = await responderGuion(estado, texto, await crearConsultorio(ahora));
        if (r.turno) enviar({ t: "turno", turno: r.turno });
        enviar({ t: "texto", d: r.texto });
        enviar({ t: "guion", estado: r.estado });
      };

      try {
        if (guion) return await conGuion(guion);
        if (!apiKey) return await conGuion(ESTADO_INICIAL);

        let turnoCreado: TurnoCreado | undefined;
        try {
          const resultado = await conversarConGemini(apiKey, historial, texto, ahora, request.signal, enviar, (t) => (turnoCreado = t));
          enviar({ t: "historial", mensajes: resultado });
        } catch (err) {
          if (request.signal.aborted) return;
          // Sin cupo (429) o cualquier falla: la conversación sigue con el guion
          console.error(`[voz] Gemini falló (${err instanceof ApiError ? err.status : "sin status"}), paso al guion:`, err instanceof Error ? err.message : err);
          if (turnoCreado) {
            enviar({ t: "texto", d: " Tu turno ya quedó reservado: en la pantalla tenés el comprobante para pagar la seña." });
            enviar({ t: "guion", estado: { paso: "listo" } });
            return;
          }
          await conGuion(ESTADO_INICIAL);
        }
      } catch (err) {
        if (request.signal.aborted) return;
        console.error("[voz] error:", err);
        enviar({ t: "error", mensaje: "Algo salió mal. Probá de nuevo." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(salida, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}

/** El loop del agente con Gemini. Devuelve la conversación completa para el próximo pedido. */
async function conversarConGemini(
  apiKey: string,
  historial: Content[],
  texto: string,
  ahora: Date,
  signal: AbortSignal,
  enviar: (e: EventoVoz) => void,
  alReservar: (t: TurnoCreado) => void,
): Promise<Content[]> {
  const feriados = await obtenerFeriados([ahora.getFullYear(), ahora.getFullYear() + 1]);
  // Los profesionales van en el contexto: ahorra una llamada (y cupo) en casi todas las charlas
  const profesionales = await ejecutarHerramienta("listar_profesionales", {}, ahora);
  const sistema = `${INSTRUCCIONES}\n\n${contextoDelDia(ahora, feriados)}\n\nProfesionales del consultorio (no hace falta llamar a listar_profesionales):\n${profesionales.contenido}`;

  const mensajes: Content[] = [...historial, { role: "user", parts: [{ text: texto }] }];
  let reintentos = 0;
  let modelo = 0;

  /** Abre el stream; ante 429/5xx cambia al modelo siguiente (y sigue con ese hasta el final) */
  const abrir = async (config: GenerateContentConfig) => {
    for (;;) {
      try {
        return await obtenerCliente(apiKey).models.generateContentStream({ model: MODELOS[modelo], contents: mensajes, config });
      } catch (err) {
        // 429 (sin cupo), 5xx (saturado) o timeout: vale la pena probar el otro modelo
        const pasajero = !(err instanceof ApiError) || err.status === 429 || err.status >= 500;
        if (!pasajero || modelo >= MODELOS.length - 1 || signal.aborted) throw err;
        console.warn(`[voz] ${MODELOS[modelo]} falló (${err instanceof ApiError ? err.status : "timeout"}): pruebo con ${MODELOS[modelo + 1]}`);
        modelo++;
      }
    }
  };

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const stream = await abrir({
      systemInstruction: sistema,
      tools: [{ functionDeclarations: HERRAMIENTAS }],
      maxOutputTokens: 2048,
      abortSignal: signal,
    });

    const partes: Part[] = [];
    let fin: FinishReason | undefined;
    for await (const chunk of stream) {
      const candidato = chunk.candidates?.[0];
      for (const parte of candidato?.content?.parts ?? []) {
        partes.push(parte); // se guardan enteras: pueden traer la thoughtSignature
        if (parte.text && !parte.thought) enviar({ t: "texto", d: parte.text });
        if (parte.functionCall) enviar({ t: "herramienta", nombre: parte.functionCall.name ?? "" });
      }
      if (candidato?.finishReason) fin = candidato.finishReason;
    }

    // Pedido de herramienta mal armado: se reintenta la vuelta una vez
    if (fin === FinishReason.MALFORMED_FUNCTION_CALL && reintentos++ < 1) {
      vuelta--;
      continue;
    }
    if (fin === FinishReason.SAFETY || fin === FinishReason.PROHIBITED_CONTENT || fin === FinishReason.BLOCKLIST || fin === FinishReason.SPII) {
      enviar({ t: "texto", d: "Perdón, con eso no te puedo ayudar. ¿Querés que sigamos con tu turno?" });
      return historial; // se descarta este intercambio
    }
    const llamadas = partes.filter((p) => p.functionCall);
    // Un pedido de herramienta cortado por el límite de tokens puede venir incompleto: no se ejecuta
    if (fin === FinishReason.MAX_TOKENS && llamadas.length > 0) throw new Error("Respuesta cortada");
    if (partes.length === 0) throw new Error(`Respuesta vacía (${fin ?? "sin motivo"})`);

    mensajes.push({ role: "model", parts: partes });
    if (llamadas.length === 0) return mensajes;

    // Todas las respuestas de herramientas van juntas, en el mismo orden que los pedidos
    const respuestas: Part[] = [];
    for (const { functionCall: llamada } of llamadas) {
      const r = await ejecutarHerramienta(llamada!.name ?? "", llamada!.args ?? {}, ahora);
      if (r.turno) {
        alReservar(r.turno);
        enviar({ t: "turno", turno: r.turno });
      }
      const respuesta = r.esError ? { error: r.contenido } : { output: JSON.parse(r.contenido) as unknown };
      respuestas.push({ functionResponse: { id: llamada!.id, name: llamada!.name, response: respuesta } });
    }
    mensajes.push({ role: "user", parts: respuestas });
  }
  // Demasiadas vueltas: la conversación tiene que terminar en un mensaje de Lía
  const disculpa = "Perdón, me trabé. ¿Me lo repetís?";
  enviar({ t: "texto", d: disculpa });
  mensajes.push({ role: "model", parts: [{ text: disculpa }] });
  return mensajes;
}
