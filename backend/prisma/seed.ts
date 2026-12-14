// Seed de ARRANQUE de VETRIA: solo lo imprescindible para que el sistema
// funcione en una base vacía. Idempotente (upsert por id estable).
//
// NO va acá: datos de ejemplo (scripts/cargar-demo.ts), valores normativos
// (alícuotas, topes, escalas: los carga Vetria y los valida un profesional),
// catálogos reales de obras sociales / sindicatos / bancos (se importan aparte),
// usuarios ni cuentas de Supabase Auth (las crea el backend, sesión S2).
//
// Los ids son explícitos y ESTABLES: nunca renumerar. Lo nuevo se agrega al
// final con ids nuevos. Al terminar se resincronizan las secuencias (ver
// wiki: fixflota-postgres-sequence-desync-seed).

import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// Módulos activables
// ---------------------------------------------------------------------------
const MODULOS: Array<[number, string, string, string]> = [
  [1, "LIQUIDACION", "Liquidación", "Cálculo de sueldos, preliquidación, cierre y recibos"],
  [2, "IMPORTACION", "Importación de novedades", "Carga de novedades desde Excel/CSV con mapeo por empresa"],
  [3, "LEGAJOS", "Legajos completos", "Legajo extendido: familiares, documentos, historial"],
  [4, "PRESENTISMO", "Presentismo", "Carga y aprobación de novedades del mes"],
  [5, "REPORTES", "Reportes", "Resumen de nómina, por concepto, por centro de costo"],
  [6, "RRHH", "RRHH extendido", "Funciones de RRHH fuera del MVP"],
  // Reservados (sin pantallas ni rutas todavía): Vetria los puede marcar al dar de alta una empresa.
  [7, "PORTAL", "Portal del colaborador", "Recibo e información propia de cada colaborador (reservado)"],
  [8, "BENEFICIOS", "Beneficios", "Beneficios para los colaboradores (reservado)"],
  [9, "DOCUMENTOS", "Documentos", "Documentos de la empresa y del colaborador (reservado)"],
  // Asistente de IA (F0: solo lectura y ayuda). Se enciende por empresa o por grupo como cualquier módulo.
  [10, "ASISTENTE", "Asistente de IA", "Asistente que explica pantallas y liquidaciones; el motor calcula, la IA explica"],
];

