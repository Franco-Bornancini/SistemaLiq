import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { resolverAccesoEmpresas } from "./permisos.service";

// Acceso del personal de sistema (superadmin) a una empresa en la que NO tiene
// membresía. Queda en la auditoría de esa empresa como ACCESO_SOPORTE para que el
// cliente vea quién del soporte entró. No se registran datos, solo quién, cuándo,
// a qué empresa y desde qué ip.
//
// Deduplicado: una fila por usuario + empresa por ventana de una hora. Dos capas:
// una memoria del proceso (evita ir a la base en cada request; la mayoría de las
// requests de una sesión de soporte caen acá) y la propia base (sobrevive a un
// reinicio y a varias instancias). Registrar es parte del acceso: si la escritura
// falla, el acceso falla (500) en lugar de pasar sin dejar rastro.

export const VENTANA_ACCESO_SOPORTE_MS = 60 * 60 * 1000;

const recientes = new Map<string, number>();

function limpiar(ahora: number) {
  if (recientes.size < 500) return;
  for (const [k, hasta] of recientes) if (hasta <= ahora) recientes.delete(k);
}

// Solo para las pruebas: olvida la memoria del proceso.
export function olvidarAccesosSoporteRecientes() {
  recientes.clear();
}

export async function registrarAccesoSoporteSiCorresponde(usuario: Usuario, idempresa: number, ip?: string | null) {
  if (!usuario.esSuperadmin) return;
  const ahora = Date.now();
  const clave = `${usuario.idusuario}:${idempresa}`;
  if ((recientes.get(clave) ?? 0) > ahora) return;

  // ¿Es miembro (directo o por grupo)? Entonces es su trabajo normal, no soporte.
  const acceso = await resolverAccesoEmpresas(usuario.idusuario, false);
  if (acceso.has(idempresa)) {
    recientes.set(clave, ahora + VENTANA_ACCESO_SOPORTE_MS);
    limpiar(ahora);
    return;
  }

  const desde = new Date(ahora - VENTANA_ACCESO_SOPORTE_MS);
  const previo = await prisma.registroActividad.findFirst({
    where: { accion: "ACCESO_SOPORTE", idusuarioActor: usuario.idusuario, idempresa, createdAt: { gte: desde } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (previo) {
    recientes.set(clave, previo.createdAt.getTime() + VENTANA_ACCESO_SOPORTE_MS);
    return;
  }

  const empresa = await prisma.empresa.findFirst({ where: { idempresa }, select: { nmempresa: true } });
  await registrarActividad(prisma, usuario, "ACCESO_SOPORTE", "Empresas", idempresa, {
    idempresa,
    entidadNombre: empresa?.nmempresa ?? null,
    ip: ip ?? null,
  });
  recientes.set(clave, ahora + VENTANA_ACCESO_SOPORTE_MS);
  limpiar(ahora);
}
