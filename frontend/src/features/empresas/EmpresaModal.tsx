import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { ApiError } from "@/lib/api";
import type { Grupo } from "@/features/grupos/api";
import { MODALIDADES, type Modalidad } from "@/types/api";
import { CONDICIONES_IVA, crearEmpresa, editarEmpresa, explicarErrorEmpresa, type Empresa } from "./api";

interface Props {
  empresa: Empresa | null;
  grupos: Grupo[];
  onCerrar: () => void;
  onGuardado: () => void;
}

export function EmpresaModal({ empresa, grupos, onCerrar, onGuardado }: Props) {
  const [f, setF] = React.useState({
    idgrupo: empresa ? String(empresa.idgrupo) : "",
    nmempresa: empresa?.nmempresa ?? "",
    razonSocial: empresa?.razonSocial ?? "",
    cuit: empresa?.cuit ?? "",
    idcondicioniva: empresa?.idcondicioniva ? String(empresa.idcondicioniva) : "ninguna",
    telefono: empresa?.telefono ?? "",
    email: empresa?.email ?? "",
    modalidad: (empresa?.modalidad ?? "AUTOGESTION") as Modalidad,
  });
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  async function guardar() {
    if (!f.idgrupo) throw new ApiError("Elegí un grupo", 400);
    const datos = {
      idgrupo: Number(f.idgrupo),
      nmempresa: f.nmempresa.trim(),
      razonSocial: f.razonSocial.trim(),
      cuit: f.cuit.trim(),
      idcondicioniva: f.idcondicioniva === "ninguna" ? null : Number(f.idcondicioniva),
      telefono: f.telefono.trim() || null,
      email: f.email.trim() || null,
      modalidad: f.modalidad,
    };
    try {
      if (empresa) await editarEmpresa(empresa.idempresa, datos);
      else await crearEmpresa(datos);
    } catch (err) {
      throw explicarErrorEmpresa(err, empresa ? "editar" : "crear");
    }
    onGuardado();
  }

  return (
    <FormModal
      titulo={empresa ? "Editar empresa" : "Nueva empresa"}
      descripcion={empresa ? empresa.razonSocial : "Se crea con su propia copia de los roles base."}
      textoGuardar={empresa ? "Guardar" : "Crear empresa"}
      onGuardar={guardar}
      onCerrar={onCerrar}
    >
      <Campo label="Grupo" requerido>
        {(p) => <Selector {...p} valor={f.idgrupo} onCambiar={(idgrupo) => setF({ ...f, idgrupo })} opciones={grupos.map((g) => ({ valor: String(g.idgrupo), texto: g.nmgrupo }))} />}
      </Campo>
      <Campo label="Modalidad" requerido ayuda={MODALIDADES[f.modalidad].ayuda}>
        {(p) => (
          <Selector
            {...p}
            valor={f.modalidad}
            onCambiar={(modalidad) => setF({ ...f, modalidad: modalidad as Modalidad })}
            opciones={(Object.keys(MODALIDADES) as Modalidad[]).map((m) => ({ valor: m, texto: MODALIDADES[m].texto }))}
          />
        )}
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Nombre corto" requerido>
          {(p) => <Input {...p} required {...campo("nmempresa")} />}
        </Campo>
        <Campo label="Razón social" requerido>
          {(p) => <Input {...p} required {...campo("razonSocial")} />}
        </Campo>
        <Campo label="CUIT" requerido ayuda="Con o sin guiones.">
          {(p) => <Input {...p} required inputMode="numeric" {...campo("cuit")} />}
        </Campo>
        <Campo label="Condición de IVA">
          {(p) => (
            <Selector
              {...p}
              valor={f.idcondicioniva}
              onCambiar={(idcondicioniva) => setF({ ...f, idcondicioniva })}
              opciones={[{ valor: "ninguna", texto: "Sin indicar" }, ...CONDICIONES_IVA]}
            />
          )}
        </Campo>
        <Campo label="Teléfono">{(p) => <Input {...p} type="tel" {...campo("telefono")} />}</Campo>
        <Campo label="Email">{(p) => <Input {...p} type="email" {...campo("email")} />}</Campo>
      </div>
    </FormModal>
  );
}
