import * as React from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Aviso } from "@/components/ui/aviso";
import { useAuth } from "@/contexts/AuthContext";
import { mensajeDeError } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  agruparPorModulo,
  ayudaDePermiso,
  crearRol,
  descripcionDeRol,
  editarRol,
  explicacionDeGrupo,
  modulosDePermiso,
  modulosFaltantes,
  nombreDeModulos,
  ROL_COLABORADOR,
  type Permiso,
  type Rol,
} from "./api";

interface Props {
  /** null = rol nuevo. */
  rol: Rol | null;
  permisos: Permiso[];
  /** Cuántas personas tienen el rol; undefined si no se puede saber. */
  usuarios?: number;
  onCambioPendiente: (hay: boolean) => void;
  onGuardado: (idrol: number) => Promise<void>;
  onEliminar: () => void;
}

export function RolEditor({ rol, permisos, usuarios, onCambioPendiente, onGuardado, onEliminar }: Props) {
  const { puede, usuario, empresaActiva, tieneModulo } = useAuth();
  const [nombre, setNombre] = React.useState(rol?.nmrol ?? "");
  const [marcados, setMarcados] = React.useState(() => new Set(rol?.permisos ?? []));
  const [cascada, setCascada] = React.useState(true);
  const [enviando, setEnviando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [guardado, setGuardado] = React.useState(false);

  const editable = rol ? puede("roles.editar") : puede("roles.crear");
  const originales = React.useMemo(() => new Set(rol?.permisos ?? []), [rol]);
  const cambiaPermisos = originales.size !== marcados.size || [...marcados].some((c) => !originales.has(c));
  const pendiente = cambiaPermisos || nombre.trim() !== (rol?.nmrol ?? "");
  // El backend no deja dar permisos que uno no tiene, ni quedarse sin "roles.editar".
  const ajenos = [...marcados].filter((c) => !puede(c));
  // Un rol solo lleva permisos de módulos que la empresa tiene habilitados (el backend responde 400 si no).
  const apagado = React.useCallback((clave: string) => {
    const modulos = modulosDePermiso(clave);
    return modulos !== null && !modulos.some(tieneModulo);
  }, [tieneModulo]);
  const motivoApagado = (clave: string) => `Esta empresa no tiene habilitado el módulo ${nombreDeModulos(modulosDePermiso(clave) ?? [])}. Lo habilita Vetria.`;
  const deApagados = [...marcados].filter(apagado);
  const sinModulo = modulosFaltantes(permisos.map((p) => p.clave), tieneModulo);
  const esPropio = !usuario?.esSuperadmin && rol !== null && rol.idrol === empresaActiva?.idrol;

  React.useEffect(() => {
    onCambioPendiente(pendiente);
  }, [pendiente, onCambioPendiente]);

  function marcar(claves: string[], si: boolean) {
    setGuardado(false);
    setMarcados((previo) => {
      const siguiente = new Set(previo);
      for (const c of claves) {
        if (si) siguiente.add(c);
        else siguiente.delete(c);
      }
      return siguiente;
    });
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const datos = { nmrol: nombre.trim(), permisos: [...marcados] };
      const { idrol } = rol ? await editarRol(rol.idrol, { ...datos, aplicarACascada: cascada }) : await crearRol(datos);
      setGuardado(true);
      await onGuardado(idrol);
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo guardar el rol"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="card flex flex-col gap-6 p-4 sm:p-6">
      <Campo label="Nombre del rol" requerido>
        {(p) => (
          <Input
            {...p}
            required
            disabled={!editable}
            value={nombre}
            onChange={(e) => {
              setGuardado(false);
              setNombre(e.target.value);
            }}
          />
        )}
      </Campo>

      {rol && <p className="-mt-2 text-sm text-text-secondary">{descripcionDeRol(rol.nmrol, rol.permisos)}</p>}

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-brand-navy">¿Qué puede hacer este rol?</h2>
        <p className="text-xs text-text-3">
          Marcá lo que la persona va a poder hacer. {marcados.size} de {permisos.length} marcados.
        </p>
        {sinModulo.length > 0 && (
          <Aviso tono="info">
            Esta empresa no tiene habilitado: {sinModulo.join(", ")}. Lo que depende de esos módulos aparece apagado y no se puede dar. Si lo necesitan, pedile a Vetria que lo habilite.
          </Aviso>
        )}
        {agruparPorModulo(permisos).map(([modulo, lista]) => {
          const claves = lista.map((p) => p.clave);
          const cuantos = claves.filter((c) => marcados.has(c)).length;
          const otorgables = claves.filter((c) => puede(c) && !apagado(c));
          const apagados = claves.filter(apagado);
          const explicacion = explicacionDeGrupo(modulo);
          return (
            <fieldset key={modulo} className="rounded-xl border border-border-soft">
              <legend className="sr-only">{modulo}</legend>
              <label className="flex min-h-11 items-center gap-3 rounded-t-xl bg-header-bg px-3 text-sm font-semibold text-text-primary">
                <Checkbox
                  disabled={!editable || otorgables.length === 0}
                  checked={cuantos === 0 ? false : cuantos === claves.length ? true : "indeterminate"}
                  onCheckedChange={() => (cuantos === claves.length ? marcar(claves, false) : marcar(otorgables, true))}
                  aria-label={`Todos los permisos de ${modulo}`}
                />
                <span className="flex flex-col">
                  {modulo}
                  {explicacion && <span className="text-xs font-normal text-text-secondary">{explicacion}</span>}
                </span>
                {apagados.length > 0 && <span className="rounded-md bg-header-bg px-2 py-0.5 text-xs font-normal text-text-secondary ring-1 ring-border-soft">No habilitado en esta empresa</span>}
                <span className="ml-auto text-xs text-text-3">
                  {cuantos}/{claves.length}
                </span>
              </label>
              <div className="grid gap-x-4 px-3 py-1 sm:grid-cols-2 xl:grid-cols-3">
                {lista.map((p) => (
                  <label key={p.clave} title={apagado(p.clave) ? motivoApagado(p.clave) : undefined} className={cn("flex min-h-11 items-center gap-3 text-sm text-text-primary", apagado(p.clave) && "text-text-3")}>
                    <Checkbox
                      // Lo que uno no tiene o es de un módulo apagado se puede quitar, pero no agregar.
                      disabled={!editable || ((!puede(p.clave) || apagado(p.clave)) && !marcados.has(p.clave))}
                      checked={marcados.has(p.clave)}
                      onCheckedChange={(v) => marcar([p.clave], v === true)}
                    />
                    <span className="flex flex-col">
                      {p.nmpermiso}
                      {ayudaDePermiso(p.clave) && <span className="text-xs font-normal text-text-secondary">{ayudaDePermiso(p.clave)}</span>}
                      {apagado(p.clave) && <span className="text-xs font-normal">Necesita el módulo {nombreDeModulos(modulosDePermiso(p.clave) ?? [])}, que esta empresa no tiene</span>}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>

      {rol && editable && (
        <label className="flex items-start gap-3 rounded-xl border border-border-soft p-3">
          <Switch size="lg" checked={cascada} onCheckedChange={setCascada} className="mt-1" />
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-text-primary">Aplicar los cambios a quienes ya tienen este rol</span>
            <span className="text-xs text-text-secondary">
              {cascada
                ? "Todas las personas con este rol pasan a tener estos permisos, incluso las que habían quedado con una versión anterior."
                : "Quienes ya tienen el rol conservan los permisos de antes. Los cambios valen para quien lo reciba desde ahora."}
              {usuarios !== undefined && ` Hoy lo ${usuarios === 1 ? "tiene 1 persona" : `tienen ${usuarios} personas`}.`}
            </span>
          </span>
        </label>
      )}

      {editable && ajenos.length > 0 && (
        <Aviso tono="aviso">Este rol incluye {ajenos.length} permisos que vos no tenés. Para guardarlo tenés que quitarlos o pedirle el cambio a otra persona.</Aviso>
      )}
      {editable && deApagados.length > 0 && (
        <Aviso tono="aviso">Este rol incluye {deApagados.length} permisos de módulos que la empresa no tiene habilitados, y no se pueden guardar así. Quitalos: si Vetria habilita el módulo, después los podés volver a dar.</Aviso>
      )}
      {rol?.nmrol === ROL_COLABORADOR && <Aviso tono="info">Este rol está reservado para el portal del colaborador, que todavía no tiene pantallas. Podés asignarlo, pero no cambia lo que la persona ve.</Aviso>}
      {editable && esPropio && !marcados.has("roles.editar") && <Aviso tono="aviso">Es tu propio rol: no podés quitarle «Editar roles».</Aviso>}
      {error && <Aviso tono="mal">{error}</Aviso>}
      {guardado && !pendiente && <Aviso tono="ok">Cambios guardados.</Aviso>}

      {(editable || (rol && puede("roles.eliminar"))) && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {rol && puede("roles.eliminar") ? (
            <Button type="button" variant="ghost" className="text-destructive" onClick={onEliminar}>
              <Trash2 className="size-4" aria-hidden="true" /> Eliminar rol
            </Button>
          ) : (
            <span />
          )}
          {editable && (
            <Button type="submit" disabled={enviando || !pendiente || !nombre.trim()}>
              {enviando ? <Loader2 className="size-4 animate-spin" aria-label="Guardando" /> : rol ? "Guardar cambios" : "Crear rol"}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
