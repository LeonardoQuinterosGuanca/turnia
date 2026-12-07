/* =========================================================
   VOZ DEL NAVEGADOR (sin costo, sin servidores extra)
   - Escuchar: Web Speech API (SpeechRecognition). Chrome, Edge y Safari.
   - Hablar: speechSynthesis, con la mejor voz en español disponible.
   - Las respuestas llegan de a pedacitos (streaming): se habla oración
     por oración apenas se completa cada una, sin esperar al final.
   ========================================================= */

// La API de reconocimiento no viene en los tipos de TypeScript: definimos lo que usamos
type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } };
type EventoResultado = { resultIndex: number; results: ArrayLike<ResultadoVoz> };
export type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: EventoResultado) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

export function crearReconocedor(): Reconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, (new () => Reconocedor) | undefined>;
  const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Clase) return null;
  const r = new Clase();
  r.lang = "es-AR";
  r.continuous = false;
  r.interimResults = true;
  return r;
}

/** Elige la voz más natural en español: primero Argentina, después Latinoamérica, después España.
 *  Edge trae voces "Natural" (online) que suenan mucho mejor que las del sistema. */
export function elegirVoz(): SpeechSynthesisVoice | null {
  const voces = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
  if (voces.length === 0) return null;
  const puntaje = (v: SpeechSynthesisVoice) => {
    const lang = v.lang.toLowerCase();
    let p = lang === "es-ar" ? 30 : lang.startsWith("es-4") || ["es-mx", "es-us", "es-co", "es-cl", "es-uy"].includes(lang) ? 20 : 10;
    if (/natural|online|neural/i.test(v.name)) p += 50;
    if (/female|mujer|elena|dalia|paloma|sabina|helena|laura|elvira/i.test(v.name)) p += 5;
    return p;
  };
  return [...voces].sort((a, b) => puntaje(b) - puntaje(a))[0];
}

/** Saca lo que no se debe leer en voz alta (asteriscos, emojis, links) */
export function limpiarParaVoz(texto: string): string {
  return texto
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>~]/g, "")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Corta el texto acumulado en oraciones completas y devuelve lo que sobra */
export function separarOraciones(buffer: string): { oraciones: string[]; resto: string } {
  const oraciones: string[] = [];
  const regex = /[^.!?¿¡…]*[.!?…]+(\s+|$)/g;
  let ultimo = 0;
  for (const m of buffer.matchAll(regex)) {
    const fin = (m.index ?? 0) + m[0].length;
    // Solo cortamos si después viene un espacio (o es el final): evita cortar "10.30" o "Dr."
    if (/\s$/.test(m[0]) && !/\b(Dr|Dra|Lic|Sr|Sra)\.\s$/.test(m[0])) {
      const o = buffer.slice(ultimo, fin).trim();
      if (o) oraciones.push(o);
      ultimo = fin;
    }
  }
  return { oraciones, resto: buffer.slice(ultimo) };
}

type Frase = { texto: string; audio: Promise<Blob | null> | null };

/** Cola de frases para hablar en orden.
 *  - Con ElevenLabs: pide el audio de cada oración apenas llega (mientras suena la
 *    anterior ya se está descargando la siguiente) y lo reproduce por Web Audio,
 *    así la esfera de Lía se mueve con el volumen real de la voz.
 *  - Sin ElevenLabs (no configurado, sin cupo o con error): usa speechSynthesis.
 *  Avisa cuándo arranca y cuándo termina de hablar, y en cada palabra. */
export class Locutor {
  private cola: Frase[] = [];
  private hablando = false;
  private generacion = 0; // cambia en cada callar(): descarta lo que estaba en camino
  private control = new AbortController();
  private reproductor: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private analizador: AnalyserNode | null = null;
  private datos: Uint8Array<ArrayBuffer> | null = null;
  private sonando = false;
  silenciado = false;
  voz: SpeechSynthesisVoice | null = null;
  usarElevenLabs = false;
  /** Frases fijas con audio ya grabado (el saludo): no gastan cupo */
  audiosFijos: Record<string, string> = {};

  constructor(
    private avisos: { alEmpezar: () => void; alTerminar: () => void; enPalabra: () => void },
  ) {}

