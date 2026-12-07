import { describe, expect, it } from "vitest";
import { firmar, verificarFirma } from "../src/lib/firma";

const secreto = "whsec_prueba";
const cuerpo = JSON.stringify({ id: "evt_1", tipo: "pago.aprobado" });
const t = 1_800_000_000;

describe("firma de webhooks", () => {
  it("acepta una firma correcta", () => {
    expect(verificarFirma(cuerpo, firmar(cuerpo, secreto, t), secreto, t + 10)).toEqual({ valida: true });
  });

  it("rechaza si el cuerpo fue modificado", () => {
    const header = firmar(cuerpo, secreto, t);
    expect(verificarFirma(cuerpo.replace("aprobado", "rechazado"), header, secreto, t)).toMatchObject({ valida: false, motivo: "Firma inválida" });
  });

  it("rechaza si se firmó con otro secreto", () => {
    expect(verificarFirma(cuerpo, firmar(cuerpo, "otro", t), secreto, t).valida).toBe(false);
  });

  it("rechaza firmas viejas (más de 5 minutos)", () => {
    expect(verificarFirma(cuerpo, firmar(cuerpo, secreto, t), secreto, t + 301)).toMatchObject({ motivo: "Firma vencida" });
  });

  it("rechaza headers ausentes o mal formados", () => {
    expect(verificarFirma(cuerpo, null, secreto, t)).toMatchObject({ motivo: "Falta el header de firma" });
    expect(verificarFirma(cuerpo, "basura", secreto, t)).toMatchObject({ motivo: "Header de firma mal formado" });
    expect(verificarFirma(cuerpo, `t=${t},v1=abc`, secreto, t).valida).toBe(false);
  });
});
