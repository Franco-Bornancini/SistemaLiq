import { describe, expect, it } from "vitest";
import { urlDeBase } from "../services/prisma";

const URL_TRANSACCION = "postgresql://u:p@aws-0-us-east-2.pooler.supabase.com:6543/postgres?pgbouncer=true";

describe("urlDeBase", () => {
  it("fuera de producción pasa al pooler en modo sesión con el pool acotado", () => {
    const url = new URL(urlDeBase({ DATABASE_URL: URL_TRANSACCION })!);
    expect(url.port).toBe("5432");
    expect(url.searchParams.has("pgbouncer")).toBe(false);
    expect(url.searchParams.get("connection_limit")).toBe("5");
  });

  it("en producción, en Vercel o a pedido deja el modo transacción", () => {
    for (const extra of [{ NODE_ENV: "production" }, { VERCEL: "1" }, { VETRIA_POOLER: "transaccion" }]) {
      expect(urlDeBase({ DATABASE_URL: URL_TRANSACCION, ...extra })).toBe(URL_TRANSACCION);
    }
  });

  it("no toca una base que no es el pooler de Supabase", () => {
    const local = "postgresql://u:p@localhost:6543/vetria";
    expect(urlDeBase({ DATABASE_URL: local })).toBe(local);
  });
});
