/* Eventos que el endpoint /api/voz le manda al navegador, uno por línea (NDJSON).
   Este archivo lo importan el servidor y el cliente, así los dos usan los mismos tipos. */
import type { EstadoGuion } from "./guion";
import type { TurnoCreado } from "./herramientas";

export type EventoVoz =
  | { t: "texto"; d: string } // un pedacito de la respuesta (streaming)
  | { t: "herramienta"; nombre: string } // el agente empezó a usar una herramienta
  | { t: "turno"; turno: TurnoCreado } // se reservó un turno
  | { t: "historial"; mensajes: unknown[] } // la conversación completa (Gemini), para el próximo pedido
  | { t: "guion"; estado: EstadoGuion } // Lía pasó al guion sin IA: este es su estado
  | { t: "error"; mensaje: string; reintentarEn?: number };

export type { TurnoCreado };

/** Saludo inicial: lo dice la interfaz al empezar, sin gastar un pedido a la API */
export const SALUDO = "¡Hola! Soy Lía, la recepcionista virtual de Turnia. ¿Para qué especialidad o profesional querés sacar turno?";

/** Lo dice Lía (con audio ya grabado) mientras busca horarios, para que la espera no sea muda */
export const UN_SEGUNDO = "Dame un segundito que me fijo.";

/** Texto para mostrar mientras corre cada herramienta */
export const ACCIONES: Record<string, string> = {
  listar_profesionales: "Revisando los profesionales",
  consultar_disponibilidad: "Buscando horarios libres",
  reservar_turno: "Reservando el turno",
};
