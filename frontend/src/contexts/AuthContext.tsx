import * as React from "react";
import { api, ApiError, fijarEmpresaActiva, setOnSessionExpired } from "@/lib/api";
import type { CodigoModulo, EmpresaAcceso, Modalidad, UsuarioSesion } from "@/types/api";

interface AuthContextValue {
  usuario: UsuarioSesion | null;
  cargando: boolean;
  /** No se pudo consultar la sesión (backend caído): no es lo mismo que no tener sesión. */
  errorSesion: string | null;
  sesionExpirada: boolean;
  /** Cerró sesión a mano: el próximo ingreso va al inicio, no a la pantalla anterior. */
  cerroSesion: boolean;
  /** Empresas que puede elegir (para un superadmin, todas). */
  empresas: EmpresaAcceso[];
  empresaActiva: EmpresaAcceso | null;
  empresaActivaId: number | null;
  setEmpresaActivaId: (id: number) => void;
  /** Empresa que el equipo de Vetria usó por última vez y puede retomar. Es solo una sugerencia: nunca se activa sola. */
  ultimaEmpresa: EmpresaAcceso | null;
  /** Ve el seguimiento de la cartera (tablero y panel): superadmin, o equipo con ese permiso. */
  puedeSeguimiento: boolean;
  /** La empresa activa se mira pero no se toca (equipo de Vetria en una empresa en autogestión). */
  soloLectura: boolean;
  /** Es del equipo de Vetria (superadmin o miembro con cartera): tiene el panel de cartera. */
  esEquipo: boolean;
  /** Superadmin, o equipo de Vetria con catalogo.editar: puede escribir lo global (convenios, conceptos de sistema y de convenio, parámetros legales). */
  puedeCatalogo: boolean;
  /** Superadmin, o equipo con catalogo.ver / catalogo.editar: ve convenios, conceptos y parámetros legales aunque no tenga empresa. */
  puedeVerCatalogo: boolean;
  /** Permiso en la empresa activa. El superadmin tiene todos. */
  puede: (clave: string) => boolean;
  /** Módulo activo en la empresa activa. Vale también para el superadmin. */
  tieneModulo: (codigo: CodigoModulo) => boolean;
  /** Permiso sobre una cuenta (grupo), p. ej. "empresas.editar". El superadmin lo tiene en todas. */
  puedeEnGrupo: (clave: string, idgrupo: number) => boolean;
  /** Ids de las cuentas donde tiene el permiso; null = todas (superadmin). */
  gruposCon: (clave: string) => number[] | null;
  login: (identificador: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Vuelve a pedir usuario, permisos y módulos (tras cambiar roles, empresas o módulos). */
  recargarSesion: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/** Permisos que no escriben: las claves `.ver`, la remuneración y el asistente (solo consulta, no modifica nada). */
function esClaveDeLectura(clave: string) {
  return clave.endsWith(".ver") || clave === "legajos.ver_remuneracion" || clave === "asistente.usar";
}

// Última empresa usada (dura entre sesiones) y empresa elegida en esta pestaña (dura hasta cerrarla). El equipo de
// Vetria NO arranca en una empresa: solo la que eligió en esta pestaña sigue activa al recargar; la última es una
// sugerencia. Una empresa cliente conserva el comportamiento de siempre (retoma la última).
const CLAVE_EMPRESA = "vetria:empresaActivaId";
const CLAVE_EMPRESA_PESTANA = "vetria:empresaElegidaPestana";

function leer(almacen: () => Storage, clave: string): number | null {
  try {
    return Number(almacen().getItem(clave)) || null;
  } catch {
    return null;
  }
}
const leerUltima = () => leer(() => localStorage, CLAVE_EMPRESA);
const leerDePestana = () => leer(() => sessionStorage, CLAVE_EMPRESA_PESTANA);

interface EmpresaListada {
  idempresa: number;
  nmempresa: string;
  logoUrl: string | null;
  activa: boolean;
  modalidad?: Modalidad;
  interna?: boolean;
  grupo: { nmgrupo: string } | null;
}

// /auth/me solo trae membresías. Un superadmin opera sobre cualquier empresa:
// se completan con GET /empresas y sus módulos se piden al elegirlas.
async function empresasDe(usuario: UsuarioSesion): Promise<EmpresaAcceso[]> {
  if (!usuario.esSuperadmin) return [...usuario.empresas].sort((a, b) => a.nmempresa.localeCompare(b.nmempresa, "es"));
  const todas = await api.get<EmpresaListada[]>("/empresas", { empresaId: null });
  return todas.map(
    (e) =>
      usuario.empresas.find((m) => m.idempresa === e.idempresa) ?? {
        idempresa: e.idempresa,
        nmempresa: e.nmempresa,
        nmgrupo: e.grupo?.nmgrupo ?? null,
        nmrol: "Superadmin",
        idrol: 0,
        logoUrl: e.logoUrl,
        activa: e.activa,
        modalidad: e.modalidad ?? "AUTOGESTION",
        acceso: "equipo",
        soloLectura: false,
        fueraDeCartera: false,
        interna: e.interna ?? false,
        permisos: [],
        modulos: null,
      }
  );
}

interface Sesion {
  usuario: UsuarioSesion;
  empresas: EmpresaAcceso[];
}

async function pedirSesion(): Promise<Sesion> {
  const { usuario } = await api.get<{ usuario: UsuarioSesion }>("/auth/me", { empresaId: null });
  return { usuario, empresas: await empresasDe(usuario) };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [sesion, setSesion] = React.useState<Sesion | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [errorSesion, setErrorSesion] = React.useState<string | null>(null);
  const [sesionExpirada, setSesionExpirada] = React.useState(false);
  const [elegida, setElegida] = React.useState(leerDePestana);
  const [ultima, setUltima] = React.useState(leerUltima);
  const [modulosPedidos, setModulosPedidos] = React.useState<{ idempresa: number; modulos: string[] } | null>(null);
  const [cerroSesion, setCerroSesion] = React.useState(false);
  const habiaSesion = React.useRef(false);

  const empresas = React.useMemo(() => sesion?.empresas ?? [], [sesion]);
  const esEquipoSesion = Boolean(sesion?.usuario.esSuperadmin || sesion?.usuario.equipo);
  // El equipo de Vetria entra sin empresa y elige. Una empresa cliente retoma la última, y si no hay, la primera cliente.
  const base = esEquipoSesion
    ? (empresas.find((e) => e.idempresa === elegida) ?? null)
    : (empresas.find((e) => e.idempresa === (elegida ?? ultima)) ?? empresas.find((e) => !e.interna) ?? empresas[0] ?? null);
  const empresaActivaId = base?.idempresa ?? null;
  // Se fija durante el render (y no en un efecto) para que los efectos de las
  // pantallas hijas, que corren antes, ya manden la empresa correcta.
  fijarEmpresaActiva(empresaActivaId);

  const empresaActiva = React.useMemo(() => {
    if (!base || base.modulos !== null) return base;
    return { ...base, modulos: modulosPedidos?.idempresa === base.idempresa ? modulosPedidos.modulos : null };
  }, [base, modulosPedidos]);

  const faltanModulos = empresaActiva !== null && empresaActiva.modulos === null;
  React.useEffect(() => {
    if (!faltanModulos || empresaActivaId === null) return;
    let vigente = true;
    api
      .get<string[]>("/modulos/activos", { empresaId: empresaActivaId })
      .catch(() => [] as string[])
      .then((modulos) => {
        if (vigente) setModulosPedidos({ idempresa: empresaActivaId, modulos });
      });
    return () => {
      vigente = false;
    };
  }, [faltanModulos, empresaActivaId]);

  const aplicar = React.useCallback((nueva: Sesion | null) => {
    habiaSesion.current = nueva !== null;
    setModulosPedidos(null);
    setSesion(nueva);
  }, []);

  const recargarSesion = React.useCallback(async () => {
    try {
      aplicar(await pedirSesion());
      setErrorSesion(null);
    } catch (err) {
      // 401 = no hay sesión (o venció): lo resuelve el aviso de sesión expirada.
      if (!(err instanceof ApiError) || err.status !== 401) {
        setErrorSesion(err instanceof ApiError ? err.message : "No se pudo consultar la sesión");
      }
    } finally {
      setCargando(false);
    }
  }, [aplicar]);

  React.useEffect(() => {
    setOnSessionExpired(() => {
      // Sin sesión previa es simplemente un visitante: no hay nada que "expiró".
      if (habiaSesion.current) setSesionExpirada(true);
      aplicar(null);
    });
    recargarSesion();
  }, [aplicar, recargarSesion]);

  const setEmpresaActivaId = React.useCallback((id: number) => {
    setElegida(id);
    setUltima(id);
    try {
      localStorage.setItem(CLAVE_EMPRESA, String(id));
      sessionStorage.setItem(CLAVE_EMPRESA_PESTANA, String(id));
    } catch {
      // Sin localStorage la elección no persiste; no es un error.
    }
  }, []);

  const login = React.useCallback(
    async (identificador: string, password: string) => {
      // sinRefresh: un 401 acá es "contraseña incorrecta", no una sesión vencida.
      await api.post("/auth/login", { identificador, password }, { sinRefresh: true, empresaId: null });
      const nueva = await pedirSesion();
      setSesionExpirada(false);
      setCerroSesion(false);
      setErrorSesion(null);
      aplicar(nueva);
    },
    [aplicar]
  );

  const logout = React.useCallback(async () => {
    await api.post("/auth/logout", undefined, { sinRefresh: true, empresaId: null });
    setSesionExpirada(false);
    setCerroSesion(true);
    // La elección de la pestaña es de esa sesión: la próxima persona que entre no hereda una empresa.
    setElegida(null);
    try {
      sessionStorage.removeItem(CLAVE_EMPRESA_PESTANA);
    } catch {
      // Sin sessionStorage no hay nada que limpiar.
    }
    aplicar(null);
  }, [aplicar]);

  const soloLectura = Boolean(empresaActiva?.soloLectura) && !sesion?.usuario.esSuperadmin;
  const esEquipo = Boolean(sesion?.usuario.esSuperadmin || sesion?.usuario.equipo);
  const puedeSeguimiento = Boolean(sesion?.usuario.esSuperadmin || (sesion?.usuario.equipo && sesion.usuario.equipo.vistaSeguimiento !== "NINGUNA"));
  const ultimaEmpresa = esEquipo && ultima && ultima !== empresaActivaId ? (empresas.find((e) => e.idempresa === ultima && e.activa) ?? null) : null;
  const puedeCatalogo = Boolean(sesion?.usuario.esSuperadmin || sesion?.usuario.equipo?.puedeEditarCatalogo);
  const puedeVerCatalogo = Boolean(sesion?.usuario.esSuperadmin || sesion?.usuario.equipo?.puedeVerCatalogo || sesion?.usuario.equipo?.puedeEditarCatalogo);
  // Defensa extra: en solo lectura el backend ya recorta los permisos a los de lectura; acá además
  // se descarta cualquier clave que no sea de lectura, por si llegara alguna.
  const puede = React.useCallback(
    (clave: string) => {
      if (sesion?.usuario.esSuperadmin) return true;
      if (!empresaActiva?.permisos.includes(clave)) return false;
      return !empresaActiva.soloLectura || esClaveDeLectura(clave);
    },
    [sesion, empresaActiva]
  );
  const tieneModulo = React.useCallback((codigo: CodigoModulo) => Boolean(empresaActiva?.modulos?.includes(codigo)), [empresaActiva]);

  const gruposCon = React.useCallback(
    (clave: string) => {
      const u = sesion?.usuario;
      if (u?.esSuperadmin) return null;
      const propios = (u?.grupos ?? []).filter((g) => g.permisos.includes(clave)).map((g) => g.idgrupo);
      // El equipo con permiso de altas gestiona empresas solo en los grupos que tiene en cartera.
      const porEquipo = u?.equipo?.puedeGestionarEmpresas && (clave === "empresas.crear" || clave === "empresas.editar") ? u.equipo.cartera.grupos.map((g) => g.idgrupo) : [];
      return [...new Set([...propios, ...porEquipo])];
    },
    [sesion]
  );
  const puedeEnGrupo = React.useCallback((clave: string, idgrupo: number) => gruposCon(clave)?.includes(idgrupo) ?? true, [gruposCon]);

  const value: AuthContextValue = {
    usuario: sesion?.usuario ?? null,
    cargando,
    errorSesion,
    sesionExpirada,
    cerroSesion,
    empresas,
    empresaActiva,
    empresaActivaId,
    setEmpresaActivaId,
    ultimaEmpresa,
    puedeSeguimiento,
    soloLectura,
    esEquipo,
    puedeCatalogo,
    puedeVerCatalogo,
    puede,
    tieneModulo,
    puedeEnGrupo,
    gruposCon,
    login,
    logout,
    recargarSesion,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}
