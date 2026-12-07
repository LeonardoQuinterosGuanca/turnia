/* =========================================================
   FETCH CON REINTENTOS
   Las APIs externas fallan: se caen, tardan o te limitan (429).
   Esta función reintenta con "backoff exponencial con jitter":
   espera 300 ms, después ~600 ms, después ~1200 ms… sumando un
   poco de azar para que muchos clientes no reintenten a la vez.
   ========================================================= */

export class ErrorHttp extends Error {
  constructor(
    public status: number,
    public url: string,
  ) {
    super(`HTTP ${status} en ${url}`);
    this.name = "ErrorHttp";
  }
}

export type OpcionesReintento = {
  intentos?: number; // intentos totales (el primero + reintentos)
  timeoutMs?: number; // tiempo máximo de cada intento
  baseMs?: number; // espera inicial entre intentos
  fetchImpl?: typeof fetch; // inyectable para los tests
  esperar?: (ms: number) => Promise<void>; // inyectable para los tests
};

const esperarReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** ¿Vale la pena reintentar? Errores de red, 429 y 5xx sí; 4xx no (el pedido está mal). */
export function esReintentable(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export function calcularEspera(intento: number, baseMs: number, azar = Math.random()): number {
  return Math.round(baseMs * 2 ** intento * (0.75 + azar * 0.5));
}

export async function fetchConReintentos(
  url: string,
  init: RequestInit = {},
  opciones: OpcionesReintento = {},
): Promise<Response> {
  const { intentos = 3, timeoutMs = 4000, baseMs = 300, fetchImpl = fetch, esperar = esperarReal } = opciones;
  let ultimoError: unknown;

  for (let intento = 0; intento < intentos; intento++) {
    try {
      // AbortSignal.timeout corta el pedido si tarda demasiado
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return res;
      if (!esReintentable(res.status)) throw new ErrorHttp(res.status, url);
      ultimoError = new ErrorHttp(res.status, url);
      // Si el servidor dice cuánto esperar (Retry-After, en segundos), le hacemos caso
      const retryAfter = Number(res.headers.get("retry-after"));
      if (intento < intentos - 1) {
        await esperar(retryAfter > 0 ? retryAfter * 1000 : calcularEspera(intento, baseMs));
      }
    } catch (error) {
      if (error instanceof ErrorHttp && !esReintentable(error.status)) throw error;
      ultimoError = error;
      if (intento < intentos - 1) await esperar(calcularEspera(intento, baseMs));
    }
  }
  throw ultimoError;
}
