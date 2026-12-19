import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CircleCheck, CircleDashed, FlaskConical, Lock, PackagePlus, RotateCw, TriangleAlert, type LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { mensajeDeError } from "@/lib/api";
import { useCarga } from "@/lib/useCarga";
import { AccionPagina } from "@/components/ui/encabezado-pagina";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { ConfirmarModal } from "@/components/ui/confirmar-modal";
import { EstadoBadge, type TonoEstado } from "@/components/ui/estado-badge";
import { EstadoCarga } from "@/components/ui/estado-carga";
import { cn } from "@/lib/utils";
import { cargarPlantilla, crearEmpresaPrueba, obtenerPuestaEnMarcha, type EstadoPaso, type PasoPuestaEnMarcha, type PuestaEnMarcha, type ResultadoPlantilla } from "./api";

const ESTADO: Record<EstadoPaso, { tono: TonoEstado; texto: string; icono: LucideIcon }> = {
  completo: { tono: "ok", texto: "Listo", icono: CircleCheck },
  pendiente: { tono: "info", texto: "Falta cargar", icono: CircleDashed },
  con_problemas: { tono: "aviso", texto: "Revisar", icono: TriangleAlert },
  bloqueado: { tono: "neutro", texto: "Bloqueado", icono: Lock },
};

