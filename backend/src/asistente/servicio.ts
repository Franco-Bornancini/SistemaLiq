// Orquestación de una consulta: límites -> prompt -> modelo -> (herramientas de lectura)* -> respuesta -> auditoría.
// Todo lo externo (modelo, base, datos) entra por `deps`, así los tests corren sin red ni base.
import type { Usuario } from "@prisma/client";
import { ServiceError } from "../utils/errores";
import type { ConfigAsistente } from "./config";
import { type Conocimiento, CONOCIMIENTO } from "./conocimiento";
import { armarPromptSistema } from "./contexto";
import { capacidadesDe } from "./capacidades";
import { ejecutarHerramienta, fuentesReales, herramientasDisponibles, type ContextoUsuario, type FuentesDatos } from "./herramientas";
import { ErrorLLM, type ClienteLLM, type MensajeLLM, type RespuestaLLM } from "./openrouter";
import { almacenReal, type AlmacenAsistente, type UsoDiario } from "./almacen";
import type { Enlace } from "./herramientasTipos";
import { elegirModelo, puedeEscalar } from "./enrutado";
import { ocultarDatosPersonales } from "./privacidad";
import type { EntradaMensaje } from "./validadores";

export interface DepsAsistente {
  llm: ClienteLLM;
  config: ConfigAsistente;
  almacen?: AlmacenAsistente;
  fuentes?: FuentesDatos;
  conocimiento?: Conocimiento;
  ahora?: () => Date;
}

export interface Solicitante {
  usuario: Usuario;
  idempresa: number;
  idrol: number;
  permisos: ReadonlySet<string>;
  modulos: ReadonlySet<string>;
  tipoAcceso: "superadmin" | "equipo" | "empresa";
  ip?: string | null;
}

export interface RespuestaAsistente {
  respuesta: string;
  asistidoPorIA: true;
  herramientas: { nombre: string; ok: boolean }[];
  // Accesos directos propuestos (ya validados por el servidor: ruta cerrada y pantalla que la persona puede abrir).
  enlaces: Enlace[];
  uso: { mensajesHoy: number; limiteMensajesDia: number | null; mensajesRestantes: number | null };
}

const MAX_LLAMADAS_POR_RONDA = 4;
const MAX_ENLACES = 4;

// Saludos y agradecimientos: no hace falta consultar nada. Todo lo demás se responde después de leer una herramienta
// (con modelos chicos, dejarlo librado hace que describan pantallas de memoria).
const SOLO_CORTESIA = /^[\s¡!.]*(hola|buen[oa]s?( d[ií]as| tardes| noches)?|gracias|muchas gracias|chau|ok|dale|listo|perfecto)[\s!.¡]*$/i;
export const necesitaHerramienta = (mensaje: string) => !SOLO_CORTESIA.test(mensaje);

// El asistente no escribe direcciones: los accesos directos los agrega el servidor. Si el modelo inventa un enlace
// (ej. https://…), se deja el texto y se quita la dirección.
export function quitarDirecciones(texto: string): string {
  return texto
    .replace(/\[([^\]]+)\]\((?:https?:)?\/\/[^)\s]*\)/gi, "$1")
    .replace(/\bhttps?:\/\/[^\s)>\]]+/gi, "")
    .replace(/\bwww\.[^\s)>\]]+/gi, "")
    .replace(/[ \t]+\n/g, "\n");
}

// Límites diarios por usuario y por empresa (mensajes y gasto). 0 = sin tope. Pura, para probarla sola.
export function verificarLimites(uso: UsoDiario, c: ConfigAsistente): void {
  const tope = (n: number, limite: number) => limite > 0 && n >= limite;
  if (tope(uso.mensajesUsuario, c.limiteMensajesUsuario)) throw new ServiceError("Llegaste al límite diario de consultas al asistente. Mañana se renueva.", 429);
  if (tope(uso.mensajesEmpresa, c.limiteMensajesEmpresa)) throw new ServiceError("Tu empresa llegó al límite diario de consultas al asistente. Mañana se renueva.", 429);
  if (c.limiteUsdUsuario > 0 && uso.usdUsuario >= c.limiteUsdUsuario) throw new ServiceError("Llegaste al tope diario de uso del asistente. Mañana se renueva.", 429);
  if (c.limiteUsdEmpresa > 0 && uso.usdEmpresa >= c.limiteUsdEmpresa) throw new ServiceError("Tu empresa llegó al tope diario de uso del asistente. Mañana se renueva.", 429);
}

export function estimarCostoUsd(c: ConfigAsistente, tokensEntrada: number, tokensSalida: number): number {
  return (tokensEntrada * c.precioEntradaUsdPorMTok + tokensSalida * c.precioSalidaUsdPorMTok) / 1_000_000;
}

export function historialAMensajes(h: EntradaMensaje["historial"], c: Pick<ConfigAsistente, "historialMensajes" | "historialCaracteres">): MensajeLLM[] {
  // Los más recientes primero hasta el tope de mensajes y de caracteres; después se da vuelta.
  const out: MensajeLLM[] = [];
  let total = 0;
  for (const m of [...h].reverse().slice(0, c.historialMensajes)) {
    const texto = ocultarDatosPersonales(m.texto);
    total += texto.length;
    if (total > c.historialCaracteres) break;
    out.push(m.rol === "usuario" ? { role: "user", content: texto } : { role: "assistant", content: texto });
  }
  return out.reverse();
}

