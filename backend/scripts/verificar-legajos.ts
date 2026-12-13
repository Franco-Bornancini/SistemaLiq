// Prueba de punta a punta de LEGAJOS con login real: alta con historial de
// condiciones, aislamiento entre empresas, remuneración y datos bancarios con permisos
// distintos, cifrado del CBU, auditoría sin datos sensibles, módulo LEGAJOS, egreso y
// reingreso. Borra todo lo que crea.   Uso: npm run db:legajos

import { prisma } from "../src/services/prisma";
import { armarCbu } from "../src/validators/cbu";
import { altaMiembro, check, crearEntorno, cuitPrueba, idsConvenios, limpiar, mostrar, sufijo, type Entorno } from "./harness-http";

async function main() {
  let e: Entorno | undefined;
  try {
    e = await crearEntorno();
    const { su, A1, B1 } = e;
    const n = Date.now() % 9000000;

    const adminA = await e.alta(su, A1, "adminA", e.rol(A1, "Administrador de empresa"));
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const opA = await e.alta(su, A1, "opA", e.rol(A1, "Operador de novedades"));
    check(adminA.status === 201 && adminB.status === 201 && opA.status === 201, "Alta de admin A, admin B y operador A");
    const ca = await e.login(adminA.email);
    const cb = await e.login(adminB.email);
    const co = await e.login(opA.email);

    // Convenio no demo para las condiciones (los convenios todavía no tienen API: se crea directo).
    const conv = await prisma.convenio.create({ data: { codigo: `E2E-${sufijo}`, nmconvenio: "__e2e convenio" } });
    const conv2 = await prisma.convenio.create({ data: { codigo: `E2E2-${sufijo}`, nmconvenio: "__e2e convenio 2" } });
    idsConvenios.push(conv.idconvenio, conv2.idconvenio);
    const cat = await prisma.convenioCategoria.create({ data: { idconvenio: conv.idconvenio, codigo: "C1", nmcategoria: "Cat 1" } });
    const catOtro = await prisma.convenioCategoria.create({ data: { idconvenio: conv2.idconvenio, codigo: "C9", nmcategoria: "Cat 9" } });

    // --- Catálogos de la empresa ---------------------------------------------------
    const cc = await ca.req("POST", "/catalogos/centros-costo", { empresa: A1, body: { nombre: "Operaciones", codigo: "OPE" } });
    const puesto = await ca.req("POST", "/catalogos/puestos", { empresa: A1, body: { nombre: "Conductor" } });
    const est = await ca.req("POST", "/catalogos/establecimientos", { empresa: A1, body: { nombre: "Casa central", codigo: "01" } });
    check(cc.status === 201 && puesto.status === 201 && est.status === 201, "El admin crea centro de costo, puesto y establecimiento");
    check((await ca.req("POST", "/catalogos/centros-costo", { empresa: A1, body: { nombre: "Otro", codigo: "OPE" } })).status === 409, "Código de centro de costo repetido da 409");
    const puestoB = await cb.req("POST", "/catalogos/puestos", { empresa: B1, body: { nombre: "Puesto de B" } });
    const ccB = await cb.req("POST", "/catalogos/centros-costo", { empresa: B1, body: { nombre: "CC de B", codigo: "OPE" } });
    check(ccB.status === 201, "El mismo código de centro de costo se puede usar en otra empresa");
    check((await ca.req("GET", "/catalogos/puestos", { empresa: A1 })).json.every((p: any) => p.idempresa === A1), "El listado de puestos trae solo los de la empresa");
    check((await ca.req("PUT", `/catalogos/puestos/${puestoB.json.idpuesto}`, { empresa: A1, body: { nombre: "hack" } })).status === 404, "Editar un puesto de otra empresa da 404");
    check((await co.req("POST", "/catalogos/puestos", { empresa: A1, body: { nombre: "x" } })).status === 403, "Sin permiso de catálogos no puede crear");
    const globales = (await ca.req("GET", "/catalogos/globales", { empresa: A1 })).json;
    check(!globales.convenios.some((c: any) => c.codigo === "DEMO-UTA"), "Una empresa real no ve los convenios demo", `${globales.convenios.length} convenios`);
    check(globales.provincias.length === 24 && globales.motivosEgreso.length >= 8, "Catálogos globales: 24 provincias y motivos de egreso");

    // --- Alta de legajos ---------------------------------------------------------------
    const persona = (cuilN: number, ap: string) => ({ apellido: ap, nombre: "Prueba", nroDocumento: String(20000000 + cuilN), cuil: cuitPrueba(cuilN, "20"), telefono: "111" });
    const cond1 = { vigenteDesde: "2026-01-01", idconvenio: conv.idconvenio, idcategoria: cat.idcategoria, idpuesto: puesto.json.idpuesto, idcentrocosto: cc.json.idcentrocosto, idestablecimiento: est.json.idestablecimiento, remuneracion: "1500000.50", horasSemanales: 48 };
    const l1 = await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n, "Pérez"), legajo: { fechaIngreso: "2020-03-01" }, condicion: cond1 } });
    check(l1.status === 201 && l1.json.nrolegajo === 1 && l1.json.reingreso === false, "Alta de legajo: número automático 1", `HTTP ${l1.status} ${JSON.stringify(l1.json)}`);
    const l2 = await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 1, "Gómez"), legajo: { fechaIngreso: "2021-05-10" } } });
    check(l2.status === 201 && l2.json.nrolegajo === 2, "El segundo legajo toma el número 2");
    const lB = await cb.req("POST", "/legajos", { empresa: B1, body: { persona: persona(n + 2, "Díaz"), legajo: { nrolegajo: 1, fechaIngreso: "2022-01-03" } } });
    check(lB.status === 201 && lB.json.nrolegajo === 1, "El legajo nº 1 se repite en otra empresa");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 3, "Otro"), legajo: { nrolegajo: 1, fechaIngreso: "2023-01-01" } } })).status === 409, "Legajo nº 1 repetido en la misma empresa da 409");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n, "Pérez"), legajo: { fechaIngreso: "2023-01-01" } } })).status === 409, "Mismo CUIL con legajo vigente da 409");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: { ...persona(n + 4, "Mal"), cuil: "20111111113" }, legajo: { fechaIngreso: "2023-01-01" } } })).status === 400, "CUIL con dígito verificador inválido da 400");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 5, "Mal"), legajo: { fechaIngreso: "2023-01-01" }, condicion: { ...cond1, idpuesto: puestoB.json.idpuesto } } })).status === 400, "Condición con puesto de otra empresa da 400");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 5, "Mal"), legajo: { fechaIngreso: "2023-01-01" }, condicion: { ...cond1, idcategoria: catOtro.idcategoria } } })).status === 400, "Categoría de otro convenio da 400");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 5, "Mal"), legajo: { fechaIngreso: "2023-01-01" }, condicion: { ...cond1, vigenteDesde: "2022-01-01" } } })).status === 400, "Condición inicial anterior al ingreso da 400");
    check((await co.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 6, "Op"), legajo: { fechaIngreso: "2023-01-01" } } })).status === 403, "El operador sin 'legajos.crear' recibe 403");
    // Nada de lo anterior debe haber dejado una persona suelta.
    check((await prisma.persona.count({ where: { idempresa: A1, deletedAt: null } })) === 2, "Los altas rechazados no dejaron personas huérfanas");

    // --- Historial de condiciones -------------------------------------------------------
    const id1 = l1.json.idlegajo;
    const c2 = await ca.req("POST", `/legajos/${id1}/condiciones`, { empresa: A1, body: { ...cond1, vigenteDesde: "2026-09-01", remuneracion: "1700000", motivoCambio: "Paritaria" } });
    check(c2.status === 201, "Nueva condición con vigencia futura");
    const det = (await ca.req("GET", `/legajos/${id1}`, { empresa: A1 })).json;
    check(det.condiciones.length === 2, "El historial conserva las dos condiciones", `${det.condiciones.length}`);
    const [nueva, vieja] = det.condiciones;
    check(vieja.vigenteHasta?.startsWith("2026-08-31") && nueva.vigenteHasta === null, "A la anterior se le cerró la vigencia el día previo", `${vieja.vigenteHasta}`);
    check(vieja.remuneracion === "1500000.5" || vieja.remuneracion === "1500000.50", "La condición vieja no se pisó", String(vieja.remuneracion));
    check((await ca.req("POST", `/legajos/${id1}/condiciones`, { empresa: A1, body: { ...cond1, vigenteDesde: "2026-05-01" } })).status === 409, "No se inserta una condición en el pasado");
    check((await ca.req("POST", `/legajos/${id1}/condiciones`, { empresa: A1, body: { ...cond1, vigenteDesde: "2026-09-01" } })).status === 409, "No se repite la fecha de inicio");
    check((await ca.req("GET", `/legajos/${id1}`, { empresa: A1 })).json.persona.cuil === persona(n, "").cuil, "El admin ve el detalle");

    // --- Remuneración según permisos ------------------------------------------------------
    const detOp = (await co.req("GET", `/legajos/${id1}`, { empresa: A1 })).json;
    check(detOp.condiciones.every((c: any) => c.remuneracion === null), "Sin 'ver_remuneracion' el detalle no trae importes");
    check(det.condiciones.some((c: any) => c.remuneracion !== null), "Con el permiso sí trae los importes");
    const listaOp = (await co.req("GET", "/legajos", { empresa: A1 })).json;
    check(listaOp.items.every((i: any) => !i.condicionVigente || i.condicionVigente.remuneracion === null), "El listado tampoco filtra remuneraciones al operador");
    check((await co.req("POST", `/legajos/${id1}/condiciones`, { empresa: A1, body: { ...cond1, vigenteDesde: "2027-01-01" } })).status === 403, "El operador no puede cargar condiciones");

    // --- Listado, búsqueda y aislamiento ------------------------------------------------------
    const lista = (await ca.req("GET", "/legajos", { empresa: A1 })).json;
    check(lista.total === 2 && lista.items.length === 2, "El listado de A1 trae sus 2 legajos", `${lista.total}`);
    check((await ca.req("GET", "/legajos?q=g%C3%B3mez", { empresa: A1 })).json.total === 1, "Búsqueda por apellido sin distinguir mayúsculas ni tildes de entrada");
    check((await ca.req("GET", "/legajos?q=2", { empresa: A1 })).json.items.some((i: any) => i.nrolegajo === 2), "Búsqueda por número de legajo");
    check((await ca.req("GET", "/legajos?limite=1&pagina=2", { empresa: A1 })).json.items.length === 1, "Paginación");
    check((await cb.req("GET", "/legajos", { empresa: B1 })).json.items.every((i: any) => i.persona.apellido === "Díaz"), "El listado de B1 no incluye legajos de A1");
    check((await cb.req("GET", `/legajos/${id1}`, { empresa: B1 })).status === 404, "Pedir un legajo de otra empresa da 404");
    check((await cb.req("PUT", `/legajos/${id1}/persona`, { empresa: B1, body: { ...persona(n, "Hack") } })).status === 404, "Editar un legajo de otra empresa da 404");
    check((await cb.req("POST", `/legajos/${id1}/condiciones`, { empresa: B1, body: { vigenteDesde: "2030-01-01" } })).status === 404, "Agregar condición a un legajo ajeno da 404");
    check((await cb.req("PUT", `/legajos/${id1}/egreso`, { empresa: B1, body: { fechaEgreso: "2026-12-31", idmotivoegreso: 1 } })).status === 404, "Egresar un legajo ajeno da 404");
    check((await cb.req("DELETE", `/legajos/${id1}`, { empresa: B1 })).status === 404, "Borrar un legajo ajeno da 404");
    check((await cb.req("GET", `/legajos/${id1}/cuentas/1/cbu`, { empresa: B1 })).status === 404, "Pedir el CBU de un legajo ajeno da 404");

    // --- Edición de datos personales y auditoría ------------------------------------------------------
    const sinCambios = await ca.req("PUT", `/legajos/${id1}/persona`, { empresa: A1, body: persona(n, "Pérez") });
    check(sinCambios.json?.cambios === false, "Guardar sin cambios no genera nada");
    const conCambio = await ca.req("PUT", `/legajos/${id1}/persona`, { empresa: A1, body: { ...persona(n, "Pérez"), telefono: "222" } });
    check(conCambio.json?.cambios === true, "Un cambio real se guarda");
    const audMod = await prisma.registroActividad.findFirst({ where: { idempresa: A1, modulo: "Legajos", accion: "MODIFICACION", idRegistro: BigInt(id1) }, orderBy: { idregistroactividad: "desc" } });
    const cambiosAud = (audMod?.cambios ?? []) as Array<{ campo: string; anterior: unknown; nuevo: unknown }>;
    check(cambiosAud.length === 1 && cambiosAud[0].campo === "telefono" && cambiosAud[0].anterior === "111" && cambiosAud[0].nuevo === "222", "La auditoría registra solo el campo que cambió", JSON.stringify(cambiosAud));
    check((await ca.req("PUT", `/legajos/${id1}/persona`, { empresa: A1, body: persona(n + 1, "Pérez") })).status === 409, "Cambiar a un CUIL ya usado da 409");

    // --- Cuentas bancarias: cifrado y permisos -------------------------------------------------------------
    const cbu = armarCbu("0110012", "3456789012345");
    check((await ca.req("POST", `/legajos/${id1}/cuentas`, { empresa: A1, body: { cbu: "123", vigenteDesde: "2026-01-01" } })).status === 400, "CBU de largo incorrecto da 400");
    check((await ca.req("POST", `/legajos/${id1}/cuentas`, { empresa: A1, body: { cbu: cbu.slice(0, 21) + "9", vigenteDesde: "2026-01-01" } })).status === 400, "CBU con dígito verificador inválido da 400");
    const cta = await ca.req("POST", `/legajos/${id1}/cuentas`, { empresa: A1, body: { cbu, alias: "mi.alias.sueldo", vigenteDesde: "2026-01-01" } });
    check(cta.status === 201 && cta.json.cbuEnmascarado.endsWith(cbu.slice(-4)) && !cta.json.cbuEnmascarado.includes(cbu.slice(0, 10)), "Alta de cuenta: la respuesta trae solo el CBU enmascarado");
    const fila = await prisma.legajoCuentaBancaria.findFirst({ where: { idlegajo: BigInt(id1), deletedAt: null } });
    check(!!fila && !fila.cbuCifrado.includes(cbu) && !fila.cbuCifrado.includes(cbu.slice(0, 8)) && !(fila.aliasCifrado ?? "").includes("alias") && fila.cbuUltimos4 === cbu.slice(-4), "En la base el CBU y el alias están cifrados");
    const detalle = JSON.stringify((await ca.req("GET", `/legajos/${id1}`, { empresa: A1 })).json);
    check(!detalle.includes(cbu) && !detalle.includes("cbuCifrado") && detalle.includes("cbuEnmascarado"), "El detalle del legajo nunca devuelve el CBU ni el texto cifrado");
    check((await co.req("GET", `/legajos/${id1}/cuentas/${cta.json.idlegajocuenta}/cbu`, { empresa: A1 })).status === 403, "El operador sin permiso no ve el CBU (403)");
    check((await co.req("POST", `/legajos/${id1}/cuentas`, { empresa: A1, body: { cbu, vigenteDesde: "2027-01-01" } })).status === 403, "El operador no puede cargar cuentas");
    const antes = await prisma.registroActividad.count({ where: { idempresa: A1, accion: "CONSULTA_SENSIBLE" } });
    const verCbu = await ca.req("GET", `/legajos/${id1}/cuentas/${cta.json.idlegajocuenta}/cbu`, { empresa: A1 });
    check(verCbu.status === 200 && verCbu.json.cbu === cbu && verCbu.json.alias === "mi.alias.sueldo", "Con permiso se obtiene el CBU y el alias en claro");
    const despues = await prisma.registroActividad.count({ where: { idempresa: A1, accion: "CONSULTA_SENSIBLE" } });
    check(despues === antes + 1, "Cada lectura del CBU deja un registro CONSULTA_SENSIBLE", `${antes} -> ${despues}`);
    const cbu2 = armarCbu("0140012", "1111111111111");
    check((await ca.req("POST", `/legajos/${id1}/cuentas`, { empresa: A1, body: { cbu: cbu2, vigenteDesde: "2026-06-01" } })).status === 201, "Cuenta nueva reemplaza a la vigente");
    const cuentas = await prisma.legajoCuentaBancaria.findMany({ where: { idlegajo: BigInt(id1), deletedAt: null }, orderBy: { vigenteDesde: "asc" } });
    check(cuentas.length === 2 && cuentas[0].vigenteHasta?.toISOString().startsWith("2026-05-31") === true, "La cuenta anterior quedó cerrada el día previo");
    const toda = JSON.stringify(await prisma.registroActividad.findMany({ where: { idempresa: A1 }, select: { cambios: true, entidadNombre: true } }));
    check(!toda.includes(cbu) && !toda.includes(cbu2) && !toda.includes("mi.alias") && !toda.includes("1500000") && !toda.includes("1700000"), "La auditoría no contiene CBU, alias ni importes de remuneración");

    // --- Equipo de Vetria: los dos recorridos sobre un legajo ------------------------------------------------
    const mq = await altaMiembro(su, "eq", { modulos: ["LEGAJOS"], cartera: { grupos: [], empresas: [A1] } });
    check(mq.status === 201, "Alta de un miembro del equipo con A1 en su cartera");
    const cq = await e.login(mq.email);
    const personaEq = (k: number) => ({ persona: { apellido: "Equipo", nombre: "Prueba", nroDocumento: String(61000000 + k), cuil: cuitPrueba(n + 70 + k, "20") }, legajo: { fechaIngreso: "2024-01-01" } });
    const urlCbu = `/legajos/${id1}/cuentas/${cta.json.idlegajocuenta}/cbu`;
    // AUTOGESTION (A1 lo es por defecto): el equipo da soporte, mira.
    const detEq = JSON.stringify((await cq.req("GET", `/legajos/${id1}`, { empresa: A1 })).json);
    check((await cq.req("GET", `/legajos/${id1}`, { empresa: A1 })).status === 200 && !detEq.includes(cbu) && detEq.includes("cbuEnmascarado"), "AUTOGESTION: el equipo ve el legajo con el CBU enmascarado");
    check((await cq.req("GET", urlCbu, { empresa: A1 })).status === 403, "AUTOGESTION: el equipo no pide el CBU en claro (403)");
    check((await cq.req("POST", "/legajos", { empresa: A1, body: personaEq(1) })).status === 403 && (await cq.req("POST", `/legajos/${id1}/cuentas`, { empresa: A1, body: { cbu, vigenteDesde: "2028-01-01" } })).status === 403, "AUTOGESTION: no crea legajos ni cuentas (403)");
    check((await cq.req("GET", "/legajos", { empresa: B1 })).status === 403, "El equipo no entra a B1 (fuera de su cartera)");
    // TERCERIZADA: el equipo liquida, trabaja el legajo completo.
    const a1 = (await su.req("GET", `/empresas/${A1}`)).json;
    const modalidad = (m: string) => su.req("PUT", `/empresas/${A1}`, { body: { idgrupo: e!.grupoA, nmempresa: a1.nmempresa, razonSocial: a1.razonSocial, cuit: a1.cuit, modalidad: m } });
    check((await modalidad("TERCERIZADA")).status === 200, "Se pasa A1 a TERCERIZADA");
    const antesEq = await prisma.registroActividad.count({ where: { accion: "CONSULTA_SENSIBLE", idusuarioActor: mq.idusuario } });
    const cbuEq = await cq.req("GET", urlCbu, { empresa: A1 });
    check(cbuEq.status === 200 && cbuEq.json.cbu === cbu, "TERCERIZADA: el equipo ve el CBU en claro para liquidar");
    check((await prisma.registroActividad.count({ where: { accion: "CONSULTA_SENSIBLE", idusuarioActor: mq.idusuario } })) === antesEq + 1, "...y esa lectura queda como CONSULTA_SENSIBLE a su nombre");
    check((await cq.req("POST", "/legajos", { empresa: A1, body: personaEq(2) })).status === 201, "TERCERIZADA: el equipo da de alta un legajo");
    check((await modalidad("AUTOGESTION")).status === 200 && (await cq.req("GET", urlCbu, { empresa: A1 })).status === 403, "Al volver a AUTOGESTION se corta de inmediato");

    // --- Familiares: módulo LEGAJOS --------------------------------------------------------------------------
    const fam = { parentesco: "HIJO", apellido: "Pérez", nombre: "Hijo", fechaNacimiento: "2018-04-02", aCargo: true, aCargoDesde: "2018-04-02" };
    check((await ca.req("POST", `/legajos/${id1}/familiares`, { empresa: A1, body: fam })).status === 403, "Sin el módulo LEGAJOS los familiares dan 403");
    check((await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "LEGAJOS", idgrupo: e.grupoA, activo: true } })).status === 200, "El superadmin activa LEGAJOS para el grupo A");
    const f1 = await ca.req("POST", `/legajos/${id1}/familiares`, { empresa: A1, body: fam });
    check(f1.status === 201, "Con el módulo activo se cargan familiares");
    check((await ca.req("POST", `/legajos/${id1}/familiares`, { empresa: A1, body: { ...fam, aCargoHasta: "2017-01-01" } })).status === 400, "Rango 'a cargo' invertido da 400");
    check((await ca.req("DELETE", `/legajos/${id1}/familiares/${f1.json.idlegajofamiliar}`, { empresa: A1 })).status === 204, "Se da de baja un familiar");
    check((await cb.req("POST", `/legajos/${id1}/familiares`, { empresa: B1, body: fam })).status === 403, "El módulo activado para el grupo A no se filtra al grupo B");

    // --- Egreso y reingreso ------------------------------------------------------------------------------------------
    check((await ca.req("PUT", `/legajos/${id1}/egreso`, { empresa: A1, body: { fechaEgreso: "2019-01-01", idmotivoegreso: 1 } })).status === 400, "El egreso no puede ser anterior al ingreso");
    check((await ca.req("PUT", `/legajos/${id1}/egreso`, { empresa: A1, body: { fechaEgreso: "2026-12-31", idmotivoegreso: 999 } })).status === 400, "Motivo de egreso inexistente da 400");
    check((await ca.req("PUT", `/legajos/${id1}/egreso`, { empresa: A1, body: { fechaEgreso: "2026-12-31", idmotivoegreso: 1 } })).status === 204, "Se registra el egreso");
    const tras = (await ca.req("GET", `/legajos/${id1}`, { empresa: A1 })).json;
    check(tras.condiciones[0].vigenteHasta?.startsWith("2026-12-31") && tras.cuentasBancarias[0].vigenteHasta?.startsWith("2026-12-31"), "Egresar cierra la condición y la cuenta vigentes");
    check((await ca.req("PUT", `/legajos/${id1}/egreso`, { empresa: A1, body: { fechaEgreso: "2027-01-31", idmotivoegreso: 1 } })).status === 409, "No se egresa dos veces");
    check((await ca.req("POST", `/legajos/${id1}/condiciones`, { empresa: A1, body: { ...cond1, vigenteDesde: "2027-02-01" } })).status === 400, "No se agregan condiciones después del egreso");
    check((await ca.req("GET", "/legajos", { empresa: A1 })).json.total === 1, "El listado por defecto oculta a los egresados");
    check((await ca.req("GET", "/legajos?estado=egresados", { empresa: A1 })).json.total === 1, "El filtro 'egresados' los muestra");
    check((await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n, "Pérez"), legajo: { fechaIngreso: "2026-12-31" } } })).status === 400, "El reingreso no puede ser anterior o igual al egreso");
    const re = await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n, "Pérez"), legajo: { fechaIngreso: "2027-03-01" }, condicion: { ...cond1, vigenteDesde: "2027-03-01" } } });
    check(re.status === 201 && re.json.reingreso === true && re.json.nrolegajo === 3 && re.json.idpersona === l1.json.idpersona, "Reingreso: legajo nuevo (nº 3) con la misma persona", JSON.stringify(re.json));

    // --- Baja de un legajo sin historia ----------------------------------------------------------------------------------
    const id2 = l2.json.idlegajo;
    check((await ca.req("DELETE", `/legajos/${id2}`, { empresa: A1 })).status === 204, "Se borra un legajo sin novedades ni liquidaciones");
    check((await ca.req("GET", `/legajos/${id2}`, { empresa: A1 })).status === 404, "El legajo borrado ya no se ve");
    const rea = await ca.req("POST", "/legajos", { empresa: A1, body: { persona: persona(n + 1, "Gómez"), legajo: { fechaIngreso: "2028-01-01" } } });
    check(rea.status === 201, "Después de borrarlo se puede volver a dar de alta el mismo CUIL");
  } finally {
    mostrar();
    await limpiar(e);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
