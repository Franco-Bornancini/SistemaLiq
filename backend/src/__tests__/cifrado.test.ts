import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { cifrar, descifrar, ErrorCifrado, mascara } from "../utils/cifrado";
import { armarCbu, bancoDeCbu, cbuValido } from "../validators/cbu";

beforeAll(() => {
  process.env.VETRIA_CLAVE_CIFRADO_K1 = randomBytes(32).toString("base64");
  process.env.VETRIA_CLAVE_CIFRADO_K2 = randomBytes(32).toString("base64");
  delete process.env.VETRIA_CLAVE_CIFRADO_ACTIVA;
});

describe("cifrado AES-256-GCM", () => {
  it("descifra lo que cifró", () => {
    const { valor, claveId } = cifrar("0110012340012345678901");
    expect(claveId).toBe("k1");
    expect(descifrar(valor, claveId)).toBe("0110012340012345678901");
  });
  it("el mismo texto cifra distinto cada vez (IV aleatorio)", () => {
    expect(cifrar("hola").valor).not.toBe(cifrar("hola").valor);
  });
  it("el valor guardado no contiene el texto en claro", () => {
    expect(cifrar("0110012340012345678901").valor).not.toContain("0110012340012345678901");
  });
  it("con otra clave no descifra (GCM autentica)", () => {
    const { valor } = cifrar("secreto", "k1");
    expect(() => descifrar(valor, "k2")).toThrow(ErrorCifrado);
  });
  it("un dato alterado no descifra", () => {
    const { valor, claveId } = cifrar("secreto");
    const [iv, tag, c] = valor.split(".");
    const alterado = [iv, tag, Buffer.from("otro-texto").toString("base64")].join(".");
    expect(() => descifrar(alterado, claveId)).toThrow(ErrorCifrado);
    expect(c.length).toBeGreaterThan(0);
  });
  it("permite rotar: lo cifrado con K1 se lee aunque la activa sea K2", () => {
    const viejo = cifrar("dato", "k1");
    process.env.VETRIA_CLAVE_CIFRADO_ACTIVA = "K2";
    try {
      const nuevo = cifrar("dato");
      expect(nuevo.claveId).toBe("k2");
      expect(descifrar(viejo.valor, viejo.claveId)).toBe("dato");
      expect(descifrar(nuevo.valor, nuevo.claveId)).toBe("dato");
    } finally {
      delete process.env.VETRIA_CLAVE_CIFRADO_ACTIVA;
    }
  });
  it("falla claro si falta la clave", () => {
    expect(() => cifrar("x", "k9")).toThrow(/Falta la clave de cifrado K9/);
  });
  it("la máscara muestra solo los últimos 4", () => expect(mascara("8901").endsWith("8901")).toBe(true));
});

describe("CBU", () => {
  const cbu = armarCbu("0110012", "3456789012345");
  it("acepta uno con ambos verificadores correctos", () => expect(cbuValido(cbu)).toBe(true));
  it("rechaza si cambia un dígito del primer bloque", () => {
    expect(cbuValido(`${cbu[0]}${(Number(cbu[1]) + 1) % 10}${cbu.slice(2)}`)).toBe(false);
  });
  it("rechaza si cambia un dígito de la cuenta", () => {
    expect(cbuValido(`${cbu.slice(0, 12)}${(Number(cbu[12]) + 1) % 10}${cbu.slice(13)}`)).toBe(false);
  });
  it("rechaza largo o caracteres inválidos", () => {
    expect(cbuValido(cbu.slice(1))).toBe(false);
    expect(cbuValido(`${cbu.slice(0, 21)}x`)).toBe(false);
  });
  it("el banco son los 3 primeros dígitos", () => expect(bancoDeCbu(cbu)).toBe("011"));
});
