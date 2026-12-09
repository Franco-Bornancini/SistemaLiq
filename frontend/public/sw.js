// Service worker mínimo, solo para que la app sea instalable.
// A PROPÓSITO sin caché y sin handler de "fetch": VETRIA maneja datos de sueldos
// y no puede servir respuestas viejas ni dejar copias en el dispositivo.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
