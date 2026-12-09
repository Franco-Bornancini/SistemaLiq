import type * as React from "react";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import type { CatalogosGlobales } from "./api";
import type { FormPersona, TEXTOS_PERSONA } from "./formularios";

const SIN_DATO = { valor: "ninguno", texto: "Sin dato" };

export function PersonaCampos({ f, setF, catalogos }: { f: FormPersona; setF: (f: FormPersona) => void; catalogos: CatalogosGlobales }) {
  const campo = (k: (typeof TEXTOS_PERSONA)[number]) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });
  const sexos = ["F", "M", "X"];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Apellido" requerido>
          {(p) => <Input {...p} required autoComplete="off" {...campo("apellido")} />}
        </Campo>
        <Campo label="Nombre" requerido>
          {(p) => <Input {...p} required autoComplete="off" {...campo("nombre")} />}
        </Campo>
        <Campo label="Documento" requerido ayuda="Sin puntos.">
          {(p) => <Input {...p} required minLength={5} maxLength={12} autoComplete="off" {...campo("nroDocumento")} />}
        </Campo>
        <Campo label="CUIL" requerido ayuda="Con o sin guiones.">
          {(p) => <Input {...p} required inputMode="numeric" maxLength={13} autoComplete="off" {...campo("cuil")} />}
        </Campo>
        <Campo label="Fecha de nacimiento">{(p) => <Input {...p} type="date" {...campo("fechaNacimiento")} />}</Campo>
        <Campo label="Sexo">
          {(p) => (
            <Selector
              {...p}
              valor={f.sexo || "ninguno"}
              onCambiar={(v) => setF({ ...f, sexo: v === "ninguno" ? "" : v })}
              opciones={[SIN_DATO, ...(f.sexo && !sexos.includes(f.sexo) ? [...sexos, f.sexo] : sexos).map((s) => ({ valor: s, texto: s }))]}
            />
          )}
        </Campo>
        <Campo label="Estado civil">
          {(p) => (
            <Selector
              {...p}
              valor={f.idestadocivil}
              onCambiar={(idestadocivil) => setF({ ...f, idestadocivil })}
              opciones={[SIN_DATO, ...catalogos.estadosCiviles.map((e) => ({ valor: String(e.idestadocivil), texto: e.nmestadocivil }))]}
            />
          )}
        </Campo>
        <Campo label="Teléfono">{(p) => <Input {...p} type="tel" autoComplete="off" {...campo("telefono")} />}</Campo>
      </div>
      <Campo label="Email">{(p) => <Input {...p} type="email" autoComplete="off" {...campo("email")} />}</Campo>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Campo label="Calle" className="col-span-2">
          {(p) => <Input {...p} autoComplete="off" {...campo("calle")} />}
        </Campo>
        <Campo label="Número">{(p) => <Input {...p} autoComplete="off" {...campo("calleNumero")} />}</Campo>
        <Campo label="Código postal">{(p) => <Input {...p} autoComplete="off" {...campo("codpostal")} />}</Campo>
        <Campo label="Piso">{(p) => <Input {...p} autoComplete="off" {...campo("callePiso")} />}</Campo>
        <Campo label="Depto.">{(p) => <Input {...p} autoComplete="off" {...campo("calleDpto")} />}</Campo>
        <Campo label="Provincia" className="col-span-2">
          {(p) => (
            <Selector
              {...p}
              valor={f.idprovincia}
              onCambiar={(idprovincia) => setF({ ...f, idprovincia })}
              opciones={[SIN_DATO, ...catalogos.provincias.map((x) => ({ valor: x.idprovincia, texto: x.nmprovincia }))]}
            />
          )}
        </Campo>
      </div>
    </>
  );
}
