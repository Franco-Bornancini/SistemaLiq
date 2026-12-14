// Persistencia del asistente SIN tablas nuevas: cada consulta deja una fila en registro_actividad (insert-only)
// marcada «asistido por IA». De esas mismas filas salen los contadores diarios de mensajes y de gasto.
// Decisión de privacidad: NO se guarda el texto de la pregunta ni de la respuesta (la auditoría es inmutable y
// podría contener datos de personas). Se guarda: pantalla, modelo, herramientas usadas, tokens, costo y largo.
import type { Usuario } from "@prisma/client";
import { prisma } from "../services/prisma";
import { registrarActividad } from "../services/auditoria.service";

export const ORIGEN_IA = "asistido_por_ia";
export const ENTIDAD_IA = "Asistente de IA (asistido por IA)";

export interface UsoDiario {
  mensajesUsuario: number;
  mensajesEmpresa: number;
  usdUsuario: number;
  usdEmpresa: number;
}

export interface RegistroConsulta {
  pantalla: string | null;
  modelo: string;
  herramientas: { nombre: string; ok: boolean }[];
  tokensEntrada: number;
  tokensSalida: number;
  costoUsd: number;
  ok: boolean;
  largoMensaje: number;
  ip?: string | null;
}

export interface AlmacenAsistente {
  usoDeHoy(idusuario: number, idempresa: number, ahora: Date): Promise<UsoDiario>;
  registrarConsulta(actor: Usuario, idempresa: number, r: RegistroConsulta): Promise<void>;
  rolYModalidad(idrol: number, idempresa: number): Promise<{ rol: string | null; modalidad: "TERCERIZADA" | "AUTOGESTION" | null; empresa?: string | null }>;
}

// Inicio del día calendario en Argentina (UTC-3 todo el año), como instante UTC.
export function inicioDelDia(ahora: Date): Date {
  const AR = 3 * 3600 * 1000;
  const local = new Date(ahora.getTime() - AR);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() + AR);
}

export const almacenReal: AlmacenAsistente = {
  async usoDeHoy(idusuario, idempresa, ahora) {
    const filas = await prisma.registroActividad.findMany({
      where: { idempresa, createdAt: { gte: inicioDelDia(ahora) }, cambios: { path: ["origen"], equals: ORIGEN_IA } },
      select: { idusuarioActor: true, cambios: true },
      take: 20_000,
    });
    const uso: UsoDiario = { mensajesUsuario: 0, mensajesEmpresa: 0, usdUsuario: 0, usdEmpresa: 0 };
    for (const f of filas) {
      const costo = Number((f.cambios as { costoUsd?: unknown } | null)?.costoUsd) || 0;
      uso.mensajesEmpresa++;
      uso.usdEmpresa += costo;
      if (f.idusuarioActor === idusuario) {
        uso.mensajesUsuario++;
        uso.usdUsuario += costo;
      }
    }
    return uso;
  },

  async registrarConsulta(actor, idempresa, r) {
    await registrarActividad(prisma, actor, "CONSULTA_SENSIBLE", "Modulos", actor.idusuario, {
      idempresa,
      entidadNombre: ENTIDAD_IA,
      ip: r.ip ?? null,
      cambios: { origen: ORIGEN_IA, textoGuardado: false, ...r, ip: undefined },
    });
  },

  async rolYModalidad(idrol, idempresa) {
    const [rol, emp] = await Promise.all([
      idrol > 0 ? prisma.rol.findUnique({ where: { idrol }, select: { nmrol: true } }) : null,
      prisma.empresa.findUnique({ where: { idempresa }, select: { modalidad: true, nmempresa: true } }),
    ]);
    return { rol: rol?.nmrol ?? null, modalidad: emp?.modalidad ?? null, empresa: emp?.nmempresa ?? null };
  },
};
