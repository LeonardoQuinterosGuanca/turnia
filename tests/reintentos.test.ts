import { describe, expect, it, vi } from "vitest";
import { calcularEspera, ErrorHttp, esReintentable, fetchConReintentos } from "../src/lib/reintentos";

const respuesta = (status: number, headers: Record<string, string> = {}) => new Response(status === 204 ? null : "{}", { status, headers });

describe("reintentos", () => {
  it("esReintentable: 429 y 5xx sí, 4xx no", () => {
    expect(esReintentable(429)).toBe(true);
    expect(esReintentable(503)).toBe(true);
    expect(esReintentable(400)).toBe(false);
    expect(esReintentable(404)).toBe(false);
  });

  it("calcularEspera crece exponencialmente", () => {
    expect(calcularEspera(0, 300, 0.5)).toBe(300);
    expect(calcularEspera(1, 300, 0.5)).toBe(600);
    expect(calcularEspera(2, 300, 0.5)).toBe(1200);
  });

  it("reintenta ante un 503 y termina devolviendo la respuesta buena", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(respuesta(503)).mockResolvedValueOnce(respuesta(200));
    const esperar = vi.fn().mockResolvedValue(undefined);
    const res = await fetchConReintentos("https://x.test", {}, { fetchImpl, esperar });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(esperar).toHaveBeenCalledTimes(1);
  });

  it("respeta el header Retry-After", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(respuesta(429, { "retry-after": "2" })).mockResolvedValueOnce(respuesta(200));
    const esperar = vi.fn().mockResolvedValue(undefined);
    await fetchConReintentos("https://x.test", {}, { fetchImpl, esperar });
    expect(esperar).toHaveBeenCalledWith(2000);
  });

  it("no reintenta un 400 (el pedido está mal)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respuesta(400));
    await expect(fetchConReintentos("https://x.test", {}, { fetchImpl, esperar: async () => {} })).rejects.toBeInstanceOf(ErrorHttp);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("reintenta errores de red y, si se agotan los intentos, lanza el último", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(fetchConReintentos("https://x.test", {}, { fetchImpl, esperar: async () => {}, intentos: 3 })).rejects.toThrow("fetch failed");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
