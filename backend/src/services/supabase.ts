import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { WebSocketLikeConstructor } from "@supabase/realtime-js";
import WebSocket from "ws";

const webSocketTransport = WebSocket as unknown as WebSocketLikeConstructor;

// Cliente con la anon/publishable key: login, refresh y validación de sesión.
// Se crea perezosamente para que los tests y scripts que no tocan Auth no
// necesiten las variables.
let auth: SupabaseClient | undefined;
export function supabaseAuth(): SupabaseClient {
  if (!auth) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("Faltan SUPABASE_URL / SUPABASE_ANON_KEY en el entorno");
    auth = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      realtime: { transport: webSocketTransport },
    });
  }
  return auth;
}

// Cliente con la service role key: solo para administrar cuentas de Auth
// (crear, invitar, cerrar sesión global). Nunca se expone al cliente. En S2 se
// usa solo para el logout global; el alta de usuarios es de la sesión siguiente.
let admin: SupabaseClient | undefined;
export function supabaseAdmin(): SupabaseClient {
  if (!admin) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el entorno");
    admin = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      realtime: { transport: webSocketTransport },
    });
  }
  return admin;
}
