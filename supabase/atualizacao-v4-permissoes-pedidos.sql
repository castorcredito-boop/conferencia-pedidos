-- Mantém a leitura compartilhada e restringe alterações aos setores do fluxo.
-- Requer a migração v2, que adiciona pedidos.excluido_em.
-- Idempotente: pode ser executada novamente sem duplicar políticas.

BEGIN;

DROP POLICY IF EXISTS "atualizar pedidos do meu setor" ON public.pedidos;
DROP POLICY IF EXISTS "enviar do meu setor" ON public.pedidos;
DROP POLICY IF EXISTS "destino resolve pedidos recebidos" ON public.pedidos;
DROP POLICY IF EXISTS "origem trata pedidos devolvidos" ON public.pedidos;

-- Um setor só pode criar pedido novo em seu próprio nome, sempre aguardando conferência.
CREATE POLICY "enviar do meu setor"
ON public.pedidos
FOR INSERT
TO authenticated
WITH CHECK (
  setor_origem = public.meu_setor()
  AND criado_por = auth.uid()
  AND status = 'aguardando'
  AND excluido_em IS NULL
);

-- O setor de destino só resolve pedidos aguardando sua conferência.
CREATE POLICY "destino resolve pedidos recebidos"
ON public.pedidos
FOR UPDATE
TO authenticated
USING (
  public.meu_setor() = setor_destino
  AND status = 'aguardando'
  AND excluido_em IS NULL
)
WITH CHECK (
  public.meu_setor() = setor_destino
  AND status IN ('confirmado', 'devolvido')
  AND excluido_em IS NULL
);

-- O setor de origem só trata pedidos devolvidos:
-- reenvia para conferência (aguardando) ou exclui logicamente.
CREATE POLICY "origem trata pedidos devolvidos"
ON public.pedidos
FOR UPDATE
TO authenticated
USING (
  public.meu_setor() = setor_origem
  AND status = 'devolvido'
  AND excluido_em IS NULL
)
WITH CHECK (
  public.meu_setor() = setor_origem
  AND (
    (status = 'aguardando' AND excluido_em IS NULL)
    OR (status = 'devolvido' AND excluido_em IS NOT NULL)
  )
);

-- As políticas de SELECT existentes não são removidas:
-- usuários com setor cadastrado continuam consultando todos os pedidos/eventos.
NOTIFY pgrst, 'reload schema';

COMMIT;
