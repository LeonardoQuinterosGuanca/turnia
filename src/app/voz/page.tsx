/* /voz → Lía, la recepcionista de voz con IA que reserva turnos en Turnia */
import type { Metadata } from "next";
import { Asistente } from "./asistente";

export const metadata: Metadata = {
  title: "Turnos por voz",
  description: "Sacá un turno hablando con Lía, una recepcionista virtual con inteligencia artificial.",
};

export default function VozPage() {
  return (
    <div className="container page">
      <p className="eyebrow">Turnia Voz · IA</p>
      <h1 className="voz__titulo">
        Sacá tu turno <span className="gradient-text">hablando</span>
      </h1>
      <p className="muted voz__bajada">
        Lía es una recepcionista virtual: entiende lo que le pedís, consulta los horarios reales y reserva el turno por vos. Es una demo: usá datos
        de prueba.
      </p>
      <Asistente />
    </div>
  );
}