// ---------------------------------------------------------------------------
// Permisos: [id, clave, nombre visible, módulo]
// ---------------------------------------------------------------------------
const PERMISOS: Array<[number, string, string, string]> = [
  [1, "usuarios.ver", "Ver usuarios", "Usuarios"],
  [2, "usuarios.crear", "Crear usuarios", "Usuarios"],
  [3, "usuarios.editar", "Editar usuarios", "Usuarios"],
  [4, "usuarios.eliminar", "Eliminar usuarios", "Usuarios"],
  [5, "usuarios.exportar", "Exportar usuarios", "Usuarios"],
  [6, "empresas.ver", "Ver empresas", "Empresas"],
  [7, "empresas.crear", "Crear empresas", "Empresas"],
  [8, "empresas.editar", "Editar empresas", "Empresas"],
  [9, "empresas.eliminar", "Eliminar empresas", "Empresas"],
  [10, "empresas.exportar", "Exportar empresas", "Empresas"],
  [11, "grupos.ver", "Ver grupos", "Grupos"],
  [12, "grupos.crear", "Crear grupos", "Grupos"],
  [13, "grupos.editar", "Editar grupos", "Grupos"],
  [14, "grupos.eliminar", "Eliminar grupos", "Grupos"],
  [15, "grupos.exportar", "Exportar grupos", "Grupos"],
  [16, "roles.ver", "Ver roles", "Roles"],
  [17, "roles.crear", "Crear roles", "Roles"],
  [18, "roles.editar", "Editar roles", "Roles"],
  [19, "roles.eliminar", "Eliminar roles", "Roles"],
  [20, "roles.exportar", "Exportar roles", "Roles"],
  [21, "auditoria.ver", "Ver auditoría", "Auditoría"],
  [22, "auditoria.exportar", "Exportar auditoría", "Auditoría"],
  [23, "convenios.ver", "Ver convenios y escalas", "Convenios"],
  [24, "convenios.crear", "Crear convenios y escalas", "Convenios"],
  [25, "convenios.editar", "Editar convenios y escalas", "Convenios"],
  [26, "convenios.eliminar", "Eliminar convenios y escalas", "Convenios"],
  [27, "conceptos.ver", "Ver conceptos", "Conceptos"],
  [28, "conceptos.crear", "Crear conceptos", "Conceptos"],
  [29, "conceptos.editar", "Editar conceptos", "Conceptos"],
  [30, "conceptos.eliminar", "Eliminar conceptos", "Conceptos"],
  [31, "parametros.ver", "Ver parámetros legales", "Parámetros legales"],
  [32, "parametros.crear", "Crear parámetros legales", "Parámetros legales"],
  [33, "parametros.editar", "Editar parámetros legales", "Parámetros legales"],
  [34, "parametros.eliminar", "Eliminar parámetros legales", "Parámetros legales"],
  [35, "catalogos.ver", "Ver catálogos", "Catálogos"],
  [36, "catalogos.crear", "Crear catálogos", "Catálogos"],
  [37, "catalogos.editar", "Editar catálogos", "Catálogos"],
  [38, "catalogos.eliminar", "Eliminar catálogos", "Catálogos"],
  [39, "legajos.ver", "Ver legajos", "Legajos"],
  [40, "legajos.crear", "Crear legajos", "Legajos"],
  [41, "legajos.editar", "Editar legajos", "Legajos"],
  [42, "legajos.eliminar", "Eliminar legajos", "Legajos"],
  [43, "legajos.exportar", "Exportar legajos", "Legajos"],
  [44, "legajos.ver_datos_bancarios", "Ver datos bancarios", "Datos sensibles"],
  [45, "legajos.editar_datos_bancarios", "Editar datos bancarios", "Datos sensibles"],
  [46, "legajos.ver_documentos", "Ver documentos del legajo", "Datos sensibles"],
  [47, "legajos.ver_remuneracion", "Ver remuneración del legajo", "Datos sensibles"],
  [48, "novedades.ver", "Ver novedades", "Novedades"],
  [49, "novedades.crear", "Cargar novedades", "Novedades"],
  [50, "novedades.editar", "Editar novedades", "Novedades"],
  [51, "novedades.eliminar", "Eliminar novedades", "Novedades"],
  [52, "novedades.exportar", "Exportar novedades", "Novedades"],
  [53, "novedades.aprobar", "Aprobar novedades", "Novedades"],
  [54, "importaciones.ver", "Ver importaciones", "Importaciones"],
  [55, "importaciones.importar", "Importar novedades", "Importaciones"],
  [56, "importaciones.deshacer", "Deshacer importaciones", "Importaciones"],
  [57, "importaciones.mapeos", "Administrar mapeos de importación", "Importaciones"],
  [58, "periodos.ver", "Ver períodos", "Períodos"],
  [59, "periodos.crear", "Abrir períodos", "Períodos"],
  [60, "periodos.cerrar", "Cerrar períodos", "Períodos"],
  [61, "periodos.reabrir", "Reabrir períodos", "Períodos"],
  [62, "liquidaciones.ver", "Ver liquidaciones", "Liquidaciones"],
  [63, "liquidaciones.calcular", "Calcular liquidaciones", "Liquidaciones"],
  [64, "liquidaciones.cerrar", "Cerrar liquidaciones", "Liquidaciones"],
  [65, "liquidaciones.reabrir", "Reabrir liquidaciones", "Liquidaciones"],
  [66, "liquidaciones.anular", "Anular liquidaciones", "Liquidaciones"],
  [67, "liquidaciones.exportar", "Exportar liquidaciones", "Liquidaciones"],
  [68, "recibos.ver", "Ver recibos", "Recibos"],
  [69, "recibos.generar", "Generar recibos", "Recibos"],
  [70, "recibos.exportar", "Exportar recibos", "Recibos"],
  [71, "reportes.ver", "Ver reportes", "Reportes"],
  [72, "reportes.exportar", "Exportar reportes", "Reportes"],
  [73, "modulos.ver", "Ver módulos activos", "Módulos"],
  [74, "modulos.editar", "Activar o desactivar módulos", "Módulos"],
  // Portal del colaborador (reservado: todavía sin rutas).
  [75, "portal.ver_recibo", "Ver el propio recibo de sueldo", "Portal del colaborador"],
  [76, "portal.ver_perfil", "Ver la propia información", "Portal del colaborador"],
  // Solo del equipo de Vetria (rol de ámbito EQUIPO): escribir el catálogo GLOBAL (convenios, conceptos de sistema y de
  // convenio, parámetros legales). Nunca va a un rol de empresa: ver TODOS_MENOS_PLATAFORMA y requireEditorCatalogo.
  [77, "catalogo.editar", "Editar el catálogo general (convenios, conceptos y parámetros legales)", "Plataforma"],
  // Ver ese mismo catálogo sin depender de tener una empresa en la cartera (editar incluye ver).
  [78, "catalogo.ver", "Ver el catálogo general (convenios, conceptos y parámetros legales)", "Plataforma"],
  // Usar el asistente de IA. Además hace falta el módulo ASISTENTE activo en la empresa.
  [79, "asistente.usar", "Usar el asistente de IA", "Asistente"],
];

