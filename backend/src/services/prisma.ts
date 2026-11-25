import { PrismaClient } from "@prisma/client";

// Una sola instancia por proceso (en Vercel, por lambda). DATABASE_URL apunta al
// pooler en modo transacción de Supabase.
export const prisma = new PrismaClient();
