import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { fechaParaInput, formatearFecha, hoyParaInput } from "@/lib/format";
import {
  TIPOS_ESCALA,
  crearCategoria,
  crearEscala,
  editarCategoria,
  editarEscala,
  type Categoria,
  type DatosEscala,
  type Escala,
  type EscalaValor,
  type TipoRemuneracionEscala,
} from "./api";
import { TIPOS_VALOR, importeDesdeInput, valorDesdeInput, valorParaInput } from "./valores";
import { CamposVigencia } from "./vigencia";

export function CategoriaModal({
  idconvenio,
  categoria,
  onCerrar,
  onGuardado,
}: {
  idconvenio: number;
  categoria: Categoria | null;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const [f, setF] = React.useState({
    codigo: categoria?.codigo ?? "",
    nmcategoria: categoria?.nmcategoria ?? "",
    orden: String(categoria?.orden ?? 0),
    activa: categoria?.activa ?? true,
  });
  return (
    <FormModal
      titulo={categoria ? "Editar categoría" : "Nueva categoría"}
      descripcion="Las categorías son compartidas por todas las empresas que usan el convenio."
      onCerrar={onCerrar}
      onGuardar={async () => {
        const datos = { codigo: f.codigo.trim(), nmcategoria: f.nmcategoria.trim(), orden: Number(f.orden) || 0, activa: f.activa };
        if (categoria) await editarCategoria(idconvenio, categoria.idcategoria, datos);
        else await crearCategoria(idconvenio, datos);
        onGuardado();
      }}
    >
      <Campo label="Código" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} />}
      </Campo>
      <Campo label="Nombre" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={f.nmcategoria} onChange={(e) => setF({ ...f, nmcategoria: e.target.value })} />}
      </Campo>
      <Campo label="Orden" ayuda="Para ordenar la lista: de menor a mayor.">
        {(p) => <Input {...p} type="number" min={0} step={1} value={f.orden} onChange={(e) => setF({ ...f, orden: e.target.value })} />}
      </Campo>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.activa} onCheckedChange={(v) => setF({ ...f, activa: v === true })} />
        Activa (se puede asignar a legajos)
      </label>
    </FormModal>
  );
}

interface FilaAdicional {
  clave: string;
  descripcion: string;
  tipoValor: EscalaValor["tipoValor"];
  valor: string;
}

const desdeValor = (v: EscalaValor): FilaAdicional => ({
  clave: v.clave,
  descripcion: v.descripcion ?? "",
  tipoValor: v.tipoValor,
  valor: valorParaInput(v.tipoValor, v.valor),
});

const TIPOS_ADICIONAL = (["IMPORTE", "PORCENTAJE", "CANTIDAD", "BOOLEANO"] as const).map((t) => ({ valor: t, texto: TIPOS_VALOR[t] }));

/**
 * Alta de un tramo nuevo (`escala` null; `base` = la escala más reciente, de la que se copian los
 * valores como punto de partida) o corrección de uno existente (`escala`, el inicio no cambia).
 */
