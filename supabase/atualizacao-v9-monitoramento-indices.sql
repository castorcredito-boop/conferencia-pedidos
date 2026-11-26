-- Monitoramento administrativo e índices para o volume previsto.
-- A função é acessível somente pela credencial service_role usada no Worker.
BEGIN;

CREATE INDEX IF NOT EXISTS pedido_eventos_pedido_id_idx
  ON public.pedido_eventos (pedido_id);
CREATE INDEX IF NOT EXISTS pedido_eventos_numero_empresa_data_idx
  ON public.pedido_eventos (numero, empresa_codigo, created_at DESC);
CREATE INDEX IF NOT EXISTS pedido_eventos_data_idx
  ON public.pedido_eventos (created_at DESC);
CREATE INDEX IF NOT EXISTS pedidos_status_destino_data_idx
  ON public.pedidos (setor_destino, status, created_at DESC)
  WHERE excluido_em IS NULL;
CREATE INDEX IF NOT EXISTS pedidos_origem_status_data_idx
  ON public.pedidos (setor_origem, status, created_at DESC)
  WHERE excluido_em IS NULL;

CREATE OR REPLACE FUNCTION public.admin_monitoramento()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_db_bytes bigint;
  v_pedidos bigint;
  v_eventos bigint;
  v_retiradas bigint;
  v_acessos bigint;
  v_tabelas jsonb;
BEGIN
  SELECT pg_database_size(current_database()) INTO v_db_bytes;
  SELECT count(*) INTO v_pedidos FROM public.pedidos;
  SELECT count(*) INTO v_eventos FROM public.pedido_eventos;
  SELECT count(*) INTO v_retiradas FROM public.pedidos_parados_retirados;
  SELECT count(*) INTO v_acessos FROM public.acessos;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'tabela', t.tablename,
    'bytes', pg_total_relation_size(format('%I.%I', t.schemaname, t.tablename)::regclass)
  ) ORDER BY pg_total_relation_size(format('%I.%I', t.schemaname, t.tablename)::regclass) DESC), '[]'::jsonb)
  INTO v_tabelas
  FROM pg_tables t
  WHERE t.schemaname = 'public'
    AND t.tablename IN ('pedidos','pedido_eventos','pedidos_parados_retirados','acessos','profiles','administradores');

  RETURN jsonb_build_object(
    'capturado_em', now(),
    'banco_bytes', v_db_bytes,
    'pedidos', v_pedidos,
    'eventos', v_eventos,
    'retiradas', v_retiradas,
    'acessos', v_acessos,
    'tabelas', v_tabelas
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_monitoramento() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_monitoramento() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
