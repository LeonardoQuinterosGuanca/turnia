/* =========================================================
   ESQUEMA DE LA BASE DE DATOS (PostgreSQL + Drizzle ORM)
   Cada pgTable es una tabla. Drizzle genera el SQL de las
   migraciones a partir de este archivo (npm run db:generate).
   ========================================================= */
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/* ---------- Tablas del negocio ---------- */

// Un enum de Postgres: la base de datos rechaza cualquier otro valor
export const estadoTurno = pgEnum("estado_turno", ["pendiente", "confirmado", "atendido", "cancelado"]);

export const profesionales = pgTable(
  "profesionales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    especialidad: text("especialidad").notNull(),
    // Agenda: días de la semana (0 = domingo … 6 = sábado), horario y duración de cada turno
    dias: integer("dias").array().notNull().default(sql`'{1,2,3,4,5}'`),
    horaInicio: text("hora_inicio").notNull().default("09:00"),
    horaFin: text("hora_fin").notNull().default("17:00"),
    duracionMin: integer("duracion_min").notNull().default(30),
    // Seña en pesos que se cobra al reservar
    precioSena: integer("precio_sena").notNull().default(5000),
    activo: boolean("activo").notNull().default(true),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("profesionales_especialidad_idx").on(t.especialidad)],
);

export const pacientes = pgTable("pacientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  // unique: un paciente por email (si vuelve a reservar, se reutiliza)
  email: text("email").notNull().unique(),
  telefono: text("telefono"),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
});

export const turnos = pgTable(
  "turnos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Relaciones (claves foráneas): cada turno pertenece a un profesional y a un paciente
    profesionalId: uuid("profesional_id")
      .notNull()
      .references(() => profesionales.id, { onDelete: "restrict" }),
    pacienteId: uuid("paciente_id")
      .notNull()
      .references(() => pacientes.id, { onDelete: "cascade" }),
    inicio: timestamp("inicio", { withTimezone: true }).notNull(),
    fin: timestamp("fin", { withTimezone: true }).notNull(),
    estado: estadoTurno("estado").notNull().default("pendiente"),
    pagado: boolean("pagado").notNull().default(false),
    motivo: text("motivo"),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Índice para buscar rápido los turnos de un día
    index("turnos_inicio_idx").on(t.inicio),
    index("turnos_paciente_idx").on(t.pacienteId),
    // Índice ÚNICO PARCIAL: un profesional no puede tener dos turnos activos a la misma hora.
    // Si dos personas reservan el mismo horario al mismo tiempo, la base rechaza la segunda.
    uniqueIndex("turnos_sin_superposicion")
      .on(t.profesionalId, t.inicio)
      .where(sql`${t.estado} <> 'cancelado'`),
  ],
);

// Registro de webhooks recibidos: el id del evento es la clave primaria,
// así un mismo evento nunca se procesa dos veces (idempotencia)
export const webhookEventos = pgTable("webhook_eventos", {
  id: text("id").primaryKey(),
  tipo: text("tipo").notNull(),
  turnoId: uuid("turno_id").references(() => turnos.id, { onDelete: "set null" }),
  payload: jsonb("payload").notNull(),
  recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Tablas de Auth.js (login con OAuth) ----------
   Son las que pide @auth/drizzle-adapter para guardar usuarios
   y las cuentas vinculadas (GitHub). */

export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<"oauth" | "oidc" | "email" | "webauthn">().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/* ---------- Tipos inferidos (TypeScript los saca del esquema) ---------- */
export type Profesional = typeof profesionales.$inferSelect;
export type Paciente = typeof pacientes.$inferSelect;
export type Turno = typeof turnos.$inferSelect;
export type EstadoTurno = (typeof estadoTurno.enumValues)[number];
