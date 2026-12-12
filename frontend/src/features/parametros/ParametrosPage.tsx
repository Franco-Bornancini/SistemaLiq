import * as React from "react";
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { Input } from "@/components/ui/input";
import { AccionFila } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { formatearFecha, hoyParaInput } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { TIPOS_VALOR, valorLegible } from "@/features/convenios/valores";
import { VigenciaBadge } from "@/features/convenios/vigencia";
import { estadoVigencia, textoRango } from "@/features/convenios/vigencias";
import { eliminarParametro, listarParametros, type ParametroLegal } from "./api";
import { ParametroModal } from "./ParametroModal";

type Modal = { parametro: ParametroLegal | null; claveFija: string | null; base: ParametroLegal | null } | { baja: ParametroLegal };

function GrupoParametro({
  tramos,
  fecha,
  puedeEditar,
  abierto,
  onAlternar,
  onModal,
}: {
  tramos: ParametroLegal[];
  fecha: string;
  puedeEditar: boolean;
  abierto: boolean;
  onAlternar: () => void;
  onModal: (m: Modal) => void;
}) {
  const ultimo = tramos[0];
  const rige = tramos.find((t) => estadoVigencia(t.vigenteDesde, t.vigenteHasta, fecha) === "vigente");
  const idDetalle = `historial-${ultimo.clave}`;
  return (
    <article className="card flex flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:px-5">
        <button
          type="button"
          onClick={onAlternar}
          aria-expanded={abierto}
          aria-controls={idDetalle}
          className="flex min-h-11 min-w-0 flex-1 basis-60 items-center gap-2 text-left"
        >
          {abierto ? <ChevronDown className="size-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
          <span className="min-w-0">
            <code className="block text-sm font-semibold break-all text-brand-navy">legal.{ultimo.clave}</code>
            <span className="block text-xs text-text-secondary">{ultimo.descripcion ?? "Sin descripción"}</span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-3">
          {rige ? (
            <div className="text-right">
              <p className="font-tabular text-sm font-bold">{valorLegible(rige)}</p>
              <p className="text-xs text-text-secondary">desde {formatearFecha(rige.vigenteDesde)}</p>
            </div>
          ) : (
            <EstadoBadge tono="aviso">Sin valor en esa fecha</EstadoBadge>
          )}
          <EstadoBadge tono="neutro">{TIPOS_VALOR[ultimo.tipoValor]}</EstadoBadge>
          {ultimo.esDemo && <EstadoBadge tono="info">Demo</EstadoBadge>}
          {puedeEditar && (
            <Button type="button" variant="secondary" onClick={() => onModal({ parametro: null, claveFija: ultimo.clave, base: ultimo })}>
              <Plus className="size-4" aria-hidden="true" /> Nuevo valor
            </Button>
          )}
        </div>
      </div>
      {abierto && (
        <div id={idDetalle} className="overflow-x-auto border-t border-divider">
          <table className="tabla-lista w-full">
            <thead>
              <tr>
                <th>Vigencia</th>
                <th className="num">Valor</th>
                <th className="max-md:hidden">Fuente</th>
                {puedeEditar && (
                  <th className="w-px">
                    <span className="sr-only">Acciones</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {tramos.map((t) => (
                <tr key={t.idparametro}>
                  <td>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-sm font-semibold">{textoRango(t.vigenteDesde, t.vigenteHasta)}</span>
                      <span>
                        <VigenciaBadge desde={t.vigenteDesde} hasta={t.vigenteHasta} fecha={fecha} />
                      </span>
                    </div>
                  </td>
                  <td className="num font-semibold">{valorLegible(t)}</td>
                  <td className="max-md:hidden">{t.fuente ?? "—"}</td>
                  {puedeEditar && (
                    <td className="celda-acciones">
                      <div className="flex items-center justify-end gap-1">
                        <AccionFila icono={Pencil} etiqueta={`Corregir el valor desde ${formatearFecha(t.vigenteDesde)}`} onClick={() => onModal({ parametro: t, claveFija: null, base: null })} />
                        <AccionFila icono={Trash2} tono="peligro" etiqueta={`Dar de baja el valor desde ${formatearFecha(t.vigenteDesde)}`} onClick={() => onModal({ baja: t })} />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

export default function ParametrosPage() {
  const { usuario } = useAuth();
  const esSuperadmin = Boolean(usuario?.esSuperadmin);
  const carga = useCarga(listarParametros);
  const [q, setQ] = React.useState("");
  const [fecha, setFecha] = React.useState(hoyParaInput);
  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  const [modal, setModal] = React.useState<Modal | null>(null);
  const cerrar = () => setModal(null);

  const alternar = (clave: string) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (!n.delete(clave)) n.add(clave);
      return n;
    });

  return (
    <>
      {esSuperadmin && (
        <AccionPagina>
          <Button type="button" onClick={() => setModal({ parametro: null, claveFija: null, base: null })}>
            <Plus className="size-4" aria-hidden="true" /> Nuevo parámetro
          </Button>
        </AccionPagina>
      )}
      {!esSuperadmin && <Aviso tono="info">Los parámetros legales son compartidos por todas las empresas: solo los carga el equipo de VETRIA.</Aviso>}
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full sm:w-72">
          <Input aria-label="Buscar parámetro" placeholder="Buscar por clave o descripción" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          ¿Qué valor rige al…?
          <Input type="date" className="sm:w-52" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </label>
      </div>
      <EstadoCarga carga={carga}>
        {(lista) => {
          const porClave = new Map<string, ParametroLegal[]>();
          for (const p of lista) porClave.set(p.clave, [...(porClave.get(p.clave) ?? []), p]);
          const t = q.trim().toLowerCase();
          const grupos = [...porClave.values()].filter((g) => !t || `${g[0].clave} ${g[0].descripcion ?? ""}`.toLowerCase().includes(t));
          if (grupos.length === 0) {
            return <Aviso tono="info">{t ? "Ningún parámetro coincide con la búsqueda." : "Todavía no hay parámetros legales cargados."}</Aviso>;
          }
          return (
            <div className="flex flex-col gap-3" aria-busy={carga.cargando}>
              {grupos.map((g) => (
                <GrupoParametro
                  key={g[0].clave}
                  tramos={g}
                  fecha={fecha}
                  puedeEditar={esSuperadmin}
                  abierto={abiertos.has(g[0].clave)}
                  onAlternar={() => alternar(g[0].clave)}
                  onModal={(m) => {
                    setAbiertos((s) => new Set(s).add(g[0].clave));
                    setModal(m);
                  }}
                />
              ))}
            </div>
          );
        }}
      </EstadoCarga>
      {modal && "baja" in modal ? (
        <ConfirmarModal
          titulo="Dar de baja el valor"
          descripcion={`Se da de baja el valor de legal.${modal.baja.clave} del tramo ${textoRango(modal.baja.vigenteDesde, modal.baja.vigenteHasta)}. El tramo anterior no se reabre solo: si hace falta, corregí su fecha de fin.`}
          textoConfirmar="Dar de baja"
          onConfirmar={async () => {
            await eliminarParametro(modal.baja.idparametro);
            carga.recargar();
          }}
          onCerrar={cerrar}
        />
      ) : (
        modal && <ParametroModal parametro={modal.parametro} claveFija={modal.claveFija} base={modal.base} onCerrar={cerrar} onGuardado={carga.recargar} />
      )}
    </>
  );
}
