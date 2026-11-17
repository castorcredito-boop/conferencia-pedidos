-- ============================================================================
-- CONFERÊNCIA DE PEDIDOS — esquema completo do banco
-- Cole TODO este arquivo no editor SQL do seu projeto (SQL Editor > New query)
-- e clique em RUN uma única vez.
-- ============================================================================

-- ---------- Tipos ----------
create type public.setor as enum ('FINANCEIRO','COMERCIAL','LOGISTICA','ESTOFADOS');
create type public.status_pedido as enum ('aguardando','confirmado','devolvido');

-- ---------- Perfis (criados automaticamente no primeiro login) ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text,
  setor public.setor,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
alter table public.profiles enable row level security;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, nome)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.email))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- Pedidos ----------
create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  numero text not null,
  setor_origem public.setor not null,
  setor_destino public.setor not null,
  status public.status_pedido not null default 'aguardando',
  observacao text,
  devolutiva text,
  empresa_codigo text check (empresa_codigo is null or empresa_codigo in ('09', '10', '20', '30')),
  excluido_em timestamptz,
  criado_por uuid not null default auth.uid(),
  criado_por_email text,
  resolvido_por_email text,
  resolvido_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint setores_diferentes check (setor_origem <> setor_destino)
);
create unique index pedidos_ativos_unicos on public.pedidos (empresa_codigo, numero, setor_destino) where status <> 'confirmado' and excluido_em is null and empresa_codigo is not null;
create index pedidos_numero_idx on public.pedidos (numero);
create index pedidos_empresa_numero_idx on public.pedidos (empresa_codigo, numero);
grant select, insert, update on public.pedidos to authenticated;
alter table public.pedidos enable row level security;

-- Defesa no banco contra reenvio de um número que existe em registro antigo sem empresa.
create or replace function public.impedir_pedido_duplicado_sem_empresa()
returns trigger language plpgsql security definer set search_path = public as $
begin
  if new.empresa_codigo is null then
    raise exception 'Selecione a empresa do pedido antes de enviar';
  end if;

  if exists (
    select 1 from public.pedidos p
    where p.numero = new.numero
      and p.setor_destino = new.setor_destino
      and p.status <> 'confirmado'
      and p.excluido_em is null
      and p.empresa_codigo is null
  ) then
    raise exception 'Existe pedido antigo sem empresa para este número e destino. O administrador precisa classificá-lo antes de um novo envio.';
  end if;

  return new;
end $;
create trigger pedidos_empresa_guard before insert on public.pedidos
for each row execute function public.impedir_pedido_duplicado_sem_empresa();

-- ---------- Histórico (só o banco escreve) ----------
create table public.pedido_eventos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  numero text not null,
  empresa_codigo text check (empresa_codigo is null or empresa_codigo in ('09', '10', '20', '30')),
  acao text not null,
  detalhe text,
  setor public.setor,
  usuario_email text,
  created_at timestamptz not null default now()
);
create index pedido_eventos_numero_idx on public.pedido_eventos (numero);
create index pedido_eventos_empresa_numero_idx on public.pedido_eventos (empresa_codigo, numero);
grant select on public.pedido_eventos to authenticated;
alter table public.pedido_eventos enable row level security;

-- ---------- Lista de acessos e administradores ----------
create table public.administradores (email text primary key, created_at timestamptz not null default now());
create table public.acessos (email text primary key, setor public.setor not null, created_at timestamptz not null default now());
grant select on public.administradores to authenticated;
grant select, insert, update, delete on public.acessos to authenticated;
alter table public.administradores enable row level security;
alter table public.acessos enable row level security;

-- ---------- Quem sou eu (vem do login do Google, nunca do usuário) ----------
-- Estas funções vêm ANTES das políticas, porque as políticas usam elas.
create or replace function public.meu_email() returns text language sql stable as $$
  select lower(auth.jwt()->>'email')
$$;

create or replace function public.sou_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.administradores where email = public.meu_email())
$$;

create or replace function public.meu_setor() returns public.setor language sql stable security definer set search_path = public as $$
  select setor from public.acessos where email = public.meu_email()
$$;

create or replace function public.normalizar_email() returns trigger language plpgsql as $$
begin new.email := lower(trim(new.email)); return new; end $$;
create trigger acessos_normalizar before insert or update on public.acessos for each row execute function public.normalizar_email();

-- ---------- Políticas: quem pode ver e mexer em quê ----------
create policy "ler perfis" on public.profiles for select to authenticated using (true);
create policy "editar proprio perfil" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "criar proprio perfil" on public.profiles for insert to authenticated with check (auth.uid() = id);

