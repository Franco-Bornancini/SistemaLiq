import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Loader2, Pencil, Plus, Trash2, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Aviso } from "@/components/ui/aviso";
import { Tabs } from "@/components/ui/tabs";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { EstadoBadge } from "@/components/ui/estado-badge";
import { useAuth } from "@/contexts/AuthContext";
import { useCarga } from "@/lib/useCarga";
import { mensajeDeError } from "@/lib/api";
import { formatearCuit, formatearDecimal, formatearFecha, formatearImporte } from "@/lib/format";
import {
  JORNADAS,
  MODALIDADES,
  TIPOS_REMUNERACION,
  catalogosDeCondicion,
  eliminarLegajo,
  obtenerLegajo,
  type CatalogosCondicion,
  type Condicion,
  type Legajo,
} from "./api";
import { CondicionModal, EgresoModal, PersonaModal } from "./ModalesLegajo";
import { FamiliaresPanel } from "./FamiliaresPanel";
import { CuentasPanel } from "./CuentasPanel";

type Pestania = "datos" | "condiciones" | "familiares" | "cuentas";
type ModalConCatalogos = "persona" | "condicion" | "egreso";

function Datos({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="card grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
      {items.map(([etiqueta, valor]) => (
        <div key={etiqueta} className="min-w-0">
          <dt className="text-xs text-text-secondary">{etiqueta}</dt>
          <dd className="text-sm font-semibold break-words">{valor || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function DatosPersonales({ legajo }: { legajo: Legajo }) {
  const p = legajo.persona;
  const domicilio = [
    [p.calle, p.calleNumero].filter(Boolean).join(" "),
    p.callePiso && `piso ${p.callePiso}`,
    p.calleDpto && `depto. ${p.calleDpto}`,
    p.codpostal && `CP ${p.codpostal}`,
  ]
    .filter(Boolean)
    .join(", ");
  const fecha = (f: string | null) => (f ? formatearFecha(f) : null);
  return (
    <Datos
      items={[
        ["Documento", `${p.tipoDocumento} ${p.nroDocumento}`],
        ["CUIL", formatearCuit(p.cuil)],
        ["Fecha de nacimiento", fecha(p.fechaNacimiento)],
        ["Sexo", p.sexo],
        ["Teléfono", p.telefono],
        ["Email", p.email],
        ["Domicilio", domicilio],
        ["Ingreso", fecha(legajo.fechaIngreso)],
        ["Antigüedad desde", fecha(legajo.fechaAntiguedad)],
        ...(legajo.fechaEgreso
          ? ([
              ["Egreso", fecha(legajo.fechaEgreso)],
              ["Motivo del egreso", legajo.motivoEgreso?.nmmotivoegreso],
              ["Observaciones del egreso", legajo.obsEgreso],
            ] as [string, React.ReactNode][])
          : []),
        ["Observaciones", legajo.obs],
      ]}
    />
  );
}

function TarjetaCondicion({ c, verImporte }: { c: Condicion; verImporte: boolean }) {
  const items: [string, React.ReactNode][] = [
    ["Convenio", c.convenio ? `${c.convenio.codigo} · ${c.convenio.nmconvenio}` : "Fuera de convenio"],
    ["Categoría", c.categoria?.nmcategoria],
    ["Puesto", c.puesto?.nmpuesto],
    ["Centro de costo", c.centroCosto?.nmcentrocosto],
    ["Establecimiento", c.establecimiento?.nmestablecimiento],
    ["Modalidad", MODALIDADES[c.modalidad]],
    ["Jornada", `${JORNADAS[c.jornada]}${c.horasSemanales ? ` · ${formatearDecimal(c.horasSemanales)} h semanales` : ""}`],
    ["Remuneración", `${TIPOS_REMUNERACION[c.tipoRemuneracion]}${verImporte ? ` · ${c.remuneracion ? formatearImporte(c.remuneracion) : "según escala"}` : ""}`],
    ["Obra social", c.obraSocial?.nmobrasocial],
    ["Sindicato", c.sindicato ? `${c.sindicato.nmsindicato}${c.afiliadoSindical ? " (afiliado)" : ""}` : null],
    ["Motivo del cambio", c.motivoCambio],
  ];
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-brand-navy">
        Desde {formatearFecha(c.vigenteDesde)}
        {c.vigenteHasta ? ` hasta ${formatearFecha(c.vigenteHasta)}` : " · sin fecha de fin"}
      </h3>
      <Datos items={items} />
    </section>
  );
}

function Detalle({ legajo, recargar }: { legajo: Legajo; recargar: () => void }) {
  const { puede, tieneModulo } = useAuth();
  const navigate = useNavigate();
  const [pestania, setPestania] = React.useState<Pestania>("datos");
  const [catalogos, setCatalogos] = React.useState<CatalogosCondicion | null>(null);
  const [modal, setModal] = React.useState<ModalConCatalogos | "eliminar" | null>(null);
  const [abriendo, setAbriendo] = React.useState<ModalConCatalogos | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const cerrar = () => setModal(null);
  const verFamiliares = tieneModulo("LEGAJOS");

  // Los catálogos se piden al abrir el primer formulario y quedan para los siguientes.
  async function abrir(cual: ModalConCatalogos) {
    setError(null);
    if (!catalogos) {
      setAbriendo(cual);
      try {
        setCatalogos(await catalogosDeCondicion());
      } catch (err) {
        setError(mensajeDeError(err));
        return;
      } finally {
        setAbriendo(null);
      }
    }
    setModal(cual);
  }

  const boton = (cual: ModalConCatalogos, texto: string, Icono: typeof Pencil) => (
    <Button type="button" variant="secondary" disabled={abriendo !== null} onClick={() => abrir(cual)}>
      {abriendo === cual ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Icono className="size-4" aria-hidden="true" />}
      {texto}
    </Button>
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold text-brand-navy">
            {legajo.persona.apellido}, {legajo.persona.nombre}
          </h2>
          <EstadoBadge tono={legajo.fechaEgreso ? "neutro" : "ok"}>{legajo.fechaEgreso ? `Egresó ${formatearFecha(legajo.fechaEgreso)}` : "Activo"}</EstadoBadge>
        </div>
        <p className="text-sm text-text-secondary">Legajo {legajo.nrolegajo}</p>
      </div>

      <Tabs
        ariaLabel="Secciones del legajo"
        activa={pestania}
        onCambiar={setPestania}
        pestanias={[
          { id: "datos", label: "Datos" },
          { id: "condiciones", label: "Condiciones" },
          ...(verFamiliares ? [{ id: "familiares" as const, label: "Familiares" }] : []),
          { id: "cuentas", label: "Cuentas bancarias" },
        ]}
      />
      {error && <Aviso tono="mal">{error}</Aviso>}

      <div role="tabpanel" aria-labelledby={`tab-${pestania}`} className="flex flex-col gap-4">
        {pestania === "datos" && (
          <>
            <div className="flex flex-wrap gap-2 max-sm:flex-col">
              {puede("legajos.editar") && boton("persona", "Editar datos", Pencil)}
              {puede("legajos.editar") && !legajo.fechaEgreso && boton("egreso", "Registrar egreso", UserMinus)}
              {puede("legajos.eliminar") && (
                <Button type="button" variant="ghost" onClick={() => setModal("eliminar")}>
                  <Trash2 className="size-4" aria-hidden="true" /> Eliminar legajo
                </Button>
              )}
            </div>
            <DatosPersonales legajo={legajo} />
          </>
        )}
        {pestania === "condiciones" && (
          <>
            {puede("legajos.editar") && !legajo.fechaEgreso && <div className="flex max-sm:flex-col">{boton("condicion", "Nueva condición", Plus)}</div>}
            {legajo.condiciones.length === 0 && <Aviso>Este legajo todavía no tiene condiciones cargadas.</Aviso>}
            {legajo.condiciones.map((c) => (
              <TarjetaCondicion key={c.idlegajocondicion} c={c} verImporte={puede("legajos.ver_remuneracion")} />
            ))}
          </>
        )}
        {pestania === "familiares" && verFamiliares && <FamiliaresPanel legajo={legajo} onGuardado={recargar} />}
        {pestania === "cuentas" && <CuentasPanel legajo={legajo} onGuardado={recargar} />}
      </div>

      {modal === "persona" && catalogos && <PersonaModal legajo={legajo} catalogos={catalogos} onCerrar={cerrar} onGuardado={recargar} />}
      {modal === "condicion" && catalogos && <CondicionModal legajo={legajo} catalogos={catalogos} onCerrar={cerrar} onGuardado={recargar} />}
      {modal === "egreso" && catalogos && <EgresoModal legajo={legajo} catalogos={catalogos} onCerrar={cerrar} onGuardado={recargar} />}
      {modal === "eliminar" && (
        <ConfirmarModal
          titulo="¿Eliminar el legajo?"
          descripcion="Es para cargas por error: solo se puede si no tiene novedades ni liquidaciones. Si la persona dejó la empresa, registrá el egreso."
          textoConfirmar="Eliminar"
          onCerrar={cerrar}
          onConfirmar={async () => {
            await eliminarLegajo(legajo.idlegajo);
            navigate("/legajos");
          }}
        />
      )}
    </>
  );
}

export default function LegajoDetallePage() {
  const { id = "" } = useParams();
  const carga = useCarga(() => obtenerLegajo(id), [id]);
  return (
    <>
      <Link to="/legajos" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-brand-primary">
        <ChevronLeft className="size-4" aria-hidden="true" /> Volver a legajos
      </Link>
      <EstadoCarga carga={carga}>{(legajo) => <Detalle legajo={legajo} recargar={carga.recargar} />}</EstadoCarga>
    </>
  );
}