export default function PuestaEnMarchaPage() {
  const { empresaActiva, empresaActivaId, recargarSesion, setEmpresaActivaId } = useAuth();
  const navigate = useNavigate();
  const [creando, setCreando] = React.useState(false);
  const [errorCrear, setErrorCrear] = React.useState<string | null>(null);
  const [confirmandoPlantilla, setConfirmandoPlantilla] = React.useState<string | null>(null); // etiqueta de la acción pendiente de confirmar
  const [resultadoPlantilla, setResultadoPlantilla] = React.useState<ResultadoPlantilla | null>(null);

  const carga = useCarga(() => obtenerPuestaEnMarcha(empresaActivaId!), [empresaActivaId]);
  const { recargar } = carga;

  // Al volver de una pantalla de carga (otra pestaña o ventana) se re-verifica solo.
  React.useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible") recargar();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [recargar]);

  // Carga lo que falta del convenio de Comercio (catálogo global: solo alta, no pisa nada) y vuelve a verificar la guía.
  async function ejecutarPlantilla() {
    const r = await cargarPlantilla(empresaActivaId!);
    setResultadoPlantilla(r);
    recargar();
  }

  async function crearPrueba() {
    setCreando(true);
    setErrorCrear(null);
    try {
      const nueva = await crearEmpresaPrueba();
      await recargarSesion();
      setEmpresaActivaId(nueva.idempresa);
      navigate("/puesta-en-marcha");
    } catch (err) {
      setErrorCrear(mensajeDeError(err, "No pudimos crear la empresa de prueba"));
    } finally {
      setCreando(false);
    }
  }

  return (
    <>
      <AccionPagina>
        <Button variant="secondary" onClick={crearPrueba} disabled={creando}>
          <FlaskConical className="size-4" aria-hidden="true" />
          {creando ? "Creando…" : "Crear empresa de prueba"}
        </Button>
      </AccionPagina>

      {errorCrear && <Aviso tono="mal" titulo="No se creó la empresa de prueba">{errorCrear}</Aviso>}

      <p className="max-w-3xl text-sm text-text-secondary">
        Esta guía te lleva de una empresa vacía hasta el primer recibo. Seguí los pasos en orden: cada uno dice qué es, qué falta y adónde ir a cargarlo.
        Cuando vuelvas, <strong className="text-text-primary">se verifica solo</strong>; también podés tocar «Verificar de nuevo» en cualquier paso.
        {empresaActiva && (
          <>
            {" "}
            Empresa: <strong className="text-text-primary">{empresaActiva.nmempresa}</strong>.
          </>
        )}
      </p>

      {resultadoPlantilla && (
        <Aviso tono={resultadoPlantilla.avisos.length ? "aviso" : "ok"} titulo="Plantilla de Comercio">
          {resultadoPlantilla.resumen}
          {resultadoPlantilla.avisos.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {resultadoPlantilla.avisos.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </Aviso>
      )}

      <EstadoCarga carga={carga}>
        {(datos) => <Guia datos={datos} onVerificar={recargar} verificando={carga.cargando} onPlantilla={setConfirmandoPlantilla} />}
      </EstadoCarga>

      {confirmandoPlantilla && (
        <ConfirmarModal
          titulo="Cargar la plantilla de Comercio"
          peligro={false}
          textoConfirmar="Cargar plantilla"
          descripcion={
            <>
              Se va a cargar en el catálogo de Vetria el convenio de <strong>Empleados de Comercio (CCT 130/75)</strong>: sus categorías, la escala de diciembre 2026, los conceptos del recibo con sus fórmulas
              (sueldo, antigüedad, presentismo, aportes y contribuciones) y los parámetros legales.
              <br />
              <br />
              Ojo: es un catálogo <strong>compartido por todas las empresas</strong>. Solo se agrega lo que falta; lo que ya está cargado o editado <strong>no se modifica</strong>, y repetirlo no duplica nada.
              Los valores legales entran como <strong>provisorios, pendientes de validar por el contador</strong>.
            </>
          }
          onConfirmar={ejecutarPlantilla}
          onCerrar={() => setConfirmandoPlantilla(null)}
        />
      )}
    </>
  );
}

function Guia({ datos, onVerificar, verificando, onPlantilla }: { datos: PuestaEnMarcha; onVerificar: () => void; verificando: boolean; onPlantilla: (etiqueta: string) => void }) {
  const pasos = [...datos.pasos].sort((a, b) => a.orden - b.orden);
  const hechos = pasos.filter((p) => p.estado === "completo").length;
  const titulos = new Map(pasos.map((p) => [p.clave, p.titulo]));
  // El primero que no está listo ni bloqueado es el que toca ahora.
  const actual = pasos.find((p) => p.estado === "pendiente" || p.estado === "con_problemas")?.clave;

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-col gap-2 p-4">
        <p className="text-xs text-text-secondary">
          Se evalúa el mes <strong className="text-text-primary">{String(datos.contexto.mes).padStart(2, "0")}/{datos.contexto.anio}</strong>
          {datos.contexto.convenios.length > 0 && (
            <>
              {" "}
              · Convenio: <strong className="text-text-primary">{datos.contexto.convenios.map((c) => `${c.nmconvenio} (${c.codigo})`).join(", ")}</strong>
            </>
          )}
          {datos.contexto.esPrueba && " · Empresa de prueba"}
        </p>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-semibold text-text-primary">
            {hechos} de {pasos.length} pasos listos
          </span>
          <Button variant="link" onClick={onVerificar} disabled={verificando}>
            <RotateCw className={cn("size-4", verificando && "animate-spin")} aria-hidden="true" />
            Verificar todo
          </Button>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-pill-bg" role="progressbar" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={hechos} aria-label="Avance de la puesta en marcha">
          <div className="h-full rounded-full bg-brand-primary transition-all" style={{ width: `${pasos.length ? (hechos / pasos.length) * 100 : 0}%` }} />
        </div>
      </div>

      {datos.listoParaLiquidar && (
        <Aviso
          tono="ok"
          titulo="Todo listo para liquidar"
          accion={
            <Button asChild size="sm">
              <Link to="/liquidaciones">
                Ir a liquidar y emitir recibos
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          }
        >
          La empresa tiene lo necesario. En Liquidaciones armás el período, calculás y generás los recibos; después podés volver acá y verificar de nuevo.
        </Aviso>
      )}

      <ol className="flex flex-col gap-3">
        {pasos.map((p) => (
          <Paso key={p.clave} paso={p} actual={p.clave === actual} titulos={titulos} onVerificar={onVerificar} verificando={verificando} onPlantilla={onPlantilla} />
        ))}
      </ol>
    </div>
  );
}

function Paso({ paso, actual, titulos, onVerificar, verificando, onPlantilla }: { paso: PasoPuestaEnMarcha; actual: boolean; titulos: Map<string, string>; onVerificar: () => void; verificando: boolean; onPlantilla: (etiqueta: string) => void }) {
  const { tono, texto, icono } = ESTADO[paso.estado];
  const bloqueado = paso.estado === "bloqueado";
  return (
    <li className={cn("card flex flex-col gap-3 p-4", actual && "ring-2 ring-brand-primary", bloqueado && "opacity-80")}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-chip-bg text-sm font-bold text-brand-primary" aria-hidden="true">
          {paso.orden}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-base font-semibold text-text-primary">
            {paso.titulo}
            {actual && <span className="ml-2 text-xs font-semibold text-brand-primary">Te toca ahora</span>}
          </h2>
          <p className="text-sm text-text-secondary">{paso.explicacion}</p>
        </div>
        <EstadoBadge tono={tono} icono={icono}>
          {texto}
        </EstadoBadge>
      </div>

      {paso.detalle && <p className="text-sm font-medium text-text-primary">{paso.detalle}</p>}

      {paso.problemas.length > 0 && (
        <Aviso tono="aviso" titulo="Para revisar">
          <ul className="list-disc pl-5">
            {paso.problemas.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Aviso>
      )}

      {bloqueado && paso.faltaPara.length > 0 && (
        <p className="text-sm text-text-secondary">
          Primero completá: <strong className="text-text-primary">{paso.faltaPara.map((c) => titulos.get(c) ?? c).join(", ")}</strong>.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!bloqueado && paso.accion?.tipo === "cargar_plantilla" && (
          <Button size="sm" onClick={() => onPlantilla(paso.accion!.etiqueta)}>
            <PackagePlus className="size-4" aria-hidden="true" />
            {paso.accion.etiqueta}
          </Button>
        )}
        {!bloqueado && paso.accion?.tipo !== "cargar_plantilla" && (
          <Button asChild variant={paso.estado === "completo" ? "secondary" : "primary"} size="sm">
            <Link to={paso.rutaFrontend}>
              {paso.accion?.etiqueta ?? (paso.estado === "completo" ? "Ver lo cargado" : "Ir a cargarlo")}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        )}
        <Button variant="link" onClick={onVerificar} disabled={verificando}>
          <RotateCw className={cn("size-4", verificando && "animate-spin")} aria-hidden="true" />
          Verificar de nuevo
        </Button>
      </div>
    </li>
  );
}
