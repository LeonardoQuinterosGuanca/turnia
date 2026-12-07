/* Prueba el webhook de pagos desde la terminal, como si fueras la pasarela.
   Uso:  npm run webhook:test -- <turnoId> [url]
   Manda el MISMO evento dos veces para mostrar la idempotencia,
   y uno con firma falsa para mostrar el rechazo (401). */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { firmar, HEADER_FIRMA } from "../src/lib/firma";

const [turnoId, base = "http://localhost:3000"] = process.argv.slice(2);
const secreto = process.env.WEBHOOK_SECRET;

async function enviar(cuerpo: string, firma: string) {
  const res = await fetch(`${base}/api/webhooks/pagos`, {
    method: "POST",
    headers: { "content-type": "application/json", [HEADER_FIRMA]: firma },
    body: cuerpo,
  });
  return `${res.status} ${await res.text()}`;
}

async function main() {
  if (!turnoId || !secreto) {
    console.error("Uso: npm run webhook:test -- <turnoId> [url]   (y WEBHOOK_SECRET en .env)");
    process.exit(1);
  }
  const cuerpo = JSON.stringify({
    id: `evt_${randomUUID()}`,
    tipo: "pago.aprobado",
    creado: Math.floor(Date.now() / 1000),
    datos: { turnoId, monto: 5000 },
  });
  console.log("1) Evento firmado     →", await enviar(cuerpo, firmar(cuerpo, secreto)));
  console.log("2) Mismo evento       →", await enviar(cuerpo, firmar(cuerpo, secreto)));
  console.log("3) Firma falsa        →", await enviar(cuerpo, firmar(cuerpo, "secreto-equivocado")));
}

main();
