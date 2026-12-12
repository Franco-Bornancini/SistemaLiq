// Prueba de punta a punta de SOPORTE y MODALIDADES DE VENTA, con login real por HTTP
// (cuentas reales de Supabase Auth). Recorre los dos modelos:
//
//  1. TERCERIZADO: una cuenta "Vetria" (grupo A) con empresas cliente. El equipo (usuario_grupo) ve y
//     opera todas; el cliente (usuario_empresa) solo la suya y ve al equipo en /usuarios con origen 'grupo'.
//     El admin de cuenta da de alta empresas en SU grupo y nunca toca las de otro (404).
//  2. AUTOGESTIÓN: una cuenta cliente (grupo B) que opera ella misma, con
//       - soporte de liquidación (rol plantilla copiado a la empresa): lee, no escribe, sin CBU/recibos/export;
//       - soporte de sistema (superadmin): queda ACCESO_SOPORTE en la auditoría, una vez por hora, sin datos,
//         y el admin del cliente lo ve; un superadmin con membresía no genera registro.
//
// Borra todo lo que crea. Uso: npm run db:soporte   (requiere SUPABASE_SERVICE_ROLE_KEY)

import { prisma } from "../src/services/prisma";
import { supabaseAdmin } from "../src/services/supabase";
import { armarCbu } from "../src/validators/cbu";
import { olvidarAccesosSoporteRecientes } from "../src/services/soporte.service";
import { check, creadosAuth, crearEntorno, cuitPrueba, emailsCreados, idsEmpresas, limpiar, mostrar, PASSWORD, sufijo, type Entorno } from "./harness-http";

const ROL_ADMIN_CUENTA = 6;
const ROL_LIQUIDADOR = 2;

async function cuenta(nm: string, esSuperadmin = false) {
  const email = `e2e.${nm}.${sufijo}@vetria-test.invalid`.toLowerCase();
  const { data, error } = await supabaseAdmin().auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error || !data.user) throw new Error(`No se pudo crear ${nm}: ${error?.message}`);
  creadosAuth.push(data.user.id);
  emailsCreados.push(email);
  const u = await prisma.usuario.create({ data: { authId: data.user.id, nmusuario: `e2e.${nm}.${sufijo}`, nombreCompleto: `__e2e ${nm}`, email, esSuperadmin, esDemo: true } });
  return { email, idusuario: u.idusuario };
}

