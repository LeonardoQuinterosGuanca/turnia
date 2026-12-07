import { describe, expect, it } from "vitest";
import { aInstante, diaSemana, esSlotValido, generarSlots, horaAR, hoyAR, sumarDias, type Agenda } from "../src/lib/fechas";

const agenda: Agenda = { dias: [1, 2, 3, 4, 5], horaInicio: "09:00", horaFin: "10:00", duracionMin: 20 };
const antes = new Date("2026-12-01T00:00:00Z");

describe("fechas", () => {
  it("hoyAR usa UTC−3: a las 01:00 UTC todavía es el día anterior en Argentina", () => {
    expect(hoyAR(new Date("2026-12-10T01:00:00Z"))).toBe("2026-12-09");
    expect(hoyAR(new Date("2026-12-10T04:00:00Z"))).toBe("2026-12-10");
  });

  it("sumarDias cruza meses y años", () => {
    expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("diaSemana: el 9/12/2026 es miércoles (3)", () => {
    expect(diaSemana("2026-12-09")).toBe(3);
  });

  it("aInstante y horaAR son inversas", () => {
    const i = aInstante("2026-12-09", "09:40");
    expect(i.toISOString()).toBe("2026-12-09T12:40:00.000Z");
    expect(horaAR(i)).toBe("09:40");
  });
});

describe("generarSlots", () => {
  it("arma los horarios del día según la duración", () => {
    const slots = generarSlots({ fecha: "2026-12-09", agenda, ocupados: [], ahora: antes });
    expect(slots.map((s) => s.hora)).toEqual(["09:00", "09:20", "09:40"]);
    expect(slots.every((s) => s.libre)).toBe(true);
  });

  it("marca como ocupados los horarios con turno", () => {
    const slots = generarSlots({ fecha: "2026-12-09", agenda, ocupados: [aInstante("2026-12-09", "09:20")], ahora: antes });
    expect(slots.find((s) => s.hora === "09:20")?.libre).toBe(false);
  });

  it("no ofrece horarios en días no laborables ni feriados", () => {
    expect(generarSlots({ fecha: "2026-12-12", agenda, ocupados: [], ahora: antes })).toEqual([]); // sábado
    expect(generarSlots({ fecha: "2026-12-09", agenda, ocupados: [], ahora: antes, esFeriado: true })).toEqual([]);
  });

  it("no ofrece horarios que ya pasaron", () => {
    const ahora = aInstante("2026-12-09", "09:10");
    const slots = generarSlots({ fecha: "2026-12-09", agenda, ocupados: [], ahora });
    expect(slots.map((s) => s.hora)).toEqual(["09:20", "09:40"]);
  });

  it("esSlotValido rechaza horarios fuera de la grilla", () => {
    expect(esSlotValido(aInstante("2026-12-09", "09:20"), agenda, antes)).toBe(true);
    expect(esSlotValido(aInstante("2026-12-09", "09:25"), agenda, antes)).toBe(false);
    expect(esSlotValido(aInstante("2026-12-09", "10:00"), agenda, antes)).toBe(false);
  });
});
