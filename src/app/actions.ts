"use server";
/* =========================================================
   SERVER ACTIONS
   Funciones que corren en el servidor y se llaman directo desde
   un <form action={...}>. Next las expone como un POST interno.
   ⚠️ Son públicas como cualquier endpoint: cada una valida los
   datos y, si corresponde, verifica la sesión.
   ========================================================= */
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn, signOut, usuarioActual } from "@/auth";
import { db } from "@/db";
import { profesionales } from "@/db/schema";
import { firmar, HEADER_FIRMA } from "@/lib/firma";
import { fetchConReintentos } from "@/lib/reintentos";
import { cambiarEstadoTurno, crearTurno, obtenerTurno } from "@/lib/turnos";
import { CambioEstadoSchema, erroresPorCampo, NuevoProfesionalSchema, NuevoTurnoSchema } from "@/lib/validaciones";

// valores: lo que escribió el usuario, para no borrarle el formulario si hay un error
export type EstadoFormulario = { errores?: Record<string, string>; mensaje?: string; ok?: boolean; valores?: Record<string, string> };

/* ---------- Reservar un turno (público) ---------- */
export async function reservarTurno(_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const valores = Object.fromEntries(formData) as Record<string, string>;
  const datos = NuevoTurnoSchema.safeParse(valores);
  if (!datos.success) return { errores: erroresPorCampo(datos.error), valores };

  const resultado = await crearTurno(datos.data, new Date());
  if (!resultado.ok) return { mensaje: resultado.error, valores };

  revalidatePath("/panel");
  // redirect corta la ejecución y lleva al usuario a la página del turno
  redirect(`/turno/${resultado.datos.id}?nuevo=1`);
}

/* ---------- Cambiar el estado de un turno (requiere sesión) ---------- */
export async function cambiarEstado(formData: FormData): Promise<void> {
  if (!(await usuarioActual())) redirect("/login");
  const datos = CambioEstadoSchema.safeParse(Object.fromEntries(formData));
  if (!datos.success) return;
  await cambiarEstadoTurno(datos.data.turnoId, datos.data.estado);
  revalidatePath("/panel");
}

/* ---------- Alta de profesional (requiere sesión) ---------- */
export async function crearProfesional(_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  if (!(await usuarioActual())) redirect("/login");
  const datos = NuevoProfesionalSchema.safeParse({
    ...Object.fromEntries(formData),
    dias: formData.getAll("dias"), // los checkbox llegan como varios valores con el mismo nombre
  });
  if (!datos.success) return { errores: erroresPorCampo(datos.error) };

  await db.insert(profesionales).values(datos.data);
  revalidatePath("/panel/profesionales");
  revalidatePath("/reservar");
  return { ok: true, mensaje: `${datos.data.nombre} ya recibe turnos` };
}

/* ---------- Pagar la seña (pasarela SIMULADA) ----------
   Hace lo mismo que haría Mercado Pago o Stripe: cuando el pago se aprueba,
   le manda a nuestra API un webhook firmado. Lo enviamos con reintentos. */
export async function pagarSena(turnoId: string): Promise<EstadoFormulario> {
  const turno = await obtenerTurno(turnoId);
  if (!turno) return { mensaje: "Turno no encontrado" };
  if (turno.pagado) return { ok: true, mensaje: "La seña ya estaba pagada" };
  if (turno.estado === "cancelado") return { mensaje: "El turno está cancelado" };

  const secreto = process.env.WEBHOOK_SECRET;
  if (!secreto) return { mensaje: "Falta configurar WEBHOOK_SECRET" };

  const evento = {
    id: `evt_${randomUUID()}`,
    tipo: "pago.aprobado",
    creado: Math.floor(Date.now() / 1000),
    datos: { turnoId, monto: turno.precioSena },
  };
  const cuerpo = JSON.stringify(evento);

  // La URL de nuestra propia API (sirve igual en local y en Vercel)
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  try {
    await fetchConReintentos(`${origen}/api/webhooks/pagos`, {
      method: "POST",
      headers: { "content-type": "application/json", [HEADER_FIRMA]: firmar(cuerpo, secreto) },
      body: cuerpo,
    });
  } catch (error) {
    console.error("[pagos] El webhook no se pudo entregar:", error);
    return { mensaje: "No pudimos confirmar el pago. Probá de nuevo." };
  }
  revalidatePath(`/turno/${turnoId}`);
  revalidatePath("/panel");
  return { ok: true, mensaje: "¡Pago aprobado! Tu turno quedó confirmado." };
}

/* ---------- Sesión ---------- */
export async function entrar(formData: FormData) {
  const proveedor = formData.get("proveedor") === "github" ? "github" : "demo";
  await signIn(proveedor, { redirectTo: "/panel" });
}

export async function salir() {
  await signOut({ redirectTo: "/" });
}
