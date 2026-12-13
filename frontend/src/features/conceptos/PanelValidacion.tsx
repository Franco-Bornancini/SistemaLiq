import { Loader2 } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import type { ResultadoValidacion } from "./api";
import { explicarError } from "./lenguaje";

const ETIQUETA: Record<string, string> = { formula: "Fórmula", condicion: "Condición", formulaCantidad: "Cantidad" };

/** Resultado de validar fórmulas, en palabras simples. */
export function PanelValidacion({ validando, resultado, fallo }: { validando: boolean; resultado: ResultadoValidacion | null; fallo: string | null }) {
  return (
    <div aria-live="polite" className="flex flex-col gap-2">
      {validando && (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Revisando…
        </p>
      )}
      {!validando && fallo && <Aviso tono="aviso">{fallo}</Aviso>}
      {!validando && resultado?.valida && (
        <Aviso tono="ok" titulo="Está bien escrita">
          {resultado.variables.length > 0 ? (
            <>
              Usa: <code className="text-xs break-words">{resultado.variables.join(", ")}</code>
            </>
          ) : (
            "No usa datos variables."
          )}
        </Aviso>
      )}
      {!validando && resultado && !resultado.valida && (
        <Aviso tono="mal" titulo="Hay que corregir algo">
          <ul className="list-disc pl-4">
            {resultado.errores.map((e, i) => (
              <li key={i}>
                <strong>{ETIQUETA[e.campo] ?? e.campo}:</strong> {explicarError(e.mensaje)}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
      {!validando &&
        resultado?.advertencias.map((a, i) => (
          <Aviso key={i} tono="aviso">
            {explicarAviso(a)}
          </Aviso>
        ))}
    </div>
  );
}

function explicarAviso(a: string): string {
  const param = /^"param\.(.+?)" se carga como parámetro/.exec(a);
  if (param) return `«${param[1]}» es un parámetro: tenés que cargar su valor en la pestaña Sobrescrituras del concepto (o en el convenio) para que se pueda liquidar.`;
  const legal = /Todavía no hay ningún parámetro legal "(.+?)"/.exec(a);
  if (legal) return `Todavía no existe el valor legal «${legal[1]}». Cargalo en Parámetros legales o la liquidación va a fallar.`;
  return a;
}
