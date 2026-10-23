import { supabase } from "@/integrations/supabase/client";
import type { Setor } from "./pedidos";
export async function salvarUsuario(data: { login: string; setor: Setor | null }): Promise<{ ok: true; criado: boolean }> {
 const { data: sessao } = await supabase.auth.getSession();
 if (!sessao.session) throw new Error("Entre novamente para administrar os acessos.");
 const r = await fetch("/api/usuarios", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessao.session.access_token}` }, body: JSON.stringify(data) });
 const resultado = await r.json().catch(() => ({})) as { criado?: boolean; error?: string };
 if (!r.ok) throw new Error(resultado.error ?? "Não foi possível salvar o usuário. Confira o Cloudflare.");
 return { ok: true, criado: !!resultado.criado };
}
