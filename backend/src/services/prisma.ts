import { PrismaClient } from "@prisma/client";

// Una sola instancia por proceso (en Vercel, por lambda). DATABASE_URL apunta al
// pooler en modo transacción de Supabase.
//
// Las transacciones interactivas vencen a los 5 s por defecto, y cada consulta es
// un viaje al pooler: con la base lejos (desarrollo desde otra región) un alta que
// clona roles se pasaba y fallaba con P2028 "Transaction not found". Se da margen;
// los services igual mantienen cada transacción corta.
export const prisma = new PrismaClient({
  transactionOptions: { timeout: 30_000, maxWait: 15_000 },
});
