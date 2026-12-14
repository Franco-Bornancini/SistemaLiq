// Worker de la API de VETRIA: levanta el contenedor (backend Node/Express) y le reenvía los pedidos.
// No se probó contra Cloudflare todavía (ver docs/despliegue-cloudflare.md, "Qué falta probar").
import { Container, getContainer } from "@cloudflare/containers";

// Variables y secretos que el backend necesita adentro del contenedor.
const NOMBRES = [
  "DATABASE_URL",
  "DIRECT_URL",
  "CSRF_SECRET",
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "VETRIA_CLAVE_CIFRADO_K1",
  "VETRIA_CLAVE_CIFRADO_ACTIVA",
  "FRONTEND_URL",
  "COOKIE_SAMESITE",
  "TRUST_PROXY",
];

export class VetriaApi extends Container {
  defaultPort = 3000;
  // Se duerme sin tráfico (ahorra costo); el primer pedido después tarda unos segundos en despertarlo.
  sleepAfter = "30m";

  constructor(ctx, env) {
    super(ctx, env);
    const vars = { NODE_ENV: "production", PORT: "3000" };
    for (const n of NOMBRES) if (env[n]) vars[n] = String(env[n]);
    this.envVars = vars;
  }
}

export default {
  async fetch(request, env) {
    // Una sola instancia: las sesiones están en cookies, el backend no guarda estado propio.
    return getContainer(env.API_CONTAINER, "principal").fetch(request);
  },
};
