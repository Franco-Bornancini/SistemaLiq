import * as React from "react";
import { BookOpen, CheckCircle2, Loader2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { mensajeDeError } from "@/lib/api";
import { fechaParaInput, hoyParaInput } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { CamposVigencia } from "@/features/convenios/vigencia";
import {
  MODOS_REDONDEO,
  ORDEN_TIPOS,
  TIPOS_CONCEPTO,
  ayudaFormulas,
  crearVersion,
  editarVersion,
  listarConceptos,
  validarFormula,
  type Concepto,
  type DatosVersion,
  type ModoRedondeo,
  type ResultadoValidacion,
  type TipoConcepto,
  type VersionConcepto,
} from "./api";
import { AyudaFormulas } from "./AyudaFormulas";
import { detectarCiclo } from "./ciclos";

type CampoFormula = "formula" | "condicion" | "formulaCantidad";
const ETIQUETA_CAMPO: Record<string, string> = { formula: "Fórmula", condicion: "Condición", formulaCantidad: "Cantidad" };

const claseTextarea =
  "min-h-24 w-full rounded-lg border border-ctl bg-white px-3 py-2.5 font-mono text-sm text-text-primary outline-none placeholder:text-placeholder focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-bad aria-invalid:ring-3 aria-invalid:ring-bad/20";

/** Alta de una versión nueva (`version` null; `base` = la más reciente, de la que se copia todo) o corrección de una existente. */
export function VersionModal({
  concepto,
  version,
  base,
  onCerrar,
  onGuardado,
}: {
  concepto: Concepto;
  version: VersionConcepto | null;
  base: VersionConcepto | null;
  onCerrar: () => void;
  /** Recibe los avisos del backend (parámetros o valores legales que todavía no existen). */
  onGuardado: (advertencias: string[]) => void;
}) {
  const origen = version ?? base;
  const [f, setF] = React.useState({
    desde: version ? fechaParaInput(version.vigenteDesde) : hoyParaInput(),
    hasta: version ? fechaParaInput(version.vigenteHasta) : "",
    descripcion: origen?.descripcion ?? concepto.nmconcepto,
    tipo: (origen?.tipo ?? "REMUNERATIVO") as TipoConcepto,
    formula: origen?.formula ?? "",
    condicion: origen?.condicion ?? "",
    formulaCantidad: origen?.formulaCantidad ?? "",
    orden: String(origen?.ordenCalculo ?? 0),
    imprime: origen?.imprimeRecibo ?? true,
    redondeo: (origen?.modoRedondeo ?? "MATEMATICO") as ModoRedondeo,
    decimales: String(origen?.decimalesRedondeo ?? 2),
    observaciones: origen?.observaciones ?? "",
  });
  const [bases, setBases] = React.useState<Record<string, 1 | -1>>(() => Object.fromEntries((origen?.bases ?? []).map((b) => [b.base, b.signo])));
  const [imprimeTocado, setImprimeTocado] = React.useState(Boolean(origen));
  const [ayudaAbierta, setAyudaAbierta] = React.useState(false);
  const ayuda = useCarga(ayudaFormulas);
  const existentes = useCarga(listarConceptos);

  // ----- editor de fórmulas -----
  const refs = React.useRef<Record<CampoFormula, HTMLTextAreaElement | null>>({ formula: null, condicion: null, formulaCantidad: null });
  const [activo, setActivo] = React.useState<CampoFormula>("formula");
  const [resultado, setResultado] = React.useState<ResultadoValidacion | null>(null);
  const [validando, setValidando] = React.useState(false);
  const [falloValidar, setFalloValidar] = React.useState<string | null>(null);
  const pedido = React.useRef(0);

  const validar = React.useCallback(async () => {
    const n = ++pedido.current;
    setValidando(true);
    setFalloValidar(null);
    try {
      const r = await validarFormula({
        alcance: concepto.alcance,
        idconvenio: concepto.alcance === "CONVENIO" ? concepto.idconvenio : undefined,
        codigo: concepto.codigo,
        formula: f.formula.trim() || null,
        condicion: f.condicion.trim() || null,
        formulaCantidad: f.formulaCantidad.trim() || null,
      });
      if (n === pedido.current) setResultado(r);
    } catch (err) {
      if (n === pedido.current) {
        setResultado(null);
        setFalloValidar(mensajeDeError(err, "No pudimos validar la fórmula"));
      }
    } finally {
      if (n === pedido.current) setValidando(false);
    }
  }, [concepto.alcance, concepto.idconvenio, concepto.codigo, f.formula, f.condicion, f.formulaCantidad]);

  // Valida solo, un momento después de dejar de escribir.
  React.useEffect(() => {
    if (!f.formula.trim() && !f.condicion.trim() && !f.formulaCantidad.trim()) {
      pedido.current++;
      setResultado(null);
      setValidando(false);
      return;
    }
    const t = setTimeout(validar, 800);
    return () => clearTimeout(t);
  }, [validar, f.formula, f.condicion, f.formulaCantidad]);

  function insertar(texto: string) {
    const ta = refs.current[activo];
    const actual = f[activo];
    const ini = ta?.selectionStart ?? actual.length;
    const fin = ta?.selectionEnd ?? actual.length;
    setF({ ...f, [activo]: actual.slice(0, ini) + texto + actual.slice(fin) });
    requestAnimationFrame(() => {
      ta?.focus();
      ta?.setSelectionRange(ini + texto.length, ini + texto.length);
    });
  }

  const ciclo = React.useMemo(
    () => (existentes.datos ? detectarCiclo(concepto, [f.formula, f.condicion, f.formulaCantidad], existentes.datos) : null),
    [existentes.datos, concepto, f.formula, f.condicion, f.formulaCantidad]
  );

  const erroresDe = (campo: CampoFormula) => resultado?.errores.filter((e) => e.campo === campo) ?? [];

  function campoFormula(campo: CampoFormula, label: string, ayudaTexto: string, requerido = false, filas = 3) {
    const errores = erroresDe(campo);
    return (
      <Campo label={label} requerido={requerido} ayuda={ayudaTexto} error={errores.length ? errores.map((e) => e.mensaje).join(" · ") : undefined}>
        {(p) => (
          <textarea
            {...p}
            ref={(el) => {
              refs.current[campo] = el;
            }}
            required={requerido}
            rows={filas}
            spellCheck={false}
            autoComplete="off"
            className={claseTextarea}
            value={f[campo]}
            onFocus={() => setActivo(campo)}
            onChange={(e) => setF({ ...f, [campo]: e.target.value })}
          />
        )}
      </Campo>
    );
  }

  const tiposOpciones = ORDEN_TIPOS.map((t) => ({ valor: t, texto: TIPOS_CONCEPTO[t].singular }));
  const basesDisponibles = ayuda.datos?.bases ?? [];

  return (
    <FormModal
      titulo={version ? "Corregir versión" : "Nueva versión"}
      descripcion={`${concepto.codigo} · ${concepto.nmconcepto}`}
      onCerrar={onCerrar}
      className="sm:max-w-[760px]"
      onGuardar={async () => {
        const decimales = Number(f.decimales);
        if (!Number.isInteger(decimales) || decimales < 0 || decimales > 6) throw new Error("Los decimales de redondeo van de 0 a 6");
        const orden = Number(f.orden);
        if (!Number.isInteger(orden) || orden < 0) throw new Error("El orden de cálculo es un número entero, 0 o más");
        const datos: DatosVersion = {
          vigenteHasta: f.hasta || null,
          descripcion: f.descripcion.trim(),
          tipo: f.tipo,
          formula: f.formula.trim(),
          formulaCantidad: f.formulaCantidad.trim() || null,
          condicion: f.condicion.trim() || null,
          ordenCalculo: orden,
          imprimeRecibo: f.imprime,
          modoRedondeo: f.redondeo,
          decimalesRedondeo: decimales,
          observaciones: f.observaciones.trim() || null,
          bases: Object.entries(bases).map(([base, signo]) => ({ base, signo })),
          // Las dependencias no se editan acá (el motor las deduce de las fórmulas): se conservan.
          dependencias: (version?.dependencias ?? []).map((d) => d.idconcepto),
        };
        const guardada = version
          ? await editarVersion(concepto.idconcepto, version.idconceptoversion, datos)
          : await crearVersion(concepto.idconcepto, { ...datos, vigenteDesde: f.desde });
        onGuardado(guardada.advertencias ?? []);
      }}
    >
      {!version && (
        <Aviso tono="info">
          La versión nueva no pisa la anterior: si hay una que rige en esa fecha, se cierra sola el día previo. {base && "Se copiaron los datos de la última versión para que solo cambies lo que haga falta."}
        </Aviso>
      )}
      <CamposVigencia desde={f.desde} hasta={f.hasta} onDesde={(v) => setF({ ...f, desde: v })} onHasta={(v) => setF({ ...f, hasta: v })} desdeFijo={Boolean(version)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Texto en el recibo" requerido>
          {(p) => <Input {...p} required autoComplete="off" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} />}
        </Campo>
        <Campo label="Tipo" requerido>
          {(p) => (
            <Selector
              {...p}
              valor={f.tipo}
              onCambiar={(v) => setF({ ...f, tipo: v as TipoConcepto, imprime: imprimeTocado ? f.imprime : v !== "CONTRIBUCION" })}
              opciones={tiposOpciones}
            />
          )}
        </Campo>
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-border-soft bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-brand-navy">Fórmulas</h3>
          <Button type="button" variant="ghost" size="sm" aria-expanded={ayudaAbierta} onClick={() => setAyudaAbierta((v) => !v)}>
            <BookOpen className="size-4" aria-hidden="true" /> {ayudaAbierta ? "Ocultar ayuda" : "Ayuda: variables y funciones"}
          </Button>
        </div>
        {ayudaAbierta && <AyudaFormulas onInsertar={insertar} />}
        {ayudaAbierta && <p className="-mt-2 text-xs text-text-3">Tocá un elemento para insertarlo en «{ETIQUETA_CAMPO[activo]}».</p>}
        {campoFormula("formula", "Fórmula", "Importe del concepto. Por ejemplo: c0010 * param.porcentaje_antiguedad * anios_antiguedad", true, 3)}
        {campoFormula("condicion", "Condición (opcional)", "Si no da verdadero, el concepto no se liquida. Por ejemplo: ausencias_injustificadas == 0", false, 2)}
        {campoFormula("formulaCantidad", "Cantidad (opcional)", "Si el concepto muestra cantidad (horas, días), se calcula acá y la fórmula la usa como «cantidad».", false, 2)}

        <div aria-live="polite" className="flex flex-col gap-2">
          {validando && (
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Validando…
            </p>
          )}
          {!validando && falloValidar && <Aviso tono="aviso">{falloValidar}</Aviso>}
          {!validando && resultado?.valida && (
            <Aviso tono="ok" titulo="Las fórmulas son válidas">
              {resultado.variables.length > 0 ? (
                <>
                  Usan: <code className="text-xs break-words">{resultado.variables.join(", ")}</code>
                </>
              ) : (
                "No usan variables."
              )}
            </Aviso>
          )}
          {!validando && resultado && !resultado.valida && (
            <Aviso tono="mal" titulo="Hay errores en las fórmulas">
              <ul className="list-disc pl-4">
                {resultado.errores.map((e, i) => (
                  <li key={i}>
                    <strong>{ETIQUETA_CAMPO[e.campo] ?? e.campo}:</strong> {e.mensaje}
                  </li>
                ))}
              </ul>
            </Aviso>
          )}
          {ciclo && (
            <Aviso tono="aviso" titulo="Ciclo entre conceptos">
              Con esta fórmula, {ciclo.map((c) => `c${c}`).join(" → ")}: cada concepto necesita al otro y no se puede calcular. El sistema todavía lo guarda sin avisar, pero la liquidación de los legajos que lo usen va a dar error «Ciclo de dependencias».
            </Aviso>
          )}
          {!validando && resultado?.advertencias.map((a, i) => (
            <Aviso key={i} tono="aviso">
              {a}
            </Aviso>
          ))}
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={validar} disabled={validando || (!f.formula.trim() && !f.condicion.trim() && !f.formulaCantidad.trim())}>
              <CheckCircle2 className="size-4" aria-hidden="true" /> Validar ahora
            </Button>
          </div>
          <p className="text-xs text-text-3">
            Al guardar, el sistema revisa la sintaxis y que las variables existan, pero todavía no detecta ciclos: si el concepto A usa a B y B usa a A, se guarda igual y la liquidación de esos legajos da error «Ciclo de dependencias».
          </p>
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold text-text-primary">Bases en las que suma</legend>
        <p className="text-xs text-text-3">El importe se acumula en cada base tildada (con signo − resta). Las fórmulas la leen como base.&lt;CÓDIGO&gt;.</p>
        {ayuda.datos ? (
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {basesDisponibles.map((b) => {
              const signo = bases[b.codigo];
              return (
                <div key={b.codigo} className="flex min-h-11 items-center gap-3 text-sm">
                  <label className="flex flex-1 items-center gap-3">
                    <Checkbox
                      checked={signo !== undefined}
                      onCheckedChange={(v) =>
                        setBases((x) => {
                          const n = { ...x };
                          if (v === true) n[b.codigo] = 1;
                          else delete n[b.codigo];
                          return n;
                        })
                      }
                    />
                    <span>
                      {b.nmbase} <code className="text-xs text-text-secondary">{b.codigo}</code>
                    </span>
                  </label>
                  {signo !== undefined && (
                    <Selector
                      aria-label={`Signo en ${b.nmbase}`}
                      className="w-24"
                      valor={signo === 1 ? "1" : "-1"}
                      onCambiar={(v) => setBases((x) => ({ ...x, [b.codigo]: v === "-1" ? -1 : 1 }))}
                      opciones={[{ valor: "1", texto: "+ suma" }, { valor: "-1", texto: "− resta" }]}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : ayuda.error ? (
          <Aviso tono="aviso">No pudimos cargar las bases: {ayuda.error}. Las que ya tenía la versión se conservan.</Aviso>
        ) : (
          <p className="text-sm text-text-secondary">Cargando bases…</p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Campo label="Redondeo">
          {(p) => <Selector {...p} valor={f.redondeo} onCambiar={(v) => setF({ ...f, redondeo: v as ModoRedondeo })} opciones={Object.entries(MODOS_REDONDEO).map(([valor, texto]) => ({ valor, texto }))} />}
        </Campo>
        <Campo label="Decimales" ayuda="De 0 a 6.">
          {(p) => <Input {...p} type="number" min={0} max={6} step={1} value={f.decimales} onChange={(e) => setF({ ...f, decimales: e.target.value })} />}
        </Campo>
        <Campo label="Orden de cálculo" ayuda="Desempata entre conceptos independientes.">
          {(p) => <Input {...p} type="number" min={0} step={1} value={f.orden} onChange={(e) => setF({ ...f, orden: e.target.value })} />}
        </Campo>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox
          checked={f.imprime}
          onCheckedChange={(v) => {
            setImprimeTocado(true);
            setF({ ...f, imprime: v === true });
          }}
        />
        Se imprime en el recibo
      </label>
      <Campo label="Observaciones">
        {(p) => <Input {...p} autoComplete="off" value={f.observaciones} onChange={(e) => setF({ ...f, observaciones: e.target.value })} />}
      </Campo>
    </FormModal>
  );
}