// ---------------------------------------------------------------------------
// Roles plantilla (idempresa null). Se clonan en cada empresa al crearla (S2).
// ---------------------------------------------------------------------------
const TODOS_MENOS_PLATAFORMA = PERMISOS.map((p) => p[1]).filter(
  (c) =>
    !c.startsWith("empresas.") ||
    c === "empresas.ver"
).filter((c) => !c.startsWith("grupos.") || c === "grupos.ver")
 .filter((c) => c !== "modulos.editar")
 .filter((c) => !c.startsWith("catalogo."));

const LIQUIDADOR = [
  "convenios.ver", "conceptos.ver", "parametros.ver", "catalogos.ver",
  "legajos.ver", "legajos.crear", "legajos.editar", "legajos.exportar",
  "legajos.ver_datos_bancarios", "legajos.editar_datos_bancarios", "legajos.ver_documentos", "legajos.ver_remuneracion",
  "novedades.ver", "novedades.crear", "novedades.editar", "novedades.eliminar", "novedades.exportar", "novedades.aprobar",
  "importaciones.ver", "importaciones.importar", "importaciones.deshacer", "importaciones.mapeos",
  "periodos.ver", "periodos.crear", "periodos.cerrar",
  "liquidaciones.ver", "liquidaciones.calcular", "liquidaciones.cerrar", "liquidaciones.exportar",
  "recibos.ver", "recibos.generar", "recibos.exportar",
  "reportes.ver", "reportes.exportar",
  "asistente.usar",
];

const PERMISOS_EQUIPO = [
  ...LIQUIDADOR,
  "usuarios.ver", "usuarios.crear", "usuarios.editar", "roles.ver", "empresas.ver", "grupos.ver", "modulos.ver",
  "auditoria.ver", "periodos.reabrir", "liquidaciones.reabrir", "liquidaciones.anular",
];

// ambito EMPRESA: plantilla que se copia a cada empresa al crearla. EQUIPO: rol del equipo de Vetria; se aplica por
// cartera (equipo_miembros) y nunca se clona. Ver docs/modelo-dos-ramas.md.
const ROLES: Array<{ id: number; nombre: string; ambito: "EMPRESA" | "EQUIPO"; permisos: string[] }> = [
  { id: 1, nombre: "Administrador de empresa", ambito: "EMPRESA", permisos: TODOS_MENOS_PLATAFORMA },
  { id: 2, nombre: "Liquidador", ambito: "EMPRESA", permisos: LIQUIDADOR },
  {
    id: 3,
    nombre: "Operador de novedades",
    ambito: "EMPRESA",
    permisos: [
      "legajos.ver",
      "novedades.ver", "novedades.crear", "novedades.editar", "novedades.eliminar",
      "importaciones.ver", "importaciones.importar",
      "periodos.ver",
      "asistente.usar",
    ],
  },
  {
    id: 4,
    nombre: "Consulta",
    ambito: "EMPRESA",
    permisos: ["legajos.ver", "novedades.ver", "periodos.ver", "liquidaciones.ver", "recibos.ver", "reportes.ver"],
  },
  // Los ids 5 ("Soporte de liquidación") y 6 ("Administrador de cuenta") se retiraron: ver ROLES_RETIRADOS.
  // Equipo de Vetria: lo operativo del Liquidador más lo necesario para acompañar a un cliente (crear usuarios,
  // ver la auditoría, reabrir). En una empresa de AUTOGESTION se reduce a solo lectura (equipo.service.ts).
  {
    id: 7,
    nombre: "Equipo de Vetria",
    ambito: "EQUIPO",
    permisos: PERMISOS_EQUIPO,
  },
  // Igual que el anterior, y además puede cargar y mantener el catálogo general (convenios, conceptos de
  // sistema y de convenio, parámetros legales). El superadmin lo asigna desde la ficha del miembro.
  // Id fijo y alto: los ids bajos los van ocupando las copias de roles de cada empresa (autoincrement).
  { id: 100, nombre: "Equipo de Vetria (con catálogo)", ambito: "EQUIPO", permisos: [...PERMISOS_EQUIPO, "catalogo.ver", "catalogo.editar"] },
  // Igual que el común, y además ve el catálogo general sin poder escribirlo.
  { id: 101, nombre: "Equipo de Vetria (ve el catálogo)", ambito: "EQUIPO", permisos: [...PERMISOS_EQUIPO, "catalogo.ver"] },
  // Colaborador: reservado para el portal del colaborador (ver su recibo y su información; a futuro muro y beneficios).
  { id: 8, nombre: "Colaborador", ambito: "EMPRESA", permisos: ["portal.ver_recibo", "portal.ver_perfil"] },
  // Contador: mira liquidaciones, recibos y reportes (y puede bajarlos); no carga ni cambia nada.
  {
    id: 9,
    nombre: "Contador",
    ambito: "EMPRESA",
    permisos: [
      "legajos.ver", "legajos.ver_remuneracion",
      "novedades.ver", "periodos.ver",
      "liquidaciones.ver", "liquidaciones.exportar",
      "recibos.ver", "recibos.exportar",
      "reportes.ver", "reportes.exportar",
      "asistente.usar",
    ],
  },
];

