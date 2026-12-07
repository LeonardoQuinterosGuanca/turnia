/* /turno/[id] → comprobante del turno, con el pago de la seña */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { fechaLarga, horaAR } from "@/lib/fechas";
import { obtenerTurno } from "@/lib/turnos";
import { BotonPagar } from "./boton-pagar";

export const metadata: Metadata = { title: "Tu turno" };

const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

async function Comprobante({ params, searchParams }: PageProps<"/turno/[id]">) {
  await connection(); // datos del turno: siempre frescos, en cada pedido
  const { id } = await params;
  const { nuevo } = await searchParams;
  // Si el id no es un UUID, ni consultamos la base: 404 directo
  if (!z.uuid().safeParse(id).success) notFound();
  const turno = await obtenerTurno(id);
  if (!turno) notFound();

  return (
    <article className="card ticket">
      <span className="ticket__check" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7" />
        </svg>
      </span>
      <h1>{nuevo ? "¡Turno reservado!" : "Tu turno"}</h1>
      <p className="muted">
        {turno.pagado ? "La seña está pagada y el turno confirmado." : "Pagá la seña para confirmar el turno."}
      </p>

      <dl className="datos">
        <div>
          <dt>Profesional</dt>
          <dd>
            {turno.profesional} · {turno.especialidad}
          </dd>
        </div>
        <div>
          <dt>Día</dt>
          <dd style={{ textTransform: "capitalize" }}>{fechaLarga(turno.inicio)}</dd>
        </div>
        <div>
          <dt>Hora</dt>
          <dd>{horaAR(turno.inicio)} h</dd>
        </div>
        <div>
          <dt>Paciente</dt>
          <dd>{turno.paciente}</dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>
            <span className={`badge badge--${turno.estado}`}>{turno.estado}</span>{" "}
            {turno.pagado && <span className="badge badge--pagado">seña pagada</span>}
          </dd>
        </div>
      </dl>

      {turno.estado !== "cancelado" && (
        <BotonPagar turnoId={turno.id} monto={pesos.format(turno.precioSena)} pagado={turno.pagado} />
      )}
      <p style={{ marginTop: "1rem" }}>
        <Link href="/reservar" className="btn btn--ghost btn--block">
          Reservar otro turno
        </Link>
      </p>
    </article>
  );
}

export default function TurnoPage(props: PageProps<"/turno/[id]">) {
  return (
    <div className="container page">
      <Suspense fallback={<div className="card ticket skeleton" style={{ height: 420 }} aria-busy="true" />}>
        <Comprobante {...props} />
      </Suspense>
    </div>
  );
}
