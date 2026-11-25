// Prueba de punta a punta de la IMPORTACIÓN de novedades con login real y archivos
// .xlsx y .csv reales: mapeos por empresa, vista previa con errores por fila, filas con
// errores que no se importan, advertencias que quedan OBSERVADAS, confirmación atómica,
// deshacer, archivos repetidos o maliciosos y aislamiento entre empresas.
// Borra todo lo que crea.   Uso: npm run db:importacion

import ExcelJS from "exceljs";
import { prisma } from "../src/services/prisma";
import { check, crearEntorno, cuitPrueba, limpiar, mostrar, subir, type Entorno } from "./harness-http";

async function xlsx(filas: unknown[][], hoja = "Novedades"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(hoja);
  filas.forEach((f) => ws.addRow(f));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function main() {
  let e: Entorno | undefined;
  try {
    e = await crearEntorno();
    const { su, A1, B1, base } = e;
    const n = Date.now() % 9000000;

    const adminA = await e.alta(su, A1, "adminA", e.rol(A1, "Administrador de empresa"));
    const adminB = await e.alta(su, B1, "adminB", e.rol(B1, "Administrador de empresa"));
    const opA = await e.alta(su, A1, "opA", e.rol(A1, "Operador de novedades"));
    const liqA = await e.alta(su, A1, "liqA", e.rol(A1, "Liquidador"));
    check([adminA, adminB, opA, liqA].every((u) => u.status === 201), "Alta de admin A, admin B, operador y liquidador");
    const ca = await e.login(adminA.email);
    const cb = await e.login(adminB.email);
    const co = await e.login(opA.email);
    const cl = await e.login(liqA.email);

    // --- Módulo ------------------------------------------------------------------------------
    check((await ca.req("GET", "/importaciones", { empresa: A1 })).status === 403, "Sin el módulo IMPORTACION las importaciones dan 403");
    await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "IMPORTACION", idgrupo: e.grupoA, activo: true } });
    await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "IMPORTACION", idgrupo: e.grupoB, activo: true } });
    await su.req("PUT", "/modulos/activaciones", { body: { codigoModulo: "PRESENTISMO", idgrupo: e.grupoA, activo: true } });

    // --- Legajos y período -----------------------------------------------------------------
    const cuils: string[] = [];
    const alta = async (c: typeof ca, emp: number, k: number, ap: string) => {
      const cuil = cuitPrueba(n + k, "20");
      if (emp === A1) cuils.push(cuil);
      const r = await c.req("POST", "/legajos", { empresa: emp, body: { persona: { apellido: ap, nombre: "Prueba", nroDocumento: String(40000000 + k), cuil }, legajo: { fechaIngreso: "2020-03-01" } } });
      return r.json.idlegajo as string;
    };
    const L1 = await alta(ca, A1, 20, "Uno");
    const L2 = await alta(ca, A1, 21, "Dos");
    const L3 = await alta(ca, A1, 22, "Tres");
    await alta(cb, B1, 23, "DeB");
    const per = (await ca.req("POST", "/periodos", { empresa: A1, body: { anio: 2026, mes: 10 } })).json.idperiodo as string;
    const perB = (await cb.req("POST", "/periodos", { empresa: B1, body: { anio: 2026, mes: 10 } })).json.idperiodo as string;
    check(!!per && !!perB, "Se abren los períodos de A1 y B1");

    // --- Mapeos -----------------------------------------------------------------------------------
    const mapeoBody = {
      nmmapeo: "Planilla mensual",
      formato: "XLSX",
      filaEncabezado: 1,
      mapeo: {
        legajoPor: "nrolegajo",
        columnaLegajo: "Legajo",
        columnas: [
          { encabezado: "Días", tipo: "DIAS_TRABAJADOS" },
          { encabezado: "Hs 50%", tipo: "HS_EXTRA_50" },
          { encabezado: "Adelanto", tipo: "ADELANTO" },
          { encabezado: "Licencia", tipo: "LICENCIA_ENFERMEDAD" },
        ],
        columnaDesde: "Desde",
        columnaHasta: "Hasta",
      },
    };
    check((await co.req("POST", "/importacion-mapeos", { empresa: A1, body: mapeoBody })).status === 403, "El operador no administra mapeos");
    const mal = (cambio: object) => ca.req("POST", "/importacion-mapeos", { empresa: A1, body: { ...mapeoBody, nmmapeo: "x", mapeo: { ...mapeoBody.mapeo, ...cambio } } });
    check((await mal({ columnas: [{ encabezado: "Días", tipo: "NO_EXISTE" }] })).status === 400, "Un tipo de novedad inexistente en el mapeo da 400");
    check((await mal({ columnaDesde: null, columnaHasta: null })).status === 400, "Un tipo con rango sin columnas desde/hasta da 400");
    check((await mal({ columnas: [{ encabezado: "Días", tipo: "DIAS_TRABAJADOS" }, { encabezado: "días", tipo: "HS_EXTRA_50" }] })).status === 400, "Una columna asignada dos veces da 400");
    check((await mal({ legajoPor: "otro" })).status === 400, "'legajoPor' inválido da 400");
    const mp = await ca.req("POST", "/importacion-mapeos", { empresa: A1, body: mapeoBody });
    check(mp.status === 201, "El admin crea el mapeo de la empresa");
    check((await ca.req("POST", "/importacion-mapeos", { empresa: A1, body: mapeoBody })).status === 409, "Mapeo con nombre repetido da 409");
    const mapeoCuil = await ca.req("POST", "/importacion-mapeos", { empresa: A1, body: { nmmapeo: "Por CUIL (CSV)", formato: "CSV", mapeo: { legajoPor: "cuil", columnaLegajo: "CUIL", columnas: [{ encabezado: "Dias", tipo: "DIAS_TRABAJADOS" }] } } });
    check(mapeoCuil.status === 201, "Segundo mapeo, identificando por CUIL");
    check((await cb.req("GET", "/importacion-mapeos", { empresa: B1 })).json.length === 0, "B1 no ve los mapeos de A1");
    check((await cb.req("PUT", `/importacion-mapeos/${mp.json.idimportacionmapeo}`, { empresa: B1, body: mapeoBody })).status === 404, "Editar un mapeo ajeno da 404");
    check((await cb.req("DELETE", `/importacion-mapeos/${mp.json.idimportacionmapeo}`, { empresa: B1 })).status === 404, "Borrar un mapeo ajeno da 404");

    // --- Vista previa -----------------------------------------------------------------------------------
    const filas = [
      ["Legajo", "Días", "Hs 50%", "Adelanto", "Licencia", "Desde", "Hasta"],
      [1, 22, "4,5", "$ 50.000,00", null, null, null], // fila 2: ok (3 novedades)
      [2, 20, 0, null, 3, "05/10/2026", "07/10/2026"], // fila 3: ok (días + licencia; el 0 no genera nada)
      [99, 10, null, null, null, null, null], // fila 4: legajo inexistente
      [3, "abc", 5, null, null, null, null], // fila 5: valor inválido (la columna buena tampoco se importa)
      [1, null, 150, null, null, null, null], // fila 6: horas altas + duplicado en el archivo (observada)
      [2, 45, null, null, null, null, null], // fila 7: más días que el período
      [null, null, null, null, null, null, null], // fila vacía
    ];
    const archivo = { nombre: "novedades-octubre.xlsx", contenido: await xlsx(filas) };
    const sube = (c: typeof ca, emp: number, campos: Record<string, string>, a: typeof archivo | null) => subir(c, base, "/importaciones", campos, a, emp);
    const campos = { idperiodo: per, idmapeo: String(mp.json.idimportacionmapeo) };

    check((await sube(ca, A1, campos, null)).status === 400, "Sin archivo da 400");
    check((await sube(ca, A1, { idperiodo: per }, archivo)).status === 400, "Sin mapeo da 400");
    check((await sube(ca, A1, { ...campos, idperiodo: perB }, archivo)).status === 404, "Un período de otra empresa da 404");
    check((await sube(cb, B1, { idperiodo: perB, idmapeo: campos.idmapeo }, archivo)).status === 404, "Un mapeo de otra empresa da 404");
    check((await sube(ca, A1, campos, { nombre: "virus.exe", contenido: Buffer.from("MZ\0\0") })).status === 400, "Un .exe se rechaza");
    check((await sube(ca, A1, campos, { nombre: "x.csv", contenido: Buffer.from("MZ\0\0binario") })).status === 400, "Un binario disfrazado de .csv se rechaza");
    check((await sube(ca, A1, campos, { nombre: "x.xlsx", contenido: Buffer.from("esto no es un zip") })).status === 400, "Un texto disfrazado de .xlsx se rechaza");
    check((await sube(ca, A1, campos, { nombre: "grande.csv", contenido: Buffer.alloc(6 * 1024 * 1024, 65) })).status === 413, "Un archivo de 6 MB da 413");
    check((await sube(ca, A1, campos, { nombre: "otras.xlsx", contenido: await xlsx([["Otra", "Cosa"], [1, 2]]) })).status === 400, "Una planilla sin las columnas del mapeo da 400");
    const vp = await sube(ca, A1, campos, archivo);
    check(vp.status === 201 && vp.json.estado === "VISTA_PREVIA", "La planilla genera una vista previa", `HTTP ${vp.status} ${JSON.stringify(vp.json).slice(0, 200)}`);
    const j = vp.json;
    check(j.filasTotal === 6 && j.filasOk === 2 && j.filasObservadas === 1 && j.filasError === 3, "Cuenta 6 filas: 2 ok, 1 observada, 3 con error", `${j.filasTotal}/${j.filasOk}/${j.filasObservadas}/${j.filasError}`);
    check(j.novedadesAImportar === 6, "Hay 6 novedades candidatas", `${j.novedadesAImportar}`);
    const cod = (f: number) => j.errores.filter((x: any) => x.fila === f).map((x: any) => x.codigo);
    check(cod(4).includes("LEGAJO_INEXISTENTE"), "Fila 4: legajo inexistente");
    check(cod(5).includes("VALOR_INVALIDO"), "Fila 5: valor inválido");
    check(cod(7).includes("VALIDACION"), "Fila 7: más días que el período");
    check(j.errores.every((x: any) => x.columna), "Cada error indica la columna");
    check(j.advertencias.some((x: any) => x.fila === 6 && x.codigo === "VALOR_ALTO") && j.advertencias.some((x: any) => x.fila === 6 && x.codigo === "DUPLICADO"), "Fila 6: advertencias de horas altas y duplicado en el archivo");
    check((await prisma.novedad.count({ where: { idimportacion: BigInt(j.idimportacion) } })) === 0, "La vista previa todavía no creó novedades");
    const idImp = j.idimportacion as string;

    const det = (await ca.req("GET", `/importaciones/${idImp}?severidad=ERROR`, { empresa: A1 })).json;
    check(det.errores.total === 3 && det.errores.items.length === 3 && det.estado === "VISTA_PREVIA", "El detalle lista los errores guardados");
    check(!JSON.stringify(det).includes("vistaPrevia") && !JSON.stringify(det).includes("sha256"), "El detalle no expone la vista previa interna ni el hash");
    check((await cb.req("GET", `/importaciones/${idImp}`, { empresa: B1 })).status === 404, "Ver una importación ajena da 404");
    check((await cb.req("POST", `/importaciones/${idImp}/confirmar`, { empresa: B1, body: { omitirErrores: true } })).status === 404, "Confirmar una importación ajena da 404");
    check((await cb.req("POST", `/importaciones/${idImp}/descartar`, { empresa: B1 })).status === 404, "Descartar una importación ajena da 404");
    check((await cb.req("POST", `/importaciones/${idImp}/deshacer`, { empresa: B1 })).status === 404, "Deshacer una importación ajena da 404");

    // --- Confirmar ----------------------------------------------------------------------------------------------
    check((await ca.req("POST", `/importaciones/${idImp}/confirmar`, { empresa: A1, body: {} })).status === 409, "No se confirma con filas con error si no se piden omitir (409)");
    const conf = await ca.req("POST", `/importaciones/${idImp}/confirmar`, { empresa: A1, body: { omitirErrores: true } });
    check(conf.status === 200 && conf.json.novedadesCreadas === 6 && conf.json.observadas === 1 && conf.json.filasOmitidas === 3, "Se confirma omitiendo las filas con error", JSON.stringify(conf.json));
    check((await ca.req("POST", `/importaciones/${idImp}/confirmar`, { empresa: A1, body: { omitirErrores: true } })).status === 409, "No se confirma dos veces");
    const creadas = await prisma.novedad.findMany({ where: { idimportacion: BigInt(idImp) }, include: { tipoNovedad: true }, orderBy: { idnovedad: "asc" } });
    const v = (leg: string, cod: string) => creadas.filter((x) => x.idlegajo === BigInt(leg) && x.tipoNovedad.codigo === cod);
    check(creadas.length === 6 && creadas.filter((x) => x.estado === "CARGADA").length === 5 && creadas.filter((x) => x.estado === "OBSERVADA").length === 1, "Quedan 5 novedades CARGADAS y 1 OBSERVADA");
    check(v(L1, "DIAS_TRABAJADOS")[0]?.cantidad?.toString() === "22" && v(L1, "HS_EXTRA_50")[0]?.cantidad?.toString() === "4.5" && v(L1, "ADELANTO")[0]?.importe?.toString() === "50000", "Interpreta '4,5' y '$ 50.000,00' como 4.5 y 50000");
    const lic = v(L2, "LICENCIA_ENFERMEDAD")[0];
    check(lic?.cantidad?.toString() === "3" && lic.fechaDesde?.toISOString().startsWith("2026-10-05") === true && lic.fechaHasta?.toISOString().startsWith("2026-10-07") === true, "La licencia toma su rango de las columnas Desde y Hasta");
    check(v(L2, "HS_EXTRA_50").length === 0, "Una celda en 0 no genera novedad");
    check(v(L3, "DIAS_TRABAJADOS").length === 0 && v(L3, "HS_EXTRA_50").length === 0, "La fila con error no importó ni sus columnas buenas");
    const obs = creadas.find((x) => x.estado === "OBSERVADA");
    check(obs?.filaImportacion === 6 && /Importación:/.test(obs.observacion ?? ""), "La observada guarda su fila y el motivo", obs?.observacion ?? "");
    check(creadas.every((x) => x.idusuarioCarga === opA.idusuario || x.idusuarioCarga === adminA.idusuario), "Las novedades quedan a nombre de quien importó");
    const aud = await prisma.registroActividad.findFirst({ where: { idempresa: A1, accion: "IMPORTACION", modulo: "Importaciones", idRegistro: BigInt(idImp) } });
    check((aud?.cambios as any)?.novedades === 6 && JSON.stringify(aud?.cambios).length < 300, "La auditoría registra la importación con sus totales, sin los datos");
    check((await sube(ca, A1, campos, archivo)).status === 409, "El mismo archivo en el mismo período da 409");
    check((await ca.req("GET", `/importaciones?idperiodo=${per}`, { empresa: A1 })).json.some((x: any) => x.idimportacion === idImp && x.estado === "CONFIRMADA"), "El listado muestra la importación confirmada");

    // --- Deshacer ---------------------------------------------------------------------------------------------------------
    check((await co.req("POST", `/importaciones/${idImp}/deshacer`, { empresa: A1 })).status === 403, "El operador no deshace importaciones");
    const idsCargadas = creadas.filter((x) => x.estado === "CARGADA").map((x) => String(x.idnovedad));
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [idsCargadas[0]], estado: "APROBADA" } })).status === 200, "Se aprueba una de las novedades importadas");
    check((await cl.req("POST", `/importaciones/${idImp}/deshacer`, { empresa: A1 })).status === 409, "No se deshace si hay novedades ya aprobadas (409)");
    await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [idsCargadas[0]], estado: "CARGADA" } });
    const des = await cl.req("POST", `/importaciones/${idImp}/deshacer`, { empresa: A1 });
    check(des.status === 200 && des.json.novedadesBorradas === 6, "El liquidador deshace la importación completa", JSON.stringify(des.json));
    check((await ca.req("GET", `/novedades?idperiodo=${per}`, { empresa: A1 })).json.total === 0, "Ya no quedan novedades en el período");
    check((await ca.req("POST", `/importaciones/${idImp}/deshacer`, { empresa: A1 })).status === 409, "No se deshace dos veces");
    check((await ca.req("GET", `/importaciones/${idImp}`, { empresa: A1 })).json.estado === "DESHECHA", "La importación queda DESHECHA");

    // --- Descartar y CSV por CUIL -----------------------------------------------------------------------------------------------
    const csv = `CUIL;Dias\r\n${cuils[0]};22\r\n${cuils[1].replace(/(\d{2})(\d{8})(\d)/, "$1-$2-$3")};20\r\n12345678901;5\r\n`;
    const vp2 = await sube(ca, A1, { idperiodo: per, idmapeo: String(mapeoCuil.json.idimportacionmapeo) }, { nombre: "por-cuil.csv", contenido: Buffer.from(csv) });
    check(vp2.status === 201 && vp2.json.filasOk === 2 && vp2.json.filasError === 1, "CSV con ';': identifica por CUIL (también con guiones)", JSON.stringify(vp2.json).slice(0, 160));
    check((await ca.req("POST", `/importaciones/${vp2.json.idimportacion}/descartar`, { empresa: A1 })).status === 204, "Se descarta una vista previa");
    check((await ca.req("POST", `/importaciones/${vp2.json.idimportacion}/confirmar`, { empresa: A1, body: { omitirErrores: true } })).status === 409, "Una vista previa descartada no se confirma");
    check((await ca.req("POST", `/importaciones/${vp2.json.idimportacion}/deshacer`, { empresa: A1 })).status === 409, "Una vista previa descartada no se deshace");
    check((await prisma.novedad.count({ where: { idimportacion: BigInt(vp2.json.idimportacion) } })) === 0, "Descartar no creó novedades");
    check((await prisma.importacion.findUnique({ where: { idimportacion: BigInt(vp2.json.idimportacion) } }))?.vistaPrevia === null, "Al descartar se borra la vista previa guardada");

    // --- Período cerrado -----------------------------------------------------------------------------------------------------------------
    const vp3 = await sube(ca, A1, campos, archivo);
    check(vp3.status === 201, "Como la anterior se deshizo, el mismo archivo se puede volver a subir");
    check((await ca.req("POST", `/importaciones/${vp3.json.idimportacion}/confirmar`, { empresa: A1, body: { omitirErrores: true } })).status === 200, "Se vuelve a confirmar");
    const todas = (await ca.req("GET", `/novedades?idperiodo=${per}&limite=500`, { empresa: A1 })).json.items.map((x: any) => x.idnovedad);
    const obsNov = (await ca.req("GET", `/novedades?idperiodo=${per}&estado=OBSERVADA`, { empresa: A1 })).json.items[0].idnovedad;
    await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: [obsNov], estado: "CARGADA" } });
    check((await cl.req("POST", "/novedades/estado", { empresa: A1, body: { ids: todas, estado: "APROBADA" } })).status === 200, "Se aprueban todas");
    const vp4 = await sube(ca, A1, campos, { nombre: "otro.xlsx", contenido: await xlsx([filas[0], [1, 5, null, null, null, null, null]]) });
    check(vp4.status === 201, "Queda una vista previa abierta");
    check((await cl.req("POST", `/periodos/${per}/cerrar`, { empresa: A1 })).status === 204, "Se cierra el período");
    check((await ca.req("POST", `/importaciones/${vp4.json.idimportacion}/confirmar`, { empresa: A1, body: {} })).status === 409, "Con el período cerrado no se confirma una vista previa pendiente");
    check((await sube(ca, A1, campos, { nombre: "nuevo.xlsx", contenido: await xlsx([filas[0], [2, 5, null, null, null, null, null]]) })).status === 409, "Con el período cerrado no se sube una planilla nueva");
    check((await ca.req("POST", `/importaciones/${vp3.json.idimportacion}/deshacer`, { empresa: A1 })).status === 409, "Con el período cerrado no se deshace");
  } finally {
    mostrar();
    await limpiar(e);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
