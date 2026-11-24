-- Registra a retirada de Pedidos parados no histórico sem conceder INSERT direto
-- aos usuários autenticados em pedido_eventos.
-- O trigger executa na mesma transação da retirada.

BEGIN;

CREATE OR REPLACE FUNCTION public.registrar_retirada_pedido_parado_no_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.pedido_eventos (
    pedido_id,
    numero,
    empresa_codigo,
    acao,
    detalhe,
    setor,
    usuario_email
  )
  VALUES (
    NEW.pedido_id,
    NEW.numero,
    NEW.empresa_codigo,
    'Pedido retirado da lista de Pedidos parados',
    'Motivo: ' || NEW.motivo,
    'FINANCEIRO',
    NEW.retirado_por_email
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pedidos_parados_retirados_historico
  ON public.pedidos_parados_retirados;

CREATE TRIGGER pedidos_parados_retirados_historico
AFTER INSERT ON public.pedidos_parados_retirados
FOR EACH ROW
EXECUTE FUNCTION public.registrar_retirada_pedido_parado_no_historico();

-- Recupera no histórico retiradas anteriores que não conseguiram gerar evento.
INSERT INTO public.pedido_eventos (
  pedido_id, numero, empresa_codigo, acao, detalhe, setor, usuario_email
)
SELECT
  r.pedido_id,
  r.numero,
  r.empresa_codigo,
  'Pedido retirado da lista de Pedidos parados',
  'Motivo: ' || r.motivo,
  'FINANCEIRO',
  r.retirado_por_email
FROM public.pedidos_parados_retirados r
WHERE NOT EXISTS (
  SELECT 1
  FROM public.pedido_eventos e
  WHERE e.pedido_id = r.pedido_id
    AND e.acao = 'Pedido retirado da lista de Pedidos parados'
    AND e.detalhe = 'Motivo: ' || r.motivo
);

NOTIFY pgrst, 'reload schema';

COMMIT;
