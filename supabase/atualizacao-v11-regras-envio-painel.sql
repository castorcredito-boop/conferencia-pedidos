-- =====================================================================
-- Atualização v11 — regras de envio e contagem do painel
--
-- 1) Um pedido (empresa + número) não pode ser enviado por quem não está com ele:
--    - se o registro mais recente estiver aguardando, ninguém envia até o destino confirmar;
--    - se estiver confirmado, só o setor que está com o pedido pode enviá-lo.
--    Pedidos antigos NÃO são alterados.
-- 2) O setor que enviou pode excluir o envio enquanto o destino não confirmou (função
--    cancelar_envio_pedido). Depois da confirmação, a exclusão é recusada.
-- 3) Contagem do painel (resumo_movimentos_dashboard):
--    a) devolução de outro setor ao Financeiro            -> Entradas
--    b) Chegou (registrado pelo Financeiro)               -> Entradas
--    c) Chegou (registrado por outro setor, destino FIN)  -> Liberados
--    d) retirada da lista de pedidos parados              -> Cancelados
--
-- Pode rodar mais de uma vez (create or replace / drop if exists).
-- =====================================================================

-- ---------- 1) Posse do pedido ----------

create or replace function public.conflito_posse_pedido(
  p_numero text, p_empresa text, p_origem public.setor, p_ignorar uuid
) returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r record;
begin
  select p.id, p.status, p.setor_destino
  into r
  from public.pedidos p
  where p.numero = p_numero
    and p.empresa_codigo is not distinct from p_empresa
    and p.excluido_em is null
    and p.status in ('aguardando', 'confirmado')
    and (p_ignorar is null or p.id <> p_ignorar)
  order by coalesce(p.resolvido_em, p.created_at) desc, p.created_at desc
  limit 1;

  if not found then
    return null;
  end if;

  if r.status = 'aguardando' then
    return 'Pedido ' || p_numero || ' ainda aguarda a confirmação do setor ' || r.setor_destino
      || '. Só é possível enviá-lo depois dessa confirmação.';
  end if;

  if r.setor_destino <> p_origem then
    return 'Pedido ' || p_numero || ' está em posse do setor ' || r.setor_destino
      || ' e não pode ser enviado pelo setor ' || p_origem || '.';
  end if;

  return null;
end;
$$;

create or replace function public.impedir_envio_em_posse()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  msg text;
begin
  if new.excluido_em is not null then
    return new;
  end if;
  msg := public.conflito_posse_pedido(new.numero, new.empresa_codigo, new.setor_origem, new.id);
  if msg is not null then
    raise exception '%', msg;
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_posse_guard_insert on public.pedidos;
create trigger pedidos_posse_guard_insert
before insert on public.pedidos
for each row execute function public.impedir_envio_em_posse();

drop trigger if exists pedidos_posse_guard_reenvio on public.pedidos;
create trigger pedidos_posse_guard_reenvio
before update on public.pedidos
for each row
when (old.status is distinct from new.status and new.status = 'aguardando')
execute function public.impedir_envio_em_posse();

-- ---------- 2) Excluir envio ainda não confirmado ----------

-- antes_update_pedido: mantém todas as regras; só libera a exclusão de envio aguardando
-- quando feita pela função cancelar_envio_pedido (marcada na sessão).
create or replace function public.antes_update_pedido()
returns trigger
language plpgsql
set search_path to 'public'
as $$
BEGIN
  new.updated_at := now();

  IF old.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Pedido excluído não pode ser alterado';
  END IF;

  IF new.numero IS DISTINCT FROM old.numero AND old.status <> 'devolvido' THEN
    RAISE EXCEPTION 'Só é possível alterar o número de pedidos devolvidos';
  END IF;

  IF new.excluido_em IS NOT NULL AND old.status <> 'devolvido'
     AND NOT (old.status = 'aguardando' AND current_setting('app.cancelar_envio', true) = 'on') THEN
    RAISE EXCEPTION 'Só é possível excluir pedidos devolvidos';
  END IF;

  new.setor_origem := old.setor_origem;
  new.setor_destino := old.setor_destino;
  new.criado_por := old.criado_por;
  new.divergencia := old.divergencia;

  -- A empresa é imutável para usuários comuns.
  -- Somente a rotina administrativa classifica pedidos legados sem empresa.
  IF NOT (
    old.empresa_codigo IS NULL
    AND new.empresa_codigo IS NOT NULL
    AND current_setting('app.classificar_empresa_pedido', true) = 'on'
  ) THEN
    new.empresa_codigo := old.empresa_codigo;
  END IF;

  RETURN new;
