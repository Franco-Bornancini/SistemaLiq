import * as React from "react";
import { Aviso } from "@/components/ui/aviso";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { mensajeDeError } from "@/lib/api";
import { fechaParaInput, hoyParaInput } from "@/lib/format";
import { CamposVigencia } from "@/features/convenios/vigencia";
import { ParametrosEditor } from "@/features/convenios/ParametrosEditor";
import { clavesUsadas, filasDesde, filasParaApi, type FilaParametro } from "@/features/convenios/parametros";
import { crearSobrescritura, editarSobrescritura, validarFormula, type Concepto, type ResultadoValidacion, type Sobrescritura, type VersionConcepto } from "./api";
import { PanelValidacion } from "./PanelValidacion";
import { explicarError, explicarFormula } from "./lenguaje";

const claseTextarea =
  "min-h-20 w-full rounded-lg border border-ctl bg-white px-3 py-2.5 font-mono text-sm text-text-primary outline-none placeholder:text-placeholder focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-bad aria-invalid:ring-3 aria-invalid:ring-bad/20";

/**
 * Alta de un tramo nuevo de la empresa sobre un concepto (`sobrescritura` null; `base` = el último tramo,
 * del que se copia todo porque cada tramo es completo) o corrección de uno existente.
 */
export function SobrescrituraModal({
  concepto,
  sobrescritura,
  base,
  versionVigente,
  nombres,
  onCerrar,
  onGuardado,
}: {
  concepto: Concepto;
  sobrescritura: Sobrescritura | null;
  base: Sobrescritura | null;
  /** La versión que rige hoy, para mostrar qué fórmula se reemplaza y qué parámetros usa. */
  versionVigente: VersionConcepto | null;
  nombres: Map<string, string>;
  onCerrar: () => void;
  onGuardado: (advertencias: string[]) => void;
}) {
  const origen = sobrescritura ?? base;
  const [f, setF] = React.useState({
    desde: sobrescritura ? fechaParaInput(sobrescritura.vigenteDesde) : hoyParaInput(),
    hasta: sobrescritura ? fechaParaInput(sobrescritura.vigenteHasta) : "",
    activo: origen?.activo ?? true,
    propia: Boolean(origen?.formula),
    formula: origen?.formula ?? "",
    descripcion: origen?.descripcion ?? "",
  });
  const [params, setParams] = React.useState<FilaParametro[]>(() => filasDesde(origen?.parametros ?? []));
  const [resultado, setResultado] = React.useState<ResultadoValidacion | null>(null);
  const [validando, setValidando] = React.useState(false);
  const [fallo, setFallo] = React.useState<string | null>(null);
  const pedido = React.useRef(0);
  const formulaActiva = f.propia ? f.formula.trim() : "";

  React.useEffect(() => {
    const n = ++pedido.current;
    if (!formulaActiva) {
      setResultado(null);
      setValidando(false);
      setFallo(null);
      return;
    }
    const t = setTimeout(async () => {
      setValidando(true);
      setFallo(null);
      try {
        const r = await validarFormula({ alcance: concepto.alcance, idconvenio: concepto.alcance === "CONVENIO" ? concepto.idconvenio : undefined, codigo: concepto.codigo, formula: formulaActiva });
        if (n === pedido.current) setResultado(r);
      } catch (err) {
        if (n === pedido.current) {
          setResultado(null);
          setFallo(mensajeDeError(err, "No pudimos revisar la fórmula"));
        }
      } finally {
        if (n === pedido.current) setValidando(false);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [formulaActiva, concepto.alcance, concepto.idconvenio, concepto.codigo]);

  const sugeridas = clavesUsadas(formulaActiva || versionVigente?.formula, versionVigente?.condicion, versionVigente?.formulaCantidad);
  const errorFormula = resultado?.errores.filter((e) => e.campo === "formula").map((e) => explicarError(e.mensaje)).join(" · ");

  return (
    <FormModal
      titulo={sobrescritura ? "Corregir personalización" : "Personalizar el concepto"}
      descripcion={`${concepto.codigo} · ${concepto.nmconcepto}`}
      onCerrar={onCerrar}
      className="sm:max-w-[680px]"
      onGuardar={async () => {
        if (f.propia && !f.formula.trim()) throw new Error("Escribí la fórmula propia o destildá «Usar una fórmula propia»");
        const datos = {
          vigenteHasta: f.hasta || null,
          activo: f.activo,
          formula: f.propia ? f.formula.trim() : null,
          descripcion: f.descripcion.trim() || null,
          parametros: filasParaApi(params),
        };
        const r = sobrescritura ? await editarSobrescritura(concepto.idconcepto, sobrescritura.idempresaconcepto, datos) : await crearSobrescritura(concepto.idconcepto, { ...datos, vigenteDesde: f.desde });
        onGuardado(r.advertencias ?? []);
      }}
    >
      {!sobrescritura && (
        <Aviso tono="info">
          Es un tramo nuevo: no pisa el anterior (si había uno vigente en esa fecha, se cierra solo el día previo).{" "}
          {base && "Se copiaron los datos del último tramo para que solo cambies lo que haga falta."}
        </Aviso>
      )}
      <CamposVigencia desde={f.desde} hasta={f.hasta} onDesde={(v) => setF({ ...f, desde: v })} onHasta={(v) => setF({ ...f, hasta: v })} desdeFijo={Boolean(sobrescritura)} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.activo} onCheckedChange={(v) => setF({ ...f, activo: v === true })} />
        <span>
          Se liquida en mi empresa
          <span className="block text-xs text-text-3">Destildalo para que este concepto deje de liquidarse en esas fechas.</span>
        </span>
      </label>
      <Campo label="Texto en el recibo" ayuda="Vacío = se usa el del concepto.">
        {(p) => <Input {...p} autoComplete="off" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} />}
      </Campo>

      <div className="flex flex-col gap-3 rounded-xl border border-border-soft bg-white p-4">
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <Checkbox checked={f.propia} onCheckedChange={(v) => setF({ ...f, propia: v === true })} />
          Usar una fórmula propia
        </label>
        {versionVigente && (
          <p className="text-sm text-text-secondary">
            {f.propia ? "Reemplaza a la del sistema, que dice: " : "Se usa la fórmula del concepto, que dice: "}
            <span className="text-text-primary">{explicarFormula(versionVigente.formula, nombres)}</span>
          </p>
        )}
        {f.propia && (
          <>
            <Campo label="Fórmula propia" requerido ayuda="Por ejemplo: basico_escala * 0.02 * anios_antiguedad. En la pantalla de edición de versiones hay ejemplos y la ayuda completa." error={errorFormula || undefined}>
              {(p) => <textarea {...p} rows={3} spellCheck={false} autoComplete="off" className={claseTextarea} value={f.formula} onChange={(e) => setF({ ...f, formula: e.target.value })} />}
            </Campo>
            {f.formula.trim() && <p className="rounded-lg bg-tint px-3 py-2 text-sm text-text-secondary"><span className="font-semibold text-text-primary">Se lee: </span>{explicarFormula(f.formula, nombres)}</p>}
            <PanelValidacion validando={validando} resultado={resultado} fallo={fallo} />
          </>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold text-text-primary">Parámetros de la empresa</legend>
        <p className="text-xs text-text-3">Valores que las fórmulas leen como param.&lt;nombre&gt;. Pisan los que fije el convenio. Si cargás parámetros, cargá todos: el tramo reemplaza a la lista anterior.</p>
        <ParametrosEditor filas={params} onCambiar={setParams} sugeridas={sugeridas} />
      </fieldset>
    </FormModal>
  );
}
