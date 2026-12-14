import type * as React from "react";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector, type Opcion } from "@/components/ui/selector";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { JORNADAS, MODALIDADES, TIPOS_REMUNERACION, type CatalogosCondicion, type ItemCatalogo } from "./api";
import { HORAS_JORNADA_COMPLETA, type FormCondicion } from "./formularios";

const NINGUNO = (texto: string) => ({ valor: "ninguno", texto });
const delCatalogo = (items: ItemCatalogo[], actual: string): Opcion[] =>
  items.filter((i) => i.activo || i.id === actual).map((i) => ({ valor: i.id, texto: i.codigo ? `${i.codigo} · ${i.nombre}` : i.nombre }));
const deMapa = (mapa: Record<string, string>) => Object.entries(mapa).map(([valor, texto]) => ({ valor, texto }));

export function CondicionCampos({
  f,
  setF,
  catalogos,
  ayudaDesde,
}: {
  f: FormCondicion;
  setF: (f: FormCondicion) => void;
  catalogos: CatalogosCondicion;
  ayudaDesde?: string;
}) {
  const { puede } = useAuth();
  const categorias = catalogos.convenios.find((c) => String(c.idconvenio) === f.idconvenio)?.categorias ?? [];
  const lista = (label: string, k: keyof FormCondicion, opciones: Opcion[]) => (
    <Campo label={label}>{(p) => <Selector {...p} valor={f[k] as string} onCambiar={(v) => setF({ ...f, [k]: v })} opciones={opciones} />}</Campo>
  );
  const texto = (k: "vigenteDesde" | "horasSemanales" | "remuneracion" | "motivoCambio") => ({
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }),
  });

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Vigente desde" requerido ayuda={ayudaDesde}>
          {(p) => <Input {...p} type="date" required {...texto("vigenteDesde")} />}
        </Campo>
        {lista("Modalidad", "modalidad", deMapa(MODALIDADES))}
        <Campo label="Convenio">
          {(p) => (
            <Selector
              {...p}
              valor={f.idconvenio}
              onCambiar={(idconvenio) => setF({ ...f, idconvenio, idcategoria: "ninguno" })}
              opciones={[NINGUNO("Fuera de convenio"), ...catalogos.convenios.map((c) => ({ valor: String(c.idconvenio), texto: `${c.codigo} · ${c.nmconvenio}` }))]}
            />
          )}
        </Campo>
        <Campo label="Categoría">
          {(p) => (
            <Selector
              {...p}
              valor={f.idcategoria}
              onCambiar={(idcategoria) => setF({ ...f, idcategoria })}
              disabled={categorias.length === 0}
              opciones={[NINGUNO("Sin categoría"), ...categorias.map((c) => ({ valor: String(c.idcategoria), texto: `${c.codigo} · ${c.nmcategoria}` }))]}
            />
          )}
        </Campo>
        {lista("Puesto", "idpuesto", [NINGUNO("Sin puesto"), ...delCatalogo(catalogos.puestos, f.idpuesto)])}
        {lista("Centro de costo", "idcentrocosto", [NINGUNO("Sin centro de costo"), ...delCatalogo(catalogos.centros, f.idcentrocosto)])}
        {lista("Establecimiento", "idestablecimiento", [NINGUNO("Sin establecimiento"), ...delCatalogo(catalogos.establecimientos, f.idestablecimiento)])}
        <Campo label="Jornada">
          {(p) => (
            <Selector
              {...p}
              valor={f.jornada}
              onCambiar={(v) => { const jornada = v as FormCondicion["jornada"]; setF({ ...f, jornada, horasSemanales: jornada === "COMPLETA" && f.horasSemanales.trim() === "" ? HORAS_JORNADA_COMPLETA : f.horasSemanales }); }}
              opciones={deMapa(JORNADAS)}
            />
          )}
        </Campo>
        <Campo label="Horas semanales" ayuda="Obligatorio para liquidar con convenio. Con jornada completa se completa solo con 48 (Comercio); cambialo si corresponde.">{(p) => <Input {...p} inputMode="decimal" {...texto("horasSemanales")} />}</Campo>
        {lista("Tipo de remuneración", "tipoRemuneracion", deMapa(TIPOS_REMUNERACION))}
        {puede("legajos.ver_remuneracion") && (
          <Campo label="Remuneración" ayuda="Vacío = la de la escala del convenio.">
            {(p) => <Input {...p} inputMode="decimal" autoComplete="off" {...texto("remuneracion")} />}
          </Campo>
        )}
        {lista("Obra social", "idobrasocial", [NINGUNO("Sin obra social"), ...catalogos.obrasSociales.map((o) => ({ valor: String(o.idobrasocial), texto: o.nmobrasocial }))])}
        {lista("Sindicato", "idsindicato", [NINGUNO("Sin sindicato"), ...catalogos.sindicatos.map((s) => ({ valor: String(s.idsindicato), texto: s.nmsindicato }))])}
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.afiliadoSindical} onCheckedChange={(v) => setF({ ...f, afiliadoSindical: v === true })} />
        Está afiliado al sindicato
      </label>
      <Campo label="Motivo del cambio">{(p) => <Input {...p} autoComplete="off" {...texto("motivoCambio")} />}</Campo>
    </>
  );
}
