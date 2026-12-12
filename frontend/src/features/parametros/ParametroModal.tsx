import * as React from "react";
import { Aviso } from "@/components/ui/aviso";
import { Campo } from "@/components/ui/campo";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { fechaParaInput, hoyParaInput } from "@/lib/format";
import { TIPOS_VALOR, valorDesdeInput, valorParaInput, type TipoValor } from "@/features/convenios/valores";
import { CamposVigencia } from "@/features/convenios/vigencia";
import { crearParametro, editarParametro, type ParametroLegal } from "./api";

/**
 * Tres usos: parámetro nuevo (`parametro` y `claveFija` nulos), valor nuevo con fecha de inicio para una
 * clave que ya existe (`claveFija` + `base` = su tramo más reciente) o corrección de un tramo (`parametro`).
 */
export function ParametroModal({
  parametro,
  claveFija,
  base,
  onCerrar,
  onGuardado,
}: {
  parametro: ParametroLegal | null;
  claveFija: string | null;
  base: ParametroLegal | null;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const origen = parametro ?? base;
  const [f, setF] = React.useState({
    clave: parametro?.clave ?? claveFija ?? "",
    tipo: (origen?.tipoValor ?? "IMPORTE") as TipoValor,
    valor: origen ? valorParaInput(origen.tipoValor, origen.valorNumerico, origen.valorTexto) : "",
    descripcion: origen?.descripcion ?? "",
    fuente: parametro?.fuente ?? "",
    desde: parametro ? fechaParaInput(parametro.vigenteDesde) : hoyParaInput(),
    hasta: parametro ? fechaParaInput(parametro.vigenteHasta) : "",
  });
  const cambiaTipo = (tipo: TipoValor) => setF({ ...f, tipo, valor: tipo === "BOOLEANO" ? "1" : "" });
  const alta = !parametro;

  return (
    <FormModal
      titulo={parametro ? "Corregir parámetro" : claveFija ? "Nuevo valor" : "Nuevo parámetro"}
      descripcion={
        <>
          Los parámetros legales son compartidos por todas las empresas. En las fórmulas se usa como <code>legal.{f.clave.trim() || "clave"}</code>.
        </>
      }
      onCerrar={onCerrar}
      onGuardar={async () => {
        const esTexto = f.tipo === "TEXTO";
        const datos = {
          tipoValor: f.tipo,
          descripcion: f.descripcion.trim() || null,
          fuente: f.fuente.trim() || null,
          vigenteHasta: f.hasta || null,
          valorNumerico: esTexto ? null : valorDesdeInput(f.tipo, f.valor),
          valorTexto: esTexto ? f.valor.trim() : null,
        };
        if (esTexto && !datos.valorTexto) throw new Error("Falta cargar el valor");
        if (parametro) await editarParametro(parametro.idparametro, datos);
        else await crearParametro({ ...datos, clave: f.clave.trim(), vigenteDesde: f.desde });
        onGuardado();
      }}
    >
      {claveFija && alta && (
        <Aviso tono="info">
          El valor nuevo no pisa el anterior: si hay uno que rige en esa fecha, se cierra solo el día previo. Se copiaron los datos del último tramo para que solo cambies el valor.
        </Aviso>
      )}
      <Campo label="Clave" requerido ayuda={claveFija || parametro ? "La clave no se cambia." : "Letras, números y _; con puntos para agrupar (por ejemplo smvm o demo.tope_base_a)."}>
        {(p) => <Input {...p} required disabled={Boolean(claveFija || parametro)} autoComplete="off" value={f.clave} onChange={(e) => setF({ ...f, clave: e.target.value })} />}
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Tipo de valor" requerido>
          {(p) => <Selector {...p} valor={f.tipo} onCambiar={(v) => cambiaTipo(v as TipoValor)} opciones={Object.entries(TIPOS_VALOR).map(([valor, texto]) => ({ valor, texto }))} />}
        </Campo>
        <Campo
          label="Valor"
          requerido
          ayuda={f.tipo === "PORCENTAJE" ? "Se escribe como porcentaje: 11 = 11 %." : f.tipo === "IMPORTE" ? "En pesos, con coma para los centavos." : undefined}
        >
          {(p) =>
            f.tipo === "BOOLEANO" ? (
              <Selector {...p} valor={f.valor === "0" ? "0" : "1"} onCambiar={(v) => setF({ ...f, valor: v })} opciones={[{ valor: "1", texto: "Sí" }, { valor: "0", texto: "No" }]} />
            ) : (
              <Input {...p} required inputMode={f.tipo === "TEXTO" ? "text" : "decimal"} autoComplete="off" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
            )
          }
        </Campo>
      </div>
      <CamposVigencia desde={f.desde} hasta={f.hasta} onDesde={(v) => setF({ ...f, desde: v })} onHasta={(v) => setF({ ...f, hasta: v })} desdeFijo={Boolean(parametro)} />
      <Campo label="Descripción">
        {(p) => <Input {...p} autoComplete="off" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} />}
      </Campo>
      <Campo label="Fuente" ayuda="Norma o resolución de donde sale el valor.">
        {(p) => <Input {...p} autoComplete="off" value={f.fuente} onChange={(e) => setF({ ...f, fuente: e.target.value })} />}
      </Campo>
    </FormModal>
  );
}
