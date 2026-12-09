// Cliente único de la API de VETRIA. Las pantallas no usan fetch directo.
// - Sesión en cookies httpOnly: todo va con credentials "include".
// - CSRF por doble envío: token pedido a /csrf-token y reenviado en X-CSRF-Token.
// - Empresa activa: X-Empresa-Id se agrega solo (la fija AuthContext).
// - 401: intenta un refresh (una sola vez, compartido) y reintenta el pedido.

// Por defecto, el backend en el mismo host de la página (puerto 3000): las
// cookies "lax" necesitan que frontend y backend sean el mismo sitio.
export const API_URL = import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:3000`;

export class ApiError extends Error {
  status: number;
  detalles?: unknown;

  constructor(message: string, status: number, detalles?: unknown) {
    super(message);
    this.status = status;
    this.detalles = detalles;
  }
}

/** Mensaje para mostrar: el del backend (con el detalle de validación) o uno de respaldo. */
export function mensajeDeError(error: unknown, respaldo = "No se pudo completar la acción"): string {
  if (!(error instanceof ApiError)) return respaldo;
  const d = error.detalles as { formErrors?: string[]; fieldErrors?: Record<string, string[]> } | undefined;
  const campos = Object.entries(d?.fieldErrors ?? {}).map(([campo, msgs]) => `${campo}: ${msgs.join(", ")}`);
  const extra = [...(d?.formErrors ?? []), ...campos];
  return extra.length ? `${error.message}. ${extra.join(" · ")}` : error.message;
}

let empresaActiva: number | null = null;
let alExpirarSesion: (() => void) | null = null;
let csrfToken: string | null = null;
let csrfEnVuelo: Promise<string> | null = null;
let refreshEnVuelo: Promise<boolean> | null = null;

export function fijarEmpresaActiva(id: number | null) {
  empresaActiva = id;
}

export function setOnSessionExpired(handler: () => void) {
  alExpirarSesion = handler;
}

async function enviar(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError("No se pudo conectar con el servidor", 0);
  }
}

// Una sola promesa en vuelo: dos pedidos de token concurrentes dejan cruzados
// la cookie y el header y el backend responde 403.
function pedirCsrfToken(): Promise<string> {
  csrfEnVuelo ??= enviar(`${API_URL}/csrf-token`, { credentials: "include" })
    .then((res) => res.json())
    .then((data: { csrfToken: string }) => (csrfToken = data.csrfToken))
    .finally(() => {
      csrfEnVuelo = null;
    });
  return csrfEnVuelo;
}

// También coalescido: el refresh token rota, así que dos refresh a la vez se pisan.
function refrescarSesion(): Promise<boolean> {
  refreshEnVuelo ??= escribir("/auth/refresh", "POST")
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      refreshEnVuelo = null;
    });
  return refreshEnVuelo;
}

// Pedido que muta: lleva el token CSRF y, si el backend lo rechaza (venció la
// cookie, cambió el secreto), pide uno nuevo y reintenta una vez.
async function escribir(path: string, method: string, init: RequestInit = {}, reintento = false): Promise<Response> {
  if (!csrfToken) await pedirCsrfToken();
  const res = await enviar(`${API_URL}${path}`, {
    ...init,
    method,
    credentials: "include",
    headers: { ...(init.headers as Record<string, string>), "X-CSRF-Token": csrfToken ?? "" },
  });
  if (res.status === 403 && !reintento) {
    const data = await res.clone().json().catch(() => ({}));
    if (String(data.error ?? "").includes("CSRF")) {
      csrfToken = null;
      return escribir(path, method, init, true);
    }
  }
  return res;
}

export interface ApiOptions {
  /** Pisa la empresa activa para este pedido; null = sin X-Empresa-Id. */
  empresaId?: number | null;
  /** No intentar refresh ante un 401 (login, logout). */
  sinRefresh?: boolean;
}

interface Pedido extends ApiOptions {
  body?: unknown;
  blob?: boolean;
}

async function request<T>(method: string, path: string, opts: Pedido, reintento = false): Promise<T> {
  // Con FormData el navegador arma el Content-Type (con su boundary).
  const esFormData = opts.body instanceof FormData;
  const headers: Record<string, string> = {};
  if (opts.body !== undefined && !esFormData) headers["Content-Type"] = "application/json";
  const empresa = opts.empresaId === undefined ? empresaActiva : opts.empresaId;
  if (empresa !== null) headers["X-Empresa-Id"] = String(empresa);

  const init: RequestInit = {
    headers,
    body: esFormData ? (opts.body as FormData) : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  };
  const res = method === "GET" ? await enviar(`${API_URL}${path}`, { ...init, credentials: "include" }) : await escribir(path, method, init);

  if (res.status === 401 && !opts.sinRefresh) {
    if (!reintento && (await refrescarSesion())) return request<T>(method, path, opts, true);
    alExpirarSesion?.();
    throw new ApiError("Tu sesión expiró", 401);
  }

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error ?? "Error del servidor", res.status, data.detalles);
  }

  if (res.status === 204) return undefined as T;
  return (opts.blob ? res.blob() : res.json()) as Promise<T>;
}

export const api = {
  get: <T>(path: string, opts: ApiOptions = {}) => request<T>("GET", path, opts),
  post: <T>(path: string, body?: unknown, opts: ApiOptions = {}) => request<T>("POST", path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts: ApiOptions = {}) => request<T>("PUT", path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts: ApiOptions = {}) => request<T>("PATCH", path, { ...opts, body }),
  delete: <T = void>(path: string, opts: ApiOptions = {}) => request<T>("DELETE", path, opts),
  /** Descarga (PDF, Excel): devuelve el Blob. */
  descargar: (path: string, opts: ApiOptions = {}) => request<Blob>("GET", path, { ...opts, blob: true }),
  /** Subida de archivos (multipart). */
  upload: <T>(path: string, formData: FormData, opts: ApiOptions = {}) => request<T>("POST", path, { ...opts, body: formData }),
};
