import path from "node:path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  // El backend solo acepta este origen (FRONTEND_URL): si el puerto está ocupado, falla en vez de cambiarlo.
  server: { port: 5173, strictPort: true },
})
