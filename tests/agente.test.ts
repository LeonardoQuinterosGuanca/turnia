import { describe, expect, it } from "vitest";
import { Limitador, Presupuesto } from "../src/lib/agente/limites";
import { contextoDelDia } from "../src/lib/agente/prompt";
import { limpiarParaVoz, separarOraciones } from "../src/app/voz/habla";

describe("separarOraciones (para hablar mientras llega el streaming)", () => {
  it("devuelve las oraciones completas y guarda el resto", () => {
    expect(separarOraciones("Perfecto. Tengo el jueves a las diez. ¿Te sirve")).toEqual({
      oraciones: ["Perfecto.", "Tengo el jueves a las diez."],
      resto: "¿Te sirve",
    });
  });

  it("no corta en abreviaturas ni en horas con punto", () => {
    expect(separarOraciones("Con la Dra. Ruiz a las 10.30 hay lugar. ").oraciones).toEqual(["Con la Dra. Ruiz a las 10.30 hay lugar."]);
  });

  it("espera al espacio siguiente antes de cortar", () => {
    expect(separarOraciones("Listo.").oraciones).toEqual([]);
  });
});

describe("limpiarParaVoz", () => {
  it("saca markdown, emojis y links", () => {
    expect(limpiarParaVoz("**Listo** 🎉 mirá https://turnia.app  ya")).toBe("Listo mirá ya");
  });
});

describe("Limitador (ventana deslizante)", () => {
  it("corta al pasar el máximo y libera cuando pasa la ventana", () => {
    const l = new Limitador({ maximo: 2, ventanaMs: 1000 });
    expect(l.permitir("ip", 0)).toBe(true);
    expect(l.permitir("ip", 100)).toBe(true);
    expect(l.permitir("ip", 200)).toBe(false);
    expect(l.esperaSeg("ip", 200)).toBe(1);
    expect(l.permitir("otra-ip", 200)).toBe(true);
    expect(l.permitir("ip", 1001)).toBe(true);
  });
});

describe("contextoDelDia", () => {
  it("arma el calendario con el día de la semana y marca feriados", () => {
    const texto = contextoDelDia(new Date("2026-12-07T15:00:00Z"), [{ fecha: "2026-12-08", nombre: "Inmaculada Concepción de María", tipo: "inamovible" }]);
    expect(texto).toContain("lunes 2026-12-07 (hoy)");
    expect(texto).toContain("martes 2026-12-08 (feriado: Inmaculada Concepción de María)");
    expect(texto).toContain("jueves 2026-12-10");
  });
});

describe("Presupuesto", () => {
  it("descuenta por tamaño y se libera al pasar la ventana", () => {
    const p = new Presupuesto({ maximo: 100, ventanaMs: 1000 });
    expect(p.consumir(60, 0)).toBe(true);
    expect(p.consumir(50, 10)).toBe(false); // 110 > 100: no descuenta
    expect(p.consumir(40, 20)).toBe(true); // justo 100
    expect(p.consumir(1, 30)).toBe(false);
    expect(p.consumir(60, 1001)).toBe(true); // el primer uso ya venció
  });
});
