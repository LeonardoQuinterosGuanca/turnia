"use client";
/* Botón de pago de la seña. Llama a la server action pagarSena,
   que simula la pasarela y dispara el webhook firmado.
   Cuando el webhook marca el turno como pagado, la página se vuelve a
   renderizar con pagado = true y el botón se convierte en un aviso. */
import { useActionState } from "react";
import { pagarSena, type EstadoFormulario } from "@/app/actions";

export function BotonPagar({ turnoId, monto, pagado }: { turnoId: string; monto: string; pagado: boolean }) {
  // bind fija el primer argumento (el id del turno) de la server action
  const [estado, accion, pagando] = useActionState<EstadoFormulario>(pagarSena.bind(null, turnoId), {});

  if (pagado) {
    return (
      <p className="alert alert--ok" role="status">
        {estado.mensaje ?? "Seña pagada. Tu turno está confirmado."}
      </p>
    );
  }

  return (
    <form action={accion} className="form">
      {estado.mensaje && (
        <p className={`alert ${estado.ok ? "alert--ok" : "alert--error"}`} role="status">
          {estado.mensaje}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={pagando}>
        {pagando ? <span className="spinner" aria-label="Procesando pago" /> : `Pagar seña de ${monto}`}
      </button>
      <p className="muted" style={{ fontSize: "0.82rem", textAlign: "center" }}>
        Pago simulado: no se cobra nada. Se confirma mediante un webhook firmado (HMAC).
      </p>
    </form>
  );
}
