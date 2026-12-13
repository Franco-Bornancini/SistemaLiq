import * as React from "react";
import { FormModal } from "@/components/ui/form-modal";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Switch } from "@/components/ui/switch";
import { Aviso } from "@/components/ui/aviso";
import { ModalidadBadge } from "@/components/ui/modalidad-badge";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { formatearCuit } from "@/lib/format";
import { useCarga } from "@/lib/useCarga";
import { listarModulos, type Grupo, type Modulo } from "@/features/grupos/api";
import { SelectorModulos } from "@/features/grupos/SelectorModulos";
import { MODALIDADES, type Modalidad } from "@/types/api";
import { CONDICIONES_IVA, crearEmpresa, editarEmpresa, explicarErrorEmpresa, resumirAltaEmpresa, type Empresa, type EmpresaAlta, type ResumenAlta } from "./api";

interface Props {
  empresa: Empresa | null;
  grupos: Grupo[];
  onCerrar: () => void;
  onGuardado: () => void;
}

function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="w-36 shrink-0 text-xs font-semibold text-text-secondary">{etiqueta}</dt>
      <dd className="min-w-0 text-sm text-text-primary">{children}</dd>
    </div>
  );
}

const nombres = (l: { nmmodulo: string }[]) => l.map((m) => m.nmmodulo).join(", ");

// Pantalla de confirmación del alta: lo que devolvió el chequeo previo, antes de crear nada.
function Resumen({ r }: { r: ResumenAlta }) {
  const { empresa: e, modulos: m } = r;
  return (
    <>
      <Aviso tono="info" titulo="Todavía no se creó nada">
        Revisá lo que se va a crear. Si está bien, confirmá; si no, volvé y corregí.
      </Aviso>
      <dl className="flex flex-col gap-3">
        <Fila etiqueta="Empresa">
          <strong>{e.nmempresa}</strong> · {e.razonSocial}
        </Fila>
        <Fila etiqueta="CUIT">{formatearCuit(e.cuit)}</Fila>
        <Fila etiqueta="Grupo">{e.nmgrupo}</Fila>
        <Fila etiqueta="Modalidad">
          <ModalidadBadge modalidad={e.modalidad} />
        </Fila>
        <Fila etiqueta="Roles que se copian">{r.rolesPlantilla.join(", ") || "Ninguno"}</Fila>
        <Fila etiqueta="Módulos activos">
          {m.activosResultantes.length === 0 ? (
            "Ninguno"
          ) : (
            <span className="flex flex-wrap gap-1.5">
              {m.activosResultantes.map((c) => (
                <span key={c} className="rounded-md bg-chip-bg px-2 py-0.5 text-xs font-semibold text-chip-text">
                  {c}
                </span>
              ))}
            </span>
          )}
          <span className="mt-1 block text-xs text-text-secondary">
            {m.definidos ? `Los que marcaste${m.habilitados.length ? `: ${nombres(m.habilitados)}` : ""}.` : `Hereda los del grupo${m.heredadosDelGrupo.length ? `: ${nombres(m.heredadosDelGrupo)}` : ""}.`}
          </span>
        </Fila>
        {m.apagados.length > 0 && <Fila etiqueta="Se apagan">{nombres(m.apagados)} (el grupo los tiene activos, esta empresa no).</Fila>}
      </dl>
      {r.avisos.map((a) => (
        <Aviso key={a} tono="aviso">
          {a}
        </Aviso>
      ))}
    </>
  );
}

export function EmpresaModal({ empresa, grupos, onCerrar, onGuardado }: Props) {
  const { usuario } = useAuth();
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
  // Solo en el alta: qué módulos habilita Vetria y el paso de confirmación.
  const [heredar, setHeredar] = React.useState(false);
  const [codigos, setCodigos] = React.useState<string[]>([]);
  const [resumen, setResumen] = React.useState<ResumenAlta | null>(null);
  const catalogo = useCarga<Modulo[]>(listarModulos);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  // Un miembro del equipo solo puede habilitar los módulos que tiene asignados.
  const propios = usuario?.esSuperadmin ? null : new Set(usuario?.equipo?.modulos ?? []);
  const bloqueados = Object.fromEntries((catalogo.datos ?? []).filter((m) => propios && !propios.has(m.codigo)).map((m) => [m.codigo, "No tenés este módulo asignado, no lo podés habilitar"]));

  const datos = (): EmpresaAlta => ({
    idgrupo: Number(f.idgrupo),
    nmempresa: f.nmempresa.trim(),
    razonSocial: f.razonSocial.trim(),
    cuit: f.cuit.trim(),
    idcondicioniva: f.idcondicioniva === "ninguna" ? null : Number(f.idcondicioniva),
    telefono: f.telefono.trim() || null,
    email: f.email.trim() || null,
    modalidad: f.modalidad,
    ...(heredar ? {} : { modulos: codigos }),
  });

  async function guardar() {
    if (!f.idgrupo) throw new ApiError("Elegí un grupo", 400);
    try {
      if (empresa) {
        const { modulos: _omitidos, ...sinModulos } = datos();
        await editarEmpresa(empresa.idempresa, sinModulos);
      } else if (!resumen) {
        // Primer paso: chequeo previo. No se guarda nada hasta confirmar.
        setResumen(await resumirAltaEmpresa(datos()));
        return false;
      } else {
        await crearEmpresa(datos());
      }
    } catch (err) {
      throw explicarErrorEmpresa(err, empresa ? "editar" : "crear");
    }
    onGuardado();
  }

  if (resumen) {
    return (
      <FormModal titulo="Confirmá el alta" descripcion="Esto es lo que se va a crear." textoGuardar="Crear empresa" onGuardar={guardar} onVolver={() => setResumen(null)} onCerrar={onCerrar}>
        <Resumen r={resumen} />
      </FormModal>
    );
  }

  return (
    <FormModal
      titulo={empresa ? "Editar empresa" : "Nueva empresa"}
      descripcion={empresa ? empresa.razonSocial : "Primero se revisa lo que se va a crear; recién después se guarda."}
      textoGuardar={empresa ? "Guardar" : "Revisar alta"}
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
      {!empresa && (
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold text-text-primary">Módulos habilitados</h3>
          <label className="flex items-start gap-3 text-sm text-text-primary">
            <Switch size="lg" checked={heredar} onCheckedChange={setHeredar} />
            <span className="flex flex-col">
              <span className="font-semibold">Usar los módulos que ya tiene el grupo</span>
              <span className="text-xs text-text-secondary">Si lo dejás apagado, los que marques son los únicos que quedan activos.</span>
            </span>
          </label>
          {!heredar && (catalogo.datos ? <SelectorModulos modulos={catalogo.datos} valor={codigos} onCambiar={setCodigos} bloqueados={bloqueados} /> : <p className="text-xs text-text-secondary">{catalogo.error ?? "Cargando módulos…"}</p>)}
          <p className="text-xs text-text-secondary">La empresa después arma sus roles y asigna a su gente solo dentro de lo que habilites acá.</p>
        </section>
      )}
    </FormModal>
  );
}
