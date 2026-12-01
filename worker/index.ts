import { loginParaEmail, SENHA_INICIAL } from "../src/lib/login";
import { sincronizarDashboard } from "./dashboard";

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Dashboard da Análise de Crédito (outro projeto Supabase). Opcionais: sem eles só o monitoramento roda. */
  ANALISE_SUPABASE_URL?: string;
  ANALISE_SERVICE_ROLE_KEY?: string;
  ASSETS: { fetch(r: Request): Promise<Response> };
}
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function serviceHeaders(env: Env): Record<string, string> {
  const h: Record<string, string> = { apikey: env.SUPABASE_SERVICE_ROLE_KEY };
  if (!env.SUPABASE_SERVICE_ROLE_KEY.startsWith("sb_secret_")) h.Authorization = `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`;
  return h;
}
async function captureSnapshot(env: Env): Promise<void> {
  const url = env.SUPABASE_URL.replace(/\/$/, "");
  const headers = serviceHeaders(env);
  const metricResponse = await fetch(`${url}/rest/v1/rpc/admin_monitoramento`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
  });
  if (!metricResponse.ok) throw new Error("Não foi possível capturar as métricas do banco.");
  const metric = await metricResponse.json() as {
    capturado_em: string; banco_bytes: number; pedidos: number; eventos: number; retiradas: number; acessos: number;
  };
  const saved = await fetch(`${url}/rest/v1/monitoramento_banco`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      capturado_em: metric.capturado_em,
      banco_bytes: metric.banco_bytes,
      pedidos: metric.pedidos,
      eventos: metric.eventos,
      retiradas: metric.retiradas,
      acessos: metric.acessos,
    }),
  });
  if (!saved.ok) throw new Error("Não foi possível guardar o histórico de crescimento do banco.");
}
async function isAdmin(request: Request, env: Env): Promise<boolean> {
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return false;
  const url = env.SUPABASE_URL.replace(/\/$/, "");
  const headers = { apikey: env.SUPABASE_ANON_KEY, Authorization: token };
  const user = await fetch(`${url}/auth/v1/user`, { headers });
  if (!user.ok) return false;
  const role = await fetch(`${url}/rest/v1/rpc/sou_admin`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
  });
  return role.ok && await role.json() === true;
}
async function adminMonitor(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Origem não permitida." }, 403);
  if (!await isAdmin(request, env)) return json({ error: "Apenas o administrador pode acessar este recurso." }, 403);
  if (request.method !== "GET") return json({ error: "Método não permitido." }, 405);
  const url = env.SUPABASE_URL.replace(/\/$/, "");
  const headers = serviceHeaders(env);
  const response = await fetch(`${url}/rest/v1/rpc/admin_monitoramento`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
  });
  if (!response.ok) return json({ error: "Execute a migração de monitoramento no Supabase." }, 503);
  const database = await response.json();
  const historyResponse = await fetch(`${url}/rest/v1/monitoramento_banco?select=capturado_em,banco_bytes,pedidos,eventos,retiradas,acessos&order=capturado_em.desc&limit=30`, { headers });
  if (!historyResponse.ok) return json({ error: "Não foi possível consultar o histórico de crescimento." }, 503);
  const history = await historyResponse.json();
  return json({ database, history });
}

