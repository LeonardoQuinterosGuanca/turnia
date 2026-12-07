# Turnia · Turnos médicos online

Aplicación **full stack** para reservar turnos con profesionales de la salud. El paciente elige profesional, día y horario, paga la seña y el turno queda confirmado. El consultorio gestiona la agenda desde un panel con login.

![Pantalla de inicio de Turnia](docs/screenshot.png)

> Proyecto de portfolio. El pago es **simulado**: no se cobra nada.

## Qué muestra este proyecto

| Área | Dónde verlo |
| --- | --- |
| **TypeScript + React 19** | Componentes, props, estado, hooks (`useActionState`, `useEffect` con `AbortController`) en `src/app/reservar/reserva.tsx` |
| **Next.js 16 (App Router)** | Server Components, **Server Actions** (`src/app/actions.ts`), **API Routes** (`src/app/api/**`), Partial Prerendering con `<Suspense>` |
| **Node.js + API REST** | Endpoints con códigos HTTP correctos (200, 201, 400, 401, 404, 409) y validación con **Zod** |
| **SQL / PostgreSQL** | Tablas relacionadas con claves foráneas, `JOIN` de 3 tablas, `GROUP BY`, transacciones, **índices** (incluido un índice único parcial que impide reservar dos veces el mismo horario) y **migraciones** versionadas (`drizzle/`) |
| **API de terceros** | Feriados nacionales desde [ArgentinaDatos](https://argentinadatos.com/), cacheados por días, con *fallback* si la API se cae |
| **Webhooks** | La "pasarela de pagos" avisa por webhook firmado con **HMAC-SHA256**; el endpoint verifica la firma, rechaza firmas vencidas y es **idempotente** (el mismo evento dos veces no se procesa dos veces) |
| **OAuth** | Login del panel con **GitHub** vía Auth.js (+ acceso demo opcional) |
| **Reintentos y errores** | `fetchConReintentos`: *timeout*, backoff exponencial con *jitter*, respeta `Retry-After`, no reintenta errores 4xx |
| **Tests** | Vitest para fechas/horarios, reintentos y firma de webhooks (`tests/`) |

![Panel del consultorio](docs/panel.png)

## Turnia Voz: recepcionista con IA

En `/voz` atiende **Lía**, una recepcionista virtual: le hablás (o le escribís), entiende qué turno querés, consulta los horarios reales y lo reserva.

- **Modelo:** Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`, con `gemini-3.5-flash-lite` de respaldo) con el SDK oficial `@google/genai`, en el **plan gratis** de Google AI Studio.
- **Function calling:** el modelo no toca la base; elige una de tres herramientas (`listar_profesionales`, `consultar_disponibilidad`, `reservar_turno`) y el servidor la ejecuta con la misma lógica y las mismas validaciones Zod que la web (`src/lib/agente/herramientas.ts`).
- **Loop del agente** en `src/app/api/voz/route.ts`: manda la conversación, ejecuta las herramientas que pide Gemini, devuelve los resultados y repite hasta que responde sin herramientas (máximo 6 vueltas).
- **Streaming de punta a punta:** el texto llega en NDJSON y el navegador lo va leyendo **oración por oración** mientras sigue llegando el resto.
- **Voz natural con ElevenLabs:** cada oración se convierte en audio con `eleven_flash_v2_5` en `/api/voz/audio` (la API key nunca llega al navegador). Mientras suena una oración ya se descarga la siguiente, y el saludo viene grabado en `public/audio/saludo.mp3` para no gastar cupo.
- **Respaldo sin costo:** si ElevenLabs no está configurado, se termina el cupo o falla, Lía sigue hablando con `speechSynthesis` del navegador sin cortar la conversación. Para escuchar se usa la Web Speech API (Chrome y Edge; en otros navegadores se puede escribir).
- **Esferas animadas** en Canvas que reaccionan al volumen real: tu micrófono y el audio de Lía pasan por un `AnalyserNode` de Web Audio.
- **Guion de respaldo sin IA** (`src/lib/agente/guion.ts`): si Gemini no está configurado, se termina el cupo gratis del día o falla, Lía sigue atendiendo con una conversación de pasos fijos que entiende frases comunes ("el jueves a las 5", "con la dentista", emails dictados). Saca todos los datos que puede de cada frase y pregunta solo lo que falta (*slot filling*). Tiene tests.
- **Costo cero:** Gemini y ElevenLabs en sus planes gratis, con límites por visitante y por día para que el cupo alcance.


## Stack

Next.js 16 · React 19 · TypeScript · PostgreSQL (Neon en producción, PGlite en local) · Drizzle ORM · Auth.js · Zod · Vitest · Render

## Arquitectura

```
src/
├── app/
│   ├── page.tsx                 Landing
│   ├── reservar/                Reserva en 4 pasos (cliente + server action)
│   ├── turno/[id]/              Comprobante y pago de la seña
│   ├── panel/                   Agenda del consultorio (requiere login)
│   ├── actions.ts               Server Actions (reservar, cambiar estado, pagar…)
│   └── api/
│       ├── profesionales/       GET  lista de profesionales
│       ├── disponibilidad/      GET  horarios libres de un día
│       ├── turnos/              GET  agenda (auth) · POST crear turno
│       ├── webhooks/pagos/      POST aviso de la pasarela (firmado)
│       └── auth/[...nextauth]/  OAuth con GitHub
├── db/
│   ├── schema.ts                Tablas, relaciones e índices
│   └── index.ts                 Conexión: Postgres (pg) o PGlite
└── lib/
    ├── turnos.ts                Lógica de negocio y consultas SQL
    ├── fechas.ts                Generación de horarios (funciones puras)
    ├── feriados.ts              API externa de feriados
    ├── reintentos.ts            fetch con reintentos
    ├── firma.ts                 Firma HMAC de webhooks
    └── validaciones.ts          Esquemas Zod compartidos
```

**Flujo de pago:** el botón "Pagar seña" llama a una Server Action que simula la pasarela → la pasarela envía un `POST /api/webhooks/pagos` firmado → el endpoint verifica la firma, guarda el evento (su `id` es clave primaria, eso da la idempotencia) y, en la misma transacción, marca el turno como pagado y confirmado.

## Cómo correrlo en tu compu

Requisitos: Node.js 20 o superior. **No hace falta instalar PostgreSQL**: en local se usa PGlite (Postgres compilado a WebAssembly) y los datos quedan en la carpeta `.pglite`.

```bash
npm install
cp .env.example .env        # y completá AUTH_SECRET y WEBHOOK_SECRET
npx auth secret             # genera AUTH_SECRET (o cualquier texto largo al azar)
npm run db:setup            # aplica las migraciones y carga datos de ejemplo
npm run dev                 # http://localhost:3000
```

Con `DEMO_LOGIN=true` el panel tiene un botón **"Entrar como demo"**, así que no necesitás configurar GitHub para probarlo.

### Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Tests con Vitest |
| `npm run db:generate` | Genera una migración nueva a partir de `schema.ts` |
| `npm run db:migrate` | Aplica las migraciones pendientes |
| `npm run db:seed` | Carga profesionales y turnos de ejemplo |
| `npm run webhook:test -- <turnoId>` | Manda un webhook firmado, lo repite (idempotencia) y prueba una firma falsa |

### Variables de entorno

| Variable | Para qué |
| --- | --- |
| `DATABASE_URL` | Cadena de conexión de Postgres (Neon). Vacía = PGlite local |
| `AUTH_SECRET` | Secreto de Auth.js para firmar la sesión |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | OAuth App de GitHub (callback: `/api/auth/callback/github`) |
| `DEMO_LOGIN` | `true` para habilitar el acceso demo al panel |
| `WEBHOOK_SECRET` | Secreto compartido para firmar los webhooks de pago |
| `GEMINI_API_KEY` | API key de Gemini para el asistente de voz (opcional; sin ella, guion sin IA) |
| `GEMINI_MODEL` | Otro modelo de Gemini (opcional) |
| `ELEVENLABS_API_KEY` | Voz natural de Lía (opcional; sin ella usa la voz del navegador) |
| `ELEVENLABS_VOICE_ID` | Otra voz de ElevenLabs (opcional; por defecto Sarah) |

## API REST

```bash
# Profesionales
curl http://localhost:3000/api/profesionales

# Horarios de un día
curl "http://localhost:3000/api/disponibilidad?profesionalId=<uuid>&fecha=2026-12-15"

# Crear un turno → 201 (o 409 si el horario ya se ocupó)
curl -X POST http://localhost:3000/api/turnos \
  -H "content-type: application/json" \
  -d '{"profesionalId":"<uuid>","inicio":"2026-12-15T12:00:00.000Z","nombre":"Ana Pérez","email":"ana@ejemplo.com"}'

# Datos inválidos → 400 con el error de cada campo
# {"error":"Datos inválidos","detalles":{"email":"Ingresá un email válido"}}

# Agenda del día sin sesión → 401
curl http://localhost:3000/api/turnos?fecha=2026-12-15
```

**Webhook** `POST /api/webhooks/pagos` con header `x-turnia-firma: t=<timestamp>,v1=<hmac>`, donde la firma es `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<cuerpo>")`. Responde 401 si la firma no es válida o tiene más de 5 minutos.

## Deploy (Render + Neon)

El repo incluye un **Blueprint** de Render (`render.yaml`) que define el servicio y genera solos los secretos.

1. Crear una base en [Neon](https://neon.tech) y copiar la *connection string*.
2. En [Render](https://render.com): **New → Blueprint**, elegir este repo y pegar `DATABASE_URL` cuando la pida.
3. El build corre `npm run db:migrate` antes de `next build`: **las migraciones se aplican solas** en cada deploy.
4. Cargar los datos de ejemplo una vez: `DATABASE_URL=<neon> npm run db:seed`.
5. (Opcional) Login con GitHub: crear una OAuth App con callback `https://<tu-servicio>.onrender.com/api/auth/callback/github` y agregar `AUTH_GITHUB_ID` y `AUTH_GITHUB_SECRET` en Render.

> En el plan gratis de Render el servicio se "duerme" tras 15 minutos sin visitas: la primera carga puede tardar unos segundos.
> También funciona en Vercel: el script `vercel-build` aplica las migraciones antes del build.

---

Hecho por **Máximo** · [Portfolio](https://leonardoquinterosguanca.github.io/portfolio/)
