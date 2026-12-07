/* /panel/profesionales → listado y alta de profesionales (requiere sesión) */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { listarProfesionales } from "@/lib/turnos";
import { FormProfesional } from "./form-profesional";

export const metadata: Metadata = { title: "Profesionales" };

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

async function Contenido() {
  await connection();
  if (!(await auth())?.user) redirect("/login");
  const lista = await listarProfesionales();

  return (
    <div className="panel__grid">
      <section className="card" aria-labelledby="lista-titulo">
        <h2 id="lista-titulo" style={{ fontSize: "1.1rem", marginBottom: "0.5rem" }}>
          {lista.length} profesionales activos
        </h2>
        <table className="tabla">
          <thead>
            <tr>
              <th>Profesional</th>
              <th>Días</th>
              <th>Horario</th>
              <th>Seña</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.nombre}</strong>
                  <br />
                  <span className="muted">{p.especialidad}</span>
                </td>
                <td>{p.dias.map((d) => DIAS[d]).join(" · ")}</td>
                <td>
                  {p.horaInicio}–{p.horaFin} ({p.duracionMin} min)
                </td>
                <td>{pesos.format(p.precioSena)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card" aria-labelledby="alta-titulo">
        <h2 id="alta-titulo" style={{ fontSize: "1.1rem", marginBottom: "1rem" }}>
          Nuevo profesional
        </h2>
        <FormProfesional />
      </section>
    </div>
  );
}

export default function ProfesionalesPage() {
  return (
    <div className="container page">
      <div className="panel__head">
        <div>
          <p className="eyebrow">
            <Link href="/panel">← Panel</Link>
          </p>
          <h1>Profesionales</h1>
        </div>
      </div>
      <Suspense fallback={<div className="skeleton" style={{ height: 320 }} aria-busy="true" />}>
        <Contenido />
      </Suspense>
    </div>
  );
}
