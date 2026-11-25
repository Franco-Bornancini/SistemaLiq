// BigInt no es serializable por JSON.stringify: los ids de negocio de VETRIA son
// BigInt, así que se serializan como string (no number, para no perder
// precisión). Importar una sola vez al arrancar (ver index.ts y app.ts).
declare global {
  interface BigInt {
    toJSON(): string;
  }
}

BigInt.prototype.toJSON = function (this: bigint) {
  return this.toString();
};

export {};
