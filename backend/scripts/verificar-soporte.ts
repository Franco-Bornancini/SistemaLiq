// Prueba de punta a punta de las DOS RAMAS (docs/modelo-dos-ramas.md), con login real por HTTP
// (cuentas reales de Supabase Auth):
//
//  Rama 1, equipo de Vetria: miembros con cartera y módulos propios.
//    - TERCERIZADA: el equipo liquida (opera) en las empresas de su cartera, dentro de sus módulos.
//    - AUTOGESTION: el equipo da soporte: solo lectura, y cada entrada queda como ACCESO_EQUIPO.
//    - No ve empresas fuera de su cartera ni módulos que no tiene; una fila de empresa no cubre al resto del grupo.
//    - Panel de cartera (solo agregados), altas con módulos (con chequeo previo) y de grupos, sin ser superadmin.
//  Rama 2, empresas cliente: los módulos los marca Vetria y la empresa asigna roles solo dentro de lo habilitado.
//
// Borra todo lo que crea. Uso: npm run db:soporte   (requiere SUPABASE_SERVICE_ROLE_KEY)

import { prisma } from "../src/services/prisma";
import { armarCbu } from "../src/validators/cbu";
import { olvidarAccesosEquipoRecientes } from "../src/services/accesoEquipo.service";
import { altaMiembro, check, creadosAuth, crearEntorno, cuitPrueba, emailsCreados, idsEmpresas, idsGrupos, limpiar, mostrar, PASSWORD, sufijo, type Entorno } from "./harness-http";

type Resp = { status: number; json: any };
const orden = (xs: number[]) => [...xs].sort((a, b) => a - b).join();

