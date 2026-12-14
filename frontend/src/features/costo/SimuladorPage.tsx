import * as React from "react";
import { Calculator, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearFecha, formatearImporte, hoyParaInput } from "@/lib/format";
import { listarConvenios, obtenerConvenio, type Categoria, type ConvenioListado } from "@/features/convenios/api";
import { GRUPOS, Item, valorEntrada } from "@/features/liquidaciones/TrazaItems";
import { CostoComposicion } from "./CostoPanel";
import { simularLiquidacion, usandoMocks, type ResultadoSimulacion } from "./api";

const JORNADAS = [
  { valor: "48", texto: "Completa, 48 hs" },
  { valor: "36", texto: "36 hs" },
  { valor: "24", texto: "Media, 24 hs" },
];

function Cifra({ etiqueta, valor, destacada }: { etiqueta: string; valor: string; destacada?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-secondary">{etiqueta}</dt>
      <dd className={`font-tabular whitespace-nowrap ${destacada ? "text-xl font-bold text-brand-navy" : "text-base font-semibold"}`}>{formatearImporte(valor)}</dd>
    </div>
  );
}

function Formulario({ convenios, onResultado }: { convenios: ConvenioListado[]; onResultado: (r: ResultadoSimulacion | null) => void }) {
  const activos = convenios.filter((c) => c.activo && c.cantidadCategorias > 0);
  const [idconvenio, setIdconvenio] = React.useState(activos[0] ? String(activos[0].idconvenio) : "");
  const [idcategoria, setIdcategoria] = React.useState("");
  const [anios, setAnios] = React.useState("0");
  const [jornada, setJornada] = React.useState("48");
  const [mes, setMes] = React.useState(hoyParaInput().slice(0, 7));
  const [calculando, setCalculando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [errores, setErrores] = React.useState<{ categoria?: string; anios?: string; mes?: string }>({});

  const detalle = useCarga(() => (idconvenio ? obtenerConvenio(idconvenio) : Promise.resolve(null)), [idconvenio]);
  const categorias: Categoria[] = (detalle.datos?.categorias ?? []).filter((c) => c.activa);

  React.useEffect(() => {
    // Al cambiar de convenio, la categoría anterior ya no vale.
    setIdcategoria((actual) => (categorias.some((c) => String(c.idcategoria) === actual) ? actual : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detalle.datos]);

  async function simular(ev: React.FormEvent) {
    ev.preventDefault();
    const e: typeof errores = {};
    if (!idcategoria) e.categoria = "Elegí una categoría.";
    const n = Number(anios);
    if (anios.trim() === "" || !Number.isInteger(n) || n < 0 || n > 60) e.anios = "Poné años enteros entre 0 y 60.";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) e.mes = "Elegí un mes.";
    setErrores(e);
    setError(null);
    if (Object.keys(e).length) return;
    setCalculando(true);
    try {
      const [anio, m] = mes.split("-").map(Number);
      onResultado(await simularLiquidacion({ idconvenio: Number(idconvenio), idcategoria: Number(idcategoria), anios: n, horasSemanales: Number(jornada), anio, mes: m }));
    } catch (err) {
      onResultado(null);
      setError(mensajeDeError(err, "No se pudo simular"));
    } finally {
      setCalculando(false);
    }
  }

  return (
    <form onSubmit={simular} noValidate className="card flex flex-col gap-4 p-4 sm:p-5" aria-label="Datos de la simulación">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Convenio" requerido>
          {(p) => (
            <Selector {...p} valor={idconvenio} onCambiar={setIdconvenio} placeholder="Elegí un convenio" opciones={activos.map((c) => ({ valor: String(c.idconvenio), texto: c.nmconvenio }))} />
          )}
        </Campo>
        <Campo label="Categoría" requerido error={errores.categoria}>
          {(p) => (
            <Selector
              {...p}
              valor={idcategoria}
              onCambiar={(v) => { setIdcategoria(v); setErrores((e) => ({ ...e, categoria: undefined })); }}
              disabled={!categorias.length}
              placeholder={detalle.cargando ? "Cargando…" : "Elegí una categoría"}
              opciones={categorias.map((c) => ({ valor: String(c.idcategoria), texto: c.nmcategoria }))}
            />
          )}
        </Campo>
        <Campo label="Antigüedad (años)" requerido error={errores.anios} ayuda="Años cumplidos a la fecha del mes elegido.">
          {(p) => <Input {...p} type="number" inputMode="numeric" min={0} max={60} step={1} value={anios} onChange={(e) => { setAnios(e.target.value); setErrores((x) => ({ ...x, anios: undefined })); }} />}
        </Campo>
        <Campo label="Jornada" requerido>
          {(p) => <Selector {...p} valor={jornada} onCambiar={setJornada} opciones={JORNADAS} />}
        </Campo>
        <Campo label="Mes" requerido error={errores.mes} ayuda="Se usan las reglas y la escala vigentes al fin de ese mes.">
          {(p) => <Input {...p} type="month" value={mes} onChange={(e) => { setMes(e.target.value); setErrores((x) => ({ ...x, mes: undefined })); }} />}
        </Campo>
      </div>
      {error && <Aviso tono="mal">{error}</Aviso>}
      <div>
        <Button type="submit" disabled={calculando}>
          {calculando ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Calculator className="size-4" aria-hidden="true" />}
          {calculando ? "Calculando…" : "Calcular costo"}
        </Button>
      </div>
    </form>
  );
}

function Resultado({ r }: { r: ResultadoSimulacion }) {
  const [todos, setTodos] = React.useState(false);
  const [gen, setGen] = React.useState(0);
  const entradas = Object.entries(r.entradas);
  return (
    <>
      <section className="card flex flex-col gap-4 p-4 sm:p-5" aria-label="Resultado de la simulación">
        <div>
          <h2 className="text-lg font-bold text-brand-navy">
            {r.categoria.nmcategoria} · {r.convenio.nmconvenio}
          </h2>
          <p className="text-xs text-text-secondary">Reglas al {formatearFecha(r.fechaReglas)}. Simulación: no crea legajo ni liquidación y no queda guardada.</p>
        </div>
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-6 gap-y-3">
          <Cifra destacada etiqueta="Neto" valor={r.totales.neto} />
          <Cifra destacada etiqueta="Costo total" valor={r.totales.costoTotal} />
          <Cifra etiqueta="Remunerativo" valor={r.totales.remunerativo} />
          <Cifra etiqueta="No remunerativo" valor={r.totales.noRemunerativo} />
          <Cifra etiqueta="Descuentos" valor={r.totales.descuentos} />
          <Cifra etiqueta="Contribuciones" valor={r.totales.contribuciones} />
        </dl>
      </section>

      {r.avisos.length > 0 && (
        <Aviso tono="aviso" titulo="Tené en cuenta">
          <ul className="list-disc space-y-1 pl-4">
            {r.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {usandoMocks && <Aviso tono="aviso">Resultado de ejemplo (VITE_COSTO_MOCK): el backend todavía no tiene el simulador.</Aviso>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-brand-navy">Recibo calculado</h3>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setTodos(!todos);
            setGen(gen + 1);
          }}
        >
          {todos ? "Contraer todo" : "Expandir todo"}
        </Button>
      </div>
      <p className="-mt-2 text-sm text-text-secondary">Tocá un concepto para ver su fórmula, los valores que usó y las bases que integra.</p>
      {GRUPOS.map((g) => {
        const items = r.items.filter((i) => g.tipos.includes(i.tipo));
        if (!items.length) return null;
        return (
          <section key={g.titulo} className="card overflow-hidden" aria-label={g.titulo}>
            <h3 className="border-b border-divider px-4 py-3 text-sm font-bold text-brand-navy">{g.titulo}</h3>
            <ul>
              {items.map((i) => (
                <Item key={`${gen}-${i.codigo}-${i.orden}`} item={i} abierto={todos} />
              ))}
            </ul>
          </section>
        );
      })}

      <CostoComposicion costo={r.costo} titulo="Costo laboral" />

      {(entradas.length > 0 || r.bases.length > 0) && (
        <section className="card grid gap-6 p-4 sm:p-5 lg:grid-cols-2" aria-label="Datos usados">
          {entradas.length > 0 && (
            <div>
              <h3 className="mb-3 text-sm font-bold text-brand-navy">Datos que leyó el cálculo</h3>
              <dl className="flex flex-col gap-2">
                {entradas.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 text-sm">
                    <dt className="font-mono text-xs break-all text-text-secondary">{k}</dt>
                    <dd className="font-tabular">{valorEntrada(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {r.bases.length > 0 && (
            <div>
              <h3 className="mb-3 text-sm font-bold text-brand-navy">Totales por base</h3>
              <dl className="flex flex-col gap-2">
                {r.bases.map((b) => (
                  <div key={b.codigoBase} className="flex justify-between gap-3 text-sm">
                    <dt className="font-mono text-xs break-all text-text-secondary">{b.codigoBase}</dt>
                    <dd className="font-tabular">{formatearImporte(b.importe)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      )}
    </>
  );
}

export default function SimuladorPage() {
  const convenios = useCarga(listarConvenios);
  const [resultado, setResultado] = React.useState<ResultadoSimulacion | null>(null);
  return (
    <EstadoCarga carga={convenios}>
      {(lista) => (
        <>
          <Formulario convenios={lista} onResultado={setResultado} />
          {resultado && <Resultado r={resultado} />}
        </>
      )}
    </EstadoCarga>
  );
}
