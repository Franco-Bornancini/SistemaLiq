// Vetria es la plataforma, no un cliente: una empresa «de la casa» se reconoce como interna.
import { afterEach, describe, expect, it } from "vitest";
import { esEmpresaInterna, NOMBRE_PLATAFORMA } from "../services/plataforma";

afterEach(() => {
  delete process.env.EMPRESAS_INTERNAS_IDS;
});

describe("esEmpresaInterna", () => {
  it("reconoce «Vetria» sin importar mayúsculas, tildes ni espacios", () => {
    expect(esEmpresaInterna({ idempresa: 1, nmempresa: "vetria" })).toBe(true);
    expect(esEmpresaInterna({ idempresa: 1, nmempresa: "  VETRIA " })).toBe(true);
    expect(esEmpresaInterna({ nmempresa: "Vetriá" })).toBe(true);
  });
  it("no confunde una empresa cliente", () => {
    expect(esEmpresaInterna({ idempresa: 2, nmempresa: "Vetria Hogar SA" })).toBe(false);
    expect(esEmpresaInterna({ idempresa: 3, nmempresa: "Comercio Norte" })).toBe(false);
    expect(esEmpresaInterna({ nmempresa: null })).toBe(false);
  });
  it("EMPRESAS_INTERNAS_IDS marca otras empresas de prueba por id", () => {
    process.env.EMPRESAS_INTERNAS_IDS = "7, 9";
    expect(esEmpresaInterna({ idempresa: 9, nmempresa: "Pruebas QA" })).toBe(true);
    expect(esEmpresaInterna({ idempresa: 8, nmempresa: "Pruebas QA" })).toBe(false);
  });
  it("el nombre del espacio del equipo es «Plataforma Vetria»", () => {
    expect(NOMBRE_PLATAFORMA).toBe("Plataforma Vetria");
  });
});
