/* /login → entrar con GitHub (OAuth) o como demo */
import type { Metadata } from "next";
import { entrar } from "@/app/actions";
import { proveedoresActivos } from "@/auth";

export const metadata: Metadata = { title: "Ingresar" };

export default function LoginPage() {
  const { github, demo } = proveedoresActivos;
  return (
    <div className="container page">
      <section className="card" style={{ maxWidth: 440, marginInline: "auto" }}>
        <p className="eyebrow">Panel del consultorio</p>
        <h1 style={{ fontSize: "1.8rem", margin: "0.4rem 0 0.5rem" }}>Ingresar</h1>
        <p className="muted" style={{ marginBottom: "1.5rem" }}>
          El panel muestra la agenda del día y permite confirmar, atender o cancelar turnos.
        </p>
        <form action={entrar} className="form">
          {github && (
            <button type="submit" name="proveedor" value="github" className="btn btn--primary btn--block">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5Z" />
              </svg>
              Continuar con GitHub
            </button>
          )}
          {demo && (
            <button type="submit" name="proveedor" value="demo" className="btn btn--block">
              Entrar como demo (sin cuenta)
            </button>
          )}
          {!github && !demo && (
            <p className="alert alert--error">No hay métodos de ingreso configurados. Revisá las variables de entorno.</p>
          )}
        </form>
      </section>
    </div>
  );
}
