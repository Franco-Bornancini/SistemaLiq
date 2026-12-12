import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Una sola instancia por proceso (en Vercel, por lambda). DATABASE_URL apunta al
// pooler en modo transacción de Supabase (puerto 6543, pgbouncer=true).
//
// En ese modo Prisma manda BEGIN, DEALLOCATE ALL, la consulta y COMMIT: CUATRO
// viajes por consulta. Es lo correcto para serverless, pero un servidor local de
// larga vida, con la base en otra región, paga ~1 s por consulta en vez de ~0,2 s.
// Por eso, fuera de producción se usa el pooler en modo SESIÓN (mismo host, puerto
// 5432). Ahí cada conexión se reserva mientras viva el proceso, así que se acota el
// pool (el pooler admite pocas en total). VETRIA_POOLER=transaccion lo desactiva.
export function urlDeBase(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const cruda = env.DATABASE_URL;
  if (!cruda || env.VERCEL || env.NODE_ENV === "production" || env.VETRIA_POOLER === "transaccion") return cruda;
  const url = new URL(cruda);
  if (!url.hostname.endsWith(".pooler.supabase.com") || url.port !== "6543") return cruda;
  url.port = "5432";
  url.searchParams.delete("pgbouncer");
  if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "5");
  if (!url.searchParams.has("pool_timeout")) url.searchParams.set("pool_timeout", "30");
  return url.toString();
}

// Las transacciones interactivas vencen a los 5 s por defecto, y cada consulta es
// un viaje al pooler: con la base lejos (desarrollo desde otra región) un alta que
// clona roles se pasaba y fallaba con P2028 "Transaction not found". Se da margen;
// los services igual mantienen cada transacción corta.
//
// VETRIA_LOG_CONSULTAS=1 emite un evento por sentencia SQL (lo usa
// scripts/medir-rendimiento.ts para contar viajes a la base).
export const prisma = new PrismaClient({
  datasourceUrl: urlDeBase(),
  log: process.env.VETRIA_LOG_CONSULTAS ? [{ emit: "event", level: "query" }] : [],
  transactionOptions: { timeout: 30_000, maxWait: 15_000 },
});
