import { api } from "@/lib/api";

// Contrato: docs/legajos-novedades-importacion.md y backend/src/routes/legajos.routes.ts.
// Los ids BigInt llegan como string; las fechas DATE, como medianoche UTC; los
// decimales, como string.

export const MODALIDADES = {
  TIEMPO_INDETERMINADO: "Tiempo indeterminado",
  PLAZO_FIJO: "Plazo fijo",
  EVENTUAL: "Eventual",
  TEMPORADA: "Temporada",
  TIEMPO_PARCIAL: "Tiempo parcial",
  OTRA: "Otra",
} as const;
export const JORNADAS = { COMPLETA: "Completa", PARCIAL: "Parcial", REDUCIDA: "Reducida" } as const;
export const TIPOS_REMUNERACION = { MENSUAL: "Mensual", JORNAL: "Jornal", HORA: "Por hora" } as const;
export const PARENTESCOS = {
  CONYUGE: "Cónyuge",
  CONVIVIENTE: "Conviviente",
  HIJO: "Hijo/a",
  HIJO_CONYUGE: "Hijo/a del cónyuge",
  MENOR_A_CARGO: "Menor a cargo",
  PADRE_MADRE: "Padre o madre",
  OTRO: "Otro",
} as const;
export const TIPOS_CUENTA = { CUENTA_SUELDO: "Cuenta sueldo", CAJA_AHORRO: "Caja de ahorro", CUENTA_CORRIENTE: "Cuenta corriente" } as const;

export type Modalidad = keyof typeof MODALIDADES;
export type Jornada = keyof typeof JORNADAS;
export type TipoRemuneracion = keyof typeof TIPOS_REMUNERACION;
export type Parentesco = keyof typeof PARENTESCOS;
export type TipoCuenta = keyof typeof TIPOS_CUENTA;

export interface Condicion {
  idlegajocondicion: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  idconvenio: number | null;
  idcategoria: number | null;
  idpuesto: string | null;
  modalidad: Modalidad;
  jornada: Jornada;
  horasSemanales: string | null;
  tipoRemuneracion: TipoRemuneracion;
  /** null sin `legajos.ver_remuneracion`, o si cobra por escala. */
  remuneracion: string | null;
  idestablecimiento: string | null;
  idcentrocosto: string | null;
  idobrasocial: number | null;
  idsindicato: number | null;
  afiliadoSindical: boolean;
  motivoCambio: string | null;
  convenio?: { codigo: string; nmconvenio: string } | null;
  categoria?: { codigo: string; nmcategoria: string } | null;
  puesto?: { nmpuesto: string } | null;
  centroCosto?: { codigo: string; nmcentrocosto: string } | null;
  establecimiento?: { codigo: string | null; nmestablecimiento: string } | null;
  obraSocial?: { nmobrasocial: string } | null;
  sindicato?: { nmsindicato: string } | null;
}

export interface LegajoListado {
  idlegajo: string;
  nrolegajo: number;
  persona: { apellido: string; nombre: string; nroDocumento: string; cuil: string };
  fechaIngreso: string;
  fechaEgreso: string | null;
  condicionVigente: Condicion | null;
}

export interface PaginaLegajos {
  total: number;
  pagina: number;
  limite: number;
  items: LegajoListado[];
}

export interface Persona {
  apellido: string;
  nombre: string;
  tipoDocumento: string;
  nroDocumento: string;
  cuil: string;
  fechaNacimiento: string | null;
  sexo: string | null;
  idestadocivil: number | null;
  idnacionalidad: string | null;
  calle: string | null;
  calleNumero: string | null;
  callePiso: string | null;
  calleDpto: string | null;
  codpostal: string | null;
  idprovincia: string | null;
  idlocalidad: string | null;
  telefono: string | null;
  email: string | null;
}

export interface Familiar {
  idlegajofamiliar: string;
  parentesco: Parentesco;
  apellido: string;
  nombre: string;
  nroDocumento: string | null;
  cuil: string | null;
  fechaNacimiento: string | null;
  discapacidad: boolean;
  aCargo: boolean;
  aCargoDesde: string | null;
  aCargoHasta: string | null;
}

export interface Cuenta {
  idlegajocuenta: string;
  banco: string | null;
  tipoCuenta: TipoCuenta;
  cbuEnmascarado: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
}

export interface Legajo {
  idlegajo: string;
  nrolegajo: number;
  persona: Persona;
  fechaIngreso: string;
  fechaAntiguedad: string | null;
  fechaEgreso: string | null;
  obsEgreso: string | null;
  obs: string | null;
  motivoEgreso: { nmmotivoegreso: string } | null;
  condiciones: Condicion[];
  familiares: Familiar[];
  cuentasBancarias: Cuenta[];
}

export interface TipoNovedad {
  idtiponovedad: number;
  codigo: string;
  nmtiponovedad: string;
  unidad: "DIAS" | "HORAS" | "CANTIDAD" | "IMPORTE";
  requiereRango: boolean;
}

