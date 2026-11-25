// Cliente de Prisma para los scripts (demo, verificación). Contra el pooler de
// Supabase desde lejos (p. ej. us-east-2), el pool por defecto (10 s de espera)
// se queda sin conexiones y tira P2024. Acá se amplía la espera y se acota el
// pool, sin tocar el DATABASE_URL del .env.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

export function crearCliente(): PrismaClient {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("Falta DATABASE_URL en el entorno (backend/.env).");
  const url = new URL(base);
  if (!url.searchParams.has("pool_timeout")) url.searchParams.set("pool_timeout", "60");
  if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "3");
  return new PrismaClient({ datasourceUrl: url.toString() });
}
