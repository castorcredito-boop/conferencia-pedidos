-- FASE A (compatível com a versão antiga do site).
-- Acrescenta as colunas de empresa sem tornar o campo obrigatório ainda.
-- Execute antes de publicar o código novo. Não altera políticas, índices de duplicidade
-- nem triggers usados pela versão atual.

BEGIN;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS empresa_codigo text;

ALTER TABLE public.pedido_eventos
  ADD COLUMN IF NOT EXISTS empresa_codigo text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pedidos_empresa_codigo_check'
      AND conrelid = 'public.pedidos'::regclass
  ) THEN
    ALTER TABLE public.pedidos
      ADD CONSTRAINT pedidos_empresa_codigo_check
      CHECK (empresa_codigo IS NULL OR empresa_codigo IN ('09', '10', '20', '30'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'pedido_eventos_empresa_codigo_check'
      AND conrelid = 'public.pedido_eventos'::regclass
  ) THEN
    ALTER TABLE public.pedido_eventos
      ADD CONSTRAINT pedido_eventos_empresa_codigo_check
      CHECK (empresa_codigo IS NULL OR empresa_codigo IN ('09', '10', '20', '30'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS pedidos_empresa_numero_idx
  ON public.pedidos (empresa_codigo, numero);

CREATE INDEX IF NOT EXISTS pedido_eventos_empresa_numero_idx
  ON public.pedido_eventos (empresa_codigo, numero);

NOTIFY pgrst, 'reload schema';

COMMIT;