export async function salvar(r: Request, env: Env): Promise<Response> {
 if (r.method !== "POST") return json({ error: "Método não permitido." },405);
 const origin=r.headers.get("Origin");
 if (origin && origin !== new URL(r.url).origin) return json({ error: "Origem não permitida." },403);
 if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: "Configure as três variáveis de execução no Cloudflare." },503);
 const token=r.headers.get("Authorization");
 if (!token?.startsWith("Bearer ")) return json({ error: "Entre novamente." },401);
 const url=env.SUPABASE_URL.replace(/\/$/,"");
 const userHeaders={apikey:env.SUPABASE_ANON_KEY, Authorization:token};
 if (!(await fetch(`${url}/auth/v1/user`,{headers:userHeaders})).ok) return json({error:"Sua sessão expirou."},401);
 const role=await fetch(`${url}/rest/v1/rpc/sou_admin`,{method:"POST",headers:{...userHeaders,"Content-Type":"application/json"},body:"{}"});
 if (!role.ok || await role.json() !== true) return json({error:"Apenas o administrador pode fazer isso."},403);
 let input:unknown;try {input=await r.json();} catch {return json({error:"Dados inválidos."},400);}
 if (!input || typeof input !== 'object' || !('login' in input) || !('setor' in input)) return json({error:"Dados inválidos."},400);
 const d=input as {login:unknown;setor:unknown};
 const email=typeof d.login==='string' && d.login.length<=254 ? loginParaEmail(d.login):null;
 if (!email || (d.setor!==null && !['FINANCEIRO','COMERCIAL','LOGISTICA','ESTOFADOS'].includes(String(d.setor)))) return json({error:"Login ou setor inválido."},400);
 const headers:Record<string,string>={apikey:env.SUPABASE_SERVICE_ROLE_KEY,"Content-Type":"application/json"};
 if (!env.SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_')) headers.Authorization=`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`;
 let id:string|null=null;
 for(let page=1;;page++) {
  const list=await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=200`,{headers});
  if(!list.ok)return json({error:"Confira a chave privada no Cloudflare."},502);
  const result=await list.json() as {users:{id:string;email?:string}[]};
  id=result.users.find(u=>u.email?.toLowerCase()===email)?.id??null;
  if(id || result.users.length<200)break;
  if(page>=500)return json({error:"Não foi possível localizar o usuário."},503);
 }
 if(d.setor===null) {
  const access=await fetch(`${url}/rest/v1/acessos?email=eq.${encodeURIComponent(email)}&select=email`,{headers});
  if(!id || !access.ok || (await access.json() as unknown[]).length===0)return json({error:"Crie o usuário com setor primeiro."},400);
 }
 const criado=!id;
 const save=await fetch(id?`${url}/auth/v1/admin/users/${id}`:`${url}/auth/v1/admin/users`,{method:id?'PUT':'POST',headers,body:JSON.stringify(id?{password:SENHA_INICIAL}:{email,password:SENHA_INICIAL,email_confirm:true})});
 if(!save.ok)return json({error:"Não foi possível criar/resetar a senha. Confira a política de senha configurada no Supabase."},502);
 const access=await fetch(d.setor===null?`${url}/rest/v1/acessos?email=eq.${encodeURIComponent(email)}`:`${url}/rest/v1/acessos?on_conflict=email`,{method:d.setor===null?'PATCH':'POST',headers:{...headers,Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(d.setor===null?{trocar_senha:true}:{email,setor:d.setor,trocar_senha:true})});
 if(!access.ok)return json({error:"Senha criada/resetada, mas faltou salvar o setor. Execute a atualização SQL e repita."},502);
 return json({ok:true,criado});
}
async function adminSincronizarDashboard(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Origem não permitida." }, 403);
  if (!await isAdmin(request, env)) return json({ error: "Apenas o administrador pode acessar este recurso." }, 403);
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
  return json({ ok: true, ...await sincronizarDashboard(env) });
}
export default {
 async fetch(r:Request,env:Env):Promise<Response> {
  const path=new URL(r.url).pathname;
  if(path==="/api/usuarios") { try{return await salvar(r,env);}catch{return json({error:"Não foi possível concluir agora. Tente novamente."},502);} }
  if(path==="/api/admin/monitor") { try{return await adminMonitor(r,env);}catch{return json({error:"Falha ao consultar recurso administrativo."},502);} }
  if(path==="/api/admin/sincronizar-dashboard") { try{return await adminSincronizarDashboard(r,env);}catch(e){console.error(e);return json({error:e instanceof Error ? e.message : "Falha ao sincronizar o Dashboard."},502);} }
  return env.ASSETS.fetch(r);
 },
 async scheduled(event: { cron: string }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
  if (event.cron === "*/15 * * * *") {
    ctx.waitUntil(sincronizarDashboard(env).catch((e) => { console.error("Sincronização do Dashboard falhou:", e); }));
    return;
  }
  ctx.waitUntil(captureSnapshot(env).catch((e) => { console.error("Monitoramento diário falhou:", e); }));
 }
};
