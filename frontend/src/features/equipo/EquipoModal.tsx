import { emailVisible } from "@/lib/format";
import * as React from "react";
import { Aviso } from "@/components/ui/aviso";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { FormModal } from "@/components/ui/form-modal";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Empresa } from "@/features/empresas/api";
import type { Grupo, Modulo } from "@/features/grupos/api";
import { SelectorModulos } from "@/features/grupos/SelectorModulos";
import { Button } from "@/components/ui/button";
import { Selector } from "@/components/ui/selector";
import type { AlcanceEmpresas, VistaSeguimiento } from "@/types/api";
import { configurarMiembro, crearMiembro, type MiembroEquipo, type NivelCatalogo } from "./api";
import { ResumenAcceso } from "./ResumenAcceso";

// Módulos del grupo «Sueldos» del menú.
const MODULOS_SUELDOS = ["LEGAJOS", "PRESENTISMO", "IMPORTACION", "LIQUIDACION", "REPORTES"];

interface Props {
  /** null = alta. */
  miembro: MiembroEquipo | null;
  grupos: Grupo[];
  empresas: Empresa[];
  modulos: Modulo[];
  onCerrar: () => void;
  onGuardado: () => void;
}

function Seccion({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-text-primary">{titulo}</h3>
      {ayuda && <p className="-mt-1 text-xs text-text-secondary">{ayuda}</p>}
      {children}
    </section>
  );
}

