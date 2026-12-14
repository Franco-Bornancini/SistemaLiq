import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { resolverAccesoEmpresas } from "./permisos.service";

// Acceso del equipo de Vetria a una empresa en la que NO es miembro:
//  - `superadmin`: el superadmin entra a cualquier empresa;
//  - `cartera`: un miembro del equipo entra a una empresa de su cartera;
//  - `lectura_global`: un miembro con alcance «todas en solo lectura» mira una empresa fuera de su cartera.
// Queda en la auditoría de esa empresa como ACCESO_EQUIPO para que el cliente vea quién de Vetria entró.
// No se registran datos de la empresa: quién, cuándo, a qué empresa, desde qué ip, y en `cambios` la
// modalidad y la vía de entrada.
//
// Deduplicado: una fila por usuario + empresa por ventana de una hora. Dos capas:
// una memoria del proceso (evita ir a la base en cada request; la mayoría de las
// requests de una sesión caen acá) y la propia base (sobrevive a un reinicio y a
// varias instancias). Registrar es parte del acceso: si la escritura falla, el
// acceso falla (500) en lugar de pasar sin dejar rastro.

export const VENTANA_ACCESO_EQUIPO_MS = 60 * 60 * 1000;

// lectura_global: miembro con alcance "todas las empresas en solo lectura" mirando una empresa fuera de su cartera.
export type ViaAccesoEquipo = "superadmin" | "cartera" | "lectura_global";

const recientes = new Map<string, number>();

function limpiar(ahora: number) {
  if (recientes.size < 500) return;
  for (const [k, hasta] of recientes) if (hasta <= ahora) recientes.delete(k);
}

// Solo para las pruebas: olvida la memoria del proceso.
export function olvidarAccesosEquipoRecientes() {
  recientes.clear();
}

export async function registrarAccesoEquipoSiCorresponde(usuario: Usuario, idempresa: number, via: ViaAccesoEquipo, ip?: string | null) {
  if (via === "superadmin" && !usuario.esSuperadmin) return;
  const ahora = Date.now();
  const clave = `${usuario.idusuario}:${idempresa}`;
  if ((recientes.get(clave) ?? 0) > ahora) return;

  // El superadmin que además es miembro REAL (directo o por grupo) hace su trabajo normal: no es acceso del equipo.
  // (Un miembro por cartera ya sabe que no es miembro: si no, no habría llegado por esta vía.)
  if (via === "superadmin") {
    const acceso = await resolverAccesoEmpresas(usuario.idusuario, false, { soloMembresia: true });
    if (acceso.has(idempresa)) {
      recientes.set(clave, ahora + VENTANA_ACCESO_EQUIPO_MS);
      limpiar(ahora);
      return;
    }
  }

  const desde = new Date(ahora - VENTANA_ACCESO_EQUIPO_MS);
  const previo = await prisma.registroActividad.findFirst({
    where: { accion: "ACCESO_EQUIPO", idusuarioActor: usuario.idusuario, idempresa, createdAt: { gte: desde } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (previo) {
    recientes.set(clave, previo.createdAt.getTime() + VENTANA_ACCESO_EQUIPO_MS);
    return;
  }

  const empresa = await prisma.empresa.findFirst({ where: { idempresa }, select: { nmempresa: true, modalidad: true } });
  await registrarActividad(prisma, usuario, "ACCESO_EQUIPO", "Empresas", idempresa, {
    idempresa,
    entidadNombre: empresa?.nmempresa ?? null,
    cambios: { modalidad: empresa?.modalidad ?? null, via },
    ip: ip ?? null,
  });
  recientes.set(clave, ahora + VENTANA_ACCESO_EQUIPO_MS);
  limpiar(ahora);
}
