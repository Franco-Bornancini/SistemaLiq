import * as React from "react";
import { Eye, Landmark, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { Selector } from "@/components/ui/selector";
import { Aviso } from "@/components/ui/aviso";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ModalCuerpo, ModalDescripcion, ModalEncabezado, ModalPie, ModalTitulo } from "@/components/ui/modal-partes";
import { FormModal } from "@/components/ui/form-modal";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { FilaVacia } from "@/components/ui/estado-pantalla";
import { AccionFila, CeldaAcciones, ThAcciones } from "@/components/ui/tabla";
import { useAuth } from "@/contexts/AuthContext";
import { mensajeDeError } from "@/lib/api";
import { formatearFecha, hoyParaInput } from "@/lib/format";
import { TIPOS_CUENTA, agregarCuenta, eliminarCuenta, verCbu, type Cuenta, type Legajo, type TipoCuenta } from "./api";

function CuentaModal({ idlegajo, onCerrar, onGuardado }: { idlegajo: string; onCerrar: () => void; onGuardado: () => void }) {
  const [f, setF] = React.useState({ cbu: "", alias: "", tipoCuenta: "CUENTA_SUELDO" as TipoCuenta, vigenteDesde: hoyParaInput() });
  return (
    <FormModal
      titulo="Nueva cuenta bancaria"
      descripcion="La cuenta anterior se cierra el día previo. El CBU se guarda cifrado."
      onCerrar={onCerrar}
      onGuardar={async () => {
        await agregarCuenta(idlegajo, { cbu: f.cbu.replace(/\s/g, ""), alias: f.alias.trim() || null, tipoCuenta: f.tipoCuenta, vigenteDesde: f.vigenteDesde });
        onGuardado();
      }}
    >
      <Campo label="CBU" requerido ayuda="22 dígitos.">
        {(p) => <Input {...p} required inputMode="numeric" autoComplete="off" value={f.cbu} onChange={(e) => setF({ ...f, cbu: e.target.value })} />}
      </Campo>
      <Campo label="Alias">{(p) => <Input {...p} autoComplete="off" autoCapitalize="none" value={f.alias} onChange={(e) => setF({ ...f, alias: e.target.value })} />}</Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Tipo de cuenta">
          {(p) => (
            <Selector
              {...p}
              valor={f.tipoCuenta}
              onCambiar={(v) => setF({ ...f, tipoCuenta: v as TipoCuenta })}
              opciones={Object.entries(TIPOS_CUENTA).map(([valor, texto]) => ({ valor, texto }))}
            />
          )}
        </Campo>
        <Campo label="Vigente desde" requerido>
          {(p) => <Input {...p} type="date" required value={f.vigenteDesde} onChange={(e) => setF({ ...f, vigenteDesde: e.target.value })} />}
        </Campo>
      </div>
    </FormModal>
  );
}