export function EquipoModal({ miembro, grupos, empresas, modulos, onCerrar, onGuardado }: Props) {
  const [f, setF] = React.useState({ nombreCompleto: "", nmusuario: "", email: "", dni: "", telefono: "", password: "" });
  const [codigos, setCodigos] = React.useState(miembro?.modulos ?? []);
  const [idsGrupos, setIdsGrupos] = React.useState(() => (miembro?.cartera.grupos ?? []).map((g) => g.idgrupo));
  const [idsEmpresas, setIdsEmpresas] = React.useState(() => (miembro?.cartera.empresas ?? []).map((e) => e.idempresa));
  const [gestionaEmpresas, setGestionaEmpresas] = React.useState(miembro?.puedeGestionarEmpresas ?? false);
  const [gestionaGrupos, setGestionaGrupos] = React.useState(miembro?.puedeGestionarGrupos ?? false);
  const [catalogo, setCatalogo] = React.useState<NivelCatalogo>(miembro?.catalogo ?? "NINGUNO");
  const [alcance, setAlcance] = React.useState<AlcanceEmpresas>(miembro?.alcanceEmpresas ?? "CARTERA");
  const [seguimiento, setSeguimiento] = React.useState<VistaSeguimiento>(miembro?.vistaSeguimiento ?? "NINGUNA");
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }) });

  const alternar = <T,>(lista: T[], valor: T, si: boolean) => (si ? [...lista, valor] : lista.filter((x) => x !== valor));
  const sinCartera = idsGrupos.length === 0 && idsEmpresas.length === 0;

  async function guardar() {
    const config = {
      modulos: codigos,
      // Una empresa suelta de un grupo que ya está en la cartera no hace falta: el grupo la cubre.
      cartera: { grupos: idsGrupos, empresas: idsEmpresas.filter((id) => !idsGrupos.includes(empresas.find((e) => e.idempresa === id)?.idgrupo ?? -1)) },
      puedeGestionarEmpresas: gestionaEmpresas,
      puedeGestionarGrupos: gestionaGrupos,
      catalogo,
      alcanceEmpresas: alcance,
      // «Todas» exige el alcance «todas las empresas»: si se lo sacaron, baja a su cartera.
      vistaSeguimiento: seguimiento === "TODAS" && alcance !== "TODAS_LECTURA" ? ("ASIGNADAS" as VistaSeguimiento) : seguimiento,
    };
    if (miembro) await configurarMiembro(miembro.idusuario, config);
    else await crearMiembro({ ...config, nmusuario: f.nmusuario.trim(), nombreCompleto: f.nombreCompleto.trim(), email: f.email.trim() || null, dni: f.dni.trim(), telefono: f.telefono.trim() || null, password: f.password });
    onGuardado();
  }

  return (
    <FormModal
      titulo={miembro ? "Editar miembro del equipo" : "Nuevo miembro del equipo"}
      descripcion={miembro ? (miembro.nombreCompleto ?? miembro.nmusuario) + " · " + emailVisible(miembro.email) : "Se crea su cuenta. Va a ver solo las empresas y los módulos que le asignes acá."}
      textoGuardar={miembro ? "Guardar" : "Crear miembro"}
      onGuardar={guardar}
      onCerrar={onCerrar}
      className="sm:max-w-[680px]"
    >
      {!miembro && (
        <>
          <Campo label="Nombre completo" requerido>
            {(p) => <Input {...p} required autoComplete="off" {...campo("nombreCompleto")} />}
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Nombre de usuario" requerido ayuda="Mínimo 3 caracteres.">
              {(p) => <Input {...p} required minLength={3} autoComplete="off" autoCapitalize="none" {...campo("nmusuario")} />}
            </Campo>
            <Campo label="Email" ayuda="Opcional. Sin email, ingresa solo con el DNI.">
              {(p) => <Input {...p} type="email" autoComplete="off" {...campo("email")} />}
            </Campo>
            <Campo label="DNI" requerido ayuda="Sirve para ingresar. Con o sin puntos.">
              {(p) => <Input {...p} required inputMode="numeric" pattern="[0-9.]{7,10}" title="7 u 8 números" autoComplete="off" {...campo("dni")} />}
            </Campo>
            <Campo label="Teléfono">{(p) => <Input {...p} type="tel" autoComplete="off" {...campo("telefono")} />}</Campo>
          </div>
          <Campo label="Contraseña inicial" requerido ayuda="10 caracteres o más. Pasásela por un canal seguro.">
            {(p) => <Input {...p} type="password" required minLength={10} autoComplete="new-password" {...campo("password")} />}
          </Campo>
          <Aviso>Si ese email ya tiene cuenta, no se crea otra: esa persona se suma al equipo y conserva su contraseña.</Aviso>
        </>
      )}

      <ResumenAcceso modulos={codigos} idsGrupos={idsGrupos} idsEmpresas={idsEmpresas} alcance={alcance} catalogo={catalogo} gestionaEmpresas={gestionaEmpresas} gestionaGrupos={gestionaGrupos} catalogoModulos={modulos} />

      <Seccion titulo="Qué módulos puede ver" ayuda="Es lo que ve en cada empresa que atiende, y nunca más que lo que esa empresa tenga habilitado. En una empresa tercerizada también opera; en una de autogestión solo mira.">
        <SelectorModulos modulos={modulos} valor={codigos} onCambiar={setCodigos} />
      </Seccion>

      <Seccion titulo="Empresas que atiende (su cartera)" ayuda="Marcá un grupo para darle todas sus empresas, también las que se creen después. Si solo le toca una, dejá el grupo sin marcar y elegí esa empresa.">
        <div className="flex flex-col rounded-xl border border-border-soft px-3 py-1">
          {grupos.length === 0 && <p className="py-3 text-sm text-text-secondary">Todavía no hay grupos.</p>}
          {grupos.map((g) => {
            const delGrupo = empresas.filter((e) => e.idgrupo === g.idgrupo);
            const cubierto = idsGrupos.includes(g.idgrupo);
            return (
              <div key={g.idgrupo} className="border-b border-divider py-1 last:border-b-0">
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-text-primary">
                  <Checkbox checked={cubierto} onCheckedChange={(v) => setIdsGrupos(alternar(idsGrupos, g.idgrupo, v === true))} />
                  {g.nmgrupo}
                  <span className="text-xs font-normal text-text-secondary">{cubierto ? "todas sus empresas" : delGrupo.length === 1 ? "1 empresa" : `${delGrupo.length} empresas`}</span>
                </label>
                {!cubierto &&
                  delGrupo.map((e) => (
                    <label key={e.idempresa} className="ml-7 flex min-h-10 items-center gap-3 text-sm text-text-primary">
                      <Checkbox checked={idsEmpresas.includes(e.idempresa)} onCheckedChange={(v) => setIdsEmpresas(alternar(idsEmpresas, e.idempresa, v === true))} />
                      {e.nmempresa}
                    </label>
                  ))}
              </div>
            );
          })}
        </div>
        {sinCartera && alcance === "CARTERA" && <Aviso tono="aviso">Si no marcás nada y su alcance es «solo su cartera», no va a ver ninguna empresa (ni legajos, ni novedades, ni liquidaciones).</Aviso>}
      </Seccion>

      <Seccion titulo="Alcance de empresas" ayuda="Qué empresas ve. Lo que puede hacer en ellas lo definen su rol y sus módulos: opera en las tercerizadas y mira en las de autogestión. Dar de alta o editar empresas y grupos sigue siendo del superadmin (o de quien tenga ese permiso en su cartera).">
        <Selector
          aria-label="Alcance de empresas"
          valor={alcance}
          onCambiar={(v) => setAlcance(v as AlcanceEmpresas)}
          opciones={[
            { valor: "CARTERA", texto: "Solo su cartera" },
            { valor: "TODAS_LECTURA", texto: "Todas las empresas (actúa según su rol y módulos)" },
          ]}
        />
        {alcance === "TODAS_LECTURA" && (
          <Aviso>Va a poder entrar a cualquier empresa y grupo, también a las que no están en su cartera, con los módulos que le diste: opera en las tercerizadas y mira en las de autogestión. Cada entrada queda registrada en la auditoría de esa empresa como acceso del equipo de Vetria.</Aviso>
        )}
      </Seccion>

      <Seccion titulo="Seguimiento de la cartera" ayuda="Si ve cómo viene cada empresa: tablero de inicio y panel con legajos, períodos, novedades y liquidaciones (solo contadores, nunca datos de personas). Sin este permiso no ve ese seguimiento; igual puede operar las empresas que le tocan desde el selector.">
        <Selector
          aria-label="Seguimiento de la cartera"
          valor={seguimiento === "TODAS" && alcance !== "TODAS_LECTURA" ? "ASIGNADAS" : seguimiento}
          onCambiar={(v) => setSeguimiento(v as VistaSeguimiento)}
          opciones={[
            { valor: "NINGUNA", texto: "No ve el seguimiento" },
            { valor: "ASIGNADAS", texto: "Solo las empresas de su cartera" },
            ...(alcance === "TODAS_LECTURA" ? [{ valor: "TODAS", texto: "Todas las empresas" }] : []),
          ]}
        />
        {alcance !== "TODAS_LECTURA" && <p className="text-xs text-text-secondary">Para seguir a todas las empresas, primero elegí el alcance «Todas las empresas».</p>}
      </Seccion>

      <Seccion titulo="Qué puede dar de alta" ayuda="Solo dentro de las empresas que atiende y con los módulos que tiene. Suspender, dar de baja y activar módulos de una empresa los hace solo el superadmin.">
        <label className="flex items-center gap-3 text-sm font-semibold text-text-primary">
          <Switch size="lg" checked={gestionaEmpresas} onCheckedChange={setGestionaEmpresas} />
          Puede crear y editar empresas (dentro de los grupos que atiende)
        </label>
        <label className="flex items-center gap-3 text-sm font-semibold text-text-primary">
          <Switch size="lg" checked={gestionaGrupos} onCheckedChange={setGestionaGrupos} />
          Puede crear y editar grupos (el grupo que cree queda en sus empresas)
        </label>
      </Seccion>

      <Seccion titulo="Catálogo general" ayuda="Convenios, categorías, escalas, conceptos de sistema y de convenio y parámetros legales: son compartidos por todas las empresas. No necesita tener ninguna empresa en su cartera, y esto no le da acceso a los datos de ninguna. Los legajos, novedades y liquidaciones de cada empresa siguen dependiendo de su cartera.">
        <Selector
          aria-label="Acceso al catálogo general"
          valor={catalogo}
          onCambiar={(v) => setCatalogo(v as NivelCatalogo)}
          opciones={[
            { valor: "NINGUNO", texto: "Sin acceso propio (solo lo ve dentro de las empresas que atiende)" },
            { valor: "VER", texto: "Puede verlo, sin necesidad de tener empresas" },
            { valor: "EDITAR", texto: "Puede verlo, cargarlo y mantenerlo" },
          ]}
        />
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setCatalogo("EDITAR");
              setAlcance("TODAS_LECTURA");
              setSeguimiento("TODAS");
              setCodigos([...new Set([...codigos, ...MODULOS_SUELDOS.filter((c) => modulos.some((m) => m.codigo === c))])]);
            }}
          >
            Aplicar perfil «Administrador de Vetria»
          </Button>
          <p className="text-xs text-text-secondary">Marca el catálogo en «ver, cargar y mantener», todos los módulos de Sueldos y el alcance «todas las empresas». Opera en las tercerizadas y mira en las de autogestión.</p>
        </div>
      </Seccion>
    </FormModal>
  );
}
