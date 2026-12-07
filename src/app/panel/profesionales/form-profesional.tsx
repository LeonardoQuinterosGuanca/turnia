"use client";
/* Formulario de alta de profesional con useActionState:
   muestra los errores de validación de Zod campo por campo. */
import { useActionState } from "react";
import { crearProfesional, type EstadoFormulario } from "@/app/actions";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export function FormProfesional() {
  const [estado, accion, guardando] = useActionState<EstadoFormulario, FormData>(crearProfesional, {});
  const e = estado.errores ?? {};

  return (
    <form action={accion} className="form" noValidate>
      <div className="field">
        <label htmlFor="nombre">Nombre</label>
        <input id="nombre" name="nombre" placeholder="Dra. Ana López" aria-invalid={Boolean(e.nombre)} />
        {e.nombre && <span className="field__error">{e.nombre}</span>}
      </div>
      <div className="field">
        <label htmlFor="especialidad">Especialidad</label>
        <input id="especialidad" name="especialidad" placeholder="Cardiología" aria-invalid={Boolean(e.especialidad)} />
        {e.especialidad && <span className="field__error">{e.especialidad}</span>}
      </div>
      <div className="form__row" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="field">
          <label htmlFor="horaInicio">Desde</label>
          <input id="horaInicio" name="horaInicio" type="time" defaultValue="09:00" />
        </div>
        <div className="field">
          <label htmlFor="horaFin">Hasta</label>
          <input id="horaFin" name="horaFin" type="time" defaultValue="17:00" aria-invalid={Boolean(e.horaFin)} />
          {e.horaFin && <span className="field__error">{e.horaFin}</span>}
        </div>
        <div className="field">
          <label htmlFor="duracionMin">Duración (min)</label>
          <input id="duracionMin" name="duracionMin" type="number" min={10} max={120} step={5} defaultValue={30} />
        </div>
        <div className="field">
          <label htmlFor="precioSena">Seña ($)</label>
          <input id="precioSena" name="precioSena" type="number" min={0} step={500} defaultValue={5000} />
        </div>
      </div>
      <fieldset className="field checks">
        <legend>Días de atención</legend>
        {DIAS.map((d, i) => (
          <label key={d} className="check">
            <input type="checkbox" name="dias" value={i} defaultChecked={i >= 1 && i <= 5} />
            <span>{d}</span>
          </label>
        ))}
        {e.dias && <span className="field__error">{e.dias}</span>}
      </fieldset>
      {estado.mensaje && (
        <p className={`alert ${estado.ok ? "alert--ok" : "alert--error"}`} role="status">
          {estado.mensaje}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={guardando}>
        {guardando ? <span className="spinner" aria-label="Guardando" /> : "Agregar profesional"}
      </button>
    </form>
  );
}
