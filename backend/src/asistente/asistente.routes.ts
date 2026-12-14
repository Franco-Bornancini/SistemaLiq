// POST /asistente/mensajes y GET /asistente/estado. Se monta bajo la empresa activa (X-Empresa-Id).
// Contrato completo en docs/asistente.md.
import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { requireModulo, requirePermiso } from "../middleware/permisos.middleware";
import { modulosEfectivosDeEmpresa } from "../services/modulos.service";
import { asistenteEncendido, hayClave, leerConfig, type ConfigAsistente } from "./config";
import { almacenReal, type AlmacenAsistente } from "./almacen";
import { crearClienteOpenRouter, ErrorLLM, type ClienteLLM } from "./openrouter";
import { responder, type DepsAsistente, type Solicitante } from "./servicio";
import { mensajeSchema } from "./validadores";
import type { FuentesDatos } from "./herramientas";

export interface DepsRuta {
  // Fábricas para poder cambiarlas en los tests; por defecto leen el entorno en cada pedido.
  config?: () => ConfigAsistente;
  llm?: (config: ConfigAsistente) => ClienteLLM;
  almacen?: AlmacenAsistente;
  fuentes?: FuentesDatos;
  // Módulos efectivos de la empresa activa (por defecto, los de la base).
  modulos?: (idempresa: number, permitidos?: Set<string>) => Promise<ReadonlySet<string>>;
}

export function crearAsistenteRouter(d: DepsRuta = {}): Router {
  const router = Router();
  const config = d.config ?? leerConfig;
  const modulos = d.modulos ?? modulosEfectivosDeEmpresa;
  const guardas = [requireModulo("ASISTENTE"), requirePermiso("asistente.usar")];

  // Tope por usuario y minuto, además de los límites diarios. El tope se lee del entorno al montar la ruta.
  const limitar = rateLimit({
    windowMs: 60 * 1000,
    limit: () => config().pedidosPorMinuto,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.usuario ? `u${req.usuario.idusuario}` : ipKeyGenerator(req.ip ?? "")),
    message: { error: "Demasiadas consultas seguidas. Probá de nuevo en un minuto." },
  });

  // Nada de lo que se habla con el asistente se cachea.
  router.use("/asistente", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Antes de abrir el chat: ¿está disponible y cuánto queda hoy? No gasta nada.
  router.get("/asistente/estado", ...guardas, async (req, res) => {
    const c = config();
    const disponible = asistenteEncendido() && (d.llm !== undefined || hayClave());
    const uso = await (d.almacen ?? almacenReal).usoDeHoy(req.usuario!.idusuario, req.empresaActiva!.idempresa, new Date());
    const limite = c.limiteMensajesUsuario > 0 ? c.limiteMensajesUsuario : null;
    res.json({
      disponible,
      motivo: disponible ? null : "El asistente está apagado o sin configurar.",
      mensajesHoy: uso.mensajesUsuario,
      limiteMensajesDia: limite,
      mensajesRestantes: limite === null ? null : Math.max(limite - uso.mensajesUsuario, 0),
    });
  });

  router.post("/asistente/mensajes", ...guardas, limitar, async (req, res) => {
    const entrada = mensajeSchema.parse(req.body); // ZodError -> 400 (manejador global)
    const c = config();
    if (!asistenteEncendido()) return res.status(503).json({ error: "El asistente está apagado." });
    if (!d.llm && !hayClave()) return res.status(503).json({ error: "El asistente no está configurado." });

    const idempresa = req.empresaActiva!.idempresa;
    const usuario = req.usuario!;
    const permisos = usuario.esSuperadmin ? new Set<string>() : await (req.permisosAdelantados?.permisos ?? Promise.resolve(new Set<string>()));
    const sol: Solicitante = {
      usuario,
      idempresa,
      idrol: req.empresaActiva!.idrol,
      permisos,
      modulos: await modulos(idempresa, req.empresaActiva!.modulosPermitidos),
      tipoAcceso: usuario.esSuperadmin ? "superadmin" : req.empresaActiva!.modulosPermitidos ? "equipo" : "empresa",
      ip: req.ip,
    };
    const deps: DepsAsistente = { llm: d.llm ? d.llm(c) : crearClienteOpenRouter({ config: c }), config: c, almacen: d.almacen, fuentes: d.fuentes };
    try {
      res.json(await responder(deps, sol, entrada));
    } catch (e) {
      if (e instanceof ErrorLLM) return res.status(e.statusCode).json({ error: e.message });
      throw e;
    }
  });

  return router;
}

export default crearAsistenteRouter();