// Roles que ya no existen (baja lógica de la plantilla y de todas sus copias). La migración
// 20261212200000 ya reubicó a quienes los tenían.
const ROLES_RETIRADOS = ["Soporte de liquidación", "Administrador de cuenta"];

// ---------------------------------------------------------------------------
// Catálogos de sistema (nombres y códigos, sin valores normativos)
// ---------------------------------------------------------------------------
const CONDICIONES_IVA: Array<[number, string]> = [
  [1, "Responsable Inscripto"],
  [2, "Monotributo"],
  [3, "Exento"],
  [4, "No Responsable"],
  [5, "Consumidor Final"],
];

const ESTADOS_CIVILES: Array<[number, string]> = [
  [1, "Soltero/a"],
  [2, "Casado/a"],
  [3, "Divorciado/a"],
  [4, "Viudo/a"],
  [5, "Separado/a"],
  [6, "Unión convivencial"],
];

const MOTIVOS_EGRESO: Array<[number, string, string]> = [
  [1, "RENUNCIA", "Renuncia"],
  [2, "DESPIDO_SIN_CAUSA", "Despido sin causa"],
  [3, "DESPIDO_CON_CAUSA", "Despido con causa"],
  [4, "MUTUO_ACUERDO", "Mutuo acuerdo"],
  [5, "FIN_CONTRATO", "Fin de contrato"],
  [6, "PERIODO_PRUEBA", "Extinción en período de prueba"],
  [7, "JUBILACION", "Jubilación"],
  [8, "FALLECIMIENTO", "Fallecimiento"],
  [9, "ABANDONO", "Abandono de trabajo"],
  [10, "OTRO", "Otro"],
];

// Bases imponibles / de cálculo. Solo códigos: qué conceptos las integran y
// qué alícuotas se les aplican es configuración que valida Vetria.
const BASES: Array<[number, string, string, string]> = [
  [1, "JUBILACION", "Base aportes jubilatorios (SIPA)", "Base imponible para aportes al sistema previsional"],
  [2, "INSSJP", "Base Ley 19.032 (INSSJP)", "Base imponible para el aporte y la contribución al INSSJP"],
  [3, "OBRA_SOCIAL", "Base obra social", "Base imponible para aportes y contribuciones de obra social"],
  [4, "CONTRIBUCIONES", "Base contribuciones patronales", "Base para contribuciones de seguridad social del empleador"],
  [5, "ART", "Base ART", "Base para la alícuota de la aseguradora de riesgos del trabajo"],
  [6, "SINDICAL", "Base sindical", "Base para aportes y cuotas sindicales"],
  [7, "SAC", "Base SAC", "Remuneraciones que integran el cálculo del aguinaldo"],
  [8, "GANANCIAS", "Base impuesto a las ganancias", "Base para la retención de 4ta categoría"],
];

