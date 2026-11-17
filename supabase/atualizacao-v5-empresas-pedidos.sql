-- Inclui a empresa na identidade do pedido sem reclassificar dados antigos.
-- Códigos: Nordeste 09, Ourinhos 10, Sul 20, Minas 30.
-- Requer v2 e v4 já aplicadas. Execute uma vez no SQL Editor do Supabase.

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

-- Eventos antigos ligados a um pedido recebem a empresa do pedido, quando já conhecida.
-- Pedidos antigos permanecem NULL: a migração não tenta adivinhar a empresa.
UPDATE public.pedido_eventos e
SET empresa_codigo = p.empresa_codigo
FROM public.pedidos p
WHERE e.pedido_id = p.id
  AND e.empresa_codigo IS NULL
  AND p.empresa_codigo IS NOT NULL;

-- Remove a regra antiga que considerava apenas número + destino.
DROP INDEX IF EXISTS public.pedidos_ativos_unicos;

-- Permite mesmo número em empresas diferentes; bloqueia duplicidade na mesma empresa/destino.
-- Pedidos históricos sem empresa não participam deste índice até serem classificados.
CREATE UNIQUE INDEX pedidos_ativos_unicos
ON public.pedidos (empresa_codigo, numero, setor_destino)
WHERE status <> 'confirmado'
  AND excluido_em IS NULL
  AND empresa_codigo IS NOT NULL;

CREATE INDEX IF NOT EXISTS pedidos_empresa_numero_idx
ON public.pedidos (empresa_codigo, numero);

CREATE INDEX IF NOT EXISTS pedido_eventos_empresa_numero_idx
ON public.pedido_eventos (empresa_codigo, numero);

-- O setor precisa informar a empresa em todo novo pedido.
DROP POLICY IF EXISTS "enviar do meu setor" ON public.pedidos;
CREATE POLICY "enviar do meu setor"
ON public.pedidos
FOR INSERT
TO authenticated
WITH CHECK (
  setor_origem = public.meu_setor()
  AND criado_por = auth.uid()
  AND status = 'aguardando'
  AND excluido_em IS NULL
  AND empresa_codigo IS NOT NULL
);

-- Impede que a empresa seja modificada após o cadastro inicial do pedido.
CREATE OR REPLACE FUNCTION public.antes_update_pedido()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  new.updated_at := now();

  IF old.excluido_em IS NOT NULL THEN
    RAISE EXCEPTION 'Pedido excluído não pode ser alterado';
  END IF;

  IF new.numero IS DISTINCT FROM old.numero AND old.status <> 'devolvido' THEN
    RAISE EXCEPTION 'Só é possível alterar o número de pedidos devolvidos';
  END IF;

  IF new.excluido_em IS NOT NULL AND old.status <> 'devolvido' THEN
    RAISE EXCEPTION 'Só é possível excluir pedidos devolvidos';
  END IF;

  new.setor_origem := old.setor_origem;
  new.setor_destino := old.setor_destino;
  new.criado_por := old.criado_por;
  new.divergencia := old.divergencia;
  new.empresa_codigo := old.empresa_codigo;

  RETURN new;
END;
$$;

-- Preserva a lógica atual do histórico e grava também a empresa em cada evento.
CREATE OR REPLACE FUNCTION public.registrar_evento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_email text;
  v_setor public.setor;
  v_acao text;
  v_det text;
BEGIN
  v_email := public.meu_email();
  v_setor := public.meu_setor();

  IF tg_op = 'INSERT' THEN
    IF new.divergencia THEN
      v_acao := 'Físico recebido pelo ' || new.setor_origem || ' sem estar na relação — aguardando confirmação de envio do ' || new.setor_destino;
    ELSE
      v_acao := 'Enviado para ' || new.setor_destino;
    END IF;
    v_det := new.observacao;
  ELSIF new.excluido_em IS NOT NULL AND old.excluido_em IS NULL THEN
    v_acao := 'Pedido excluído pelo ' || new.setor_origem;
    v_det := NULL;
  ELSIF new.status IS DISTINCT FROM old.status
     OR new.observacao IS DISTINCT FROM old.observacao
     OR new.numero IS DISTINCT FROM old.numero THEN
    IF new.status = 'confirmado' THEN
      v_acao := CASE WHEN new.divergencia THEN 'Envio confirmado — registrado como enviado e recebido' ELSE 'Recebimento físico confirmado' END;
      v_det := NULL;
    ELSIF new.status = 'devolvido' THEN
      v_acao := 'Devolvido ao ' || new.setor_origem;
      v_det := new.devolutiva;
    ELSE
      v_acao := 'Reenviado para ' || new.setor_destino;
      v_det := new.observacao;
    END IF;

    IF new.numero IS DISTINCT FROM old.numero THEN
      v_acao := v_acao || ' (número alterado de ' || old.numero || ' para ' || new.numero || ')';
      INSERT INTO public.pedido_eventos
        (pedido_id, numero, empresa_codigo, acao, detalhe, setor, usuario_email)
      VALUES
        (new.id, old.numero, new.empresa_codigo, 'Número corrigido para ' || new.numero, NULL, v_setor, v_email);
    END IF;
  ELSE
    RETURN new;
  END IF;

  INSERT INTO public.pedido_eventos
    (pedido_id, numero, empresa_codigo, acao, detalhe, setor, usuario_email)
  VALUES
    (new.id, new.numero, new.empresa_codigo, v_acao, v_det, v_setor, v_email);

  RETURN new;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
