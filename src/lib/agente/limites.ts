/* =========================================================
   LÍMITES DE USO
   La demo es pública y cada mensaje cuesta plata: limitamos cuántos
   pedidos puede hacer cada visitante (por IP) y cuántos hay en total
   por día. Es una "ventana deslizante" en memoria: alcanza para un
   solo servidor (si hubiera varios, iría en una base como Redis).
   ========================================================= */

export type Limite = { maximo: number; ventanaMs: number };

export class Limitador {
  private registros = new Map<string, number[]>();

  constructor(private limite: Limite) {}

  /** Devuelve true si el pedido entra en el límite (y lo registra) */
  permitir(clave: string, ahora = Date.now()): boolean {
    const desde = ahora - this.limite.ventanaMs;
    const recientes = (this.registros.get(clave) ?? []).filter((t) => t > desde);
    if (recientes.length >= this.limite.maximo) {
      this.registros.set(clave, recientes);
      return false;
    }
    recientes.push(ahora);
    this.registros.set(clave, recientes);
    // Limpieza ocasional para que el mapa no crezca sin fin
    if (this.registros.size > 5000) {
      for (const [k, v] of this.registros) if (v.every((t) => t <= desde)) this.registros.delete(k);
    }
    return true;
  }

  /** Segundos hasta que se libere un lugar para esa clave */
  esperaSeg(clave: string, ahora = Date.now()): number {
    const lista = this.registros.get(clave) ?? [];
    if (lista.length < this.limite.maximo) return 0;
    return Math.max(1, Math.ceil((lista[0] + this.limite.ventanaMs - ahora) / 1000));
  }
}

/** IP del visitante: detrás del proxy de Render viene en x-forwarded-for */
export function ipDe(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

/** Cupo de "unidades" (por ejemplo, caracteres de voz) en una ventana de tiempo.
 *  A diferencia de Limitador, cada uso pesa distinto: una oración larga gasta más. */
export class Presupuesto {
  private usos: { t: number; n: number }[] = [];

  constructor(private limite: Limite) {}

  /** Descuenta n unidades si alcanza el cupo; si no alcanza, no descuenta nada */
  consumir(n: number, ahora = Date.now()): boolean {
    const desde = ahora - this.limite.ventanaMs;
    this.usos = this.usos.filter((u) => u.t > desde);
    const usado = this.usos.reduce((total, u) => total + u.n, 0);
    if (usado + n > this.limite.maximo) return false;
    this.usos.push({ t: ahora, n });
    return true;
  }
}