END;
$$;

create or replace function public.cancelar_envio_pedido(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
begin
  select * into p from public.pedidos where id = p_id for update;

  if not found or p.excluido_em is not null then
    raise exception 'Este envio não está mais disponível.';
  end if;

  if p.setor_origem is distinct from public.meu_setor() then
    raise exception 'Só o setor que enviou o pedido pode excluir este envio.';
  end if;

  if p.status = 'confirmado' then
    raise exception 'Não foi possível excluir o pedido %: o setor % já confirmou o recebimento.', p.numero, p.setor_destino;
  end if;

  if p.status <> 'aguardando' then
    raise exception 'Não foi possível excluir o pedido %: ele foi devolvido. Trate-o na aba Devolvidos.', p.numero;
  end if;

  perform set_config('app.cancelar_envio', 'on', true);
  update public.pedidos set excluido_em = now() where id = p_id;
  perform set_config('app.cancelar_envio', 'off', true);
end;
$$;

revoke execute on function public.cancelar_envio_pedido(uuid) from public, anon;
grant execute on function public.cancelar_envio_pedido(uuid) to authenticated;

-- ---------- 3) Contagem do painel ----------

create or replace function public.resumo_movimentos_dashboard(p_desde date)
returns table (dia date, empresa_codigo text, tipo text, quantidade bigint)
language sql
stable
security definer
set search_path = public
as $$
  with eventos as (
    select
      (e.created_at at time zone 'America/Sao_Paulo')::date as dia,
      e.empresa_codigo,
      e.pedido_id,
      case
        when e.setor = 'FINANCEIRO'
          and (e.acao = 'Recebimento físico confirmado' or e.acao like 'Envio confirmado%') then 'Entradas'
        when e.setor = 'FINANCEIRO'
          and e.acao like 'Físico recebido pelo FINANCEIRO%' then 'Entradas'
        when e.setor = 'FINANCEIRO'
          and (e.acao like 'Enviado para %' or e.acao like 'Reenviado para %') then 'Liberados'
        when e.setor <> 'FINANCEIRO'
          and e.acao like 'Devolvido ao FINANCEIRO%' then 'Entradas'
        when e.setor <> 'FINANCEIRO'
          and e.acao like 'Físico recebido pelo %'
          and p.setor_destino = 'FINANCEIRO' then 'Liberados'
      end as tipo
    from public.pedido_eventos e
    left join public.pedidos p on p.id = e.pedido_id
    where e.empresa_codigo is not null
  ),
  retiradas as (
    select
      (r.retirado_em at time zone 'America/Sao_Paulo')::date as dia,
      r.empresa_codigo,
      r.pedido_id,
      'Cancelados'::text as tipo
    from public.pedidos_parados_retirados r
    where r.empresa_codigo is not null
  ),
  todos as (
    select dia, empresa_codigo, pedido_id, tipo from eventos where tipo is not null
    union all
    select dia, empresa_codigo, pedido_id, tipo from retiradas
  )
  select t.dia, t.empresa_codigo, t.tipo, count(distinct t.pedido_id)::bigint
  from todos t
  where t.dia >= p_desde
  group by t.dia, t.empresa_codigo, t.tipo
  order by t.dia, t.empresa_codigo, t.tipo;
$$;

revoke execute on function public.resumo_movimentos_dashboard(date) from public, anon, authenticated;
grant execute on function public.resumo_movimentos_dashboard(date) to service_role;
