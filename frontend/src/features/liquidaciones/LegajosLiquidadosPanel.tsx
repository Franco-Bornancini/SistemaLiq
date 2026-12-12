import * as React from "react";
import { Download, Loader2, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, CeldaPrincipal, FilaNavegable, ThAcciones } from "@/components/ui/tabla";
import { Paginacion } from "@/components/ui/paginacion";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearCuit, formatearImporte } from "@/lib/format";
import { ESTADOS_LEGAJO, descargarReciboPdf, listarLegajosLiquidados, type EstadoLegajoLiquidado, type LegajoLiquidado } from "./api";

const LIMITE = 50;

export function LegajosLiquidadosPanel({ id, cerrada, version }: { id: string; cerrada: boolean; version: number }) {
  const { puede } = useAuth();
  const [texto, setTexto] = React.useState("");
  const [q, setQ] = React.useState("");
  const [estado, setEstado] = React.useState("todos");
  const [pagina, setPagina] = React.useState(1);
  const [bajando, setBajando] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setQ(texto.trim());
      setPagina(1);
    }, 400);
    return () => clearTimeout(t);
  }, [texto]);

  const carga = useCarga(() => listarLegajosLiquidados(id, { q, estado, pagina, limite: LIMITE }), [id, q, estado, pagina, version]);
  const puedeRecibo = cerrada && puede("recibos.ver");

  async function bajar(l: LegajoLiquidado) {
    if (!l.recibo) return;
    setError(null);
    setBajando(l.idliquidacionlegajo);
    try {
      await descargarReciboPdf(id, l.idliquidacionlegajo, l.recibo.numero);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo descargar el recibo"));
    } finally {
      setBajando(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input type="search" className="sm:max-w-sm" placeholder="Apellido, nombre, CUIL o legajo" aria-label="Buscar legajos liquidados" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <Selector
          aria-label="Estado del legajo"
          className="sm:w-48"
          valor={estado}
          onCambiar={(v) => {
            setEstado(v);
            setPagina(1);
          }}
          opciones={[{ valor: "todos", texto: "Todos los estados" }, ...(Object.keys(ESTADOS_LEGAJO) as EstadoLegajoLiquidado[]).map((k) => ({ valor: k, texto: ESTADOS_LEGAJO[k].texto }))]}
        />
      </div>
      {puedeRecibo && <p className="text-xs text-text-secondary">Cada recibo que descargás queda registrado en la auditoría como consulta de datos sensibles.</p>}
      {error && <Aviso tono="mal">{error}</Aviso>}

      <EstadoCarga carga={carga}>
        {({ items, total }) => (
          <>
            <div className="card overflow-x-auto" aria-busy={carga.cargando}>
              <table className="tabla-lista w-full">
                <thead>
                  <tr>
                    <th>Legajo</th>
                    <th className="num max-md:hidden">Remunerativo</th>
                    <th className="num max-lg:hidden">Descuentos</th>
                    <th className="num">Neto</th>
                    <th className="max-sm:hidden">Estado</th>
                    <th className="max-md:hidden">Recibo</th>
                    <ThAcciones />
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && <FilaVacia colSpan={7} icono={Users} texto={q || estado !== "todos" ? "Ningún legajo coincide con el filtro." : "Todavía no se calculó: usá «Calcular»."} />}
                  {items.map((l) => {
                    const e = ESTADOS_LEGAJO[l.estado];
                    const href = `/liquidaciones/${id}/legajos/${l.idliquidacionlegajo}`;
                    const errores = l.errores ?? [];
                    return (
                      <FilaNavegable key={l.idliquidacionlegajo} href={href}>
                        <td>
                          <CeldaPrincipal href={href} titulo={l.apellidoNombre} subtitulo={`Legajo ${l.nrolegajo} · CUIL ${formatearCuit(l.cuil)}`} />
                          {errores.map((er, i) => (
                            <p key={i} className="mt-1 text-xs break-words text-bad">
                              <strong className="font-mono">{er.codigo}</strong>: {er.mensaje}
                            </p>
                          ))}
                          <span className="mt-1 flex flex-wrap items-center gap-2 sm:hidden">
                            <EstadoBadge tono={e.tono}>{e.texto}</EstadoBadge>
                            {l.recibo && <span className="text-xs text-text-secondary">Recibo {l.recibo.numero}</span>}
                          </span>
                        </td>
                        <td className="num text-sm whitespace-nowrap max-md:hidden">{formatearImporte(l.totalRemunerativo)}</td>
                        <td className="num text-sm whitespace-nowrap max-lg:hidden">{formatearImporte(l.totalDescuentos)}</td>
                        <td className="num text-sm font-semibold whitespace-nowrap">{formatearImporte(l.neto)}</td>
                        <td className="max-sm:hidden">
                          <EstadoBadge tono={e.tono}>{e.texto}</EstadoBadge>
                        </td>
                        <td className="text-sm whitespace-nowrap max-md:hidden">
                          {l.recibo ? `Nº ${l.recibo.numero}${l.recibo.estado === "ANULADO" ? " (anulado)" : ""}` : "—"}
                        </td>
                        <CeldaAcciones ir>
                          {puedeRecibo && l.recibo?.estado === "GENERADO" &&
                            (bajando === l.idliquidacionlegajo ? (
                              <Loader2 className="size-4 animate-spin text-text-secondary" aria-label="Descargando" />
                            ) : (
                              <AccionFila icono={Download} etiqueta={`Descargar el recibo ${l.recibo.numero} de ${l.apellidoNombre}`} onClick={() => bajar(l)} />
                            ))}
                        </CeldaAcciones>
                      </FilaNavegable>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Paginacion pagina={pagina} limite={LIMITE} total={total} cargando={carga.cargando} nombre="legajos" onCambiar={setPagina} />
          </>
        )}
      </EstadoCarga>
    </div>
  );
}
