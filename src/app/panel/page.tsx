/* =========================================================
   /panel → agenda del día (requiere sesión)
   Consultas en paralelo: agenda (JOIN), resumen (GROUP BY) y
   últimos webhooks recibidos.
   ========================================================= */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { cambiarEstado, salir } from "@/app/actions";
import { auth } from "@/auth";
import type { EstadoTurno } from "@/db/schema";
import { fechaLarga, horaAR, hoyAR, sumarDias, aInstante } from "@/lib/fechas";
import { agendaDelDia, resumenDelDia, ultimosEventos } from "@/lib/turnos";
import { FechaSchema } from "@/lib/validaciones";

export const metadata: Metadata = { title: "Panel" };

const ACCIONES: Record<EstadoTurno, { estado: EstadoTurno; texto: string }[]> = {
  pendiente: [
    { estado: "confirmado", texto: "Confirmar" },
    { estado: "cancelado", texto: "Cancelar" },
  ],
  confirmado: [
    { estado: "atendido", texto: "Atendido" },
    { estado: "cancelado", texto: "Cancelar" },
  ],
  atendido: [],
  cancelado: [{ estado: "pendiente", texto: "Reactivar" }],
};

async function Panel({ searchParams }: PageProps<"/panel">) {
  await connection(); // sesión y datos del pedido: se renderiza en cada request
  const sesion = await auth();
  if (!sesion?.user) redirect("/login");

  const { fecha: param } = await searchParams;
  const hoy = hoyAR(new Date());
  const valida = FechaSchema.safeParse(param);
  const fecha = valida.success ? valida.data : hoy;

  const [agenda, resumen, eventos] = await Promise.all([agendaDelDia(fecha), resumenDelDia(fecha), ultimosEventos()]);
  const usuario = sesion.user;

  return (
    <>
      <div className="panel__head">
        <div>
          <p className="eyebrow">Agenda</p>
          <h1 style={{ textTransform: "capitalize" }}>{fechaLarga(aInstante(fecha, "12:00"))}</h1>
        </div>
        <div className="fechas">
          <Link className="btn btn--sm" href={`/panel?fecha=${sumarDias(fecha, -1)}`} aria-label="Día anterior">
            ←
          </Link>
          <Link className="btn btn--sm" href="/panel">
            Hoy
          </Link>
          <Link className="btn btn--sm" href={`/panel?fecha=${sumarDias(fecha, 1)}`} aria-label="Día siguiente">
            →
          </Link>
          <form action="/panel" className="fechas">
            <label className="sr-only" htmlFor="fecha">
              Ir a una fecha
            </label>
            <input id="fecha" name="fecha" type="date" defaultValue={fecha} className="btn btn--sm" />
            <button className="btn btn--sm" type="submit">
              Ir
            </button>
          </form>
        </div>
      </div>

      <div className="stats">
        {(Object.keys(resumen) as EstadoTurno[]).map((estado) => (
          <div key={estado} className={`card stat stat--${estado}`}>
            <strong>{resumen[estado]}</strong>
            <span style={{ textTransform: "capitalize" }}>{estado}s</span>
          </div>
        ))}
      </div>

      <div className="panel__grid">
        <section aria-labelledby="agenda-titulo">
          <h2 id="agenda-titulo" className="sr-only">
            Turnos del día
          </h2>
          {agenda.length === 0 ? (
            <p className="vacio">No hay turnos para este día.</p>
          ) : (
            <ol className="agenda">
              {agenda.map((t, i) => (
                <li key={t.id} className={`turno turno--${t.estado}`} style={{ "--i": i } as React.CSSProperties}>
                  <span className="turno__hora">{horaAR(t.inicio)}</span>
                  <div className="turno__info">
                    <strong>{t.paciente}</strong>
                    <span>
                      {t.profesional} · {t.especialidad}
                      {t.motivo ? ` · ${t.motivo}` : ""}
                    </span>
                    <div className="turno__badges">
                      <span className={`badge badge--${t.estado}`}>{t.estado}</span>
                      {t.pagado && <span className="badge badge--pagado">seña pagada</span>}
                    </div>
                  </div>
                  <div className="turno__acciones">
                    {ACCIONES[t.estado].map((a) => (
                      <form key={a.estado} action={cambiarEstado}>
                        <input type="hidden" name="turnoId" value={t.id} />
                        <input type="hidden" name="estado" value={a.estado} />
                        <button className={`btn btn--sm${a.estado === "cancelado" ? " btn--ghost" : ""}`} type="submit">
                          {a.texto}
                        </button>
                      </form>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="steps">
          <section className="card">
            <div className="user">
              {usuario.image && <Image src={usuario.image} alt="" width={32} height={32} />}
              <div>
                <strong>{usuario.name ?? usuario.email}</strong>
                <form action={salir}>
                  <button type="submit" className="btn btn--ghost btn--sm" style={{ padding: 0, minHeight: 0, border: 0 }}>
                    Cerrar sesión
                  </button>
                </form>
              </div>
            </div>
            <p style={{ marginTop: "1rem" }}>
              <Link href="/panel/profesionales" className="btn btn--block btn--sm">
                Gestionar profesionales
              </Link>
            </p>
          </section>
          <section className="card" aria-labelledby="webhooks-titulo">
            <h2 id="webhooks-titulo" style={{ fontSize: "1rem", marginBottom: "0.8rem" }}>
              Últimos webhooks de pago
            </h2>
            {eventos.length === 0 ? (
              <p className="muted" style={{ fontSize: "0.88rem" }}>
                Todavía no llegó ninguno. Reservá un turno y pagá la seña para ver uno.
              </p>
            ) : (
              <ul className="eventos">
                {eventos.map((e) => (
                  <li key={e.id}>
                    <strong>{e.tipo}</strong>
                    <span className="muted">
                      {horaAR(e.recibidoEn)} · {fechaLarga(e.recibidoEn)}
                    </span>
                    <code>{e.id}</code>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

export default function PanelPage(props: PageProps<"/panel">) {
  return (
    <div className="container page">
      <Suspense
        fallback={
          <div className="stats" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="skeleton" style={{ height: 88 }} />
            ))}
          </div>
        }
      >
        <Panel {...props} />
      </Suspense>
    </div>
  );
}
