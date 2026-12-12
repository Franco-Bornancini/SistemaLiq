import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Aviso } from "@/components/ui/aviso";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { listarConvenios } from "@/features/convenios/api";
import { ALCANCES, AYUDA_ALCANCE, crearConcepto, editarConcepto, type Alcance, type Concepto } from "./api";

/** Alta (`concepto` null) o edición del nombre y del estado: el código y el alcance no se cambian. */
export function ConceptoModal({ concepto, onCerrar, onGuardado }: { concepto: Concepto | null; onCerrar: () => void; onGuardado?: () => void }) {
  const { usuario, puede } = useAuth();
  const navigate = useNavigate();
  const esSuperadmin = Boolean(usuario?.esSuperadmin);
  // Los de sistema y de convenio son globales: solo el superadmin los crea.
  const alcances = (["EMPRESA", ...(esSuperadmin ? (["SISTEMA", "CONVENIO"] as const) : [])] as Alcance[]).filter((a) => a !== "EMPRESA" || puede("conceptos.crear"));
  const [f, setF] = React.useState({
    alcance: (concepto?.alcance ?? alcances[0] ?? "EMPRESA") as Alcance,
    idconvenio: concepto?.idconvenio ? String(concepto.idconvenio) : "",
    codigo: concepto?.codigo ?? "",
    nmconcepto: concepto?.nmconcepto ?? "",
    activo: concepto?.activo ?? true,
  });
  const convenios = useCarga(async () => (!concepto && esSuperadmin ? listarConvenios() : []), []);

  return (
    <FormModal
      titulo={concepto ? "Editar concepto" : "Nuevo concepto"}
      descripcion={concepto ? `${concepto.codigo} · el código y el alcance no se cambian.` : "Después de crearlo, cargale su primera versión con la fórmula."}
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (concepto) {
          await editarConcepto(concepto.idconcepto, { nmconcepto: f.nmconcepto.trim(), activo: f.activo });
          onGuardado?.();
          return;
        }
        if (f.alcance === "CONVENIO" && !f.idconvenio) throw new Error("Elegí el convenio al que pertenece el concepto");
        const nuevo = await crearConcepto({
          alcance: f.alcance,
          idconvenio: f.alcance === "CONVENIO" ? Number(f.idconvenio) : null,
          codigo: f.codigo.trim(),
          nmconcepto: f.nmconcepto.trim(),
          activo: f.activo,
        });
        navigate(`/conceptos/${nuevo.idconcepto}`);
      }}
    >
      {!concepto && (
        <Campo label="Alcance" requerido ayuda={AYUDA_ALCANCE[f.alcance]}>
          {(p) => <Selector {...p} valor={f.alcance} onCambiar={(v) => setF({ ...f, alcance: v as Alcance })} opciones={alcances.map((a) => ({ valor: a, texto: ALCANCES[a] }))} />}
        </Campo>
      )}
      {!concepto && f.alcance === "CONVENIO" && (
        <Campo label="Convenio" requerido>
          {(p) => <Selector {...p} valor={f.idconvenio} placeholder="Elegí el convenio" onCambiar={(v) => setF({ ...f, idconvenio: v })} opciones={(convenios.datos ?? []).map((c) => ({ valor: String(c.idconvenio), texto: c.nmconvenio }))} />}
        </Campo>
      )}
      {!concepto && (
        <Campo label="Código" requerido ayuda="Empieza con un número; letras, números o _ (hasta 20). En las fórmulas se nombra c<código>, por ejemplo c0010.">
          {(p) => <Input {...p} required maxLength={20} autoComplete="off" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} />}
        </Campo>
      )}
      <Campo label="Nombre" requerido>
        {(p) => <Input {...p} required autoComplete="off" value={f.nmconcepto} onChange={(e) => setF({ ...f, nmconcepto: e.target.value })} />}
      </Campo>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox checked={f.activo} onCheckedChange={(v) => setF({ ...f, activo: v === true })} />
        Activo (entra en las liquidaciones nuevas)
      </label>
      {concepto && !f.activo && concepto.activo && (
        <Aviso tono="aviso">Si otra fórmula usa este concepto, los legajos donde se use van a quedar con error al liquidar.</Aviso>
      )}
    </FormModal>
  );
}
