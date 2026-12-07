"use client";
/* =========================================================
   ASISTENTE DE VOZ (componente cliente)
   Ciclo de una conversación por voz:
   escuchar (micrófono → texto) → pensar (POST /api/voz, streaming)
   → hablar (texto → voz, oración por oración) → volver a escuchar.
   También se puede escribir: el campo de texto usa el mismo camino.
   ========================================================= */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ACCIONES, SALUDO, UN_SEGUNDO, type EventoVoz, type TurnoCreado } from "@/lib/agente/eventos";
import type { EstadoGuion } from "@/lib/agente/guion";
import { crearReconocedor, elegirVoz, Locutor, separarOraciones, type Reconocedor } from "./habla";
import { Orbes, type Niveles } from "./orbes";

type Fase = "inicio" | "escuchando" | "pensando" | "hablando" | "pausa";
type Mensaje = { id: number; de: "lia" | "vos"; texto: string };

const ETIQUETAS: Record<Fase, string> = {
  inicio: "Lista para atenderte",
  escuchando: "Te escucho…",
  pensando: "Pensando…",
  hablando: "Lía está hablando",
  pausa: "En pausa",
};

export function Asistente() {
  const [fase, setFase] = useState<Fase>("inicio");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [parcial, setParcial] = useState("");
  const [accion, setAccion] = useState<string | null>(null);
  const [turnos, setTurnos] = useState<TurnoCreado[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [silencio, setSilencio] = useState(false);
  const [conVoz, setConVoz] = useState(true); // false si el navegador no reconoce voz
  const [texto, setTexto] = useState("");
  const [enGuion, setEnGuion] = useState(false); // true cuando Lía atiende sin IA (respaldo)

  const niveles = useRef<Niveles>({ lia: 0, vos: 0 });
  const faseRef = useRef<Fase>("inicio");
  const modoVoz = useRef(false); // true mientras la conversación por voz está activa
  const historial = useRef<unknown[]>([]);
  const guion = useRef<EstadoGuion | null>(null);
  const reconocedor = useRef<Reconocedor | null>(null);
  const locutor = useRef<Locutor | null>(null);
  const pedido = useRef<AbortController | null>(null);
  const respondiendo = useRef(false);
  const microfono = useRef<{ stream: MediaStream; ctx: AudioContext; analizador: AnalyserNode } | null>(null);
  const idMsg = useRef(0);
  const listaRef = useRef<HTMLOListElement>(null);

  const cambiarFase = (f: Fase) => {
    faseRef.current = f;
    setFase(f);
  };

  // --- Preparación: voz para hablar, reconocimiento y limpieza al salir ---
  useEffect(() => {
    const l = new Locutor({
      alEmpezar: () => cambiarFase("hablando"),
      alTerminar: () => {
        niveles.current.lia = 0;
        if (!respondiendo.current) despuesDeResponder();
      },
      enPalabra: () => {
        niveles.current.lia = 0.75 + Math.random() * 0.25;
      },
    });
    locutor.current = l;
    // Voz de ElevenLabs si el servidor la tiene configurada; el saludo ya viene grabado
    l.audiosFijos = { [SALUDO]: "/audio/saludo.mp3", [UN_SEGUNDO]: "/audio/un-segundo.mp3" };
    void l.comprobar();
    const cargarVoz = () => (l.voz = elegirVoz());
    if (typeof speechSynthesis !== "undefined") {
      cargarVoz();
      speechSynthesis.addEventListener("voiceschanged", cargarVoz);
    }
    const r = crearReconocedor();
    reconocedor.current = r;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se detecta una sola vez, al montar
    if (!r) setConVoz(false);

    // Mientras habla Lía, la esfera sigue el volumen real del audio (ElevenLabs)
    // o "respira" entre palabra y palabra (voz del navegador)
    const pulso = window.setInterval(() => {
      if (faseRef.current !== "hablando") return;
      niveles.current.lia = l.nivel() ?? Math.max(0.25, niveles.current.lia * 0.6);
    }, 50);

    return () => {
      window.clearInterval(pulso);
      if (typeof speechSynthesis !== "undefined") speechSynthesis.removeEventListener("voiceschanged", cargarVoz);
      l.cerrar();
      r?.abort();
      pedido.current?.abort();
      apagarMicrofono();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, []);

  // Baja la lista de mensajes al último
  useEffect(() => {
    listaRef.current?.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [mensajes, parcial, turnos]);

  // --- Micrófono: solo para medir el volumen y animar tu esfera ---
  async function prenderMicrofono() {
    if (microfono.current || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const analizador = ctx.createAnalyser();
      analizador.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analizador);
      microfono.current = { stream, ctx, analizador };
      const datos = new Uint8Array(analizador.fftSize);
      const medir = () => {
        if (!microfono.current) return;
        analizador.getByteTimeDomainData(datos);
        let suma = 0;
        for (const v of datos) suma += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(suma / datos.length);
        niveles.current.vos = faseRef.current === "escuchando" ? Math.min(1, rms * 5) : 0;
        requestAnimationFrame(medir);
      };
      medir();
    } catch {
      setError("No pude usar el micrófono. Revisá el permiso en la barra del navegador, o escribí tus mensajes.");
    }
  }

  function apagarMicrofono() {
    microfono.current?.stream.getTracks().forEach((t) => t.stop());
    void microfono.current?.ctx.close();
    microfono.current = null;
  }

  // --- Escuchar ---
  function escuchar(intentos = 0) {
    const r = reconocedor.current;
    if (!r || !modoVoz.current) return cambiarFase("pausa");
    let final = "";
    r.onresult = (e) => {
      let provisorio = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript;
        else provisorio += res[0].transcript;
      }
      setParcial(final + provisorio);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        modoVoz.current = false;
        setError("El navegador no me deja usar el micrófono. Podés escribir abajo.");
      }
    };
    r.onend = () => {
      setParcial("");
      const dicho = final.trim();
      if (dicho) return enviar(dicho);
      // Silencio: volvemos a escuchar un par de veces y después pausamos
      if (modoVoz.current && faseRef.current === "escuchando" && intentos < 2) return escuchar(intentos + 1);
      if (faseRef.current === "escuchando") cambiarFase("pausa");
    };
    try {
      r.start();
      cambiarFase("escuchando");
    } catch {
      // start() falla si ya estaba escuchando: no pasa nada
    }
  }

  function despuesDeResponder() {
    if (modoVoz.current) escuchar();
    else cambiarFase("pausa");
  }

  // --- Empezar / pausar ---
  async function empezar() {
    setError(null);
    modoVoz.current = conVoz;
    if (conVoz) await prenderMicrofono();
    if (mensajes.length === 0) {
      agregar("lia", SALUDO);
      if (!silencio) {
        locutor.current?.decir(SALUDO);
        return; // al terminar de saludar, alTerminar → escuchar()
      }
    }
    despuesDeResponder();
  }

  function pausar() {
    modoVoz.current = false;
    reconocedor.current?.abort();
    locutor.current?.callar();
    niveles.current = { lia: 0, vos: 0 };
    setParcial("");
    if (!respondiendo.current) cambiarFase("pausa");
  }

  function interrumpir() {
    locutor.current?.callar();
    niveles.current.lia = 0;
    if (!respondiendo.current) despuesDeResponder();
  }

  function nuevaConversacion() {
    pausar();
    pedido.current?.abort();
    historial.current = [];
    guion.current = null;
    setEnGuion(false);
    setMensajes([]);
    setTurnos([]);
    setError(null);
    setAccion(null);
    cambiarFase("inicio");
  }

  function agregar(de: Mensaje["de"], txt: string) {
    const id = ++idMsg.current;
    setMensajes((m) => [...m, { id, de, texto: txt }]);
    return id;
  }

  // --- Pensar: manda el mensaje y procesa la respuesta en streaming ---
  async function enviar(dicho: string) {
    if (respondiendo.current) return;
    reconocedor.current?.abort();
    locutor.current?.callar();
    setError(null);
    agregar("vos", dicho);
    cambiarFase("pensando");
    respondiendo.current = true;
    const control = new AbortController();
    pedido.current = control;
    let idLia: number | null = null;
    let buffer = "";
    let completo = "";
    let avisoEspera = false;

    const decirListo = (final: boolean) => {
      const { oraciones, resto } = separarOraciones(buffer);
      oraciones.forEach((o) => locutor.current?.decir(o));
      buffer = resto;
      if (final && buffer.trim()) {
        locutor.current?.decir(buffer);
        buffer = "";
      }
    };

    try {
      const res = await fetch("/api/voz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ historial: historial.current, texto: dicho, guion: guion.current }),
        signal: control.signal,
      });
      if (!res.ok || !res.body) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error ?? "No pude conectarme con el asistente");
      }
      const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pendiente = "";
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        pendiente += value;
        const lineas = pendiente.split("\n");
        pendiente = lineas.pop() ?? "";
        for (const linea of lineas) {
          if (!linea.trim()) continue;
          const e = JSON.parse(linea) as EventoVoz;
          if (e.t === "texto") {
            setAccion(null);
            completo += e.d;
            buffer += e.d;
            if (idLia === null) idLia = agregar("lia", completo);
            else {
              const id = idLia;
              const actual = completo;
              setMensajes((m) => m.map((x) => (x.id === id ? { ...x, texto: actual } : x)));
            }
            decirListo(false);
          } else if (e.t === "herramienta") {
            setAccion(ACCIONES[e.nombre] ?? "Trabajando");
            // Si todavía no dijo nada, avisa que está buscando (una sola vez por respuesta)
            if (!completo && !avisoEspera && !locutor.current?.ocupado) {
              avisoEspera = true;
              locutor.current?.decir(UN_SEGUNDO);
            }
            // Si ya había dicho algo antes de la herramienta, la próxima parte va en otro globo
            if (completo) {
              decirListo(true);
              idLia = null;
              completo = "";
            }
          } else if (e.t === "turno") {
            const turno = e.turno;
            setTurnos((t) => [...t, turno]);
          } else if (e.t === "historial") {
            historial.current = e.mensajes;
          } else if (e.t === "guion") {
            guion.current = e.estado;
            setEnGuion(true);
          } else if (e.t === "error") {
            throw new Error(e.mensaje);
          }
        }
      }
      decirListo(true);
    } catch (err) {
      if (control.signal.aborted) return;
      const mensaje = err instanceof Error ? err.message : "Algo salió mal";
      setError(mensaje);
      locutor.current?.decir(mensaje);
    } finally {
      respondiendo.current = false;
      setAccion(null);
      // Si no quedó nada por decir (o está silenciado), seguimos directo
      if (!locutor.current?.ocupado && !control.signal.aborted) despuesDeResponder();
    }
  }

  function alEscribir(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    setTexto("");
    if (mensajes.length === 0) agregar("lia", SALUDO);
    void enviar(t);
  }

  function alternarSilencio() {
    const s = !silencio;
    setSilencio(s);
    if (locutor.current) locutor.current.silenciado = s;
    if (s) interrumpir();
  }

  const activo = fase === "hablando" ? "lia" : fase === "escuchando" ? "vos" : null;
  const enCurso = fase === "escuchando" || fase === "pensando" || fase === "hablando";

  return (
    <div className="voz">
      <section className="escenario card" aria-label="Conversación por voz">
        <Orbes niveles={niveles} activo={activo} />
        <div className="escenario__nombres" aria-hidden="true">
          <p className={activo === "lia" ? "en-foco" : ""}>
            <strong>Lía</strong>
            <span>Recepción virtual</span>
          </p>
          <p className={activo === "vos" ? "en-foco" : ""}>
            <strong>Vos</strong>
            <span>Paciente</span>
          </p>
        </div>
        {enGuion && (
          <p className="escenario__modo" title="Se terminó el cupo gratis de la IA por hoy: Lía sigue con un guion fijo">
            Modo simple (sin IA)
          </p>
        )}
        <p className={`escenario__estado escenario__estado--${fase}`} role="status">
          {accion ? `${accion}…` : ETIQUETAS[fase]}
        </p>
        <div className="escenario__controles">
          {!enCurso ? (
            <button type="button" className="btn btn--primary btn--grande" onClick={empezar}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="12" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
              {fase === "inicio" ? (conVoz ? "Empezar a hablar" : "Empezar") : "Seguir hablando"}
            </button>
          ) : (
            <>
              {fase === "hablando" && (
                <button type="button" className="btn" onClick={interrumpir}>
                  Interrumpir
                </button>
              )}
              <button type="button" className="btn" onClick={pausar}>
                Pausar
              </button>
            </>
          )}
          <button type="button" className="btn btn--ghost btn--icono" onClick={alternarSilencio} aria-pressed={silencio} title={silencio ? "Activar la voz de Lía" : "Silenciar a Lía"}>
            {silencio ? "🔇" : "🔊"}
            <span className="sr-only">{silencio ? "Activar la voz de Lía" : "Silenciar a Lía"}</span>
          </button>
        </div>
        {!conVoz && <p className="escenario__aviso">Tu navegador no reconoce voz (probá con Chrome o Edge). Podés escribir abajo.</p>}
      </section>

      <section className="charla card" aria-label="Transcripción">
        <div className="charla__head">
          <h2>Transcripción</h2>
          {mensajes.length > 0 && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={nuevaConversacion}>
              Nueva conversación
            </button>
          )}
        </div>
        <ol className="charla__lista" ref={listaRef} aria-live="polite">
          {mensajes.length === 0 && <li className="charla__vacio">Tocá “Empezar a hablar” o escribí abajo. Probá: “Quiero un turno con odontología para el jueves”.</li>}
          {mensajes.map((m) => (
            <li key={m.id} className={`globo globo--${m.de}`}>
              <span className="globo__quien">{m.de === "lia" ? "Lía" : "Vos"}</span>
              {m.texto}
            </li>
          ))}
          {parcial && <li className="globo globo--vos globo--parcial">{parcial}</li>}
          {fase === "pensando" && !accion && (
            <li className="globo globo--lia globo--escribiendo" aria-label="Lía está pensando">
              <span />
              <span />
              <span />
            </li>
          )}
          {turnos.map((t) => (
            <li key={t.id} className="turno-creado">
              <span className="turno-creado__check" aria-hidden="true">
                ✓
              </span>
              <div>
                <strong>Turno reservado</strong>
                <span>
                  {t.profesional} · {t.especialidad}
                </span>
                <span>
                  {t.dia.charAt(0).toUpperCase() + t.dia.slice(1)} · {t.hora} h
                </span>
              </div>
              <Link href={`/turno/${t.id}?nuevo=1`} className="btn btn--primary btn--sm">
                Pagar seña
              </Link>
            </li>
          ))}
        </ol>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
        <form className="charla__form" onSubmit={alEscribir}>
          <label htmlFor="mensaje" className="sr-only">
            Escribí tu mensaje
          </label>
          <input id="mensaje" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="O escribí acá…" maxLength={500} autoComplete="off" />
          <button type="submit" className="btn btn--primary" disabled={!texto.trim() || fase === "pensando"}>
            Enviar
          </button>
        </form>
      </section>
    </div>
  );
}