// El CBU en claro vive solo en el estado de este modal: al cerrarlo desaparece.
function VerCbuModal({ idlegajo, cuenta, onCerrar }: { idlegajo: string; cuenta: Cuenta; onCerrar: () => void }) {
  const [dato, setDato] = React.useState<{ cbu: string; alias: string | null } | null>(null);
  const [pidiendo, setPidiendo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function pedir() {
    setError(null);
    setPidiendo(true);
    try {
      setDato(await verCbu(idlegajo, cuenta.idlegajocuenta));
    } catch (err) {
      setError(mensajeDeError(err, "No se pudo consultar el CBU"));
    } finally {
      setPidiendo(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[440px]">
        <ModalEncabezado>
          <ModalTitulo>Ver CBU</ModalTitulo>
          <ModalDescripcion>Cuenta {cuenta.cbuEnmascarado}</ModalDescripcion>
        </ModalEncabezado>
        <ModalCuerpo>
          {!dato && <Aviso tono="aviso">Es un dato sensible: la consulta queda registrada en la auditoría con tu usuario, la fecha y la hora.</Aviso>}
          {error && <Aviso tono="mal">{error}</Aviso>}
          {dato && (
            <dl className="flex flex-col gap-3">
              <div>
                <dt className="text-xs text-text-secondary">CBU</dt>
                <dd className="font-tabular text-base font-semibold break-all select-all">{dato.cbu}</dd>
              </div>
              {dato.alias && (
                <div>
                  <dt className="text-xs text-text-secondary">Alias</dt>
                  <dd className="text-base font-semibold break-all select-all">{dato.alias}</dd>
                </div>
              )}
            </dl>
          )}
        </ModalCuerpo>
        <ModalPie>
          <Button type="button" variant="secondary" onClick={onCerrar}>
            Cerrar
          </Button>
          {!dato && (
            <Button type="button" onClick={pedir} disabled={pidiendo}>
              {pidiendo ? <Loader2 className="size-4 animate-spin" aria-label="Consultando" /> : "Mostrar CBU"}
            </Button>
          )}
        </ModalPie>
      </DialogContent>
    </Dialog>
  );
}

export function CuentasPanel({ legajo, onGuardado }: { legajo: Legajo; onGuardado: () => void }) {
  const { puede } = useAuth();
  const edita = puede("legajos.editar_datos_bancarios");
  const ve = puede("legajos.ver_datos_bancarios");
  const [abierto, setAbierto] = React.useState<{ que: "nueva" } | { que: "ver" | "borrar"; cuenta: Cuenta } | null>(null);
  const cerrar = () => setAbierto(null);

  return (
    <>
      {edita && !legajo.fechaEgreso && (
        <Button type="button" variant="secondary" className="self-start max-sm:self-stretch" onClick={() => setAbierto({ que: "nueva" })}>
          <Plus className="size-4" aria-hidden="true" /> Agregar cuenta
        </Button>
      )}
      <div className="card overflow-x-auto">
        <table className="tabla-lista w-full">
          <thead>
            <tr>
              <th>Cuenta</th>
              <th className="max-sm:hidden">Vigencia</th>
              <ThAcciones />
            </tr>
          </thead>
          <tbody>
            {legajo.cuentasBancarias.length === 0 && <FilaVacia colSpan={3} icono={Landmark} texto="No hay cuentas cargadas." />}
            {legajo.cuentasBancarias.map((c) => {
              const vigencia = `Desde ${formatearFecha(c.vigenteDesde)}${c.vigenteHasta ? ` hasta ${formatearFecha(c.vigenteHasta)}` : ""}`;
              return (
                <tr key={c.idlegajocuenta}>
                  <td>
                    <span className="font-tabular block text-sm font-semibold whitespace-nowrap">{c.cbuEnmascarado}</span>
                    <span className="block text-xs text-text-secondary">
                      {TIPOS_CUENTA[c.tipoCuenta]}
                      {c.banco && ` · ${c.banco}`}
                    </span>
                    <span className="block text-xs text-text-3 sm:hidden">{vigencia}</span>
                  </td>
                  <td className="text-sm max-sm:hidden">{vigencia}</td>
                  <CeldaAcciones>
                    {ve && <AccionFila icono={Eye} etiqueta={`Ver CBU de la cuenta ${c.cbuEnmascarado}`} onClick={() => setAbierto({ que: "ver", cuenta: c })} />}
                    {edita && <AccionFila icono={Trash2} tono="peligro" etiqueta={`Borrar la cuenta ${c.cbuEnmascarado}`} onClick={() => setAbierto({ que: "borrar", cuenta: c })} />}
                  </CeldaAcciones>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {abierto?.que === "nueva" && <CuentaModal idlegajo={legajo.idlegajo} onCerrar={cerrar} onGuardado={onGuardado} />}
      {abierto?.que === "ver" && <VerCbuModal idlegajo={legajo.idlegajo} cuenta={abierto.cuenta} onCerrar={cerrar} />}
      {abierto?.que === "borrar" && (
        <ConfirmarModal
          titulo="¿Borrar la cuenta?"
          descripcion={`La cuenta ${abierto.cuenta.cbuEnmascarado} deja de figurar en el legajo.`}
          textoConfirmar="Borrar"
          onCerrar={cerrar}
          onConfirmar={async () => {
            await eliminarCuenta(legajo.idlegajo, abierto.cuenta.idlegajocuenta);
            onGuardado();
          }}
        />
      )}
    </>
  );
}