// Tipos de novedad de sistema. No apuntan a conceptos (eso depende del
// convenio): alimentan variables del motor por clave_regla.
const TIPOS_NOVEDAD: Array<[number, string, string, "DIAS" | "HORAS" | "CANTIDAD" | "IMPORTE", string, boolean]> = [
  [1, "DIAS_TRABAJADOS", "Días trabajados", "DIAS", "dias_trabajados", false],
  [2, "HS_EXTRA_50", "Horas extra al 50 %", "HORAS", "horas_extra_50", false],
  [3, "HS_EXTRA_100", "Horas extra al 100 %", "HORAS", "horas_extra_100", false],
  [4, "AUSENCIA_INJUSTIFICADA", "Ausencia injustificada", "DIAS", "ausencias_injustificadas", false],
  [5, "AUSENCIA_JUSTIFICADA", "Ausencia justificada", "DIAS", "ausencias_justificadas", false],
  [6, "LICENCIA_ENFERMEDAD", "Licencia por enfermedad", "DIAS", "dias_licencia_enfermedad", true],
  [7, "LICENCIA_ESPECIAL", "Licencia especial", "DIAS", "dias_licencia_especial", true],
  [8, "VACACIONES", "Vacaciones", "DIAS", "dias_vacaciones", true],
  [9, "LLEGADA_TARDE", "Llegadas tarde", "CANTIDAD", "llegadas_tarde", false],
  [10, "ADELANTO", "Adelanto de sueldo", "IMPORTE", "adelantos", false],
  [11, "DESCUENTO_VARIO", "Descuento vario", "IMPORTE", "descuentos_varios", false],
  [12, "ADICIONAL_IMPORTE", "Adicional por importe", "IMPORTE", "adicionales_importe", false],
];

// Argentina y sus 24 jurisdicciones (códigos ISO 3166-2:AR).
const PROVINCIAS: Array<[number, string, string]> = [
  [1, "Ciudad Autónoma de Buenos Aires", "C"],
  [2, "Buenos Aires", "B"],
  [3, "Catamarca", "K"],
  [4, "Chaco", "H"],
  [5, "Chubut", "U"],
  [6, "Córdoba", "X"],
  [7, "Corrientes", "W"],
  [8, "Entre Ríos", "E"],
  [9, "Formosa", "P"],
  [10, "Jujuy", "Y"],
  [11, "La Pampa", "L"],
  [12, "La Rioja", "F"],
  [13, "Mendoza", "M"],
  [14, "Misiones", "N"],
  [15, "Neuquén", "Q"],
  [16, "Río Negro", "R"],
  [17, "Salta", "A"],
  [18, "San Juan", "J"],
  [19, "San Luis", "D"],
  [20, "Santa Cruz", "Z"],
  [21, "Santa Fe", "S"],
  [22, "Santiago del Estero", "G"],
  [23, "Tierra del Fuego", "V"],
  [24, "Tucumán", "T"],
];

