import * as React from "react";
import { History, UsersRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { Selector } from "@/components/ui/selector";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge, type TonoEstado } from "@/components/ui/estado-badge";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { mensajeDeError } from "@/lib/api";
import { formatearFechaHora } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { MODALIDADES } from "@/types/api";
import { ACCIONES, MODULOS, listarActividad, type Registro } from "./api";

const VIAS: Record<string, string> = { superadmin: "como superadmin", cartera: "por su cartera" };

/** `cambios` de un ACCESO_EQUIPO: modalidad de la empresa y vía de entrada. */
function viaDeAcceso(cambios: unknown): string | null {
  if (!cambios || typeof cambios !== "object" || Array.isArray(cambios)) return null;
  const { modalidad, via } = cambios as { modalidad?: string; via?: string };
  const partes = [modalidad && (MODALIDADES[modalidad as keyof typeof MODALIDADES]?.texto ?? modalidad), via && (VIAS[via] ?? via)].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

const TONOS: Record<string, TonoEstado> = { ALTA: "ok", BAJA: "mal", MODIFICACION: "info", CONSULTA_SENSIBLE: "aviso", REAPERTURA: "aviso", ACCESO_EQUIPO: "info" };

function texto(valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "vacío";
  if (typeof valor === "boolean") return valor ? "sí" : "no";
  if (Array.isArray(valor)) return valor.length ? valor.map(texto).join(", ") : "ninguno";
  if (typeof valor === "object") return Object.entries(valor).map(([k, v]) => `${k}: ${texto(v)}`).join("; ");
  return String(valor);
}

function Detalle({ cambios }: { cambios: unknown }) {
  if (!cambios) return null;
  const lineas = Array.isArray(cambios)
    ? (cambios as { campo: string; anterior: unknown; nuevo: unknown }[]).map((c) => `${c.campo}: ${texto(c.anterior)} → ${texto(c.nuevo)}`)
    : Object.entries(cambios as Record<string, unknown>).map(([k, v]) => `${k}: ${texto(v)}`);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-1 text-xs font-semibold text-brand-primary">Ver detalle</summary>
      <ul className="flex flex-col gap-1 pt-1 text-xs break-words text-text-secondary">
        {lineas.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </details>
  );
}

function Lista({ modulo, accion }: { modulo: string; accion: string }) {
  const carga = useCarga(() => listarActividad({ modulo, accion }), [modulo, accion]);
  // Páginas siguientes ("Cargar más"); la primera la maneja useCarga.
  const [mas, setMas] = React.useState<{ items: Registro[]; siguiente: string | null } | null>(null);
  const [cargandoMas, setCargandoMas] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function cargarMas(cursor: string) {
    setError(null);
    setCargandoMas(true);
    try {
      const pagina = await listarActividad({ modulo, accion, cursor });
      setMas((previo) => ({ items: [...(previo?.items ?? []), ...pagina.items], siguiente: pagina.siguiente }));
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setCargandoMas(false);
    }
  }

  return (
    <EstadoCarga carga={carga}>
      {(primera) => {
        const items = [...primera.items, ...(mas?.items ?? [])];
        const siguiente = mas ? mas.siguiente : primera.siguiente;
        if (items.length === 0) {
          return (
            <div className="card">
              <EstadoPantalla estado="vacio" icono={History} titulo="No hay actividad para mostrar" />
            </div>
          );
        }
        return (
          <>
            <ol className="card flex flex-col">
              {items.map((r) => (
                <li key={r.idregistroactividad} className="flex flex-col gap-1 border-b border-divider px-4 py-3 last:border-b-0 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <EstadoBadge tono={TONOS[r.accion] ?? "neutro"}>{ACCIONES[r.accion] ?? r.accion}</EstadoBadge>
                    <span className="text-sm font-semibold text-text-primary">
                      {r.accion === "ACCESO_EQUIPO" ? "El equipo de Vetria entró a esta empresa" : `${MODULOS[r.modulo] ?? r.modulo}: ${r.entidadNombre ?? `#${r.idRegistro}`}`}
                    </span>
                  </div>
                  {r.accion === "ACCESO_EQUIPO" ? (
                    <p className="text-xs text-text-secondary">
                      Entró <strong className="font-semibold text-text-primary">{r.actorNombre ?? r.actorEmail ?? "equipo de Vetria"}</strong>
                      {r.actorNombre && r.actorEmail && <> ({r.actorEmail})</>} · <time dateTime={r.createdAt}>{formatearFechaHora(r.createdAt)}</time>
                      {viaDeAcceso(r.cambios) && <> · {viaDeAcceso(r.cambios)}</>}
                      {r.ip && <> · IP {r.ip.replace(/^::ffff:/, "")}</>}
                    </p>
                  ) : (
                    <p className="text-xs text-text-secondary">
                      {r.actorNombre ?? r.actorEmail ?? "Sistema"} · <time dateTime={r.createdAt}>{formatearFechaHora(r.createdAt)}</time>
                    </p>
                  )}
                  {r.accion !== "ACCESO_EQUIPO" && <Detalle cambios={r.cambios} />}
                </li>
              ))}
            </ol>
            {error && <Aviso tono="mal">{error}</Aviso>}
            {siguiente && (
              <Button type="button" variant="secondary" className="self-center" disabled={cargandoMas} onClick={() => cargarMas(siguiente)}>
                {cargandoMas ? <Loader2 className="size-4 animate-spin" aria-label="Cargando" /> : "Cargar más"}
              </Button>
            )}
          </>
        );
      }}
    </EstadoCarga>
  );
}

const opciones = (mapa: Record<string, string>, todos: string) => [
  { valor: "todos", texto: todos },
  ...Object.entries(mapa).map(([valor, texto]) => ({ valor, texto })),
];

export default function AuditoriaPage() {
  const [modulo, setModulo] = React.useState("todos");
  const [accion, setAccion] = React.useState("todos");
  const equipo = accion === "ACCESO_EQUIPO";
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={equipo ? "primary" : "secondary"}
          aria-pressed={equipo}
          onClick={() => {
            setModulo("todos");
            setAccion(equipo ? "todos" : "ACCESO_EQUIPO");
          }}
        >
          <UsersRound className="size-4" aria-hidden="true" /> Accesos del equipo de Vetria
        </Button>
      </div>
      {equipo && <Aviso tono="info">Cada vez que alguien del equipo de Vetria entra a esta empresa sin ser miembro de ella queda un registro acá: quién, cuándo, desde qué IP, la modalidad de la empresa y si entró por su cartera o como superadmin. Se anota una vez por hora y por persona.</Aviso>}
      <div className="grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <Selector aria-label="Filtrar por sección" valor={modulo} onCambiar={setModulo} opciones={opciones(MODULOS, "Todas las secciones")} />
        <Selector aria-label="Filtrar por acción" valor={accion} onCambiar={setAccion} opciones={opciones(ACCIONES, "Todas las acciones")} />
      </div>
      <Lista key={`${modulo}:${accion}`} modulo={modulo} accion={accion} />
    </>
  );
}