export interface CatalogosGlobales {
  convenios: { idconvenio: number; codigo: string; nmconvenio: string; categorias: { idcategoria: number; codigo: string; nmcategoria: string }[] }[];
  obrasSociales: { idobrasocial: number; nmobrasocial: string }[];
  sindicatos: { idsindicato: number; nmsindicato: string }[];
  motivosEgreso: { idmotivoegreso: number; nmmotivoegreso: string }[];
  estadosCiviles: { idestadocivil: number; nmestadocivil: string }[];
  provincias: { idprovincia: string; nmprovincia: string }[];
  tiposNovedad: TipoNovedad[];
}

export const CATALOGOS_EMPRESA = {
  "centros-costo": { titulo: "Centros de costo", uno: "centro de costo", pk: "idcentrocosto", nombre: "nmcentrocosto", conCodigo: true },
  establecimientos: { titulo: "Establecimientos", uno: "establecimiento", pk: "idestablecimiento", nombre: "nmestablecimiento", conCodigo: true },
  puestos: { titulo: "Puestos", uno: "puesto", pk: "idpuesto", nombre: "nmpuesto", conCodigo: false },
} as const;
export type TipoCatalogo = keyof typeof CATALOGOS_EMPRESA;

export interface ItemCatalogo {
  id: string;
  nombre: string;
  codigo: string | null;
  activo: boolean;
}

export async function listarCatalogo(tipo: TipoCatalogo): Promise<ItemCatalogo[]> {
  const c = CATALOGOS_EMPRESA[tipo];
  const filas = await api.get<Record<string, unknown>[]>(`/catalogos/${tipo}`);
  return filas.map((f) => ({ id: String(f[c.pk]), nombre: String(f[c.nombre]), codigo: (f.codigo as string | null) ?? null, activo: f.activo !== false }));
}
export const guardarCatalogo = (tipo: TipoCatalogo, datos: { nombre: string; codigo?: string; activo: boolean }, id?: string) =>
  id ? api.put(`/catalogos/${tipo}/${id}`, datos) : api.post(`/catalogos/${tipo}`, datos);
export const eliminarCatalogo = (tipo: TipoCatalogo, id: string) => api.delete(`/catalogos/${tipo}/${id}`);

export const catalogosGlobales = () => api.get<CatalogosGlobales>("/catalogos/globales");

/** Todo lo que necesita el formulario de condiciones. */
export async function catalogosDeCondicion() {
  const [globales, puestos, centros, establecimientos] = await Promise.all([
    catalogosGlobales(),
    listarCatalogo("puestos"),
    listarCatalogo("centros-costo"),
    listarCatalogo("establecimientos"),
  ]);
  return { ...globales, puestos, centros, establecimientos };
}
export type CatalogosCondicion = Awaited<ReturnType<typeof catalogosDeCondicion>>;

export function listarLegajos(filtro: { q?: string; estado?: "activos" | "egresados" | "todos"; pagina?: number; limite?: number }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtro)) if (v) q.set(k, String(v));
  return api.get<PaginaLegajos>(`/legajos?${q}`);
}
export const obtenerLegajo = (id: string) => api.get<Legajo>(`/legajos/${id}`);

export type DatosPersona = Persona;
export type DatosCondicion = Omit<
  Condicion,
  "idlegajocondicion" | "vigenteHasta" | "convenio" | "categoria" | "puesto" | "centroCosto" | "establecimiento" | "obraSocial" | "sindicato"
>;

export const crearLegajo = (datos: {
  persona: DatosPersona;
  legajo: { nrolegajo?: number; fechaIngreso: string; fechaAntiguedad: string | null; obs: string | null };
  condicion?: DatosCondicion;
}) => api.post<{ idlegajo: string; nrolegajo: number; reingreso: boolean }>("/legajos", datos);

export const editarPersona = (id: string, datos: DatosPersona & { fechaAntiguedad: string | null; obs: string | null }) => api.put(`/legajos/${id}/persona`, datos);
export const agregarCondicion = (id: string, datos: DatosCondicion) => api.post(`/legajos/${id}/condiciones`, datos);
export const egresarLegajo = (id: string, datos: { fechaEgreso: string; idmotivoegreso: number; obsEgreso: string | null }) => api.put(`/legajos/${id}/egreso`, datos);
export const eliminarLegajo = (id: string) => api.delete(`/legajos/${id}`);

export type DatosFamiliar = Omit<Familiar, "idlegajofamiliar">;
export const guardarFamiliar = (id: string, datos: DatosFamiliar, idfamiliar?: string) =>
  idfamiliar ? api.put(`/legajos/${id}/familiares/${idfamiliar}`, datos) : api.post(`/legajos/${id}/familiares`, datos);
export const eliminarFamiliar = (id: string, idfamiliar: string) => api.delete(`/legajos/${id}/familiares/${idfamiliar}`);

export const agregarCuenta = (id: string, datos: { cbu: string; alias: string | null; tipoCuenta: TipoCuenta; vigenteDesde: string }) =>
  api.post(`/legajos/${id}/cuentas`, datos);
/** Queda registrado en la auditoría. El resultado solo se muestra: no guardarlo. */
export const verCbu = (id: string, idcuenta: string) => api.get<{ cbu: string; alias: string | null }>(`/legajos/${id}/cuentas/${idcuenta}/cbu`);
export const eliminarCuenta = (id: string, idcuenta: string) => api.delete(`/legajos/${id}/cuentas/${idcuenta}`);