export function EscalaModal({
  idconvenio,
  categoria,
  escala,
  base,
  onCerrar,
  onGuardado,
}: {
  idconvenio: number;
  categoria: Categoria;
  escala: Escala | null;
  base: Escala | null;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const origen = escala ?? base;
  const [f, setF] = React.useState({
    desde: escala ? fechaParaInput(escala.vigenteDesde) : hoyParaInput(),
    hasta: escala ? fechaParaInput(escala.vigenteHasta) : "",
    basico: origen ? valorParaInput("IMPORTE", origen.basico) : "",
    tipo: (origen?.tipoValor ?? "MENSUAL") as TipoRemuneracionEscala,
    origen: escala?.origen ?? "",
  });
  const [valores, setValores] = React.useState<FilaAdicional[]>((origen?.valores ?? []).map(desdeValor));
  const cambiarFila = (i: number, cambio: Partial<FilaAdicional>) => setValores((v) => v.map((x, j) => (j === i ? { ...x, ...cambio } : x)));

  return (
    <FormModal
      titulo={escala ? "Corregir escala" : "Nueva escala"}
      descripcion={`${categoria.codigo} · ${categoria.nmcategoria}`}
      onCerrar={onCerrar}
      className="sm:max-w-[680px]"
      onGuardar={async () => {
        const datos: DatosEscala = {
          vigenteHasta: f.hasta || null,
          basico: importeDesdeInput(f.basico, "El básico"),
          tipoValor: f.tipo,
          origen: f.origen.trim() || null,
          valores: valores.map((v, i) => {
            if (!v.clave.trim()) throw new Error(`El adicional ${i + 1} no tiene clave`);
            try {
              return { clave: v.clave.trim(), descripcion: v.descripcion.trim() || null, tipoValor: v.tipoValor, valor: valorDesdeInput(v.tipoValor, v.valor) };
            } catch (e) {
              throw new Error(`Adicional "${v.clave.trim()}": ${(e as Error).message}`);
            }
          }),
        };
        if (escala) await editarEscala(idconvenio, categoria.idcategoria, escala.idescala, datos);
        else await crearEscala(idconvenio, categoria.idcategoria, { ...datos, vigenteDesde: f.desde });
        onGuardado();
      }}
    >
      {!escala && (
        <Aviso tono="info">
          La escala nueva no pisa la anterior: si hay una que rige en esa fecha, se cierra sola el día previo.
          {base && ` Se copiaron los valores de la escala del ${formatearFecha(base.vigenteDesde)} para que solo cambies lo que se actualizó.`}
        </Aviso>
      )}
      <CamposVigencia desde={f.desde} hasta={f.hasta} onDesde={(v) => setF({ ...f, desde: v })} onHasta={(v) => setF({ ...f, hasta: v })} desdeFijo={Boolean(escala)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Básico" requerido ayuda="En pesos, con coma para los centavos.">
          {(p) => <Input {...p} required inputMode="decimal" autoComplete="off" placeholder="1.250.000,00" value={f.basico} onChange={(e) => setF({ ...f, basico: e.target.value })} />}
        </Campo>
        <Campo label="El básico es">
          {(p) => (
            <Selector {...p} valor={f.tipo} onCambiar={(v) => setF({ ...f, tipo: v as TipoRemuneracionEscala })} opciones={Object.entries(TIPOS_ESCALA).map(([valor, texto]) => ({ valor, texto }))} />
          )}
        </Campo>
      </div>
      <Campo label="Origen" ayuda="De dónde sale el valor (acuerdo, resolución…).">
        {(p) => <Input {...p} autoComplete="off" value={f.origen} onChange={(e) => setF({ ...f, origen: e.target.value })} />}
      </Campo>

      <div className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">Adicionales de la escala</h3>
          <p className="text-xs text-text-3">Se usan en las fórmulas como escala.&lt;clave&gt;. La clave «basico» está reservada.</p>
        </div>
        {valores.map((v, i) => (
          <div key={i} className="grid gap-3 rounded-lg border border-border-soft p-3 sm:grid-cols-[1fr_1fr_auto]">
            <Campo label="Clave" requerido>
              {(p) => <Input {...p} required autoComplete="off" placeholder="valor_viatico" value={v.clave} onChange={(e) => cambiarFila(i, { clave: e.target.value })} />}
            </Campo>
            <Campo label="Valor" requerido ayuda={v.tipoValor === "PORCENTAJE" ? "Se escribe como porcentaje (11 = 11 %)." : undefined}>
              {(p) =>
                v.tipoValor === "BOOLEANO" ? (
                  <Selector {...p} valor={v.valor === "1" ? "1" : "0"} onCambiar={(x) => cambiarFila(i, { valor: x })} opciones={[{ valor: "1", texto: "Sí" }, { valor: "0", texto: "No" }]} />
                ) : (
                  <Input {...p} required inputMode="decimal" autoComplete="off" value={v.valor} onChange={(e) => cambiarFila(i, { valor: e.target.value })} />
                )
              }
            </Campo>
            <div className="flex items-end">
              <Button type="button" variant="ghost" size="icon" aria-label={`Quitar el adicional ${v.clave || i + 1}`} onClick={() => setValores((x) => x.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <Campo label="Tipo">
              {(p) => <Selector {...p} valor={v.tipoValor} onCambiar={(x) => cambiarFila(i, { tipoValor: x as FilaAdicional["tipoValor"], valor: x === "BOOLEANO" ? "1" : v.valor })} opciones={TIPOS_ADICIONAL} />}
            </Campo>
            <Campo label="Descripción" className="sm:col-span-2">
              {(p) => <Input {...p} autoComplete="off" value={v.descripcion} onChange={(e) => cambiarFila(i, { descripcion: e.target.value })} />}
            </Campo>
          </div>
        ))}
        <Button type="button" variant="secondary" className="self-start" onClick={() => setValores((x) => [...x, { clave: "", descripcion: "", tipoValor: "IMPORTE", valor: "" }])}>
          <Plus className="size-4" aria-hidden="true" /> Agregar adicional
        </Button>
      </div>
    </FormModal>
  );
}