async function main() {
  let e: Entorno | undefined;
  try {
    e = await crearEntorno();
    const { su, A1, B1, grupoA, grupoB } = e;
    const n = Date.now() % 9000000;

    // === Plantillas: qué tiene cada rol nuevo =============================================
    const plantilla = async (nm: string) =>
      (await prisma.rolPermiso.findMany({ where: { rol: { nmrol: nm, idempresa: null }, deletedAt: null }, include: { permiso: true } })).map((r) => r.permiso.clave);
    const soporte = await plantilla("Soporte de liquidación");
    const adminCuenta = await plantilla("Administrador de cuenta");
    const adminEmpresa = await plantilla("Administrador de empresa");
    const SENSIBLES = ["legajos.ver_datos_bancarios", "legajos.ver_documentos", "recibos.ver", "recibos.generar", "auditoria.ver"];
    check(soporte.length > 0 && soporte.every((c) => /\.ver$/.test(c) || c === "legajos.ver_remuneracion"), "Soporte de liquidación: solo permisos de lectura", soporte.filter((c) => !/\.ver$/.test(c)).join(","));
    check(!soporte.some((c) => SENSIBLES.includes(c) || /\.exportar$/.test(c)), "Soporte de liquidación: sin CBU, documentos, recibos, auditoría ni exportar");
    check(["legajos.ver", "novedades.ver", "periodos.ver", "liquidaciones.ver", "convenios.ver", "catalogos.ver", "usuarios.ver", "roles.ver"].every((c) => soporte.includes(c)), "Soporte de liquidación: ve legajos, novedades, períodos, liquidaciones, convenios, catálogos, usuarios y roles");
    check(adminEmpresa.every((c) => adminCuenta.includes(c)) && adminCuenta.includes("empresas.crear") && adminCuenta.includes("empresas.editar"), "Administrador de cuenta = administrador de empresa + alta y edición de empresas");
    check(!adminCuenta.includes("empresas.eliminar") && !adminCuenta.includes("modulos.editar") && !adminCuenta.includes("grupos.editar"), "Administrador de cuenta: sin baja de empresas, módulos ni grupos");

    // =====================================================================================
    // MODELO 1: TERCERIZADO. Grupo A = cuenta Vetria; A1 = cliente 1. Se crean A2 y un cliente 2.
    // =====================================================================================
    const equipoAdmin = await cuenta("equipoAdmin");
    const equipoLiq = await cuenta("equipoLiq");
    await prisma.usuarioGrupo.createMany({ data: [
      { idusuario: equipoAdmin.idusuario, idgrupo: grupoA, idrol: ROL_ADMIN_CUENTA },
      { idusuario: equipoLiq.idusuario, idgrupo: grupoA, idrol: ROL_LIQUIDADOR },
    ] });
    const cAdmin = await e.login(equipoAdmin.email);
    const cLiq = await e.login(equipoLiq.email);

    const meAdmin = (await cAdmin.req("GET", "/auth/me")).json.usuario;
    check(meAdmin.grupos?.some((g: any) => g.idgrupo === grupoA && g.permisos.includes("empresas.crear") && g.permisos.includes("empresas.editar")), "/auth/me: el admin de cuenta trae permisos del grupo (empresas.crear/editar)");
    check(meAdmin.empresas.every((x: any) => x.modalidad === "AUTOGESTION"), "/auth/me trae `modalidad` en cada empresa (por defecto AUTOGESTION)");

    const alta = await cAdmin.req("POST", "/empresas", { body: { idgrupo: grupoA, nmempresa: `__e2e A2 ${sufijo}`, razonSocial: "A2 S.A.", cuit: cuitPrueba(n + 10), modalidad: "TERCERIZADA" } });
    if (alta.status === 201) idsEmpresas.push(alta.json.idempresa);
    check(alta.status === 201 && alta.json.modalidad === "TERCERIZADA", "El admin de cuenta da de alta una empresa en su grupo (tercerizada)", `HTTP ${alta.status}`);
    const A2: number = alta.json?.idempresa;
    const sinModalidad = await cAdmin.req("POST", "/empresas", { body: { idgrupo: grupoA, nmempresa: `__e2e A3 ${sufijo}`, razonSocial: "A3 S.A.", cuit: cuitPrueba(n + 11) } });
    if (sinModalidad.status === 201) idsEmpresas.push(sinModalidad.json.idempresa);
    check(sinModalidad.status === 201 && sinModalidad.json.modalidad === "AUTOGESTION", "Sin `modalidad` el alta queda en AUTOGESTION");
    const rolesA2 = ((await cAdmin.req("GET", "/roles", { empresa: A2 })).json ?? []) as Array<{ nmrol: string }>;
    check(rolesA2.some((r) => r.nmrol === "Soporte de liquidación") && rolesA2.some((r) => r.nmrol === "Administrador de cuenta"), "La empresa nueva recibe copia de los roles de soporte y de cuenta");
    check((await cAdmin.req("POST", "/empresas", { body: { idgrupo: grupoB, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(n + 12) } })).status === 404, "Alta de empresa en el grupo de OTRA cuenta: 404");
    check((await cLiq.req("POST", "/empresas", { body: { idgrupo: grupoA, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(n + 13) } })).status === 403, "Un liquidador del grupo no puede dar de alta empresas (403)");

    const a1 = (await su.req("GET", `/empresas/${A1}`)).json;
    const cuerpoA1 = (extra: object = {}) => ({ idgrupo: grupoA, nmempresa: a1.nmempresa, razonSocial: a1.razonSocial, cuit: a1.cuit, ...extra });
    const mod = await cAdmin.req("PUT", `/empresas/${A1}`, { body: cuerpoA1({ modalidad: "TERCERIZADA" }) });
    check(mod.status === 200 && mod.json.modalidad === "TERCERIZADA", "El admin de cuenta cambia la modalidad de su empresa", `HTTP ${mod.status}`);
    check((await cAdmin.req("PUT", `/empresas/${A1}`, { body: cuerpoA1() })).json.modalidad === "TERCERIZADA", "Editar sin `modalidad` no la cambia");
    const audMod = await prisma.registroActividad.findFirst({ where: { idempresa: A1, accion: "MODIFICACION", modulo: "Empresas" }, orderBy: { idregistroactividad: "desc" } });
    check(JSON.stringify(audMod?.cambios).includes("modalidad"), "El cambio de modalidad queda en la auditoría");
    const b1 = (await su.req("GET", `/empresas/${B1}`)).json;
    check((await cAdmin.req("PUT", `/empresas/${B1}`, { body: { idgrupo: grupoB, nmempresa: b1.nmempresa, razonSocial: "hack", cuit: b1.cuit } })).status === 404, "Editar una empresa de OTRA cuenta: 404");
    check((await cAdmin.req("PUT", `/empresas/${A1}`, { body: cuerpoA1({ idgrupo: grupoB }) })).status === 404, "No puede mover su empresa a otra cuenta (404)");
    check((await cLiq.req("PUT", `/empresas/${A1}`, { body: cuerpoA1({ razonSocial: "hack" }) })).status === 403, "Un liquidador del grupo no edita empresas (403)");
    check((await cAdmin.req("DELETE", `/empresas/${A2}`)).status === 403 && (await cAdmin.req("PATCH", `/empresas/${A2}/estado`, { body: { activa: false } })).status === 403, "Baja y suspensión de empresas siguen siendo del superadmin");
    check((await cAdmin.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LEGAJOS", idempresa: A2, activo: true } })).status === 403, "Activar módulos sigue siendo del superadmin");
    check((await su.req("PUT", `/empresas/${A2}`, { body: { idgrupo: grupoA, nmempresa: `__e2e A2 ${sufijo}`, razonSocial: "A2 S.A.", cuit: alta.json.cuit, modalidad: "AUTOGESTION" } })).json?.modalidad === "AUTOGESTION", "El superadmin también edita la modalidad");

    // Clientes del tercerizado: uno por empresa, con usuario_empresa.
    const cli1 = await e.alta(su, A1, "cli1", e.rol(A1, "Operador de novedades"));
    const rolesA2b = (await su.req("GET", "/roles", { empresa: A2 })).json as Array<{ idrol: number; nmrol: string }>;
    const cli2 = await e.alta(su, A2, "cli2", rolesA2b.find((r) => r.nmrol === "Operador de novedades")!.idrol);
    check(cli1.status === 201 && cli2.status === 201, "Alta de un cliente por empresa");
    const cc1 = await e.login(cli1.email);
    const cc2 = await e.login(cli2.email);

    // El equipo ve ambas; cada cliente, solo la suya.
    const meEq = (await cAdmin.req("GET", "/auth/me")).json.usuario;
    check([A1, A2].every((id) => meEq.empresas.some((x: any) => x.idempresa === id)), "El equipo ve ambas empresas cliente en /auth/me");
    check((await cAdmin.req("GET", "/legajos", { empresa: A1 })).status === 200 && (await cAdmin.req("GET", "/legajos", { empresa: A2 })).status === 200, "El equipo opera en las dos empresas");
    check((await cLiq.req("GET", "/legajos", { empresa: A2 })).status === 200, "El liquidador del equipo opera en las dos");
    const meC1 = (await cc1.req("GET", "/auth/me")).json.usuario;
    check(meC1.empresas.length === 1 && meC1.empresas[0].idempresa === A1 && meC1.empresas[0].modalidad === "TERCERIZADA", "El cliente 1 ve solo su empresa (tercerizada)");
    check((await cc1.req("GET", "/empresas")).json.map((x: any) => x.idempresa).join() === String(A1), "GET /empresas del cliente: solo la suya");
    check((await cc1.req("GET", `/empresas/${A2}`)).status === 404, "El cliente 1 pide la empresa del cliente 2: 404");
    check((await cc1.req("GET", "/legajos", { empresa: A2 })).status === 403, "El cliente 1 con X-Empresa-Id del cliente 2: 403");
    check((await cc2.req("GET", "/legajos", { empresa: A1 })).status === 403, "El cliente 2 con X-Empresa-Id del cliente 1: 403");
    check([403, 404].includes((await cc1.req("POST", "/empresas", { body: { idgrupo: grupoA, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(n + 14) } })).status), "El cliente no puede dar de alta empresas");
    check([403, 404].includes((await cc1.req("PUT", `/empresas/${A1}`, { body: cuerpoA1() })).status), "El cliente no puede editar empresas (aunque sea la suya)");

    // El cliente (admin de su empresa) ve al equipo con origen 'grupo'.
    const adminCli = await e.alta(su, A1, "adminCli", e.rol(A1, "Administrador de empresa"));
    const cAdminCli = await e.login(adminCli.email);
    const usrs = (await cAdminCli.req("GET", "/usuarios", { empresa: A1 })).json as Array<any>;
    const delEquipo = usrs.filter((u) => u.origen === "grupo").map((u) => u.nmusuario);
    check(delEquipo.includes(`e2e.equipoAdmin.${sufijo}`) && delEquipo.includes(`e2e.equipoLiq.${sufijo}`), "/usuarios incluye al equipo que entra por el grupo, con origen 'grupo'", delEquipo.join());
    check(usrs.filter((u) => u.origen === "empresa").every((u) => [cli1.idusuario, adminCli.idusuario].includes(u.idusuario)) && usrs.some((u) => u.idusuario === cli1.idusuario && u.origen === "empresa"), "Los de membresía directa salen con origen 'empresa'");
    check(!usrs.some((u) => u.idusuario === cli2.idusuario), "Y no aparece el cliente de la otra empresa");
    const detEq = await cAdminCli.req("GET", `/usuarios/${equipoAdmin.idusuario}`, { empresa: A1 });
    check(detEq.status === 200 && detEq.json.origen === "grupo", "GET /usuarios/:id devuelve también a quien entra por el grupo");
    check((await cAdminCli.req("DELETE", `/usuarios/${equipoAdmin.idusuario}`, { empresa: A1 })).status === 404, "El cliente no puede sacar al equipo que entra por el grupo (404)");

    // =====================================================================================
    // MODELO 2: AUTOGESTIÓN. Grupo B / B1: la empresa se opera sola; Vetria da soporte.
    // =====================================================================================
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const cAdminB = await e.login(adminB.email);
    const sl = await e.alta(su, B1, "soporteLiq", e.rol(B1, "Soporte de liquidación"));
    check(adminB.status === 201 && sl.status === 201, "Autogestión: alta del admin del cliente y de un soporte de liquidación (rol copiado a la empresa)");
    const cSl = await e.login(sl.email);
    check((await su.req("GET", `/empresas/${B1}`)).json.modalidad === "AUTOGESTION", "B1 es AUTOGESTION");

    // Datos para mirar: un legajo con cuenta bancaria, cargado por el admin del cliente.
    const persona = { apellido: "Soporte", nombre: "Prueba", nroDocumento: String(20000000 + n), cuil: cuitPrueba(n + 20, "20"), telefono: "111" };
    const leg = await cAdminB.req("POST", "/legajos", { empresa: B1, body: { persona, legajo: { fechaIngreso: "2024-01-01" } } });
    const cbu = armarCbu("0110012", "3456789012345");
    const cta = await cAdminB.req("POST", `/legajos/${leg.json.idlegajo}/cuentas`, { empresa: B1, body: { cbu, vigenteDesde: "2026-01-01" } });
    check(leg.status === 201 && cta.status === 201, "El admin del cliente carga un legajo con cuenta bancaria", `HTTP ${leg.status}/${cta.status}`);
    const idl = leg.json.idlegajo;

    // Módulos del cliente (los activa el superadmin): presentismo, importación, liquidación y reportes.
    for (const codigoModulo of ["PRESENTISMO", "IMPORTACION", "LIQUIDACION", "REPORTES"]) await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo, idgrupo: grupoB, activo: true } });

    // Lectura.
    for (const [ruta, nombre] of [["/legajos", "legajos"], [`/legajos/${idl}`, "detalle de legajo"], ["/novedades", "novedades"], ["/periodos", "períodos"], ["/liquidaciones", "liquidaciones"], ["/usuarios", "usuarios"], ["/roles", "roles"], ["/catalogos/puestos", "catálogos"]] as const) {
      const r = await cSl.req("GET", ruta, { empresa: B1 });
      check(r.status === 200, `Soporte de liquidación LEE ${nombre}`, `HTTP ${r.status}`);
    }
    const ver = JSON.stringify((await cSl.req("GET", `/legajos/${idl}`, { empresa: B1 })).json);
    check(!ver.includes(cbu), "El legajo que ve el soporte no trae el CBU en claro");
    check(ver.includes(cbu.slice(-4)) && !ver.includes(cbu.slice(0, 10)), "...solo el enmascarado (últimos 4)");
    const lista = JSON.stringify((await cSl.req("GET", "/legajos", { empresa: B1 })).json);
    check(!lista.includes(cbu), "El listado de legajos tampoco trae el CBU");
    check((await cSl.req("GET", `/legajos/${idl}/cuentas/${cta.json.idlegajocuenta}/cbu`, { empresa: B1 })).status === 403, "Pedir el CBU en claro: 403");
    // Sin escritura.
    const intentos: Array<[string, string, unknown]> = [
      ["POST", "/legajos", { persona: { ...persona, cuil: cuitPrueba(n + 21, "20"), nroDocumento: String(30000000 + n) }, legajo: { fechaIngreso: "2024-01-01" } }],
      ["PUT", `/legajos/${idl}/persona`, { ...persona, telefono: "999" }],
      ["DELETE", `/legajos/${idl}`, undefined],
      ["POST", `/legajos/${idl}/cuentas`, { cbu, vigenteDesde: "2026-02-01" }],
      ["POST", "/novedades", {}],
      ["POST", "/periodos", {}],
      ["POST", "/liquidaciones", {}],
      ["POST", "/usuarios", { nmusuario: "x", nombreCompleto: "x", email: "x@vetria-test.invalid", idrol: 1, password: PASSWORD }],
      ["POST", "/roles", { nmrol: "x", permisos: [] }],
      ["POST", "/catalogos/puestos", { nombre: "x" }],
      ["PUT", `/empresas/${B1}`, { idgrupo: grupoB, nmempresa: b1.nmempresa, razonSocial: "hack", cuit: b1.cuit }],
      ["POST", "/empresas", { idgrupo: grupoB, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(n + 22) }],
    ];
    for (const [m, ruta, body] of intentos) {
      const r = await cSl.req(m, ruta, { empresa: B1, body });
      check(r.status === 403 || r.status === 404, `Soporte de liquidación NO puede ${m} ${ruta}`, `HTTP ${r.status}`);
    }
    check((await prisma.persona.count({ where: { idempresa: B1, deletedAt: null } })) === 1 && (await prisma.legajoCuentaBancaria.count({ where: { idlegajo: BigInt(idl), deletedAt: null } })) === 1, "Y no se escribió nada");
    const rec = await cSl.req("GET", "/liquidaciones/1/legajos/1/recibo.pdf", { empresa: B1 });
    const exp = await cSl.req("GET", "/liquidaciones/1/exportar.xlsx", { empresa: B1 });
    const recs = await cSl.req("GET", "/liquidaciones/1/recibos.pdf", { empresa: B1 });
    check([rec, exp, recs].every((r) => r.status === 403), "Sin recibos ni exportaciones: 403", `${rec.status}/${exp.status}/${recs.status}`);
    check((await cSl.req("GET", "/auditoria", { empresa: B1 })).status === 403, "El soporte de liquidación no ve la auditoría del cliente");
    // Aislamiento: el soporte de un cliente no ve a otro.
    check((await cSl.req("GET", "/legajos", { empresa: A1 })).status === 403 && (await cSl.req("GET", `/empresas/${A1}`)).status === 404, "El soporte de B1 no entra a la empresa A1 (403) ni la ve (404)");
    check((await cAdminB.req("GET", "/legajos", { empresa: A1 })).status === 403 && (await cAdminB.req("GET", `/empresas/${A1}`)).status === 404, "El admin de B1 tampoco");
    check((await cAdminB.req("GET", "/empresas")).json.map((x: any) => x.idempresa).join() === String(B1), "GET /empresas del admin de B1: solo B1");

    // Admin de cuenta de un grupo CLIENTE (autogestión): crea empresas en su grupo y no en otro.
    const adminCtaB = await cuenta("adminCtaB");
    await prisma.usuarioGrupo.create({ data: { idusuario: adminCtaB.idusuario, idgrupo: grupoB, idrol: ROL_ADMIN_CUENTA } });
    const cCtaB = await e.login(adminCtaB.email);
    const b2 = await cCtaB.req("POST", "/empresas", { body: { idgrupo: grupoB, nmempresa: `__e2e B2 ${sufijo}`, razonSocial: "B2 S.A.", cuit: cuitPrueba(n + 30) } });
    if (b2.status === 201) idsEmpresas.push(b2.json.idempresa);
    check(b2.status === 201 && b2.json.modalidad === "AUTOGESTION", "Admin de cuenta de un grupo cliente: crea una empresa en su grupo");
    check((await cCtaB.req("POST", "/empresas", { body: { idgrupo: grupoA, nmempresa: "x", razonSocial: "x", cuit: cuitPrueba(n + 31) } })).status === 404, "...y en el grupo de Vetria: 404");
    check((await cCtaB.req("PUT", `/empresas/${A1}`, { body: cuerpoA1() })).status === 404, "...ni edita empresas de Vetria: 404");

    // === Soporte de sistema (superadmin): ACCESO_SOPORTE =============================================
    olvidarAccesosSoporteRecientes();
    const contar = (idempresa: number, idusuario?: number) => prisma.registroActividad.count({ where: { accion: "ACCESO_SOPORTE", idempresa, ...(idusuario ? { idusuarioActor: idusuario } : {}) } });
    const idSu = (await prisma.usuario.findFirst({ where: { email: emailsCreados[0] } }))!.idusuario;
    // El superadmin de prueba ya entró a B1 muchas veces para armar el escenario: eso quedó en UN solo registro.
    check((await su.req("GET", "/legajos", { empresa: B1 })).status === 200, "El personal de sistema entra a la empresa del cliente");
    check((await contar(B1, idSu)) === 1, "Quedó UN registro ACCESO_SOPORTE pese a las decenas de requests de armado");
    for (let i = 0; i < 3; i++) await su.req("GET", "/novedades", { empresa: B1 });
    check((await contar(B1, idSu)) === 1, "Entrar varias veces dentro de la hora no lo repite (memoria)");
    olvidarAccesosSoporteRecientes();
    await su.req("GET", "/periodos", { empresa: B1 });
    check((await contar(B1, idSu)) === 1, "Tampoco tras perder la memoria del proceso (la base deduplica)");
    await su.req("GET", "/legajos", { empresa: A1 });
    check((await contar(A1, idSu)) === 1 && (await contar(B1, idSu)) === 1, "Otra empresa genera su propio registro");
    const fila = await prisma.registroActividad.findFirst({ where: { accion: "ACCESO_SOPORTE", idempresa: B1 } });
    check(!!fila && fila.cambios === null && fila.modulo === "Empresas" && fila.entidadNombre === b1.nmempresa && !!fila.ip, "El registro no lleva datos: solo usuario, empresa e ip", `ip=${fila?.ip}`);
    // Una hora después se vuelve a registrar: se simula corriendo el registro 61 minutos al pasado.
    // (insert-only por trigger: se hace con el trigger deshabilitado dentro de una transacción, solo en filas de prueba)
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`ALTER TABLE registro_actividad DISABLE TRIGGER USER`),
      prisma.$executeRawUnsafe(`UPDATE registro_actividad SET created_at = created_at - interval '61 minutes' WHERE accion = 'ACCESO_SOPORTE' AND idempresa = ${B1}`),
      prisma.$executeRawUnsafe(`ALTER TABLE registro_actividad ENABLE TRIGGER USER`),
    ]);
    olvidarAccesosSoporteRecientes();
    await su.req("GET", "/periodos", { empresa: B1 });
    check((await contar(B1, idSu)) === 2, "Pasada la hora, un nuevo acceso se registra de nuevo");

    // El cliente lo ve; otro cliente no; el soporte de liquidación (sin auditoria.ver) tampoco.
    const aud = await cAdminB.req("GET", "/auditoria?accion=ACCESO_SOPORTE", { empresa: B1 });
    check(aud.status === 200 && aud.json.items.length === 2 && aud.json.items.every((x: any) => x.actorNombre === "__e2e superadmin" && x.idempresa === B1), "El admin del cliente ve en su auditoría quién del soporte entró", `${aud.json?.items?.length}`);
    check((await cAdmin.req("GET", "/auditoria?accion=ACCESO_SOPORTE", { empresa: A1 })).json.items.every((x: any) => x.idempresa === A1), "La auditoría de otra cuenta no muestra los accesos a B1");
    const usrB = (await cAdminB.req("GET", "/usuarios", { empresa: B1 })).json as Array<any>;
    check(!usrB.some((u) => u.nmusuario === `e2e.super.${sufijo}`), "El superadmin no figura en la lista de usuarios del cliente");

    // Un superadmin con membresía en la empresa NO deja registro (es su trabajo, no soporte).
    const su2 = await cuenta("super2", true);
    await prisma.usuarioEmpresa.create({ data: { idusuario: su2.idusuario, idempresa: B1, idrol: e.rol(B1, "Soporte de liquidación") } });
    const c2 = await e.login(su2.email);
    olvidarAccesosSoporteRecientes();
    check((await c2.req("GET", "/legajos", { empresa: B1 })).status === 200 && (await contar(B1, su2.idusuario)) === 0, "Superadmin CON membresía: no se registra ACCESO_SOPORTE");
    await c2.req("GET", "/legajos", { empresa: A1 });
    check((await contar(A1, su2.idusuario)) === 1, "...pero sí en una empresa donde no es miembro");
    // Quien no es superadmin nunca genera el registro.
    await cLiq.req("GET", "/legajos", { empresa: A1 });
    check((await prisma.registroActividad.count({ where: { accion: "ACCESO_SOPORTE", idusuarioActor: equipoLiq.idusuario } })) === 0, "Un miembro del equipo (no superadmin) no genera ACCESO_SOPORTE");
  } catch (err) {
    check(false, "La prueba no terminó", (err as Error).stack ?? String(err));
  } finally {
    mostrar();
    await limpiar(e);
  }
}

main();
