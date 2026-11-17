import { afterEach, expect, it, vi } from 'vitest';
import { salvar, type Env } from './index';
import { SENHA_INICIAL } from '../src/lib/login';
const env:Env={SUPABASE_URL:'https://db.test',SUPABASE_ANON_KEY:'public-test',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_test',ASSETS:{fetch:async()=>new Response()}};
const req=()=>new Request('https://app.test/api/usuarios',{method:'POST',headers:{Authorization:'Bearer test',Origin:'https://app.test'},body:JSON.stringify({login:'joao',setor:'FINANCEIRO'})});
afterEach(()=>vi.unstubAllGlobals());
it('bloqueia não administrador antes de usar segredo',async()=>{const f=vi.fn().mockResolvedValueOnce(Response.json({id:'u'})).mockResolvedValueOnce(Response.json(false));vi.stubGlobal('fetch',f);expect((await salvar(req(),env)).status).toBe(403);expect(f).toHaveBeenCalledTimes(2);expect(f.mock.calls.every(([,o])=>o.headers.apikey==='public-test')).toBe(true);});
it('cria senha inicial conforme SENHA_INICIAL com setor definido pelo admin',async()=>{const f=vi.fn().mockResolvedValueOnce(Response.json({id:'u'})).mockResolvedValueOnce(Response.json(true)).mockResolvedValueOnce(Response.json({users:[]})).mockResolvedValueOnce(Response.json({id:'novo'})).mockResolvedValueOnce(new Response(null,{status:201}));vi.stubGlobal('fetch',f);expect((await salvar(req(),env)).status).toBe(200);expect(JSON.parse(f.mock.calls[3][1].body)).toEqual({email:'joao@castor.local',password:SENHA_INICIAL,email_confirm:true});expect(JSON.parse(f.mock.calls[4][1].body)).toEqual({email:'joao@castor.local',setor:'FINANCEIRO',trocar_senha:true});});
