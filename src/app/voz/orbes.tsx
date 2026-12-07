"use client";
/* =========================================================
   ESFERAS ANIMADAS (Canvas 2D)
   Cada esfera reacciona al volumen de su voz: la de Lía con las
   palabras que va diciendo, la tuya con el micrófono (AnalyserNode).
   Los niveles llegan por una ref para no re-renderizar React 60 veces
   por segundo: el dibujo corre aparte, con requestAnimationFrame.
   ========================================================= */
import { useEffect, useRef } from "react";

export type Niveles = { lia: number; vos: number };

type Particula = { a: number; r: number; v: number; z: number };

const PALETAS = {
  lia: { core: [124, 92, 255], glow: [164, 139, 255], ring: [34, 184, 207] },
  vos: { core: [18, 163, 118], glow: [52, 211, 153], ring: [251, 191, 36] },
} as const;

const rgba = (c: readonly number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function Orbes({ niveles, activo }: { niveles: React.RefObject<Niveles>; activo: "lia" | "vos" | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const activoRef = useRef(activo);
  useEffect(() => {
    activoRef.current = activo;
  }, [activo]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const crearParticulas = () =>
      Array.from({ length: 70 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.sqrt(Math.random()), v: 0.2 + Math.random() * 0.8, z: Math.random() }));
    const particulas: Record<keyof Niveles, Particula[]> = { lia: crearParticulas(), vos: crearParticulas() };
    const suave: Niveles = { lia: 0, vos: 0 };
    let ancho = 0;
    let alto = 0;
    let frame = 0;

    const ajustar = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ancho = el.clientWidth;
      alto = el.clientHeight;
      el.width = ancho * dpr;
      el.height = alto * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(el);

    const esfera = (quien: keyof Niveles, cx: number, cy: number, radio: number, t: number) => {
      const p = PALETAS[quien];
      const nivel = suave[quien];
      const enFoco = activoRef.current === quien;
      const brillo = (activoRef.current && !enFoco ? 0.45 : 1) * (0.55 + nivel * 0.45);
      const r = radio * (1 + nivel * 0.08 + Math.sin(t * 1.6 + (quien === "lia" ? 0 : 2)) * 0.012);

      // Halo exterior
      const halo = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * (1.9 + nivel * 0.6));
      halo.addColorStop(0, rgba(p.glow, 0.35 * brillo));
      halo.addColorStop(1, rgba(p.glow, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Cuerpo de la esfera
      const cuerpo = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      cuerpo.addColorStop(0, rgba(p.glow, 0.28 * brillo));
      cuerpo.addColorStop(0.6, rgba(p.core, 0.12 * brillo));
      cuerpo.addColorStop(1, rgba(p.core, 0.05));
      ctx.fillStyle = cuerpo;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(p.glow, 0.55 * brillo);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Partículas que giran adentro y se agitan con la voz
      for (const q of particulas[quien]) {
        q.a += (0.003 + nivel * 0.03) * q.v;
        const rr = q.r * r * (0.85 + Math.sin(t * 3 + q.a * 4) * nivel * 0.12);
        const x = cx + Math.cos(q.a) * rr;
        const y = cy + Math.sin(q.a * 1.3) * rr * 0.92;
        ctx.fillStyle = rgba(q.z > 0.7 ? p.ring : p.glow, (0.25 + q.z * 0.6) * brillo);
        ctx.beginPath();
        ctx.arc(x, y, 0.6 + q.z * 1.4 + nivel * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Anillo orbital inclinado
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.35 + Math.sin(t * 0.4) * 0.08);
      ctx.strokeStyle = rgba(p.ring, (0.35 + nivel * 0.5) * brillo);
      ctx.lineWidth = 2 + nivel * 3;
      ctx.shadowColor = rgba(p.ring, 0.9);
      ctx.shadowBlur = 12 + nivel * 18;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.02, r * (0.22 + nivel * 0.12), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const dibujar = (ms: number) => {
      const t = quieto ? 0 : ms / 1000;
      const objetivo = niveles.current ?? { lia: 0, vos: 0 };
      // Suavizado: sube rápido y baja lento, como un vúmetro
      for (const k of ["lia", "vos"] as const) {
        const destino = Math.min(1, objetivo[k]);
        suave[k] += (destino - suave[k]) * (destino > suave[k] ? 0.35 : 0.06);
      }
      ctx.clearRect(0, 0, ancho, alto);
      const radio = Math.min(ancho / 6.2, alto / 2.9);
      esfera("lia", ancho * 0.3, alto / 2, radio, t);
      esfera("vos", ancho * 0.7, alto / 2, radio, t);
      if (!quieto) frame = requestAnimationFrame(dibujar);
    };
    frame = requestAnimationFrame(dibujar);
    // Con movimiento reducido igual redibujamos de vez en cuando para mostrar quién habla
    const intervalo = quieto ? window.setInterval(() => dibujar(0), 250) : 0;

    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(intervalo);
      observador.disconnect();
    };
  }, [niveles]);

  return <canvas ref={canvas} className="orbes" aria-hidden="true" />;
}
