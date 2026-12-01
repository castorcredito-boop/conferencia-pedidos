-- =====================================================================
-- Atualização v10 — envio automático de movimentos para o Dashboard
-- da Análise de Crédito.
--
-- Cria SOMENTE uma função de leitura, usada pelo Worker (service role).
-- Não altera tabelas, políticas, gatilhos ou pedidos existentes.
-- Pode rodar mais de uma vez sem duplicar nada (create or replace).
--
-- Regra (mesma base da "Consulta diária" da tela):
--   Entradas  = recebimentos confirmados pelo FINANCEIRO
--               ("Recebimento físico confirmado" e "Envio confirmado — ...")
--   Liberados = pedidos enviados pelo FINANCEIRO para outros setores
--               ("Enviado para ..." e "Reenviado para ...")
-- Cancelados não entra aqui: continua lançamento manual no Dashboard.
-- Os dias são contados no fuso de São Paulo, por empresa (09, 10, 20, 30).
-- Conta pedidos distintos por dia, empresa e tipo.
-- =====================================================================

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
        when e.acao = 'Recebimento físico confirmado'
          or e.acao like 'Envio confirmado%' then 'Entradas'
        when e.acao like 'Enviado para %'
          or e.acao like 'Reenviado para %' then 'Liberados'
      end as tipo
    from public.pedido_eventos e
    where e.setor = 'FINANCEIRO'
      and e.empresa_codigo is not null
  )
  select ev.dia, ev.empresa_codigo, ev.tipo, count(distinct ev.pedido_id)::bigint
  from eventos ev
  where ev.tipo is not null
    and ev.dia >= p_desde
  group by ev.dia, ev.empresa_codigo, ev.tipo
  order by ev.dia, ev.empresa_codigo, ev.tipo;
$$;

-- Só o Worker (chave service role) pode chamar esta função.
revoke execute on function public.resumo_movimentos_dashboard(date) from public, anon, authenticated;
grant execute on function public.resumo_movimentos_dashboard(date) to service_role;
