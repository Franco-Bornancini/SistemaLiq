// Worker del frontend: sirve la SPA (assets estáticos, fallback a index.html) y reenvía /api/* al
// Worker de la API. Así el navegador ve UN solo origen: las cookies son de primera parte (SameSite=Lax),
// no hace falta CORS y un solo Cloudflare Access cubre todo.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const destino = new URL(request.url);
      destino.pathname = url.pathname.slice(4) || "/";
      const headers = new Headers(request.headers);
      // IP real del cliente para el rate limit y la auditoría (el backend confía en 1 salto: TRUST_PROXY=1).
      headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") ?? "");
      return env.API.fetch(new Request(destino, new Request(request, { headers })));
    }
    return env.ASSETS.fetch(request);
  },
};
