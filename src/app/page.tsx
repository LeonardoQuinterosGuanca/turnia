/* Landing: página estática (se genera en el build, no toca la base) */
import Link from "next/link";

const FEATURES = [
  {
    titulo: "Server Actions",
    texto: "Los formularios llaman funciones del servidor directamente: reservar, confirmar y cancelar turnos sin escribir fetch a mano.",
    icono: "M4 6h16M4 12h10M4 18h7",
  },
  {
    titulo: "PostgreSQL + Drizzle",
    texto: "Tablas relacionadas, consultas con JOIN y GROUP BY, migraciones versionadas y un índice único que impide reservar dos veces el mismo horario.",
    icono: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  },
  {
    titulo: "API REST",
    texto: "Route handlers con validación Zod y códigos HTTP correctos: /api/profesionales, /api/disponibilidad y /api/turnos.",
    icono: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  },
  {
    titulo: "Login con OAuth",
    texto: "El panel del consultorio usa Auth.js con GitHub: el flujo OAuth completo y los usuarios guardados en la base.",
    icono: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z",
  },
  {
    titulo: "API de feriados con reintentos",
    texto: "Consume ArgentinaDatos para bloquear feriados. Si la API falla, reintenta con backoff exponencial; si sigue caída, la app no se rompe.",
    icono: "M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4",
  },
  {
    titulo: "Recepcionista con IA",
    texto: "Lía atiende por voz: entiende lo que pedís, consulta horarios y reserva el turno usando herramientas (function calling) de Gemini, con respuestas en streaming y voz natural.",
    icono: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3",
  },
  {
    titulo: "Webhooks firmados",
    texto: "El pago de la seña llega como webhook con firma HMAC, protección contra repeticiones e idempotencia: cada evento se procesa una sola vez.",
    icono: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  },
];

export default function Inicio() {
  return (
    <>
      <section className="hero container">
        <span className="pill">
          <span className="pill__dot" aria-hidden="true" /> Turnos online · confirmación al instante
        </span>
        <h1 className="hero__title">
          Tu próximo turno, <span className="gradient-text">sin llamadas</span>
        </h1>
        <p className="hero__lead">
          Elegí profesional, día y horario en segundos. Los feriados se bloquean solos y el consultorio ve todo en su panel en tiempo real.
        </p>
        <div className="hero__ctas">
          <Link href="/reservar" className="btn btn--primary">
            Reservar turno
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </Link>
          <Link href="/voz" className="btn">
            Reservar por voz
          </Link>
          <Link href="/panel" className="btn btn--ghost">
            Panel del consultorio
          </Link>
        </div>

        {/* Vista previa decorativa: dos turnos que flotan */}
        <div className="demo" aria-hidden="true">
          <div className="card demo__card">
            <span className="demo__avatar">VR</span>
            <div>
              <strong>Dra. Valeria Ruiz · Odontología</strong>
              <span>Miércoles 10:30 h · seña pagada</span>
            </div>
            <span className="badge badge--confirmado">confirmado</span>
          </div>
          <div className="card demo__card">
            <span className="demo__avatar">MS</span>
            <div>
              <strong>Dr. Martín Sosa · Clínica médica</strong>
              <span>Jueves 09:20 h</span>
            </div>
            <span className="badge badge--pendiente">pendiente</span>
          </div>
        </div>
      </section>

      <section className="container" aria-labelledby="como-titulo">
        <h2 className="section-title revelar" id="como-titulo">
          Cómo está hecho
        </h2>
        <div className="features">
          {FEATURES.map((f) => (
            <article key={f.titulo} className="card feature revelar">
              <span className="feature__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={f.icono} />
                </svg>
              </span>
              <h3>{f.titulo}</h3>
              <p>{f.texto}</p>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
