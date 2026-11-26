import { loginParaEmail, SENHA_INICIAL } from "../src/lib/login";

interface KVNamespaceLike {
  put(key: string, value: string): Promise<void>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
  delete(key: string): Promise<void>;
}
export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  BACKUPS?: KVNamespaceLike;
  ASSETS: { fetch(r: Request): Promise<Response> };
}
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const TABLES = ["pedidos", "pedido_eventos", "pedidos_parados_retirados", "acessos", "profiles", "administradores", "monitoramento_banco"] as const;
const DAY = 86400000;
const KV_MAX_BYTES = 25 * 1024 * 1024;
const dateKey = (d = new Date()) => d.toISOString().slice(0, 10);

function serviceHeaders(env: Env): Record<string, string> {
  const h: Record<string, string> = { apikey: env.SUPABASE_SERVICE_ROLE_KEY };
  if (!env.SUPABASE_SERVICE_ROLE_KEY.startsWith("sb_secret_")) h.Authorization = `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`;
  return h;
}
async function readTable(url: string, headers: Record<string, string>, table: string): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let start = 0; ; start += 1000) {
    const response = await fetch(`${url}/rest/v1/${table}?select=*`, {
      headers: { ...headers, Range: `${start}-${start + 999}`, "Range-Unit": "items" },
    });
    if (!response.ok) throw new Error(`Backup da tabela ${table} falhou (HTTP ${response.status}).`);
    const page = await response.json() as unknown[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}
async function writeJson(kv: KVNamespaceLike, key: string, value: unknown): Promise<number> {
  const text = JSON.stringify(value);
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > KV_MAX_BYTES) throw new Error(`O backup de ${key} passou do limite de 25 MB do Workers KV.`);
  await kv.put(key, text);
  return bytes;
}
async function cleanOldBackups(kv: KVNamespaceLike): Promise<void> {
  const cutoff = new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10);
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix: "daily/", cursor, limit: 1000 });
    for (const { name } of page.keys) {
      const match = name.match(/^daily\/(\d{4}-\d{2}-\d{2})\//);
      if (match && match[1] < cutoff) await kv.delete(name);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}
async function latestManifestKey(kv: KVNamespaceLike): Promise<string | null> {
  let cursor: string | undefined;
  let latest: string | null = null;
  do {
    const page = await kv.list({ prefix: "daily/", cursor, limit: 1000 });
    for (const { name } of page.keys) {
      if (name.endsWith("/manifest.json") && (!latest || name > latest)) latest = name;
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return latest;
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

async function createBackup(env: Env): Promise<{ key: string; files: number; uncompressed_bytes: number }> {
  if (!env.BACKUPS) throw new Error("Configure o namespace KV BACKUPS no Cloudflare antes de ativar os backups.");
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Credenciais do Supabase ausentes no Worker.");
  const url = env.SUPABASE_URL.replace(/\/$/, "");
  const headers = serviceHeaders(env);
  const day = dateKey();
  let files = 0;
  let total = 0;
  const manifest: { table: string; rows: number; key: string; bytes: number }[] = [];
  for (const table of TABLES) {
    const rows = await readTable(url, headers, table);
    const key = `daily/${day}/${table}.json`;
    const bytes = await writeJson(env.BACKUPS, key, rows);
    manifest.push({ table, rows: rows.length, key, bytes });
    files++;
    total += bytes;
  }
  // Inclui metadados de identidade; hashes de senha não são exportáveis pela API Admin do Supabase.
  const users: unknown[] = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`${url}/auth/v1/admin/users?page=${page}&per_page=200`, { headers });
    if (!response.ok) throw new Error(`Backup dos metadados de usuários falhou (HTTP ${response.status}).`);
    const body = await response.json() as { users: unknown[] };
    users.push(...body.users);
    if (body.users.length < 200) break;
  }
  const usersKey = `daily/${day}/auth_users_metadata.json`;
  const usersBytes = await writeJson(env.BACKUPS, usersKey, users);
  manifest.push({ table: "auth_users_metadata", rows: users.length, key: usersKey, bytes: usersBytes });
  files++;
  total += usersBytes;
  const manifestKey = `daily/${day}/manifest.json`;
  await env.BACKUPS.put(manifestKey, JSON.stringify({
    created_at: new Date().toISOString(),
    project: new URL(url).host,
    format: "JSON, one array per table",
    note: "Auth user metadata only; passwords/password hashes are not included.",
    files: manifest,
  }, null, 2));
  await cleanOldBackups(env.BACKUPS);
  return { key: manifestKey, files, uncompressed_bytes: total };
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
async function adminApi(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Origem não permitida." }, 403);
  if (!await isAdmin(request, env)) return json({ error: "Apenas o administrador pode acessar este recurso." }, 403);
  const url = env.SUPABASE_URL.replace(/\/$/, "");
  const headers = serviceHeaders(env);
  const path = new URL(request.url).pathname;
  if (path === "/api/admin/backup") {
    if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);
    try { await captureSnapshot(env); return json({ ok: true, backup: await createBackup(env) }); }
    catch (e) { return json({ error: e instanceof Error ? e.message : "Falha ao criar backup." }, 500); }
  }
  if (path === "/api/admin/monitor" && request.method === "GET") {
    const response = await fetch(`${url}/rest/v1/rpc/admin_monitoramento`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
    });
    if (!response.ok) return json({ error: "Execute a migração de monitoramento no Supabase." }, 503);
    const database = await response.json();
    let latestBackup: string | null = null;
    if (env.BACKUPS) {
      try { latestBackup = await latestManifestKey(env.BACKUPS); }
      catch { latestBackup = null; }
    }
    const historyResponse = await fetch(`${url}/rest/v1/monitoramento_banco?select=capturado_em,banco_bytes,pedidos,eventos,retiradas,acessos&order=capturado_em.desc&limit=30`, { headers });
    if (!historyResponse.ok) return json({ error: "Não foi possível consultar o histórico de crescimento." }, 503);
    const history = await historyResponse.json();
    return json({ database, history, latest_backup: latestBackup, backup_configured: !!env.BACKUPS });
  }
  return json({ error: "Não encontrado." }, 404);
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
export default {
 async fetch(r:Request,env:Env):Promise<Response> {
  const path=new URL(r.url).pathname;
  if(path==="/api/usuarios") { try{return await salvar(r,env);}catch{return json({error:"Não foi possível concluir agora. Tente novamente."},502);} }
  if(path==="/api/admin/monitor" || path==="/api/admin/backup") { try{return await adminApi(r,env);}catch{return json({error:"Falha ao consultar recurso administrativo."},502);} }
  return env.ASSETS.fetch(r);
 },
 async scheduled(_event: { cron: string }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
  ctx.waitUntil((async () => { await captureSnapshot(env); await createBackup(env); })().catch((e) => { console.error("Monitoramento/backup diário falhou:", e); }));
 }
};
