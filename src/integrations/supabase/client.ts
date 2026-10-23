import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
if (!url || !key || !url.startsWith("https://")) throw new Error("Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis de BUILD do Cloudflare e publique novamente.");
export const supabase = createClient<Database>(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
