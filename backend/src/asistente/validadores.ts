import { z } from "zod";

const idTexto = z.string().regex(/^\d{1,18}$/, "id inválido");

// Rutas de pantalla del frontend: letras, números, guiones, barras y «:» (ej. /liquidaciones/12/legajos/5).
const pantalla = z.string().trim().max(200).regex(/^[\w\-\/:.]*$/, "pantalla inválida");

export const mensajeSchema = z
  .object({
    mensaje: z.string().trim().min(1, "Escribí tu consulta").max(2000),
    pantalla: pantalla.optional(),
    // Ids de lo que el usuario está viendo (los pone el frontend; solo números).
    contexto: z.object({ idliquidacion: idTexto.optional(), idliquidacionlegajo: idTexto.optional(), idperiodo: idTexto.optional() }).strict().optional(),
    historial: z
      .array(z.object({ rol: z.enum(["usuario", "asistente"]), texto: z.string().max(4000) }).strict())
      .max(10)
      .default([]),
  })
  .strict();

export type EntradaMensaje = z.infer<typeof mensajeSchema>;
