-- FASE B (executar depois que o código novo estiver publicado no Cloudflare).
-- Ativa a identidade por empresa, a duplicidade composta, os gatilhos, o histórico empresarial,
-- e as regras definitivas de RLS. Requer v2, v4 e v5a aplicadas.
-- Códigos: Nordeste 09, Ourinhos 10, Sul 20, Minas 30.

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

-- Defesa no banco: não permite que um pedido novo contorne a classificação de um registro antigo
-- que ainda esteja aberto com o mesmo número e destino.
CREATE OR REPLACE FUNCTION public.impedir_pedido_duplicado_sem_empresa()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $guard$
BEGIN
  IF new.empresa_codigo IS NULL THEN
    RAISE EXCEPTION 'Selecione a empresa do pedido antes de enviar';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.pedidos p
    WHERE p.numero = new.numero
      AND p.setor_destino = new.setor_destino
      AND p.status <> 'confirmado'
      AND p.excluido_em IS NULL
      AND p.empresa_codigo IS NULL
  ) THEN
    RAISE EXCEPTION 'Existe pedido antigo sem empresa para este número e destino. O administrador precisa classificá-lo antes de um novo envio.';
  END IF;

  RETURN new;
END;
$guard$;

DROP TRIGGER IF EXISTS pedidos_empresa_guard ON public.pedidos;
CREATE TRIGGER pedidos_empresa_guard
BEFORE INSERT ON public.pedidos
FOR EACH ROW
EXECUTE FUNCTION public.impedir_pedido_duplicado_sem_empresa();

-- Pedido sem empresa continua visível, mas só pode ser movimentado após classificação administrativa.
DROP POLICY IF EXISTS "destino resolve pedidos recebidos" ON public.pedidos;
DROP POLICY IF EXISTS "origem trata pedidos devolvidos" ON public.pedidos;

CREATE POLICY "destino resolve pedidos recebidos"
ON public.pedidos
FOR UPDATE
TO authenticated
USING (
  public.meu_setor() = setor_destino
  AND status = 'aguardando'
  AND excluido_em IS NULL
  AND empresa_codigo IS NOT NULL
)
WITH CHECK (
  public.meu_setor() = setor_destino
  AND status IN ('confirmado', 'devolvido')
  AND excluido_em IS NULL
  AND empresa_codigo IS NOT NULL
);

CREATE POLICY "origem trata pedidos devolvidos"
ON public.pedidos
FOR UPDATE
TO authenticated
USING (
  public.meu_setor() = setor_origem
  AND status = 'devolvido'
  AND excluido_em IS NULL
  AND empresa_codigo IS NOT NULL
)
WITH CHECK (
  public.meu_setor() = setor_origem
  AND (
    (status = 'aguardando' AND excluido_em IS NULL)
    OR (status = 'devolvido' AND excluido_em IS NOT NULL)
  )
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
  ELSIF new.empresa_codigo IS DISTINCT FROM old.empresa_codigo
     AND new.status IS NOT DISTINCT FROM old.status
     AND new.observacao IS NOT DISTINCT FROM old.observacao
     AND new.numero IS NOT DISTINCT FROM old.numero
     AND new.excluido_em IS NOT DISTINCT FROM old.excluido_em THEN
    v_acao := 'Empresa do pedido identificada como ' || new.empresa_codigo;
    v_det := 'Classificação administrativa de registro legado';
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

-- Rotina segura para classificar pedidos antigos ainda sem empresa.
-- Apenas administrador pode executar; a alteração é feita uma única vez por pedido.
CREATE OR REPLACE FUNCTION public.classificar_empresa_pedido(
  p_pedido_id uuid,
  p_empresa_codigo text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_numero text;
  v_destino public.setor;
BEGIN
  IF NOT public.sou_admin() THEN
    RAISE EXCEPTION 'Apenas o administrador pode classificar pedidos antigos';
  END IF;

  IF p_empresa_codigo IS NULL OR p_empresa_codigo NOT IN ('09', '10', '20', '30') THEN
    RAISE EXCEPTION 'Código de empresa inválido';
  END IF;

  SELECT numero, setor_destino
  INTO v_numero, v_destino
  FROM public.pedidos
  WHERE id = p_pedido_id
    AND empresa_codigo IS NULL
    AND status <> 'confirmado'
    AND excluido_em IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado, já classificado ou não está mais em aberto';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.pedidos p
    WHERE p.id <> p_pedido_id
      AND p.empresa_codigo = p_empresa_codigo
      AND p.numero = v_numero
      AND p.setor_destino = v_destino
      AND p.status <> 'confirmado'
      AND p.excluido_em IS NULL
  ) THEN
    RAISE EXCEPTION 'Já existe um pedido ativo com essa empresa, número e setor de destino. Confira os dois registros antes de classificar.';
  END IF;

  -- Autoriza somente esta transação administrativa a preencher a empresa nula.
  PERFORM set_config('app.classificar_empresa_pedido', 'on', true);

  UPDATE public.pedidos
  SET empresa_codigo = p_empresa_codigo
  WHERE id = p_pedido_id
    AND empresa_codigo IS NULL
    AND status <> 'confirmado'
    AND excluido_em IS NULL;

  -- Associa os eventos antigos ao mesmo pedido/empresa.
  UPDATE public.pedido_eventos
  SET empresa_codigo = p_empresa_codigo
  WHERE pedido_id = p_pedido_id
    AND empresa_codigo IS NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.classificar_empresa_pedido(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.classificar_empresa_pedido(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