  /** Pregunta al servidor si la voz de ElevenLabs está disponible */
  async comprobar() {
    try {
      this.usarElevenLabs = (await fetch("/api/voz/audio")).ok;
    } catch {
      this.usarElevenLabs = false;
    }
  }

  decir(texto: string) {
    const limpio = limpiarParaVoz(texto);
    if (!limpio || this.silenciado) return;
    this.cola.push({ texto: limpio, audio: this.usarElevenLabs ? this.pedirAudio(limpio) : null });
    if (!this.hablando) void this.siguiente();
  }

  get ocupado() {
    return this.hablando || this.cola.length > 0;
  }

  /** Volumen actual de la voz de ElevenLabs (0 a 1), o null si no está sonando */
  nivel(): number | null {
    if (!this.sonando || !this.analizador || !this.datos) return null;
    this.analizador.getByteTimeDomainData(this.datos);
    let suma = 0;
    for (const v of this.datos) suma += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(suma / this.datos.length) * 4);
  }

  callar() {
    this.generacion++;
    this.control.abort(); // corta las descargas pendientes
    this.control = new AbortController();
    this.cola = [];
    this.hablando = false;
    this.sonando = false;
    this.reproductor?.pause();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }

  cerrar() {
    this.callar();
    void this.ctx?.close();
  }

  private async pedirAudio(texto: string): Promise<Blob | null> {
    const { signal } = this.control;
    const fijo = this.audiosFijos[texto];
    try {
      const res = fijo
        ? await fetch(fijo, { signal })
        : await fetch("/api/voz/audio", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto }), signal });
      if (!res.ok) throw new Error(`audio ${res.status}`);
      return await res.blob();
    } catch {
      // Sin cupo o con error: el resto de la sesión habla con la voz del navegador
      if (!signal.aborted && !fijo) this.usarElevenLabs = false;
      return null;
    }
  }

  private async siguiente() {
    const frase = this.cola.shift();
    if (!frase) {
      this.hablando = false;
      this.avisos.alTerminar();
      return;
    }
    const empezando = !this.hablando;
    this.hablando = true;
    const gen = this.generacion;
    const audio = frase.audio ? await frase.audio : null;
    if (gen !== this.generacion) return; // se interrumpió mientras se descargaba
    if (empezando) this.avisos.alEmpezar();
    const seguir = () => {
      if (gen === this.generacion) void this.siguiente();
    };
    if (audio) this.reproducir(audio, frase.texto, seguir);
    else this.hablarConNavegador(frase.texto, seguir);
  }

  private reproducir(audio: Blob, texto: string, listo: () => void) {
    const el = (this.reproductor ??= this.crearReproductor());
    const url = URL.createObjectURL(audio);
    const fin = (fallo: boolean) => {
      el.onended = el.onerror = null;
      URL.revokeObjectURL(url);
      this.sonando = false;
      // Si el navegador no pudo reproducir el MP3, la frase no se pierde
      if (fallo) this.hablarConNavegador(texto, listo);
      else listo();
    };
    el.onended = () => fin(false);
    el.onerror = () => fin(true);
    el.src = url;
    void this.ctx?.resume();
    this.sonando = true;
    el.play().catch(() => fin(true));
  }

  /** Un solo <audio> conectado a un AnalyserNode para medir el volumen */
  private crearReproductor() {
    const el = new Audio();
    try {
      const ctx = new AudioContext();
      const analizador = ctx.createAnalyser();
      analizador.fftSize = 512;
      ctx.createMediaElementSource(el).connect(analizador);
      analizador.connect(ctx.destination);
      this.ctx = ctx;
      this.analizador = analizador;
      this.datos = new Uint8Array(analizador.fftSize);
    } catch {
      // Sin Web Audio igual suena: solo la esfera no sigue el volumen
    }
    return el;
  }

  private hablarConNavegador(frase: string, listo: () => void) {
    if (typeof speechSynthesis === "undefined") return listo();
    const u = new SpeechSynthesisUtterance(frase);
    u.lang = this.voz?.lang ?? "es-AR";
    if (this.voz) u.voice = this.voz;
    u.rate = 1.05;
    u.onboundary = () => this.avisos.enPalabra();
    u.onend = listo;
    u.onerror = listo;
    speechSynthesis.speak(u);
  }
}
