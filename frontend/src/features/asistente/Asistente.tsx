import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { CircleHelp, RotateCcw, SendHorizontal, Sparkles, TriangleAlert, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AyudaPanel } from "@/ayuda/AyudaModulo";
import { Mascota } from "./Mascota";
import { enviarMensaje, obtenerEstado, type EnlaceAsistente, type EstadoAsistente, type TurnoHistorial, type UsoAsistente } from "./api";
import { contextoDeRuta, esRutaInterna, nombreHerramienta, sugerenciasPara, tieneDatoReservado } from "./contexto";

// Panel de chat del asistente de IA (F0: ayuda y lectura). Todo va por el backend: acá no hay claves ni
// llamadas a terceros, y la conversación vive solo en memoria (no se guarda en el navegador).
// Contrato: docs/asistente.md.

const MAX_MENSAJE = 2000;
const MAX_TURNOS = 10;

interface Turno {
  id: number;
  rol: "usuario" | "asistente";
  texto: string;
  herramientas?: string[];
  enlaces?: EnlaceAsistente[];
}

interface Fallo {
  texto: string;
  /** Se puede reintentar tal cual (falla del proveedor o de red). */
  reintentable: boolean;
}

function fallaDe(error: unknown): Fallo {
  if (!(error instanceof ApiError)) return { texto: "No se pudo consultar al asistente. Probá de nuevo.", reintentable: true };
  switch (error.status) {
    case 0:
      return { texto: "No se pudo conectar con el servidor. Revisá tu conexión y probá de nuevo.", reintentable: true };
    case 502:
    case 504:
      return { texto: "El asistente tardó demasiado o tuvo un problema. Probá de nuevo en un momento.", reintentable: true };
    case 503:
      return { texto: "El asistente no está disponible por ahora. Probá más tarde.", reintentable: false };
    case 429:
    case 403:
    case 400:
      return { texto: error.message, reintentable: false };
    default:
      return { texto: "El asistente no pudo responder. Probá de nuevo.", reintentable: true };
  }
}

interface Bloqueo {
  titulo: string;
  texto: string;
  /** Se puede volver a pedir el estado (falla de red o del servidor). */
  reintentable: boolean;
}

/** Por qué no se puede escribir cuando falla GET /asistente/estado: siempre en lenguaje simple y con qué hacer. */
function bloqueoDeEstado(error: unknown): Bloqueo {
  if (!(error instanceof ApiError)) return { titulo: "No se pudo consultar el estado del asistente", texto: "Ocurrió un error inesperado. Probá de nuevo.", reintentable: true };
  switch (error.status) {
    case 0:
      return { titulo: "Sin conexión con el servidor", texto: "No se pudo conectar. Revisá tu conexión a internet y probá de nuevo.", reintentable: true };
    case 401:
      return { titulo: "Tu sesión venció", texto: "Volvé a ingresar para usar el asistente.", reintentable: false };
    case 400:
      return { titulo: "Elegí una empresa", texto: "El asistente trabaja sobre una empresa. Elegila en la barra de arriba y volvé a abrir el asistente.", reintentable: false };
    case 403:
      return /módulo/i.test(error.message)
        ? { titulo: "El asistente no está activado en esta empresa", texto: "Pedile a tu contacto de Vetria que lo active para la empresa.", reintentable: false }
        : { titulo: "Tu rol no puede usar el asistente", texto: "Pedile a quien administra los roles de la empresa que te dé el permiso «Usar el asistente».", reintentable: false };
    case 404:
      return { titulo: "El servidor no tiene el asistente", texto: "El backend publicado es una versión vieja y no incluye el asistente. Hay que volver a desplegar el backend actualizado.", reintentable: true };
    default:
      return { titulo: "El asistente no pudo responder", texto: "Hubo un problema en el servidor. Probá de nuevo en un momento.", reintentable: true };
  }
}

function Marca() {
  return (
    <div className="mt-2 flex flex-col gap-0.5 border-t border-surface-border pt-2 text-xs text-text-secondary">
      <p className="flex items-center gap-1 font-semibold text-brand-primary">
        <Sparkles className="size-3.5" aria-hidden="true" /> Generada por IA
      </p>
      <p>Puede equivocarse. Los importes los calcula el sistema: revisalos siempre en el recibo.</p>
    </div>
  );
}

