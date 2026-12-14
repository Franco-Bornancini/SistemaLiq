import { z } from "zod";

// Cuerpo de POST /simulaciones/liquidacion (docs/simulador-contrato.md): estricto, sin campos de más.
export const simulacionSchema = z
  .object({
    idconvenio: z.number().int().positive(),
    idcategoria: z.number().int().positive(),
    anios: z.number().int().min(0).max(60),
    horasSemanales: z.number().min(1).max(48),
    anio: z.number().int().min(2000).max(2100),
    mes: z.number().int().min(1).max(12),
  })
  .strict();

export type SimulacionInput = z.infer<typeof simulacionSchema>;