async function main() {
  let e: Entorno | undefined;
  try {
    e = await crearEntorno();
    const { su, A1, B1, grupoA, grupoB } = e;
    const n = Date.now() % 9000000;
    const ids = (r: Resp) => (r.json as Array<{ idempresa: number }>).map((x) => x.idempresa).sort((a, b) => a - b);

    const miembro = async (nm: string, config: object) => {
      const m = await altaMiembro(su, nm, config);
      return { email: m.email, r: { status: m.status, json: m.json }, idusuario: m.idusuario };
    };
    const activar = (idgrupo: number, codigos: string[]) => Promise.all(codigos.map((codigoModulo) => su.req("PUT", "/modulos/activaciones", { body: { codigoModulo, idgrupo, activo: true } })));

    // === Plantillas ===================================================================================
    const plantilla = async (nm: string) =>
      (await prisma.rol.findFirst({ where: { nmrol: nm, idempresa: null, deletedAt: null }, include: { rolPermisos: { where: { deletedAt: null }, include: { permiso: true } } } })) ?? null;
    const claves = (r: Awaited<ReturnType<typeof plantilla>>) => (r?.rolPermisos ?? []).map((x) => x.permiso.clave);
    check((await plantilla("Soporte de liquidación")) === null && (await plantilla("Administrador de cuenta")) === null, 'Los roles "Soporte de liquidación" y "Administrador de cuenta" ya no existen');
    const rolEquipo = await plantilla("Equipo de Vetria");
    const rolColab = await plantilla("Colaborador");
    check(rolEquipo?.ambito === "EQUIPO" && claves(rolEquipo).includes("liquidaciones.calcular") && claves(rolEquipo).includes("usuarios.crear") && !claves(rolEquipo).some((c) => /^(empresas|grupos)\.(crear|editar|eliminar)$/.test(c) || c === "modulos.editar"), 'Plantilla "Equipo de Vetria": operativa, sin plataforma');
    check(rolColab?.ambito === "EMPRESA" && claves(rolColab).sort().join() === "portal.ver_perfil,portal.ver_recibo", 'Plantilla "Colaborador" reservada: solo ver su recibo y su información');
    const rolesA1 = ((await su.req("GET", "/roles", { empresa: A1 })).json as Array<{ nmrol: string }>).map((r) => r.nmrol);
    check(rolesA1.includes("Colaborador") && !rolesA1.includes("Equipo de Vetria") && !rolesA1.includes("Soporte de liquidación"), "Cada empresa recibe la copia de Colaborador y NO la del equipo");

    // Tercer grupo, fuera de toda cartera.
    const gC = await su.req("POST", "/grupos", { body: { nmgrupo: `__e2e C ${sufijo}` } });
    idsGrupos.push(gC.json.idgrupo);
    const grupoC: number = gC.json.idgrupo;
    const C1 = (await su.req("POST", "/empresas", { body: { idgrupo: grupoC, nmempresa: `__e2e C1 ${sufijo}`, razonSocial: "C1 S.A.", cuit: cuitPrueba(n + 5) } })).json.idempresa as number;
    idsEmpresas.push(C1);
    // Grupo A: tercerizado (equipo liquida). Grupo B: autogestión, con una segunda empresa que NO estará en la cartera.
    const A1ed = (await su.req("GET", `/empresas/${A1}`)).json;
    await su.req("PUT", `/empresas/${A1}`, { body: { idgrupo: grupoA, nmempresa: A1ed.nmempresa, razonSocial: A1ed.razonSocial, cuit: A1ed.cuit, modalidad: "TERCERIZADA" } });
    const B2 = (await su.req("POST", "/empresas", { body: { idgrupo: grupoB, nmempresa: `__e2e B2 ${sufijo}`, razonSocial: "B2 S.A.", cuit: cuitPrueba(n + 6) } })).json.idempresa as number;
    idsEmpresas.push(B2);
    await activar(grupoA, ["LIQUIDACION", "PRESENTISMO", "IMPORTACION", "REPORTES", "LEGAJOS"]);
    await activar(grupoB, ["LIQUIDACION", "PRESENTISMO", "IMPORTACION", "REPORTES", "LEGAJOS"]);
    await activar(grupoC, ["LIQUIDACION"]);

    // =====================================================================================
    // RAMA 1: EQUIPO DE VETRIA
    // =====================================================================================
    const m1 = await miembro("m1", { modulos: ["LIQUIDACION", "PRESENTISMO"], cartera: { grupos: [grupoA], empresas: [B1] } });
    check(m1.r.status === 201 && m1.r.json.modulos.join() === "LIQUIDACION,PRESENTISMO" && m1.r.json.cartera.grupos[0].idgrupo === grupoA && m1.r.json.cartera.empresas[0].idempresa === B1, "El superadmin da de alta a un miembro con módulos y cartera", `HTTP ${m1.r.status} ${JSON.stringify(m1.r.json)}`);
    const A2 = (await su.req("POST", "/empresas", { body: { idgrupo: grupoA, nmempresa: `__e2e A2 ${sufijo}`, razonSocial: "A2 S.A.", cuit: cuitPrueba(n + 7), modalidad: "TERCERIZADA" } })).json.idempresa as number;
    idsEmpresas.push(A2);

    // Solo el superadmin administra el equipo.
    const adminA = await e.alta(su, A1, "adminA", e.rol(A1, "Administrador de empresa"));
    const cAdminA = await e.login(adminA.email);
    check((await cAdminA.req("GET", "/equipo")).status === 403 && (await cAdminA.req("POST", "/equipo", { body: {} })).status === 403, "Un administrador de empresa no administra el equipo (403)");
    check((await su.req("POST", "/equipo", { body: { nmusuario: "x.x", nombreCompleto: "x", email: "x@vetria-test.invalid", password: PASSWORD, modulos: ["INEXISTENTE"], cartera: { grupos: [], empresas: [] } } })).status === 400, "Módulos inexistentes en la config: 400");
    check((await su.req("POST", "/equipo", { body: { nmusuario: "x.x", nombreCompleto: "x", email: "x@vetria-test.invalid", password: PASSWORD, modulos: [], cartera: { grupos: [999999], empresas: [] } } })).status === 400, "Grupo inexistente en la cartera: 400");

    const c1 = await e.login(m1.email);
    const me1 = (await c1.req("GET", "/auth/me")).json.usuario;
    check(me1.equipo && me1.equipo.modulos.join() === "LIQUIDACION,PRESENTISMO" && me1.equipo.nmrol === "Equipo de Vetria", "/auth/me trae `equipo` con sus módulos");
    check(me1.empresas.map((x: any) => x.idempresa).sort((a: number, b: number) => a - b).join() === orden([A1, A2, B1]), "/auth/me: solo las empresas de la cartera (grupo A completo + B1)", me1.empresas.map((x: any) => x.idempresa).join());
    const eA1 = me1.empresas.find((x: any) => x.idempresa === A1);
    const eB1 = me1.empresas.find((x: any) => x.idempresa === B1);
    check(eA1.acceso === "equipo" && eA1.soloLectura === false && eB1.soloLectura === true, "Tercerizada: opera; autogestión: solo lectura (`acceso`, `soloLectura`)");
    check(eA1.modulos.join() === "LIQUIDACION,PRESENTISMO", "Módulos efectivos = los de la empresa ∩ los del miembro", eA1.modulos.join());
    check(eA1.permisos.includes("liquidaciones.calcular") && !eA1.permisos.includes("importaciones.importar") && !eA1.permisos.includes("reportes.ver"), "Permisos efectivos sin los de módulos que no tiene");
    check(!eB1.permisos.some((p: string) => !p.endsWith(".ver") && p !== "legajos.ver_remuneracion") && !eB1.permisos.includes("recibos.ver") && !eB1.permisos.includes("auditoria.ver"), "En autogestión solo permisos de lectura, sin recibos ni auditoría");
    check(me1.esSuperadmin === false && me1.grupos.length === 0, "Su acceso no es membresía: no figura en `grupos`");

    // Aislamiento de empresas.
    check(ids(await c1.req("GET", "/empresas")).join() === orden([A1, A2, B1]), "GET /empresas: solo su cartera");
    check((await c1.req("GET", `/empresas/${B2}`)).status === 404 && (await c1.req("GET", `/empresas/${C1}`)).status === 404, "Una empresa fuera de la cartera: 404 (también otra del mismo grupo que una fila de empresa suelta)");
    check((await c1.req("GET", "/legajos", { empresa: B2 })).status === 403 && (await c1.req("GET", "/legajos", { empresa: C1 })).status === 403, "X-Empresa-Id fuera de la cartera: 403");
    const gruposM1 = ((await c1.req("GET", "/grupos")).json as Array<{ idgrupo: number }>).map((g) => g.idgrupo).sort((a, b) => a - b);
    check(gruposM1.join() === orden([grupoA, grupoB]), "GET /grupos: los de su cartera (no el C)", gruposM1.join());

    // Módulos.
    check((await c1.req("GET", "/modulos/activos", { empresa: A1 })).json.join() === "LIQUIDACION,PRESENTISMO", "GET /modulos/activos: solo los suyos");
    check((await c1.req("GET", "/novedades", { empresa: A1 })).status === 200 && (await c1.req("GET", "/liquidaciones", { empresa: A1 })).status === 200, "Con sus módulos (presentismo, liquidación) trabaja");
    check((await c1.req("GET", "/importaciones", { empresa: A1 })).status === 403, "Importación está habilitada para el cliente pero no para él: 403");
    check((await c1.req("GET", "/liquidaciones/1/resumen", { empresa: A1 })).status === 403, "Reportes tampoco: 403");

    // TERCERIZADA: opera.
    const persona = { apellido: "Equipo", nombre: "Prueba", nroDocumento: String(20000000 + n), cuil: cuitPrueba(n + 20, "20"), telefono: "111" };
    const leg = await c1.req("POST", "/legajos", { empresa: A1, body: { persona, legajo: { fechaIngreso: "2024-01-01" } } });
    check(leg.status === 201, "TERCERIZADA: el equipo carga un legajo", `HTTP ${leg.status} ${JSON.stringify(leg.json)}`);
    const per = await c1.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 9 } });
    check(per.status === 201, "TERCERIZADA: abre el período", `HTTP ${per.status}`);
    const cuerpoCli = (idrol: number) => ({ nmusuario: `e2e.cli.${sufijo}`, nombreCompleto: "Cliente", email: `e2e.cli.${sufijo}@vetria-test.invalid`, idrol, password: PASSWORD });
    check((await c1.req("POST", "/usuarios", { empresa: A1, body: cuerpoCli(e.rol(A1, "Operador de novedades")) })).status === 403, "TERCERIZADA: no puede dar un rol con permisos de un módulo que no tiene (importación): anti-escalada");
    const rolCli = await su.req("POST", "/roles", { empresa: A1, body: { nmrol: "Solo consulta", permisos: ["legajos.ver", "novedades.ver"] } });
    check((await c1.req("POST", "/usuarios", { empresa: A1, body: cuerpoCli(rolCli.json.idrol) })).status === 201, "TERCERIZADA: da de alta al usuario del cliente con un rol que sí puede otorgar");
    emailsCreados.push(`e2e.cli.${sufijo}@vetria-test.invalid`);
    const uCli = await prisma.usuario.findFirst({ where: { email: `e2e.cli.${sufijo}@vetria-test.invalid` } });
    if (uCli?.authId) creadosAuth.push(uCli.authId);
    const usrsA1 = (await cAdminA.req("GET", "/usuarios", { empresa: A1 })).json as Array<any>;
    check(!usrsA1.some((u) => u.nmusuario === `e2e.m1.${sufijo}`), "El miembro del equipo NO figura entre los usuarios del cliente (no es miembro)");

    // AUTOGESTION: soporte (solo lectura).
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const cAdminB = await e.login(adminB.email);
    const personaB = { apellido: "Soporte", nombre: "Prueba", nroDocumento: String(30000000 + n), cuil: cuitPrueba(n + 21, "20"), telefono: "222" };
    const legB = await cAdminB.req("POST", "/legajos", { empresa: B1, body: { persona: personaB, legajo: { fechaIngreso: "2024-01-01" } } });
    const cbu = armarCbu("0110012", "3456789012345");
    const cta = await cAdminB.req("POST", `/legajos/${legB.json.idlegajo}/cuentas`, { empresa: B1, body: { cbu, vigenteDesde: "2026-01-01" } });
    check(legB.status === 201 && cta.status === 201, "AUTOGESTION: el admin del cliente carga su legajo con cuenta bancaria");
    const idl = legB.json.idlegajo;
    for (const [ruta, nombre] of [["/legajos", "legajos"], [`/legajos/${idl}`, "detalle de legajo"], ["/novedades", "novedades"], ["/periodos", "períodos"], ["/liquidaciones", "liquidaciones"], ["/usuarios", "usuarios"], ["/roles", "roles"], ["/catalogos/puestos", "catálogos"]] as const) {
      const r = await c1.req("GET", ruta, { empresa: B1 });
      check(r.status === 200, `AUTOGESTION: el equipo MIRA ${nombre}`, `HTTP ${r.status}`);
    }
    const ver = JSON.stringify((await c1.req("GET", `/legajos/${idl}`, { empresa: B1 })).json);
    check(!ver.includes(cbu) && ver.includes(cbu.slice(-4)), "...el CBU llega enmascarado");
    const intentos: Array<[string, string, unknown]> = [
      ["POST", "/legajos", { persona: { ...personaB, cuil: cuitPrueba(n + 22, "20"), nroDocumento: String(40000000 + n) }, legajo: { fechaIngreso: "2024-01-01" } }],
      ["PUT", `/legajos/${idl}/persona`, { ...personaB, telefono: "999" }],
      ["DELETE", `/legajos/${idl}`, undefined],
      ["POST", `/legajos/${idl}/cuentas`, { cbu, vigenteDesde: "2026-02-01" }],
      ["POST", "/periodos", { anio: 2026, mes: 9 }],
      ["POST", "/liquidaciones", {}],
      ["POST", "/usuarios", { nmusuario: "x.x", nombreCompleto: "x", email: "x@vetria-test.invalid", idrol: 1, password: PASSWORD }],
      ["POST", "/roles", { nmrol: "x", permisos: [] }],
      ["GET", `/legajos/${idl}/cuentas/${cta.json.idlegajocuenta}/cbu`, undefined],
      ["GET", "/auditoria", undefined],
      ["GET", "/liquidaciones/1/legajos/1/recibo.pdf", undefined],
    ];
    for (const [m, ruta, body] of intentos) {
      const r = await c1.req(m, ruta, { empresa: B1, body });
      check(r.status === 403 || r.status === 404, `AUTOGESTION: el equipo NO puede ${m} ${ruta}`, `HTTP ${r.status}`);
    }
    check((await prisma.persona.count({ where: { idempresa: B1, deletedAt: null } })) === 1, "...y no se escribió nada en la empresa autogestionada");

    // Auditoría ACCESO_EQUIPO.
    const idM1 = m1.idusuario;
    const contar = (idempresa: number, idusuario: number) => prisma.registroActividad.count({ where: { accion: "ACCESO_EQUIPO", idempresa, idusuarioActor: idusuario } });
    check((await contar(A1, idM1)) === 1 && (await contar(B1, idM1)) === 1, "Cada empresa de la cartera deja UN ACCESO_EQUIPO pese a decenas de requests", `${await contar(A1, idM1)}/${await contar(B1, idM1)}`);
    check((await contar(C1, idM1)) === 0 && (await contar(B2, idM1)) === 0, "Lo que no pudo ver no deja registro de acceso");
    const filaB1 = await prisma.registroActividad.findFirst({ where: { accion: "ACCESO_EQUIPO", idempresa: B1, idusuarioActor: idM1 } });
    const filaA1 = await prisma.registroActividad.findFirst({ where: { accion: "ACCESO_EQUIPO", idempresa: A1, idusuarioActor: idM1 } });
    const mismo = (a: unknown, b: Record<string, string>) => Object.entries(b).every(([k, v]) => (a as Record<string, string> | null)?.[k] === v);
    check(mismo(filaB1?.cambios, { modalidad: "AUTOGESTION", via: "cartera" }) && mismo(filaA1?.cambios, { modalidad: "TERCERIZADA", via: "cartera" }), "El registro lleva modalidad y vía, sin datos de la empresa", JSON.stringify(filaB1?.cambios));
    olvidarAccesosEquipoRecientes();
    await c1.req("GET", "/legajos", { empresa: B1 });
    check((await contar(B1, idM1)) === 1, "Dentro de la hora no se repite (la base deduplica aun sin memoria)");
    const aud = await cAdminB.req("GET", "/auditoria?accion=ACCESO_EQUIPO", { empresa: B1 });
    check(aud.status === 200 && aud.json.items.some((x: any) => x.actorNombre === "__e2e m1" && x.idempresa === B1), "El cliente ve en su auditoría qué miembro del equipo de Vetria entró", `${aud.json?.items?.length}`);
    check(aud.json.items.every((x: any) => x.idempresa === B1), "...y solo los de su empresa");

    // El superadmin: igual que antes, con la vía registrada.
    olvidarAccesosEquipoRecientes();
    const idSu = (await prisma.usuario.findFirst({ where: { email: emailsCreados[0] } }))!.idusuario;
    check((await su.req("GET", "/legajos", { empresa: C1 })).status === 200 && (await contar(C1, idSu)) === 1, "El superadmin entra a cualquier empresa y queda ACCESO_EQUIPO");
    check(JSON.stringify((await prisma.registroActividad.findFirst({ where: { accion: "ACCESO_EQUIPO", idempresa: C1, idusuarioActor: idSu } }))?.cambios).includes('"via":"superadmin"'), "...con via 'superadmin'");
    const usrB = (await cAdminB.req("GET", "/usuarios", { empresa: B1 })).json as Array<any>;
    check(!usrB.some((u) => u.nmusuario === `e2e.super.${sufijo}` || u.nmusuario === `e2e.m1.${sufijo}`), "Ni el superadmin ni el equipo figuran entre los usuarios del cliente");

    // Panel de cartera.
    const lp = await prisma.legajo.findFirst({ where: { idempresa: A1 } });
    const tipoNov = await prisma.tipoNovedad.findFirst({ where: { idempresa: null } });
    const pA1 = BigInt(per.json.idperiodo);
    await prisma.novedad.create({ data: { idempresa: A1, idperiodo: pA1, idlegajo: lp!.idlegajo, idtiponovedad: tipoNov!.idtiponovedad, cantidad: "2", estado: "CARGADA" } });
    await prisma.liquidacion.create({ data: { idempresa: A1, idperiodo: pA1, tipo: "ORDINARIA", fechaReglas: new Date("2026-09-30") } });
    const pCerr = await prisma.periodo.create({ data: { idempresa: A1, anio: 2026, mes: 8, fechaDesde: new Date("2026-08-01"), fechaHasta: new Date("2026-08-31") } });
    await prisma.liquidacion.create({ data: { idempresa: A1, idperiodo: pCerr.idperiodo, tipo: "ORDINARIA", fechaReglas: new Date("2026-08-31"), estado: "CERRADA", cerradaAt: new Date(), hashReglas: "x".repeat(64), reglasSnapshot: {} } });
    const panel = await c1.req("GET", "/cartera");
    const filas = (panel.json?.empresas ?? []) as Array<any>;
    check(panel.status === 200 && filas.map((f) => f.idempresa).sort((a, b) => a - b).join() === orden([A1, A2, B1]), "GET /cartera: una fila por empresa de la cartera (y nada más)", `HTTP ${panel.status}`);
    const fA1 = filas.find((f) => f.idempresa === A1);
    check(fA1?.modalidad === "TERCERIZADA" && fA1.modulos.join() === "LIQUIDACION,PRESENTISMO" && fA1.usuariosActivos === 2, "Panel: modalidad, módulos efectivos y usuarios activos", JSON.stringify(fA1));
    check(fA1.liquidacionesAbiertas === 1 && fA1.liquidacionesConError === 0 && fA1.novedadesSinAprobar === 1 && fA1.ultimoPeriodoLiquidado?.anio === 2026 && fA1.ultimoPeriodoLiquidado?.mes === 8, "Panel: liquidaciones abiertas y con error, novedades sin aprobar y último período liquidado", JSON.stringify(fA1));
    check(fA1.ultimoIngreso !== null || (await prisma.usuario.count({ where: { idusuario: { in: usrsA1.map((u) => u.idusuario) }, lastSignInAt: { not: null } } })) === 0, "Panel: último ingreso de los usuarios del cliente");
    const claveOk = new Set(["idempresa", "nmempresa", "idgrupo", "nmgrupo", "modalidad", "activa", "modulos", "usuariosActivos", "ultimoIngreso", "ultimoPeriodoLiquidado", "liquidacionesAbiertas", "liquidacionesConError", "novedadesSinAprobar"]);
    check(filas.every((f) => Object.keys(f).every((k) => claveOk.has(k))) && !JSON.stringify(panel.json).includes("Equipo") && !JSON.stringify(panel.json).includes(personaB.nroDocumento), "Panel: solo datos agregados, nada de empleados");
    check((await cAdminB.req("GET", "/cartera")).status === 403, "El administrador de una empresa cliente no ve el panel (403)");
    check((await su.req("GET", "/cartera")).json.empresas.length >= 6, "El superadmin ve el panel de todas las empresas");
    check((await c1.req("GET", `/cartera?idgrupo=${grupoA}`)).json.empresas.length === 2, "El panel filtra por grupo");
    const m2 = await miembro("m2", { modulos: ["REPORTES"], cartera: { grupos: [], empresas: [A1] } });
    const c2 = await e.login(m2.email);
    const f2 = (await c2.req("GET", "/cartera")).json.empresas[0];
    check(f2.idempresa === A1 && f2.liquidacionesAbiertas === null && f2.ultimoPeriodoLiquidado === null && f2.novedadesSinAprobar === null && f2.modulos.join() === "REPORTES", "Sin el módulo de liquidación o presentismo, esas señales no se muestran (null)");

    // === Altas del equipo: empresas con módulos (con chequeo previo) y grupos ===========================
    const m3 = await miembro("m3", { modulos: ["LIQUIDACION", "PRESENTISMO"], cartera: { grupos: [grupoA], empresas: [B1] }, puedeGestionarEmpresas: true });
    const c3 = await e.login(m3.email);
    const cuitN = cuitPrueba(n + 40);
    const alta = (modulos?: string[], extra: object = {}) => ({ idgrupo: grupoA, nmempresa: `__e2e N1 ${sufijo}`, razonSocial: "N1 S.A.", cuit: cuitN, modalidad: "TERCERIZADA", ...(modulos ? { modulos } : {}), ...extra });
    check((await c1.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION"]) })).status === 403 && (await c1.req("POST", "/empresas", { body: alta(["LIQUIDACION"]) })).status === 403, "Un miembro sin `puedeGestionarEmpresas` no da de alta (403)");
    check((await cAdminA.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION"]) })).status === 403 && (await cAdminA.req("POST", "/empresas", { body: alta() })).status === 403, "El administrador de una empresa cliente tampoco (403): da de alta Vetria");
    check((await c3.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION", "IMPORTACION"]) })).status === 403, "No puede habilitar módulos que él no tiene (403)");
    check((await c3.req("POST", "/empresas/resumen", { body: alta(["NOEXISTE"]) })).status === 400, "Módulo inexistente: 400");
    check((await c3.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION"], { idgrupo: grupoB }) })).status === 404 && (await c3.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION"], { idgrupo: grupoC }) })).status === 404, "Alta en un grupo sin fila de grupo en su cartera: 404 (una empresa suelta no alcanza)");
    const antes = { emp: await prisma.empresa.count(), act: await prisma.moduloActivo.count() };
    const res = await c3.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION"]) });
    check(res.status === 200 && res.json.empresa.nmgrupo.includes("__e2e A") && res.json.empresa.modalidad === "TERCERIZADA" && res.json.modulos.definidos && res.json.modulos.habilitados.map((m: any) => m.codigo).join() === "LIQUIDACION", "POST /empresas/resumen devuelve qué se va a crear", JSON.stringify(res.json).slice(0, 200));
    check(res.json.modulos.apagados.map((m: any) => m.codigo).sort().join() === "IMPORTACION,LEGAJOS,PRESENTISMO,REPORTES" && res.json.modulos.activosResultantes.join() === "LIQUIDACION", "...y qué módulos quedan activos y cuáles se apagan para esa empresa");
    check(res.json.rolesPlantilla.includes("Colaborador") && !res.json.rolesPlantilla.includes("Equipo de Vetria"), "...y qué roles se copian");
    check((await prisma.empresa.count()) === antes.emp && (await prisma.moduloActivo.count()) === antes.act, "El resumen no guarda nada");
    const sinMod = await c3.req("POST", "/empresas/resumen", { body: alta() });
    check(sinMod.status === 200 && !sinMod.json.modulos.definidos && sinMod.json.modulos.activosResultantes.length === 5 && sinMod.json.avisos.length > 0, "Sin lista de módulos: hereda los del grupo (con aviso)");
    const dup = await c3.req("POST", "/empresas/resumen", { body: alta(["LIQUIDACION"], { cuit: (await su.req("GET", `/empresas/${A1}`)).json.cuit }) });
    check(dup.status === 409, "El resumen avisa del CUIT duplicado igual que el alta (409)");
    const creada = await c3.req("POST", "/empresas", { body: alta(["LIQUIDACION"]) });
    if (creada.status === 201) idsEmpresas.push(creada.json.idempresa);
    const N1: number = creada.json?.idempresa;
    check(creada.status === 201 && creada.json.modalidad === "TERCERIZADA" && creada.json.resumen?.modulos.activosResultantes.join() === "LIQUIDACION", "POST /empresas crea y devuelve el resumen", `HTTP ${creada.status} ${JSON.stringify(creada.json).slice(0, 150)}`);
    check((await su.req("GET", "/modulos/activos", { empresa: N1 })).json.join() === "LIQUIDACION", "La empresa nueva queda con exactamente los módulos marcados (la lista es la verdad)");
    check((await c3.req("GET", "/modulos/activos", { empresa: N1 })).json.join() === "LIQUIDACION", "...y entra en la cartera de quien la dio de alta (porque su grupo está en ella)");
    const audAlta = await prisma.registroActividad.findFirst({ where: { accion: "ALTA", modulo: "Empresas", idRegistro: N1 } });
    check(JSON.stringify(audAlta?.cambios).includes("modulos") && audAlta?.actorEmail === m3.email, "El alta queda en la auditoría con los módulos");
    const nEd = (await su.req("GET", `/empresas/${N1}`)).json;
    const ed = await c3.req("PUT", `/empresas/${N1}`, { body: { idgrupo: grupoA, nmempresa: nEd.nmempresa, razonSocial: nEd.razonSocial, cuit: nEd.cuit, modalidad: "AUTOGESTION" } });
    check(ed.status === 200 && ed.json.modalidad === "AUTOGESTION", "Edita la modalidad de una empresa de su cartera");
    check((await c3.req("PUT", `/empresas/${C1}`, { body: { idgrupo: grupoC, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(n + 41) } })).status === 404, "Editar una empresa fuera de su cartera: 404");
    check((await c3.req("PUT", `/empresas/${N1}`, { body: { idgrupo: grupoC, nmempresa: nEd.nmempresa, razonSocial: nEd.razonSocial, cuit: nEd.cuit } })).status === 404, "Mudarla a un grupo fuera de su cartera: 404");
    check([403, 404].includes((await c3.req("DELETE", `/empresas/${N1}`)).status) && (await c3.req("PATCH", `/empresas/${N1}/estado`, { body: { activa: false } })).status === 403 && (await c3.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "REPORTES", idempresa: N1, activo: true } })).status === 403, "Baja, suspensión y activación de módulos siguen siendo del superadmin");
    check((await c3.req("POST", "/grupos", { body: { nmgrupo: "x" } })).status === 403, "Sin `puedeGestionarGrupos` no crea grupos (403)");
    const m4 = await miembro("m4", { modulos: ["LIQUIDACION"], cartera: { grupos: [], empresas: [] }, puedeGestionarGrupos: true, puedeGestionarEmpresas: true });
    const c4 = await e.login(m4.email);
    const g4 = await c4.req("POST", "/grupos", { body: { nmgrupo: `__e2e G4 ${sufijo}` } });
    if (g4.status === 201) idsGrupos.push(g4.json.idgrupo);
    check(g4.status === 201, "Con `puedeGestionarGrupos` crea un grupo", `HTTP ${g4.status}`);
    check(((await c4.req("GET", "/grupos")).json as Array<{ idgrupo: number }>).some((g) => g.idgrupo === g4.json.idgrupo) && !((await c3.req("GET", "/grupos")).json as Array<{ idgrupo: number }>).some((g) => g.idgrupo === g4.json.idgrupo), "El grupo entra solo en su cartera");
    const e4 = await c4.req("POST", "/empresas", { body: { idgrupo: g4.json.idgrupo, nmempresa: `__e2e G4E ${sufijo}`, razonSocial: "G4E S.A.", cuit: cuitPrueba(n + 42), modulos: ["LIQUIDACION"] } });
    if (e4.status === 201) idsEmpresas.push(e4.json.idempresa);
    check(e4.status === 201, "...y da de alta empresas dentro de él", `HTTP ${e4.status}`);
    check((await c4.req("PUT", `/grupos/${grupoA}`, { body: { nmgrupo: "x" } })).status === 404, "Editar un grupo ajeno: 404");
    check((await c4.req("GET", `/empresas/${A1}`)).status === 404, "Y sigue sin ver lo de otros");

    // Cambios de la cartera y baja del equipo se notan en la siguiente request.
    const upd = await su.req("PUT", `/equipo/${idM1}`, { body: { modulos: ["LIQUIDACION", "PRESENTISMO", "REPORTES"], cartera: { grupos: [grupoA], empresas: [] } } });
    check(upd.status === 200 && upd.json.cartera.empresas.length === 0 && upd.json.modulos.length === 3, "El superadmin cambia módulos y cartera (reemplaza)");
    check((await c1.req("GET", "/legajos", { empresa: B1 })).status === 403 && (await c1.req("GET", "/liquidaciones/1/resumen", { empresa: A1 })).status !== 403, "Efecto inmediato: pierde B1 y gana el módulo de reportes");
    check(((await su.req("GET", "/equipo")).json as Array<any>).filter((m) => m.idusuario === idM1).length === 1, "GET /equipo lista a los miembros");
    check((await su.req("DELETE", `/equipo/${idM1}`)).status === 204 && (await c1.req("GET", "/legajos", { empresa: A1 })).status === 403 && (await c1.req("GET", "/empresas")).json.length === 0, "Sacarlo del equipo le quita todo el acceso");
    check((await prisma.usuario.count({ where: { idusuario: idM1, deletedAt: null } })) === 1, "...pero el usuario sigue existiendo");

    // =====================================================================================
    // RAMA 2: EMPRESAS CLIENTE
    // =====================================================================================
    const aN = await e.alta(su, N1, "adminN", ((await su.req("GET", "/roles", { empresa: N1 })).json as Array<{ idrol: number; nmrol: string }>).find((r) => r.nmrol === "Administrador de empresa")!.idrol);
    const cN = await e.login(aN.email);
    check(aN.status === 201, "El administrador de la empresa nueva existe");
    check((await cN.req("POST", "/roles", { empresa: N1, body: { nmrol: "Con importación", permisos: ["legajos.ver", "importaciones.importar"] } })).status === 400, "La empresa NO puede armar un rol con permisos de un módulo que no tiene habilitado (400)");
    check((await cN.req("POST", "/roles", { empresa: N1, body: { nmrol: "Liquidación liviana", permisos: ["legajos.ver", "liquidaciones.ver"] } })).status === 201, "Sí con lo que tiene habilitado");
    const rolesN = (await cN.req("GET", "/roles", { empresa: N1 })).json as Array<{ idrol: number; nmrol: string; permisos: string[] }>;
    const liq = rolesN.find((r) => r.nmrol === "Liquidador")!;
    check((await cN.req("PUT", `/roles/${liq.idrol}`, { empresa: N1, body: { nmrol: "Liquidador (cliente)", permisos: liq.permisos } })).status === 200, "Renombrar un rol que ya traía permisos de otros módulos no se rechaza");
    check((await cN.req("PUT", `/roles/${liq.idrol}`, { empresa: N1, body: { nmrol: "Liquidador (cliente)", permisos: [...liq.permisos, "reportes.ver"] } })).status === 400, "...pero agregarle uno nuevo de un módulo no habilitado, sí (400)");
    const colab = rolesN.find((r) => r.nmrol === "Colaborador");
    check(!!colab && colab.permisos.join() === "portal.ver_perfil,portal.ver_recibo", "Colaborador está disponible como rol de la empresa");
    const uColab = await e.alta(cN, N1, "colab", colab!.idrol);
    check(uColab.status === 201, "El administrador asigna el rol Colaborador");
    const cColab = await e.login(uColab.email);
    check((await cColab.req("GET", "/legajos", { empresa: N1 })).status === 403 && (await cColab.req("GET", "/liquidaciones", { empresa: N1 })).status === 403, "El colaborador no entra a las pantallas de gestión (el portal todavía no existe)");
    check((await cN.req("POST", "/empresas", { body: alta() })).status === 403 && (await cN.req("POST", "/empresas/resumen", { body: alta() })).status === 403, "La empresa no da de alta empresas");
    const meN = (await cN.req("GET", "/auth/me")).json.usuario;
    check(meN.equipo === null && meN.empresas[0].acceso === "membresia" && meN.empresas[0].soloLectura === false && meN.empresas[0].modulos.join() === "LIQUIDACION", "/auth/me del cliente: acceso por membresía, sin `equipo`");
  } catch (err) {
    check(false, "La prueba no terminó", (err as Error).stack ?? String(err));
  } finally {
    mostrar();
    await limpiar(e);
  }
}

main();
