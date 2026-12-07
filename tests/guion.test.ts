import { describe, expect, it } from "vitest";
import {
  buscarProfesional,
  ESTADO_INICIAL,
  interpretarEmail,
  interpretarFecha,
  interpretarHora,
  interpretarNombre,
  normalizar,
  responderGuion,
  type Consultorio,
  type EstadoGuion,
} from "../src/lib/agente/guion";

// Lunes 7 de diciembre de 2026
const HOY = "2026-12-07";
const PROFESIONALES = [
  { id: "p1", nombre: "Dra. Valeria Ruiz", especialidad: "Odontología", dias: [1, 2, 3, 4, 5] },
  { id: "p2", nombre: "Dra. Lucía Herrera", especialidad: "Pediatría", dias: [1, 3, 5] },
];
const LIBRES = ["09:00", "09:30", "10:00", "17:00", "17:30"];

function consultorioFalso() {
  const reservas: unknown[] = [];
  const c: Consultorio = {
    hoy: HOY,
    profesionales: PROFESIONALES,
    async horariosLibres(id, fecha) {
      if (fecha === "2026-12-08") return { libres: [], nota: "Es feriado: Inmaculada Concepción" };
      const pro = PROFESIONALES.find((p) => p.id === id)!;
      return pro.dias.includes(new Date(`${fecha}T12:00:00Z`).getUTCDay()) ? { libres: LIBRES } : { libres: [] };
    },
    async reservar(datos) {
      reservas.push(datos);
      return { ok: true, turno: { id: "t1", profesional: "Dra. Valeria Ruiz", especialidad: "Odontología", dia: "jueves 10 de diciembre", hora: datos.hora } };
    },
  };
  return { c, reservas };
}

describe("interpretar frases", () => {
  it("fechas", () => {
    expect(interpretarFecha("manana", HOY)).toBe("2026-12-08");
    expect(interpretarFecha("pasado manana", HOY)).toBe("2026-12-09");
    expect(interpretarFecha("el jueves a la manana", HOY)).toBe("2026-12-10"); // "a la mañana" no es "mañana"
    expect(interpretarFecha("el lunes", HOY)).toBe("2026-12-14"); // hoy es lunes: el que viene
    expect(interpretarFecha("el 15", HOY)).toBe("2026-12-15");
    expect(interpretarFecha("el 3", HOY)).toBe("2027-01-03"); // ya pasó: mes que viene
    expect(interpretarFecha("5 de enero", HOY)).toBe("2027-01-05");
    expect(interpretarFecha("el 20/12", HOY)).toBe("2026-12-20");
    expect(interpretarFecha("quiero un turno", HOY)).toBeUndefined();
  });

  it("horas", () => {
    expect(interpretarHora(normalizar("a las 5"), LIBRES).hora).toBe("17:00");
    expect(interpretarHora(normalizar("a las 9 y media"), LIBRES).hora).toBe("09:30");
    expect(interpretarHora(normalizar("las diez"), LIBRES).hora).toBe("10:00");
    expect(interpretarHora(normalizar("el primero que tengas"), LIBRES).hora).toBe("09:00");
    expect(interpretarHora(normalizar("a las 11"), LIBRES)).toEqual({ pedida: "11:00", preferencia: undefined });
    // En modo estricto "el 10" es una fecha, no una hora
    expect(interpretarHora(normalizar("el 10"), LIBRES, { estricto: true }).hora).toBeUndefined();
  });

  it("profesional por especialidad, sinónimo o apellido", () => {
    expect(buscarProfesional(normalizar("Quiero ir a odontología"), PROFESIONALES)?.id).toBe("p1");
    expect(buscarProfesional(normalizar("me duele una muela"), PROFESIONALES)?.id).toBe("p1");
    expect(buscarProfesional(normalizar("para mi hijo"), PROFESIONALES)?.id).toBe("p2");
    expect(buscarProfesional(normalizar("con la doctora Herrera"), PROFESIONALES)?.id).toBe("p2");
    expect(buscarProfesional(normalizar("hola"), PROFESIONALES)).toBeUndefined();
  });

  it("emails dictados y nombres", () => {
    expect(interpretarEmail("ana punto perez arroba gmail punto com")).toBe("ana.perez@gmail.com");
    expect(interpretarEmail("mi mail es Juan_Gomez@Hotmail.com")).toBe("juan_gomez@hotmail.com");
    expect(interpretarEmail("no tengo")).toBeUndefined();
    expect(interpretarNombre("me llamo ana pérez")).toBe("Ana Pérez");
    expect(interpretarNombre("Ana")).toBeUndefined();
  });
});

describe("conversación con el guion", () => {
  it("reserva un turno de punta a punta", async () => {
    const { c, reservas } = consultorioFalso();
    const decir = async (estado: EstadoGuion, texto: string) => responderGuion(estado, texto, c);

    let r = await decir(ESTADO_INICIAL, "Hola, quiero un turno con la dentista el jueves a las 5");
    expect(r.estado).toMatchObject({ profesionalId: "p1", fecha: "2026-12-10", hora: "17:00", paso: "nombre" });

    r = await decir(r.estado, "Me llamo Ana Pérez");
    expect(r.estado.paso).toBe("email");
    r = await decir(r.estado, "ana punto perez arroba gmail punto com");
    expect(r.estado.paso).toBe("confirmar");
    expect(r.texto).toContain("ana punto perez arroba gmail punto com");

    r = await decir(r.estado, "Sí, dale");
    expect(r.estado.paso).toBe("listo");
    expect(r.turno?.id).toBe("t1");
    expect(reservas).toEqual([{ profesional_id: "p1", fecha: "2026-12-10", hora: "17:00", nombre: "Ana Pérez", email: "ana.perez@gmail.com" }]);
  });

  it("pregunta lo que falta y ofrece horarios", async () => {
    const { c } = consultorioFalso();
    let r = await responderGuion(ESTADO_INICIAL, "hola", c);
    expect(r.texto).toContain("odontología y pediatría");
    r = await responderGuion(r.estado, "pediatría", c);
    expect(r.texto).toContain("lunes, miércoles y viernes");
    r = await responderGuion(r.estado, "el miércoles", c);
    expect(r.estado.paso).toBe("hora");
    expect(r.texto).toContain("a las 9, 9 y media y 10");
    r = await responderGuion(r.estado, "a las 11", c);
    expect(r.texto).toContain("A las 11 no tengo lugar");
    r = await responderGuion(r.estado, "Ana Pérez", c);
    expect(r.texto).toContain("por ejemplo: a las 9");
    r = await responderGuion(r.estado, "las 10", c);
    expect(r.estado).toMatchObject({ hora: "10:00", paso: "nombre" });
  });

  it("si el día es feriado sugiere otro y acepta un sí", async () => {
    const { c } = consultorioFalso();
    let r = await responderGuion(ESTADO_INICIAL, "odontología mañana", c);
    expect(r.texto).toContain("es feriado");
    expect(r.estado.sugerida).toBe("2026-12-09");
    r = await responderGuion(r.estado, "sí", c);
    expect(r.estado).toMatchObject({ fecha: "2026-12-09", paso: "hora" });
  });
});
