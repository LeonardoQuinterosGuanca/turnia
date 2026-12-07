/* =========================================================
   /api/voz/audio  →  la voz de Lía con ElevenLabs
   GET  → 204 si la voz está configurada, 503 si no (el navegador
          decide si usa ElevenLabs o su propia voz).
   POST { texto } → audio MP3 en streaming.

   La API key vive solo en el servidor: el navegador nunca la ve.
   Si ElevenLabs falla o se termina el cupo, se responde con error
   y el navegador sigue hablando con su voz (speechSynthesis).
   ========================================================= */
import { connection } from "next/server";
import { z } from "zod";
import { errorJson } from "@/lib/api";
import { ipDe, Limitador, Presupuesto } from "@/lib/agente/limites";

// Sarah (voz "premade": las de la Voice Library no se pueden usar por API en el plan gratis)
const VOZ = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
// Flash v2.5: la más rápida (~75 ms) y la que menos créditos gasta, ideal para conversar
const MODELO = "eleven_flash_v2_5";

// El plan gratis trae ~20.000 caracteres por mes: repartimos para que no se agoten en un día
const porVisitante = new Limitador({ maximo: 60, ventanaMs: 10 * 60_000 });
const caracteresDelDia = new Presupuesto({ maximo: 1500, ventanaMs: 24 * 60 * 60_000 });

const PedidoSchema = z.object({ texto: z.string().trim().min(1, "Texto vacío").max(400, "Texto demasiado largo") });

export async function GET() {
  await connection(); // se evalúa en cada pedido, no en el build
  return new Response(null, { status: process.env.ELEVENLABS_API_KEY ? 204 : 503, headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const clave = process.env.ELEVENLABS_API_KEY;
  if (!clave) return errorJson(503, "La voz de ElevenLabs no está configurada");

  const pedido = PedidoSchema.safeParse(await request.json().catch(() => null));
  if (!pedido.success) return errorJson(400, pedido.error.issues[0]?.message ?? "Pedido inválido");
  const { texto } = pedido.data;

  if (!porVisitante.permitir(ipDe(request))) return errorJson(429, "Demasiados audios seguidos");
  if (!caracteresDelDia.consumir(texto.length)) return errorJson(429, "Se terminó el cupo diario de voz");

  let respuesta: Response;
  try {
    respuesta = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOZ}/stream?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": clave, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text: texto, model_id: MODELO, language_code: "es" }),
      // Si el usuario interrumpe, se corta también el pedido a ElevenLabs
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    });
  } catch {
    return errorJson(504, "ElevenLabs no respondió a tiempo");
  }

  if (!respuesta.ok || !respuesta.body) {
    // 401 con "quota_exceeded" = se terminaron los créditos del mes
    const detalle = await respuesta.text().catch(() => "");
    console.error(`[voz/audio] ElevenLabs ${respuesta.status}: ${detalle.slice(0, 200)}`);
    return errorJson(502, "No se pudo generar la voz");
  }

  // El MP3 pasa de ElevenLabs al navegador a medida que llega, sin guardarlo entero
  return new Response(respuesta.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
}