async function main() {
  for (const [idmodulo, codigo, nmmodulo, descripcion] of MODULOS) {
    await prisma.modulo.upsert({
      where: { idmodulo },
      update: { codigo, nmmodulo, descripcion },
      create: { idmodulo, codigo, nmmodulo, descripcion },
    });
  }

  for (const [idpermiso, clave, nmpermiso, modulo] of PERMISOS) {
    await prisma.permiso.upsert({
      where: { idpermiso },
      update: { clave, nmpermiso, modulo },
      create: { idpermiso, clave, nmpermiso, modulo },
    });
  }
  const idPorClave = new Map(PERMISOS.map(([id, clave]) => [clave, id]));

  for (const rol of ROLES) {
    await prisma.rol.upsert({
      where: { idrol: rol.id },
      update: { nmrol: rol.nombre, idempresa: null, ambito: rol.ambito, deletedAt: null },
      create: { idrol: rol.id, nmrol: rol.nombre, ambito: rol.ambito },
    });
    const ids = rol.permisos.map((c) => {
      const id = idPorClave.get(c);
      if (!id) throw new Error(`Permiso inexistente en el rol ${rol.nombre}: ${c}`);
      return id;
    });
    // Sincroniza exactamente: un upsert solo nunca saca permisos de una corrida anterior.
    await prisma.rolPermiso.deleteMany({ where: { idrol: rol.id, idpermiso: { notIn: ids } } });
    for (const idpermiso of ids) {
      await prisma.rolPermiso.upsert({
        where: { idrol_idpermiso: { idrol: rol.id, idpermiso } },
        update: { deletedAt: null },
        create: { idrol: rol.id, idpermiso },
      });
    }
  }

  for (const [idcondicioniva, nmcondicioniva] of CONDICIONES_IVA) {
    await prisma.condicionIva.upsert({
      where: { idcondicioniva },
      update: { nmcondicioniva },
      create: { idcondicioniva, nmcondicioniva },
    });
  }
  for (const [idestadocivil, nmestadocivil] of ESTADOS_CIVILES) {
    await prisma.estadoCivil.upsert({
      where: { idestadocivil },
      update: { nmestadocivil },
      create: { idestadocivil, nmestadocivil },
    });
  }
  for (const [idmotivoegreso, codigo, nmmotivoegreso] of MOTIVOS_EGRESO) {
    await prisma.motivoEgreso.upsert({
      where: { idmotivoegreso },
      update: { codigo, nmmotivoegreso },
      create: { idmotivoegreso, codigo, nmmotivoegreso },
    });
  }
  for (const [idbase, codigo, nmbase, descripcion] of BASES) {
    await prisma.baseImponible.upsert({
      where: { idbase },
      update: { codigo, nmbase, descripcion, orden: idbase },
      create: { idbase, codigo, nmbase, descripcion, orden: idbase },
    });
  }
  for (const [idtiponovedad, codigo, nmtiponovedad, unidad, claveRegla, requiereRango] of TIPOS_NOVEDAD) {
    await prisma.tipoNovedad.upsert({
      where: { idtiponovedad },
      update: { codigo, nmtiponovedad, unidad, claveRegla, requiereRango, idempresa: null },
      create: { idtiponovedad, codigo, nmtiponovedad, unidad, claveRegla, requiereRango },
    });
  }

  await prisma.pais.upsert({
    where: { idpais: 1n },
    update: { nmpais: "Argentina", siglas: "AR" },
    create: { idpais: 1n, nmpais: "Argentina", siglas: "AR" },
  });
  for (const [id, nmprovincia, siglas] of PROVINCIAS) {
    await prisma.provincia.upsert({
      where: { idprovincia: BigInt(id) },
      update: { nmprovincia, siglas, idpais: 1n },
      create: { idprovincia: BigInt(id), nmprovincia, siglas, idpais: 1n },
    });
  }

  // Resincronizar secuencias de las tablas con autoincrement que sembramos con id explícito.
  for (const [tabla, columna] of [
    ["permisos", "idpermiso"],
    ["roles", "idrol"],
    ["tipos_novedad", "idtiponovedad"],
    ["paises", "idpais"],
    ["provincias", "idprovincia"],
  ] as const) {
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('${tabla}', '${columna}'), COALESCE((SELECT MAX(${columna}) FROM ${tabla}), 1))`
    );
  }

  await prisma.rol.updateMany({ where: { nmrol: { in: ROLES_RETIRADOS }, deletedAt: null }, data: { deletedAt: new Date() } });

  // Las empresas existentes no tienen copia de las plantillas nuevas (se clonan al crear la empresa):
  // se les agrega la que falte, sin tocar los roles que ya personalizaron. El rol del equipo no se clona.
  const nuevas = ROLES.filter((r) => r.id > 4 && r.ambito === "EMPRESA");
  if (nuevas.length > 0) {
    const empresas = await prisma.empresa.findMany({ where: { deletedAt: null }, select: { idempresa: true } });
    for (const rol of nuevas) {
      const permisosRol = await prisma.rolPermiso.findMany({ where: { idrol: rol.id, deletedAt: null }, select: { idpermiso: true } });
      for (const { idempresa } of empresas) {
        const existe = await prisma.rol.findFirst({ where: { idempresa, nmrol: rol.nombre, deletedAt: null }, select: { idrol: true } });
        if (existe) continue;
        await prisma.rol.create({ data: { nmrol: rol.nombre, idempresa, rolPermisos: { create: permisosRol.map((p) => ({ idpermiso: p.idpermiso })) } } });
      }
    }
  }

  console.log("Seed de arranque completado:");
  console.log(`  Módulos: ${MODULOS.length} | Permisos: ${PERMISOS.length} | Roles plantilla: ${ROLES.map((r) => r.nombre).join(", ")}`);
  console.log(`  Bases imponibles: ${BASES.length} | Tipos de novedad: ${TIPOS_NOVEDAD.length} | Provincias: ${PROVINCIAS.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
