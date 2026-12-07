"use client";
/* =========================================================
   Pasos de la reserva (componente cliente)
   1. Profesional  2. Día  3. Horario  4. Datos
   Los horarios se piden a la API REST (/api/disponibilidad) con fetch
   dentro de useEffect, cancelando el pedido anterior con AbortController.
   El envío final usa una Server Action con useActionState.
   ========================================================= */
import { useActionState, useEffect, useMemo, useState } from "react";
import { reservarTurno, type EstadoFormulario } from "@/app/actions";
import { diaSemana, sumarDias } from "@/lib/fechas";
import type { Feriado } from "@/lib/feriados";

type Pro = {
  id: string;
  nombre: string;
  especialidad: string;
  dias: number[];
  horaInicio: string;
  horaFin: string;
  duracionMin: number;
  precioSena: number;
};
type Slot = { inicio: string; hora: string; libre: boolean };
type Disponibilidad = { clave: string; slots: Slot[]; feriado: string | null; error?: string };

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const pesos = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

export function Reserva({ profesionales, feriados, hoy }: { profesionales: Pro[]; feriados: Feriado[]; hoy: string }) {
  const [proId, setProId] = useState<string | null>(null);
  const [fecha, setFecha] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [disp, setDisp] = useState<Disponibilidad | null>(null);
  const [reintento, setReintento] = useState(0);
  const [estado, accion, enviando] = useActionState<EstadoFormulario, FormData>(reservarTurno, {});

  const pro = profesionales.find((p) => p.id === proId);
  const feriadosPorFecha = useMemo(() => new Map(feriados.map((f) => [f.fecha, f.nombre])), [feriados]);
  const proximosDias = useMemo(() => Array.from({ length: 21 }, (_, i) => sumarDias(hoy, i)), [hoy]);

  // Pide los horarios cada vez que cambia el profesional o el día
  const clave = proId && fecha ? `${proId}|${fecha}|${reintento}` : null;
  useEffect(() => {
    if (!clave || !proId || !fecha) return;
    const control = new AbortController();
    fetch(`/api/disponibilidad?profesionalId=${proId}&fecha=${fecha}`, { signal: control.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "No se pudieron cargar los horarios");
        setDisp({ clave, slots: json.slots, feriado: json.feriado });
      })
      .catch((error: Error) => {
        if (error.name !== "AbortError") setDisp({ clave, slots: [], feriado: null, error: error.message });
      });
    // Si el usuario cambia de día rápido, se cancela el pedido viejo
    return () => control.abort();
  }, [clave, proId, fecha]);

  const cargando = clave !== null && disp?.clave !== clave;

  function elegirPro(id: string) {
    setProId(id);
    setFecha(null);
    setSlot(null);
  }

  function elegirFecha(f: string) {
    setFecha(f);
    setSlot(null);
  }

  return (
    <div className="steps">
      {/* PASO 1 */}
      <section className="card" aria-labelledby="paso-1">
        <div className="step__head">
          <span className="step__num">1</span>
          <h2 className="step__title" id="paso-1">
            Elegí el profesional
          </h2>
        </div>
        {profesionales.length === 0 ? (
          <p className="vacio">Todavía no hay profesionales cargados.</p>
        ) : (
          <div className="pros">
            {profesionales.map((p) => (
              <button key={p.id} type="button" className="pro" aria-pressed={p.id === proId} onClick={() => elegirPro(p.id)}>
                <span className="pro__esp">{p.especialidad}</span>
                <span className="pro__nombre">{p.nombre}</span>
                <span className="pro__meta">
                  {p.dias.map((d) => DIAS_CORTOS[d]).join(", ")} · {p.horaInicio} a {p.horaFin} · {p.duracionMin} min
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* PASO 2 */}
      {pro && (
        <section className="card" aria-labelledby="paso-2">
          <div className="step__head">
            <span className="step__num">2</span>
            <h2 className="step__title" id="paso-2">
              Elegí el día
            </h2>
          </div>
          <div className="dias" role="group" aria-label="Próximos días">
            {proximosDias.map((f) => {
              const feriado = feriadosPorFecha.get(f);
              const atiende = pro.dias.includes(diaSemana(f));
              const [, mes, dia] = f.split("-").map(Number);
              return (
                <button
                  key={f}
                  type="button"
                  className={`dia${feriado ? " dia--feriado" : ""}`}
                  aria-pressed={f === fecha}
                  disabled={!atiende || Boolean(feriado)}
                  title={feriado ? `Feriado: ${feriado}` : atiende ? undefined : "No atiende este día"}
                  aria-label={`${DIAS_CORTOS[diaSemana(f)]} ${dia} de ${MESES[mes - 1]}${feriado ? `, feriado: ${feriado}` : ""}`}
                  onClick={() => elegirFecha(f)}
                >
                  <small>{f === hoy ? "hoy" : DIAS_CORTOS[diaSemana(f)]}</small>
                  <strong>{dia}</strong>
                  {feriado ? <span className="dia__tag">FERIADO</span> : <small>{MESES[mes - 1]}</small>}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* PASO 3 */}
      {pro && fecha && (
        <section className="card" aria-labelledby="paso-3" aria-busy={cargando}>
          <div className="step__head">
            <span className="step__num">3</span>
            <h2 className="step__title" id="paso-3">
              Elegí el horario
            </h2>
          </div>
          {cargando ? (
            <div className="slots">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="skeleton" />
              ))}
            </div>
          ) : disp?.error ? (
            <div className="alert alert--error" role="alert">
              {disp.error}{" "}
              <button type="button" className="btn btn--sm" onClick={() => setReintento((n) => n + 1)}>
                Reintentar
              </button>
            </div>
          ) : disp?.feriado ? (
            <p className="vacio">Es feriado ({disp.feriado}). Elegí otro día.</p>
          ) : !disp?.slots.some((s) => s.libre) ? (
            <p className="vacio">No quedan horarios libres para este día.</p>
          ) : (
            <div className="slots" role="group" aria-label="Horarios disponibles">
              {disp.slots.map((s) => (
                <button
                  key={s.inicio}
                  type="button"
                  className="slot"
                  disabled={!s.libre}
                  aria-pressed={slot?.inicio === s.inicio}
                  aria-label={s.libre ? `${s.hora} horas` : `${s.hora}, ocupado`}
                  onClick={() => setSlot(s)}
                >
                  {s.hora}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* PASO 4 */}
      {pro && fecha && slot && (
        <section className="card" aria-labelledby="paso-4">
          <div className="step__head">
            <span className="step__num">4</span>
            <h2 className="step__title" id="paso-4">
              Tus datos
            </h2>
          </div>
          <p className="resumen">
            <span>
              <strong>{pro.nombre}</strong> · {pro.especialidad}
            </span>
            <span>
              <strong>{fecha.split("-").reverse().join("/")}</strong> a las <strong>{slot.hora}</strong>
            </span>
            <span>
              Seña: <strong>{pesos.format(pro.precioSena)}</strong>
            </span>
          </p>
          <form action={accion} className="form" style={{ marginTop: "1rem" }} noValidate>
            <input type="hidden" name="profesionalId" value={pro.id} />
            <input type="hidden" name="inicio" value={slot.inicio} />
            <div className="form__row">
              <Campo nombre="nombre" etiqueta="Nombre y apellido" autoComplete="name" estado={estado} />
              <Campo nombre="email" etiqueta="Email" tipo="email" autoComplete="email" estado={estado} />
              <Campo nombre="telefono" etiqueta="Teléfono (opcional)" tipo="tel" autoComplete="tel" estado={estado} />
            </div>
            <div className="field">
              <label htmlFor="motivo">Motivo de la consulta (opcional)</label>
              <textarea id="motivo" name="motivo" rows={3} maxLength={300} defaultValue={estado.valores?.motivo} />
            </div>
            {estado.mensaje && (
              <p className="alert alert--error" role="alert">
                {estado.mensaje}
              </p>
            )}
            <p className="alert alert--info">Demo: no cargues datos reales. Quien entre al panel puede verlos.</p>
            <button type="submit" className="btn btn--primary btn--block" disabled={enviando}>
              {enviando ? <span className="spinner" aria-label="Reservando" /> : "Confirmar reserva"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

function Campo(props: { nombre: string; etiqueta: string; tipo?: string; autoComplete?: string; estado: EstadoFormulario }) {
  const error = props.estado.errores?.[props.nombre];
  return (
    <div className="field">
      <label htmlFor={props.nombre}>{props.etiqueta}</label>
      <input
        id={props.nombre}
        name={props.nombre}
        type={props.tipo ?? "text"}
        autoComplete={props.autoComplete}
        defaultValue={props.estado.valores?.[props.nombre]}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${props.nombre}-error` : undefined}
      />
      {error && (
        <span className="field__error" id={`${props.nombre}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}
