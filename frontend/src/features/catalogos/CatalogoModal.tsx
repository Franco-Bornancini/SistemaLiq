import * as React from "react";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { useCarga } from "@/lib/useCarga";
import { crearEnCatalogo, editarEnCatalogo, ETIQUETAS_UNIDAD, listarPaises, type FilaCatalogo, type MetaCatalogo } from "./api";

type Valores = Record<string, string | boolean>;

function inicial(meta: MetaCatalogo, fila: FilaCatalogo | null): Valores {
  const v: Valores = {};
  for (const c of meta.campos) {
    const actual = fila?.[c.clave];
    v[c.clave] = c.tipo === "booleano" ? actual === true : actual === null || actual === undefined ? "" : String(actual);
  }
  if (meta.tieneActivo) v.activo = fila ? fila.activo !== false : true;
  return v;
}

/** Alta o edición de una fila de un catálogo general. Sirve para cualquiera de los seis. */
export function CatalogoModal({
  meta,
  fila,
  onCerrar,
  onGuardado,
}: {
  meta: MetaCatalogo;
  fila: FilaCatalogo | null;
  onCerrar: () => void;
  /** Recibe lo que devolvió el backend (con el id nuevo). */
  onGuardado: (guardada: Record<string, unknown>) => void;
}) {
  const [v, setV] = React.useState<Valores>(() => inicial(meta, fila));
  const necesitaPaises = meta.campos.some((c) => c.clave === "idpais");
  const paises = useCarga(() => (necesitaPaises ? listarPaises() : Promise.resolve([])), [necesitaPaises]);
  // Una provincia nueva arranca en Argentina si está en la lista.
  React.useEffect(() => {
    if (!necesitaPaises || v.idpais || !paises.datos?.length) return;
    const ar = paises.datos.find((p) => p.nmpais.toLowerCase().startsWith("argentina")) ?? paises.datos[0];
    setV((x) => ({ ...x, idpais: String(ar.idpais) }));
  }, [paises.datos, necesitaPaises, v.idpais]);

  return (
    <FormModal
      titulo={fila ? `Editar: ${meta.etiqueta.toLowerCase()}` : `Nuevo: ${meta.etiqueta.toLowerCase()}`}
      descripcion="Es un catálogo general: lo ven y lo usan todas las empresas. Un cambio afecta a todas."
      onCerrar={onCerrar}
      onGuardar={async () => {
        const datos: Record<string, unknown> = {};
        for (const c of meta.campos) {
          const x = v[c.clave];
          datos[c.clave] = c.tipo === "booleano" ? x === true : c.tipo === "numero" ? (x === "" ? null : Number(x)) : typeof x === "string" ? x.trim() : x;
        }
        if (meta.tieneActivo) datos.activo = v.activo === true;
        const guardada = fila ? await editarEnCatalogo(meta.tipo, String(fila[meta.pk]), datos) : await crearEnCatalogo(meta.tipo, datos);
        onGuardado(guardada);
      }}
    >
      {meta.campos.map((c) =>
        c.tipo === "booleano" ? (
          <label key={c.clave} className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={v[c.clave] === true} onCheckedChange={(x) => setV({ ...v, [c.clave]: x === true })} />
            {c.etiqueta}
          </label>
        ) : (
          <Campo key={c.clave} label={c.etiqueta} requerido={c.requerido}>
            {(p) =>
              c.tipo === "opciones" ? (
                <Selector {...p} valor={String(v[c.clave] ?? "")} onCambiar={(x) => setV({ ...v, [c.clave]: x })} opciones={(c.opciones ?? []).map((o) => ({ valor: o, texto: ETIQUETAS_UNIDAD[o] ?? o }))} />
              ) : c.clave === "idpais" ? (
                <Selector {...p} valor={String(v.idpais ?? "")} onCambiar={(x) => setV({ ...v, idpais: x })} opciones={(paises.datos ?? []).map((pa) => ({ valor: String(pa.idpais), texto: pa.nmpais }))} />
              ) : (
                <Input {...p} required={c.requerido} autoComplete="off" maxLength={c.max ?? undefined} inputMode={c.clave === "cuit" || (c.clave === "codigo" && meta.tipo === "bancos") ? "numeric" : undefined} value={String(v[c.clave] ?? "")} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })} />
              )
            }
          </Campo>
        )
      )}
      {meta.tieneActivo && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox checked={v.activo === true} onCheckedChange={(x) => setV({ ...v, activo: x === true })} />
          Activo (se ofrece en los formularios)
        </label>
      )}
    </FormModal>
  );
}
