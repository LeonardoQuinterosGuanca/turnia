/* =========================================================
   FIRMA DE WEBHOOKS (HMAC-SHA256)
   Un webhook es un POST que otro sistema (por ejemplo, la pasarela
   de pagos) le hace a nuestra API. Para saber que es auténtico,
   el emisor firma el cuerpo con un secreto compartido.
   Formato del header (igual que Stripe):  t=<timestamp>,v1=<firma>
   El timestamp evita que alguien "repita" un webhook viejo.
   ========================================================= */
import { createHmac, timingSafeEqual } from "node:crypto";

export const HEADER_FIRMA = "x-turnia-firma";
const TOLERANCIA_SEG = 5 * 60;

function hmac(secreto: string, contenido: string): string {
  return createHmac("sha256", secreto).update(contenido).digest("hex");
}

export function firmar(cuerpo: string, secreto: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${hmac(secreto, `${timestamp}.${cuerpo}`)}`;
}

export type ResultadoFirma = { valida: true } | { valida: false; motivo: string };

export function verificarFirma(
  cuerpo: string,
  header: string | null,
  secreto: string,
  ahoraSeg = Math.floor(Date.now() / 1000),
): ResultadoFirma {
  if (!header) return { valida: false, motivo: "Falta el header de firma" };
  const partes = Object.fromEntries(header.split(",").map((p) => p.trim().split("=") as [string, string]));
  const t = Number(partes.t);
  if (!t || !partes.v1) return { valida: false, motivo: "Header de firma mal formado" };
  if (Math.abs(ahoraSeg - t) > TOLERANCIA_SEG) return { valida: false, motivo: "Firma vencida" };

  const esperada = Buffer.from(hmac(secreto, `${t}.${cuerpo}`), "hex");
  const recibida = Buffer.from(partes.v1, "hex");
  // timingSafeEqual compara en tiempo constante: no filtra pistas por cuánto tarda
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) {
    return { valida: false, motivo: "Firma inválida" };
  }
  return { valida: true };
}
