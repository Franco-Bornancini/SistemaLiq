import { fechaParaInput, normalizarDecimal } from "@/lib/format";
import type { Condicion, DatosCondicion, DatosPersona, Jornada, Modalidad, Persona, TipoRemuneracion } from "./api";

// Estado de los formularios de persona y condición, y su conversión al cuerpo de la API.

export const TEXTOS_PERSONA = ["apellido", "nombre", "tipoDocumento", "nroDocumento", "cuil", "fechaNacimiento", "sexo", "calle", "calleNumero", "callePiso", "calleDpto", "codpostal", "telefono", "email"] as const;

export type FormPersona = Record<(typeof TEXTOS_PERSONA)[number] | "idestadocivil" | "idprovincia", string> & {
  // Sin catálogo en la API: se conservan para no borrarlos al editar.
  idnacionalidad: string | null;
  idlocalidad: string | null;
};

export function formPersona(p?: Persona): FormPersona {
  const textos = Object.fromEntries(TEXTOS_PERSONA.map((k) => [k, p?.[k] ?? ""])) as Record<(typeof TEXTOS_PERSONA)[number], string>;
  return {
    ...textos,
    tipoDocumento: p?.tipoDocumento ?? "DNI",
    fechaNacimiento: fechaParaInput(p?.fechaNacimiento),
    idestadocivil: p?.idestadocivil ? String(p.idestadocivil) : "ninguno",
    idprovincia: p?.idprovincia ?? "ninguno",
    idnacionalidad: p?.idnacionalidad ?? null,
    idlocalidad: p?.idlocalidad ?? null,
  };
}

export function datosPersona(f: FormPersona): DatosPersona {
  const o = (v: string) => v.trim() || null;
  return {
    apellido: f.apellido.trim(),
    nombre: f.nombre.trim(),
    tipoDocumento: f.tipoDocumento.trim() || "DNI",
    nroDocumento: f.nroDocumento.trim(),
    cuil: f.cuil.trim(),
    fechaNacimiento: o(f.fechaNacimiento),
    sexo: o(f.sexo),
    idestadocivil: f.idestadocivil === "ninguno" ? null : Number(f.idestadocivil),
    idnacionalidad: f.idnacionalidad,
    calle: o(f.calle),
    calleNumero: o(f.calleNumero),
    callePiso: o(f.callePiso),
    calleDpto: o(f.calleDpto),
    codpostal: o(f.codpostal),
    idprovincia: f.idprovincia === "ninguno" ? null : f.idprovincia,
    idlocalidad: f.idlocalidad,
    telefono: o(f.telefono),
    email: o(f.email),
  };
}

export interface FormCondicion {
  vigenteDesde: string;
  idconvenio: string;
  idcategoria: string;
  idpuesto: string;
  idcentrocosto: string;
  idestablecimiento: string;
  idobrasocial: string;
  idsindicato: string;
  afiliadoSindical: boolean;
  modalidad: Modalidad;
  jornada: Jornada;
  horasSemanales: string;
  tipoRemuneracion: TipoRemuneracion;
  remuneracion: string;
  motivoCambio: string;
}

const id = (v: number | string | null | undefined) => (v ? String(v) : "ninguno");

/** Arranca desde la última condición: lo habitual es cambiar una sola cosa. */
/** Jornada completa del convenio de Comercio: se precarga si el legajo no trae horas. */
export const HORAS_JORNADA_COMPLETA = "48";

export function formCondicion(base: Condicion | undefined, vigenteDesde: string): FormCondicion {
  const jornada = base?.jornada ?? "COMPLETA";
  return {
    vigenteDesde,
    idconvenio: id(base?.idconvenio),
    idcategoria: id(base?.idcategoria),
    idpuesto: id(base?.idpuesto),
    idcentrocosto: id(base?.idcentrocosto),
    idestablecimiento: id(base?.idestablecimiento),
    idobrasocial: id(base?.idobrasocial),
    idsindicato: id(base?.idsindicato),
    afiliadoSindical: base?.afiliadoSindical ?? false,
    modalidad: base?.modalidad ?? "TIEMPO_INDETERMINADO",
    jornada,
    horasSemanales: base?.horasSemanales?.replace(".", ",") ?? (jornada === "COMPLETA" ? HORAS_JORNADA_COMPLETA : ""),
    tipoRemuneracion: base?.tipoRemuneracion ?? "MENSUAL",
    remuneracion: base?.remuneracion?.replace(".", ",") ?? "",
    motivoCambio: "",
  };
}

export function datosCondicion(f: FormCondicion): DatosCondicion {
  const num = (v: string) => (v === "ninguno" ? null : Number(v));
  const big = (v: string) => (v === "ninguno" ? null : v);
  return {
    vigenteDesde: f.vigenteDesde,
    idconvenio: num(f.idconvenio),
    idcategoria: num(f.idcategoria),
    idpuesto: big(f.idpuesto),
    idcentrocosto: big(f.idcentrocosto),
    idestablecimiento: big(f.idestablecimiento),
    idobrasocial: num(f.idobrasocial),
    idsindicato: num(f.idsindicato),
    afiliadoSindical: f.afiliadoSindical,
    modalidad: f.modalidad,
    jornada: f.jornada,
    horasSemanales: normalizarDecimal(f.horasSemanales),
    tipoRemuneracion: f.tipoRemuneracion,
    remuneracion: normalizarDecimal(f.remuneracion),
    motivoCambio: f.motivoCambio.trim() || null,
  };
}
