import { z } from "zod";

// Verifica CUIT/CUIL: 11 dígitos con dígito verificador (módulo 11, pesos
// 5-4-3-2-7-6-5-4-3-2). Es aritmética, no un valor normativo.
export function cuitValido(cuit: string): boolean {
  if (!/^\d{11}$/.test(cuit)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(cuit[i]), 0);
  const resto = 11 - (suma % 11);
  const digito = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return digito === Number(cuit[10]);
}

// Acepta "30-12345678-9" o "30123456789" y lo normaliza a 11 dígitos.
export const cuitSchema = z
  .string()
  .transform((v) => v.replace(/[-\s]/g, ""))
  .refine(cuitValido, "CUIT inválido");

export const idParam = z.coerce.number().int().positive();

// DNI: se acepta con o sin puntos/espacios ("12.345.678") y se guarda solo con
// dígitos (7 u 8). Es lo que se usa para ingresar, así que siempre se normaliza.
export const normalizarDni = (v: string) => v.replace(/[.\s]/g, "");
export const dniSchema = z
  .string()
  .transform(normalizarDni)
  .refine((v) => /^[0-9]{7,8}$/.test(v), "DNI inválido: 7 u 8 números");