create policy "ver admins" on public.administradores for select to authenticated
  using (email = public.meu_email() or public.sou_admin());
create policy "ver acessos" on public.acessos for select to authenticated
  using (email = public.meu_email() or public.sou_admin());
create policy "admin cria acessos" on public.acessos for insert to authenticated
  with check (public.sou_admin());
create policy "admin edita acessos" on public.acessos for update to authenticated
  using (public.sou_admin()) with check (public.sou_admin());
create policy "admin remove acessos" on public.acessos for delete to authenticated
  using (public.sou_admin());

create policy "ler pedidos" on public.pedidos for select to authenticated
  using (public.meu_setor() is not null or public.sou_admin());
create policy "enviar do meu setor" on public.pedidos for insert to authenticated
  with check (
    setor_origem = public.meu_setor()
    and criado_por = auth.uid()
    and status = 'aguardando'
    and excluido_em is null
    and empresa_codigo is not null
  );
-- A leitura geral é intencional: usuários de qualquer setor podem consultar os pedidos.
-- A alteração é restrita ao fluxo do pedido:
--   * destino: resolve pedidos aguardando, confirmando ou devolvendo;
--   * origem: corrige/reenvia ou exclui logicamente pedidos devolvidos.
create policy "destino resolve pedidos recebidos" on public.pedidos for update to authenticated
  using (
    public.meu_setor() = setor_destino
    and status = 'aguardando'
    and excluido_em is null
  )
  with check (
    public.meu_setor() = setor_destino
    and status in ('confirmado', 'devolvido')
    and excluido_em is null
  );

create policy "origem trata pedidos devolvidos" on public.pedidos for update to authenticated
  using (
    public.meu_setor() = setor_origem
    and status = 'devolvido'
    and excluido_em is null
  )
  with check (
    public.meu_setor() = setor_origem
    and (
      (status = 'aguardando' and excluido_em is null)
      or (status = 'devolvido' and excluido_em is not null)
    )
  );
create policy "ler eventos" on public.pedido_eventos for select to authenticated
  using (public.meu_setor() is not null or public.sou_admin());

-- ---------- Trava: número, setores e autor não mudam ----------
create or replace function public.antes_update_pedido() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.numero := old.numero; new.setor_origem := old.setor_origem;
  new.setor_destino := old.setor_destino; new.criado_por := old.criado_por; new.empresa_codigo := old.empresa_codigo;
  return new;
end $$;
create trigger pedidos_before_update before update on public.pedidos for each row execute function public.antes_update_pedido();

-- ---------- Histórico automático ----------
create or replace function public.registrar_evento() returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_setor public.setor; v_acao text; v_det text;
begin
  v_email := public.meu_email(); v_setor := public.meu_setor();
  if tg_op = 'INSERT' then
    v_acao := 'Enviado para ' || new.setor_destino; v_det := new.observacao;
  elsif new.status is distinct from old.status or new.observacao is distinct from old.observacao then
    if new.status = 'confirmado' then v_acao := 'Recebimento físico confirmado'; v_det := null;
    elsif new.status = 'devolvido' then v_acao := 'Devolvido ao ' || new.setor_origem; v_det := new.devolutiva;
    else v_acao := 'Reenviado para ' || new.setor_destino; v_det := new.observacao; end if;
  else
    return new;
  end if;
  insert into public.pedido_eventos (pedido_id, numero, empresa_codigo, acao, detalhe, setor, usuario_email)
  values (new.id, new.numero, new.empresa_codigo, v_acao, v_det, v_setor, v_email);
  return new;
end $$;
create trigger pedidos_evento after insert or update on public.pedidos for each row execute function public.registrar_evento();

-- ---------- Atualização ao vivo entre os setores ----------
alter publication supabase_realtime add table public.pedidos;

-- ---------- Cadastros iniciais ----------
insert into public.administradores (email) values ('castorcredito@gmail.com');
insert into public.acessos (email, setor) values
 ('castorcredito@gmail.com','FINANCEIRO'),
 ('cadastro@castor.ind.br','FINANCEIRO'),('cadastro1@castor.ind.br','FINANCEIRO'),('cadastro2@castor.ind.br','FINANCEIRO'),
 ('expedicao1@castor.ind.br','COMERCIAL'),('vendas2@castor.ind.br','COMERCIAL'),('vendas3@castor.ind.br','COMERCIAL'),
 ('logistica5@castor.ind.br','LOGISTICA'),('expedicao3@castor.ind.br','LOGISTICA'),('expedicao8@castor.ind.br','LOGISTICA');
