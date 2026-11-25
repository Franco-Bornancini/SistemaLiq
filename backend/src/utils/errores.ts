// Errores de servicio con código HTTP (patrón XServiceError + statusCode de
// FixFlota, unificado en una sola clase). Los controllers los traducen a
// respuestas; cualquier otro error cae en el manejador global como 500.
export class ServiceError extends Error {
  constructor(
    message: string,
    public statusCode = 400
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

// 404 y no 403 cuando un recurso es de otra empresa: no se revela que existe.
export const noEncontrado = (que = "Recurso") => new ServiceError(`${que} no encontrado`, 404);
