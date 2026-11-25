import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Cifrado de columnas sensibles (CBU, alias) en la aplicación: AES-256-GCM con IV
// aleatorio por valor. La base nunca ve el dato en claro y la clave nunca está en
// la base. docs/modelo-de-datos.md §7.8.
//
// Formato guardado: base64(iv) "." base64(tag) "." base64(ciphertext)
//
// Claves: variables de entorno VETRIA_CLAVE_CIFRADO_<ID> (32 bytes en base64), por
// ejemplo VETRIA_CLAVE_CIFRADO_K1. VETRIA_CLAVE_CIFRADO_ACTIVA indica cuál usa el
// cifrado nuevo (por defecto "K1"). Cada fila guarda `clave_id`, así que se puede
// rotar: se agrega K2, se pone como activa, se recifra en segundo plano y recién
// después se retira K1. Descifrar siempre usa la clave con la que se cifró.

export class ErrorCifrado extends Error {}

function claveDe(id: string): Buffer {
  const crudo = process.env[`VETRIA_CLAVE_CIFRADO_${id.toUpperCase()}`];
  if (!crudo) throw new ErrorCifrado(`Falta la clave de cifrado ${id.toUpperCase()} (VETRIA_CLAVE_CIFRADO_${id.toUpperCase()})`);
  const clave = Buffer.from(crudo, "base64");
  if (clave.length !== 32) throw new ErrorCifrado(`La clave de cifrado ${id.toUpperCase()} tiene que ser de 32 bytes en base64`);
  return clave;
}

export function claveActiva(): string {
  return (process.env.VETRIA_CLAVE_CIFRADO_ACTIVA ?? "K1").toLowerCase();
}

export function cifrar(texto: string, claveId = claveActiva()): { valor: string; claveId: string } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", claveDe(claveId), iv);
  const cifrado = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { valor: [iv, tag, cifrado].map((b) => b.toString("base64")).join("."), claveId: claveId.toLowerCase() };
}

export function descifrar(valor: string, claveId: string): string {
  const partes = valor.split(".");
  if (partes.length !== 3) throw new ErrorCifrado("Valor cifrado con formato inválido");
  const [iv, tag, cifrado] = partes.map((p) => Buffer.from(p, "base64"));
  try {
    const decipher = createDecipheriv("aes-256-gcm", claveDe(claveId), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(cifrado), decipher.final()]).toString("utf8");
  } catch (e) {
    if (e instanceof ErrorCifrado) throw e;
    // Clave equivocada o dato alterado: GCM autentica, así que falla en vez de devolver basura.
    throw new ErrorCifrado("No se pudo descifrar: clave incorrecta o dato alterado");
  }
}

export function mascara(ultimos4: string): string {
  return `${"•".repeat(18)}${ultimos4}`;
}