function Burbuja({ turno }: { turno: Turno }) {
  const esUsuario = turno.rol === "usuario";
  return (
    <li className={cn("flex", esUsuario ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm",
          esUsuario ? "rounded-br-md bg-brand-primary text-white" : "rounded-bl-md border border-surface-border bg-white text-text-primary"
        )}
      >
        <p className="sr-only">{esUsuario ? "Vos:" : "Asistente:"}</p>
        <p className="break-words whitespace-pre-wrap">{turno.texto}</p>
        {!esUsuario && (
          <>
            {turno.enlaces && turno.enlaces.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Accesos directos">
                {turno.enlaces.filter((e) => esRutaInterna(e.ruta)).map((e) => (
                  <li key={e.ruta}>
                    <Link to={e.ruta} className="inline-flex rounded-full border border-brand-primary/30 bg-brand-primary/5 px-2.5 py-1 text-xs font-medium text-brand-primary hover:bg-brand-primary/10">
                      {e.texto}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {turno.herramientas && turno.herramientas.length > 0 && <p className="mt-1.5 text-xs text-text-secondary">Consulté: {turno.herramientas.join(", ")}.</p>}
            <Marca />
          </>
        )}
      </div>
    </li>
  );
}

function textoUso(uso: UsoAsistente | EstadoAsistente | null) {
  if (!uso || uso.mensajesRestantes === null || uso.limiteMensajesDia === null) return null;
  const n = uso.mensajesRestantes;
  return n === 0 ? "Hoy ya usaste todos tus mensajes." : `Te ${n === 1 ? "queda 1 mensaje" : `quedan ${n} mensajes`} hoy.`;
}

function PanelChat({ abierto, onAyuda }: { abierto: boolean; onAyuda: () => void }) {
  const { pathname } = useLocation();
  const { pantalla, contexto, ruta } = React.useMemo(() => contextoDeRuta(pathname), [pathname]);
  const [estado, setEstado] = React.useState<EstadoAsistente | null>(null);
  const [errorEstado, setErrorEstado] = React.useState<Bloqueo | null>(null);
  const [intento, setIntento] = React.useState(0);
  const [turnos, setTurnos] = React.useState<Turno[]>([]);
  const [borrador, setBorrador] = React.useState("");
  const [pensando, setPensando] = React.useState(false);
  const [fallo, setFallo] = React.useState<Fallo | null>(null);
  const [uso, setUso] = React.useState<UsoAsistente | null>(null);
  const sigId = React.useRef(1);
  const generacion = React.useRef(0);
  const finRef = React.useRef<HTMLDivElement>(null);
  const campoRef = React.useRef<HTMLTextAreaElement>(null);

  // Al abrir se consulta si está activo y cuánto queda del día (no gasta nada).
  React.useEffect(() => {
    if (!abierto) return;
    campoRef.current?.focus();
    let vigente = true;
    obtenerEstado()
      .then((e) => vigente && (setErrorEstado(null), setEstado(e), setUso({ mensajesHoy: e.mensajesHoy, limiteMensajesDia: e.limiteMensajesDia, mensajesRestantes: e.mensajesRestantes })))
      .catch((e) => vigente && (setEstado(null), setErrorEstado(bloqueoDeEstado(e))));
    return () => {
      vigente = false;
    };
  }, [abierto, intento]);

  React.useEffect(() => {
    finRef.current?.scrollIntoView({ block: "end" });
  }, [turnos, pensando, fallo]);

  const sinMensajes = uso?.mensajesRestantes === 0;
  // Hay un motivo que impide escribir: se explica SIEMPRE en el cuerpo del panel (nunca queda mudo).
  const bloqueo: Bloqueo | null =
    errorEstado ??
    (estado && !estado.disponible
      ? { titulo: "El asistente no está disponible por ahora", texto: estado.motivo || "Está apagado o sin configurar. Todo lo demás del sistema funciona igual.", reintentable: true }
      : null);
  const apagado = bloqueo !== null;
  const reservado = tieneDatoReservado(borrador);
  const puedeEnviar = !pensando && !sinMensajes && !apagado && borrador.trim().length > 0 && borrador.length <= MAX_MENSAJE && !reservado;

  const pedir = async (texto: string, previos: Turno[]) => {
    const mia = ++generacion.current;
    setPensando(true);
    setFallo(null);
    const historial: TurnoHistorial[] = previos.slice(-MAX_TURNOS).map((t) => ({ rol: t.rol, texto: t.texto.slice(0, 4000) }));
    try {
      const r = await enviarMensaje({ mensaje: texto, pantalla, contexto, historial: historial.length ? historial : undefined });
      if (mia !== generacion.current) return;
      setTurnos((t) => [...t, { id: sigId.current++, rol: "asistente", texto: r.respuesta, herramientas: [...new Set(r.herramientas.filter((h) => h.ok).map((h) => nombreHerramienta(h.nombre)))], enlaces: r.enlaces }]);
      setUso(r.uso);
    } catch (e) {
      if (mia !== generacion.current) return;
      setFallo(fallaDe(e));
    } finally {
      if (mia === generacion.current) setPensando(false);
    }
  };

  const enviar = (texto: string) => {
    const limpio = texto.trim();
    if (!limpio || pensando) return;
    const previos = turnos;
    setTurnos((t) => [...t, { id: sigId.current++, rol: "usuario", texto: limpio }]);
    setBorrador("");
    void pedir(limpio, previos);
  };

  const reintentar = () => {
    const ultimo = turnos[turnos.length - 1];
    if (ultimo?.rol === "usuario") void pedir(ultimo.texto, turnos.slice(0, -1));
  };

  const nueva = () => {
    generacion.current++;
    setTurnos([]);
    setFallo(null);
    setPensando(false);
    campoRef.current?.focus();
  };

  const textoRestante = textoUso(uso);

  return (
    <DialogPrimitive.Content
      // Montado también cerrado (oculto): así la conversación sigue ahí al volver a abrirlo, sin guardarla en ningún lado.
      forceMount
      aria-describedby="asistente-descripcion"
      // Panel sin fondo oscuro: se puede seguir usando la pantalla mientras se conversa.
      onInteractOutside={(e) => e.preventDefault()}
      className="fixed inset-y-0 right-0 z-50 flex h-dvh w-full flex-col bg-page-bg shadow-[0_24px_60px_rgba(32,38,58,0.3)] outline-none duration-200 data-[state=closed]:hidden data-[state=open]:animate-in data-[state=open]:slide-in-from-right sm:max-w-md"
    >
      <header className="flex items-center gap-3 border-b border-surface-border bg-white px-4 py-3">
        <Mascota estado={pensando ? "pensando" : "reposo"} className="w-16" />
        <div className="min-w-0 flex-1">
          <DialogPrimitive.Title className="font-heading text-lg font-bold text-brand-navy">Asistente de Vetria</DialogPrimitive.Title>
          <p id="asistente-descripcion" className="text-xs text-text-secondary">
            Explica y orienta; no calcula ni modifica nada.
          </p>
        </div>
        {turnos.length > 0 && (
          <button type="button" onClick={nueva} title="Empezar una conversación nueva" aria-label="Empezar una conversación nueva" className="flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none">
            <RotateCcw className="size-5" aria-hidden="true" />
          </button>
        )}
        <button type="button" onClick={onAyuda} title="Cómo funciona el asistente" aria-label="Cómo funciona el asistente" className="flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none">
          <CircleHelp className="size-5" aria-hidden="true" />
        </button>
        <DialogPrimitive.Close aria-label="Cerrar el asistente" className="flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none">
          <X className="size-5" aria-hidden="true" />
        </DialogPrimitive.Close>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {bloqueo ? (
          <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <Mascota className="w-24" />
            <p className="font-semibold text-text-primary">{bloqueo.titulo}</p>
            <p className="text-sm text-text-secondary">{bloqueo.texto}</p>
            {bloqueo.reintentable && (
              <button
                type="button"
                onClick={() => {
                  setErrorEstado(null);
                  setEstado(null);
                  setIntento((n) => n + 1);
                }}
                className="min-h-10 rounded-lg border border-surface-border bg-white px-4 text-sm font-semibold text-brand-primary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none"
              >
                Reintentar
              </button>
            )}
          </div>
        ) : (
          <>
            {turnos.length === 0 && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col items-center gap-2 pt-4 text-center">
                  <Mascota variante="completa" etiqueta="Mascota del asistente de Vetria saludando" className="w-44" />
                  <p className="font-heading text-lg font-bold text-brand-navy">¡Hola! ¿En qué te ayudo?</p>
                  <p className="text-sm text-text-secondary">Preguntame cómo se hace algo o cómo se armó un recibo. Respondo según la pantalla en la que estás.</p>
                </div>
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold text-text-secondary">Probá con una de estas</p>
                  {sugerenciasPara(ruta).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={pensando || sinMensajes || !estado}
                      onClick={() => enviar(s)}
                      className="min-h-10 rounded-lg border border-surface-border bg-white px-3 py-2 text-left text-sm text-text-primary transition hover:bg-header-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div role="log" aria-live="polite" aria-relevant="additions text" aria-label="Conversación con el asistente">
              <ul className="flex flex-col gap-3">
                {turnos.map((t) => (
                  <Burbuja key={t.id} turno={t} />
                ))}
              </ul>
              {pensando && (
                <p role="status" className="mt-3 flex items-center gap-1 text-sm text-text-secondary">
                  <Mascota estado="pensando" className="w-10" /> Pensando…
                </p>
              )}
              {fallo && (
                <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-bad/30 bg-bad-bg px-3 py-2.5 text-sm text-bad">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <div className="flex flex-col items-start gap-1.5">
                    <p>{fallo.texto}</p>
                    {fallo.reintentable && (
                      <button type="button" onClick={reintentar} className="rounded font-semibold underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:outline-none">
                        Reintentar
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div ref={finRef} />
          </>
        )}
      </div>

      {!apagado && (
        <form
          className="flex flex-col gap-1.5 border-t border-surface-border bg-white px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (puedeEnviar) enviar(borrador);
          }}
        >
          {sinMensajes && (
            <p role="status" className="text-sm text-warn">
              Hoy ya usaste todos tus mensajes. Mañana vas a poder seguir preguntando.
            </p>
          )}
          {reservado && (
            <p role="alert" className="text-sm text-warn">
              Parece que escribiste un DNI, CUIL o CBU. Sacalo: el asistente no lo necesita y no debe recibirlo.
            </p>
          )}
          <div className="flex items-end gap-2">
            <label htmlFor="asistente-mensaje" className="sr-only">
              Tu pregunta
            </label>
            <textarea
              id="asistente-mensaje"
              ref={campoRef}
              rows={2}
              value={borrador}
              maxLength={MAX_MENSAJE}
              disabled={sinMensajes}
              onChange={(e) => setBorrador(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (puedeEnviar) enviar(borrador);
                }
              }}
              placeholder="Escribí tu pregunta…"
              className="max-h-40 min-h-12 flex-1 resize-none rounded-lg border border-ctl bg-white px-3 py-2 text-sm text-text-primary outline-none placeholder:text-text-secondary focus-visible:ring-2 focus-visible:ring-brand-primary disabled:bg-header-bg"
            />
            <button
              type="submit"
              disabled={!puedeEnviar}
              aria-label="Enviar pregunta"
              title="Enviar (Enter)"
              className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-action text-action-fg transition hover:bg-action-hover focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              <SendHorizontal className="size-5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-text-secondary">
            Enter envía · Shift+Enter hace un renglón nuevo.{textoRestante && ` ${textoRestante}`} No escribas DNI, CUIL ni CBU.
          </p>
        </form>
      )}
    </DialogPrimitive.Content>
  );
}

/** Botón flotante con la mascota + panel de chat. Lo ve el equipo de Vetria con el permiso, o quien tenga el permiso en una empresa con el módulo activo. */
export function Asistente() {
  const { tieneModulo, puede, empresaActivaId, esEquipo } = useAuth();
  const [abierto, setAbierto] = React.useState(false);
  const [ayuda, setAyuda] = React.useState(false);
  const lanzador = React.useRef<HTMLButtonElement>(null);
  const yaSeAbrio = React.useRef(false);
  // Al cerrar, el foco vuelve al botón (el panel queda montado y oculto, así que Radix no lo devuelve solo).
  React.useEffect(() => {
    if (abierto) yaSeAbrio.current = true;
    else if (yaSeAbrio.current) lanzador.current?.focus();
  }, [abierto]);
  // El equipo de Vetria (superadmin o miembro con el permiso) lo usa como herramienta de la plataforma, sin que el módulo
  // esté activo en cada empresa; sin empresa elegida el panel se lo explica. Las empresas cliente: módulo + permiso.
  const habilitado = empresaActivaId === null ? esEquipo : puede("asistente.usar") && (esEquipo || tieneModulo("ASISTENTE"));

  if (!habilitado) return null;
  return (
    <>
      <DialogPrimitive.Root open={abierto} onOpenChange={setAbierto} modal={false}>
        {!abierto && (
          <DialogPrimitive.Trigger asChild>
            <button
              ref={lanzador}
              type="button"
              aria-label="Abrir el asistente"
              title="Asistente"
              className="fixed right-4 bottom-4 z-40 flex h-14 w-[4.75rem] items-center justify-center rounded-2xl border border-surface-border bg-white text-brand-primary shadow-[0_8px_24px_rgba(32,38,58,0.22)] transition hover:bg-chip-bg focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:outline-none sm:right-6 sm:bottom-6"
            >
              <Mascota className="w-16" />
            </button>
          </DialogPrimitive.Trigger>
        )}
        <DialogPrimitive.Portal forceMount>
          <PanelChat key={empresaActivaId} abierto={abierto} onAyuda={() => setAyuda(true)} />
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      <AyudaPanel clave="asistente" abierto={ayuda} onCambiar={setAyuda} />
    </>
  );
}
