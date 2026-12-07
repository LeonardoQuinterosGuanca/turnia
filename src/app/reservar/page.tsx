/* =========================================================
   /reservar
   El servidor trae los profesionales (base) y los feriados (API
   externa) y se los pasa al componente cliente que maneja los pasos.
   Con Cache Components, lo que lee datos va dentro de <Suspense>:
   el esqueleto se muestra al instante y los datos llegan en streaming.
   ========================================================= */
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { hoyAR } from "@/lib/fechas";
import { obtenerFeriados } from "@/lib/feriados";
import { listarProfesionales } from "@/lib/turnos";
import { Reserva } from "./reserva";

export const metadata: Metadata = { title: "Reservar turno" };

async function DatosReserva() {
  await connection(); // "hoy" depende del momento del pedido
  const hoy = hoyAR(new Date());
  const anio = Number(hoy.slice(0, 4));
  const [profesionales, feriados] = await Promise.all([listarProfesionales(), obtenerFeriados([anio, anio + 1])]);

  return (
    <Reserva
      hoy={hoy}
      feriados={feriados}
      profesionales={profesionales.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        especialidad: p.especialidad,
        dias: p.dias,
        horaInicio: p.horaInicio,
        horaFin: p.horaFin,
        duracionMin: p.duracionMin,
        precioSena: p.precioSena,
      }))}
    />
  );
}

function Esqueleto() {
  return (
    <div className="card" aria-busy="true" aria-label="Cargando profesionales">
      <div className="pros">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton" style={{ height: 96 }} />
        ))}
      </div>
    </div>
  );
}

export default function ReservarPage() {
  return (
    <div className="container page">
      <p className="eyebrow">Reserva online</p>
      <h1 style={{ fontSize: "clamp(1.8rem, 1.3rem + 2vw, 2.8rem)", margin: "0.4rem 0 1.5rem" }}>Reservá tu turno</h1>
      <Suspense fallback={<Esqueleto />}>
        <DatosReserva />
      </Suspense>
    </div>
  );
}