export async function responder(deps: DepsAsistente, sol: Solicitante, entrada: EntradaMensaje): Promise<RespuestaAsistente> {
  const { llm, config } = deps;
  const almacen = deps.almacen ?? almacenReal;
  const fuentes = deps.fuentes ?? fuentesReales;
  const conocimiento = deps.conocimiento ?? CONOCIMIENTO;
  const ahora = (deps.ahora ?? (() => new Date()))();

  const uso = await almacen.usoDeHoy(sol.usuario.idusuario, sol.idempresa, ahora);
  verificarLimites(uso, config);

  const ctx: ContextoUsuario = {
    idusuario: sol.usuario.idusuario,
    idempresa: sol.idempresa,
    esSuperadmin: sol.usuario.esSuperadmin,
    permisos: sol.permisos,
    modulos: sol.modulos,
  };
  const { rol, modalidad, empresa } = await almacen.rolYModalidad(sol.idrol, sol.idempresa);
  const defs = herramientasDisponibles(ctx);
  const mensajeUsuario = ocultarDatosPersonales(entrada.mensaje);

  // El prompt también pasa por el filtro: el manual trae datos de ejemplo (documentos, CUIL, CBU) que no deben salir.
  const sistema = ocultarDatosPersonales(armarPromptSistema(
    {
      pantalla: entrada.pantalla,
      contextoPantalla: entrada.contexto,
      mensaje: mensajeUsuario,
      rol: sol.usuario.esSuperadmin ? "Superadmin" : (rol ?? "Sin rol"),
      tipoAcceso: sol.tipoAcceso,
      modalidad,
      modulos: [...sol.modulos].sort(),
      permisos: sol.usuario.esSuperadmin ? ["(todos)"] : [...sol.permisos].sort(),
      herramientas: defs.map((d) => d.function.name),
      empresa: empresa ?? null,
      capacidades: capacidadesDe(ctx),
    },
    conocimiento
  ));

  const mensajes: MensajeLLM[] = [{ role: "system", content: sistema }, ...historialAMensajes(entrada.historial, config), { role: "user", content: mensajeUsuario }];
  const usadas: { nombre: string; ok: boolean }[] = [];
  const enlaces: Enlace[] = [];
  let tokensEntrada = 0;
  let tokensSalida = 0;
  let costo = 0;
  // Enrutado por dificultad: barato por defecto, fuerte para fórmulas y diagnósticos (si hay ASISTENTE_MODELO_FUERTE).
  let eleccion = elegirModelo(config, entrada.mensaje, entrada.pantalla, capacidadesDe(ctx).noPuede);
  let modelo = eleccion.modelo;
  let respuesta = "";
  let ok = false;

  try {
    for (let ronda = 0; ; ronda++) {
      const ultima = ronda >= config.maxRondasHerramientas;
      const exigir = ronda === 0 && necesitaHerramienta(entrada.mensaje);
      const pedido = {
        mensajes,
        ...(!ultima && defs.length ? { herramientas: defs, ...(exigir ? { exigirHerramienta: true } : {}) } : {}),
      };
      const sumar = (x: RespuestaLLM) => {
        tokensEntrada += x.tokensEntrada;
        tokensSalida += x.tokensSalida;
        costo += x.costoUsd ?? estimarCostoUsd(config, x.tokensEntrada, x.tokensSalida);
      };
      let r = await llm.completar({ ...pedido, modelo: eleccion.modelo });
      sumar(r);
      // El barato contestó de memoria cuando tenía que consultar una herramienta: se repite UNA vez con el fuerte.
      if (exigir && defs.length && r.llamadas.length === 0 && eleccion.motivo === "base" && puedeEscalar(config, eleccion.modelo)) {
        eleccion = { modelo: config.modeloFuerte, motivo: "escalado" };
        r = await llm.completar({ ...pedido, modelo: eleccion.modelo });
        sumar(r);
      }
      modelo = r.modelo;
      if (r.llamadas.length === 0 || ultima) {
        respuesta = (r.contenido ?? "").trim();
        break;
      }
      mensajes.push({ role: "assistant", content: r.contenido, tool_calls: r.llamadas.slice(0, MAX_LLAMADAS_POR_RONDA) });
      for (const llamada of r.llamadas.slice(0, MAX_LLAMADAS_POR_RONDA)) {
        const e = await ejecutarHerramienta(ctx, llamada.function.name, llamada.function.arguments, fuentes, conocimiento);
        usadas.push({ nombre: e.nombre, ok: e.ok });
        for (const x of e.enlaces) if (!enlaces.some((y) => y.ruta === x.ruta)) enlaces.push(x);
        mensajes.push({ role: "tool", tool_call_id: llamada.id, content: e.contenido });
      }
    }
    ok = true;
  } finally {
    // Siempre se audita (también cuando falla el proveedor): cuenta para el límite diario.
    try {
      await almacen.registrarConsulta(sol.usuario, sol.idempresa, {
        pantalla: entrada.pantalla ?? null,
        modelo,
        herramientas: usadas,
        tokensEntrada,
        tokensSalida,
        costoUsd: Number(costo.toFixed(6)),
        ok,
        largoMensaje: entrada.mensaje.length,
        ip: sol.ip ?? null,
      });
    } catch {
      console.error("[asistente] no se pudo registrar la consulta en la auditoría"); // sin contenido
    }
  }

  const hoy = uso.mensajesUsuario + 1;
  const limite = config.limiteMensajesUsuario > 0 ? config.limiteMensajesUsuario : null;
  return {
    respuesta: ocultarDatosPersonales(quitarDirecciones(respuesta)).trim() || "No pude armar una respuesta. Probá reformular la pregunta.",
    asistidoPorIA: true,
    herramientas: usadas,
    enlaces: enlaces.slice(0, MAX_ENLACES),
    uso: { mensajesHoy: hoy, limiteMensajesDia: limite, mensajesRestantes: limite === null ? null : Math.max(limite - hoy, 0) },
  };
}

export { ErrorLLM };
