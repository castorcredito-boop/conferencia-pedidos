-- Permite que somente o Financeiro registre no histórico a retirada de pedidos parados.
-- A política é restrita à ação específica e não amplia as permissões gerais de eventos.

BEGIN;

DROP POLICY IF EXISTS "Financeiro registra retirada de pedidos parados" ON public.pedido_eventos;

CREATE POLICY "Financeiro registra retirada de pedidos parados"
ON public.pedido_eventos
FOR INSERT
TO authenticated
WITH CHECK (
  public.meu_setor() = 'FINANCEIRO'
  AND setor = 'FINANCEIRO'
  AND acao = 'Pedido retirado da lista de Pedidos parados'
  AND usuario_email = public.meu_email()
  AND EXISTS (
    SELECT 1
    FROM public.pedidos p
    WHERE p.id = pedido_id
      AND p.setor_destino = 'FINANCEIRO'
  )
);

NOTIFY pgrst, 'reload schema';

COMMIT;
