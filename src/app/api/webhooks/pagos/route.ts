/* =========================================================
   POST /api/webhooks/pagos
   Lo llama la pasarela de pagos cuando se aprueba un pago.
   1. Verifica la firma HMAC (que el aviso sea auténtico).
   2. Valida el JSON con Zod.
   3. Lo procesa UNA sola vez (idempotencia): las pasarelas reintentan
      si no reciben un 2xx, así que el mismo evento puede llegar repetido.
   ========================================================= */
import { errorJson, errorValidacion } from "@/lib/api";
import { HEADER_FIRMA, verificarFirma } from "@/lib/firma";
import { procesarEventoPago } from "@/lib/turnos";
import { EventoPagoSchema } from "@/lib/validaciones";

export async function POST(request: Request) {
  const secreto = process.env.WEBHOOK_SECRET;
  if (!secreto) return errorJson(500, "Falta configurar WEBHOOK_SECRET");

  // Leemos el cuerpo como texto: la firma se calcula sobre los bytes exactos
  const cuerpo = await request.text();
  const firma = verificarFirma(cuerpo, request.headers.get(HEADER_FIRMA), secreto);
  if (!firma.valida) return errorJson(401, firma.motivo);

  let json: unknown;
  try {
    json = JSON.parse(cuerpo);
  } catch {
    return errorJson(400, "JSON inválido");
  }
  const evento = EventoPagoSchema.safeParse(json);
  if (!evento.success) return errorValidacion(evento.error);

  const resultado = await procesarEventoPago(evento.data);
  // 200 también para duplicados: así la pasarela deja de reintentar
  return Response.json({ recibido: true, ...resultado });
}
