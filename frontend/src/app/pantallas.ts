import * as React from "react";
import {
  Boxes,
  Building2,
  Calculator,
  ChartNoAxesColumn,
  ClipboardList,
  FileSpreadsheet,
  FlaskConical,
  Gauge,
  History,
  Home,
  IdCard,
  Library,
  Scale,
  ScrollText,
  ShieldCheck,
  Sigma,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { CodigoModulo } from "@/types/api";

// REGISTRO ÚNICO de pantallas: de acá salen las rutas, el menú, el título de la
// pantalla y quién puede entrar. Para agregar una pantalla ver docs/frontend.md.

export const GRUPOS_MENU = ["General", "Sueldos", "Administración", "Plataforma"] as const;

export interface Acceso {
  /** Clave de permiso en la empresa activa. */
  permiso?: string;
  /** Módulos que tienen que estar activos (todos). */
  modulos?: CodigoModulo[];
  /** Alcanza con uno de estos módulos. */
  algunModulo?: CodigoModulo[];
  soloSuperadmin?: boolean;
  /** Alcanza con tener uno de estos permisos en alguna cuenta (grupo); el superadmin entra siempre. */
  algunPermisoGrupo?: string[];
  /** Alta y edición de grupos: el superadmin o un miembro del equipo con `puedeGestionarGrupos`. */
  gestionaGrupos?: boolean;
  /** Es del equipo de Vetria (superadmin o miembro con cartera). No necesita empresa activa. */
  soloEquipo?: boolean;
  /** Catálogo global (convenios, conceptos, parámetros): entra quien puede verlo, aunque no tenga empresa. */
  catalogo?: boolean;
  /** Solo para quien puede ver el catálogo general (no hay permiso de empresa que lo reemplace). */
  soloCatalogo?: boolean;
}

export interface Pantalla extends Acceso {
  ruta: string;
  titulo: string;
  /** Línea de apoyo bajo el título. */
  descripcion: string;
  icono: LucideIcon;
  grupo: (typeof GRUPOS_MENU)[number];
  /** Pantalla de detalle (`/algo/:id`): tiene ruta y título pero no aparece en el menú ni en Inicio. */
  oculta?: boolean;
  /** Sin esto se muestra como "próximamente". */
  componente?: React.LazyExoticComponent<React.ComponentType>;
}

const InicioPage = React.lazy(() => import("@/features/inicio/InicioPage"));
const LegajosPage = React.lazy(() => import("@/features/legajos/LegajosPage"));
const LegajoDetallePage = React.lazy(() => import("@/features/legajos/LegajoDetallePage"));
const NovedadesPage = React.lazy(() => import("@/features/novedades/NovedadesPage"));
const ImportacionPage = React.lazy(() => import("@/features/importacion/ImportacionPage"));
const ConveniosPage = React.lazy(() => import("@/features/convenios/ConveniosPage"));
const ConvenioDetallePage = React.lazy(() => import("@/features/convenios/ConvenioDetallePage"));
const CatalogosPage = React.lazy(() => import("@/features/catalogos/CatalogosPage"));
const ParametrosPage = React.lazy(() => import("@/features/parametros/ParametrosPage"));
const ConceptosPage = React.lazy(() => import("@/features/conceptos/ConceptosPage"));
const ConceptoDetallePage = React.lazy(() => import("@/features/conceptos/ConceptoDetallePage"));
const LiquidacionesPage = React.lazy(() => import("@/features/liquidaciones/LiquidacionesPage"));
const LiquidacionDetallePage = React.lazy(() => import("@/features/liquidaciones/LiquidacionDetallePage"));
const LegajoLiquidadoPage = React.lazy(() => import("@/features/liquidaciones/LegajoLiquidadoPage"));
const SimuladorPage = React.lazy(() => import("@/features/costo/SimuladorPage"));
const ReportesPage = React.lazy(() => import("@/features/liquidaciones/reportes/ReportesPage"));
const UsuariosPage = React.lazy(() => import("@/features/usuarios/UsuariosPage"));
const RolesPage = React.lazy(() => import("@/features/roles/RolesPage"));
const AuditoriaPage = React.lazy(() => import("@/features/auditoria/AuditoriaPage"));
const EmpresasPage = React.lazy(() => import("@/features/empresas/EmpresasPage"));
const EmpresaInicioPage = React.lazy(() => import("@/features/inicio/EmpresaInicioPage"));
const PuestaEnMarchaPage = React.lazy(() => import("@/features/puestaEnMarcha/PuestaEnMarchaPage"));
const EquipoPage = React.lazy(() => import("@/features/equipo/EquipoPage"));
const GruposPage = React.lazy(() => import("@/features/grupos/GruposPage"));

// Permiso y módulos tienen que coincidir con lo que exige el backend en la ruta.
export const PANTALLAS: Pantalla[] = [
  // Para el equipo de Vetria y el superadmin, «Inicio» es el panel de cartera; para el resto, los accesos de su empresa.
  { ruta: "/", titulo: "Inicio", descripcion: "Tu punto de partida: el equipo de Vetria ve el estado de las empresas cliente; las empresas, sus accesos.", icono: Home, grupo: "General", componente: InicioPage },
  { ruta: "/empresa", titulo: "Empresa que operás", descripcion: "Lo que podés hacer en la empresa cliente elegida arriba.", icono: Building2, grupo: "General", soloEquipo: true, componente: EmpresaInicioPage },
  { ruta: "/puesta-en-marcha", titulo: "Puesta en marcha", descripcion: "Guía paso a paso para dejar una empresa lista: conceptos, fórmulas, legajos, liquidación y recibos. Se puede probar con una empresa de prueba.", icono: FlaskConical, grupo: "General", soloEquipo: true, componente: PuestaEnMarchaPage },

  { ruta: "/legajos", titulo: "Legajos", descripcion: "Datos de las personas, condiciones y cuentas.", icono: IdCard, grupo: "Sueldos", permiso: "legajos.ver", componente: LegajosPage },
  { ruta: "/legajos/:id", titulo: "Legajo", descripcion: "Datos, historial, familiares y cuentas.", icono: IdCard, grupo: "Sueldos", permiso: "legajos.ver", componente: LegajoDetallePage, oculta: true },
  { ruta: "/novedades", titulo: "Novedades", descripcion: "Horas, ausencias y adicionales de cada período.", icono: ClipboardList, grupo: "Sueldos", permiso: "novedades.ver", algunModulo: ["PRESENTISMO", "IMPORTACION"], componente: NovedadesPage },
  { ruta: "/importacion", titulo: "Importación", descripcion: "Carga de novedades desde Excel o CSV.", icono: FileSpreadsheet, grupo: "Sueldos", permiso: "importaciones.ver", modulos: ["IMPORTACION"], componente: ImportacionPage },
  { ruta: "/convenios", titulo: "Convenios", descripcion: "Convenios colectivos, categorías y escalas salariales con su historial. Los mantiene Vetria y los usan todas las empresas.", icono: ScrollText, grupo: "Sueldos", catalogo: true, permiso: "convenios.ver", componente: ConveniosPage },
  { ruta: "/convenios/:id", titulo: "Convenio", descripcion: "Categorías, escalas por vigencia y conceptos aplicados.", icono: ScrollText, grupo: "Sueldos", catalogo: true, permiso: "convenios.ver", componente: ConvenioDetallePage, oculta: true },
  { ruta: "/catalogos", titulo: "Catálogos generales", descripcion: "Sindicatos, obras sociales, bancos, provincias, motivos de egreso y tipos de novedad.", icono: Library, grupo: "Sueldos", catalogo: true, soloCatalogo: true, componente: CatalogosPage },
  { ruta: "/parametros", titulo: "Parámetros legales", descripcion: "Valores de ley que rigen en cada fecha (topes, alícuotas, mínimos). Los carga Vetria y los usan todas las empresas.", icono: Scale, grupo: "Sueldos", catalogo: true, permiso: "parametros.ver", componente: ParametrosPage },
  { ruta: "/conceptos", titulo: "Conceptos", descripcion: "Los conceptos que suman o restan en el recibo, con su fórmula y versiones.", icono: Sigma, grupo: "Sueldos", catalogo: true, permiso: "conceptos.ver", componente: ConceptosPage },
  { ruta: "/conceptos/:id", titulo: "Concepto", descripcion: "Versiones, fórmula y dónde se aplica.", icono: Sigma, grupo: "Sueldos", catalogo: true, permiso: "conceptos.ver", componente: ConceptoDetallePage, oculta: true },
  { ruta: "/liquidaciones", titulo: "Liquidaciones", descripcion: "Preliquidación, cierre y recibos.", icono: Calculator, grupo: "Sueldos", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"], componente: LiquidacionesPage },
  { ruta: "/liquidaciones/:id", titulo: "Liquidación", descripcion: "Cálculo, revisión, cierre y recibos.", icono: Calculator, grupo: "Sueldos", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"], componente: LiquidacionDetallePage, oculta: true },
  { ruta: "/liquidaciones/:id/legajos/:idll", titulo: "Legajo liquidado", descripcion: "Cada importe con su fórmula, entradas y bases.", icono: Calculator, grupo: "Sueldos", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"], componente: LegajoLiquidadoPage, oculta: true },
  { ruta: "/simulador", titulo: "Simulador de costo", descripcion: "Cuánto cuesta una persona de una categoría, sin crear el legajo.", icono: Gauge, grupo: "Sueldos", permiso: "liquidaciones.ver", modulos: ["LIQUIDACION"], componente: SimuladorPage },
  { ruta: "/reportes", titulo: "Reportes", descripcion: "Resumen de nómina y exportaciones.", icono: ChartNoAxesColumn, grupo: "Sueldos", permiso: "reportes.ver", modulos: ["LIQUIDACION", "REPORTES"], componente: ReportesPage },

  { ruta: "/usuarios", titulo: "Usuarios", descripcion: "Las personas que entran a esta empresa y con qué rol. Lo administra la empresa.", icono: Users, grupo: "Administración", permiso: "usuarios.ver", componente: UsuariosPage },
  { ruta: "/roles", titulo: "Roles y permisos", descripcion: "Qué puede hacer cada rol en esta empresa, dentro de los módulos que Vetria habilitó.", icono: ShieldCheck, grupo: "Administración", permiso: "roles.ver", componente: RolesPage },
  { ruta: "/auditoria", titulo: "Auditoría", descripcion: "Quién hizo qué y cuándo en esta empresa.", icono: History, grupo: "Administración", permiso: "auditoria.ver", componente: AuditoriaPage },

  { ruta: "/empresas", titulo: "Empresas", descripcion: "Alta, datos, modalidad y estado de las empresas cliente. Lo usa el equipo de Vetria.", icono: Building2, grupo: "Plataforma", algunPermisoGrupo: ["empresas.crear", "empresas.editar"], componente: EmpresasPage },
  { ruta: "/grupos", titulo: "Grupos y módulos", descripcion: "Cuentas contratantes y qué módulos tiene activos cada una. Lo usa el equipo de Vetria.", icono: Boxes, grupo: "Plataforma", gestionaGrupos: true, componente: GruposPage },
  { ruta: "/equipo", titulo: "Equipo de Vetria", descripcion: "Quién del equipo de Vetria ve qué empresas cliente y con qué módulos. Solo el superadmin.", icono: UserCog, grupo: "Plataforma", soloSuperadmin: true, componente: EquipoPage },
];
