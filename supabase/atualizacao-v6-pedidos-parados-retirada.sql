-- Retirada manual auditável da lista Pedidos Parados do Financeiro.
-- Não exclui nem altera o pedido original ou seu histórico.
-- Registra pedido, empresa, motivo, usuário e data/hora da retirada.

BEGIN;

CREATE TABLE IF NOT EXISTS public.pedidos_parados_retirados (
  pedido_id uuid PRIMARY KEY
    REFERENCES public.pedidos(id) ON DELETE RESTRICT,
  numero text NOT NULL,
  empresa_codigo text,
  motivo text NOT NULL CHECK (length(btrim(motivo)) > 0),
  retirado_por_email text NOT NULL,
  retirado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pedidos_parados_retirados_data_idx
  ON public.pedidos_parados_retirados (retirado_em DESC);

ALTER TABLE public.pedidos_parados_retirados ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pedidos_parados_retirados FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.pedidos_parados_retirados FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.pedidos_parados_retirados TO authenticated;

DROP POLICY IF EXISTS "financeiro consulta pedidos parados retirados"
  ON public.pedidos_parados_retirados;
CREATE POLICY "financeiro consulta pedidos parados retirados"
ON public.pedidos_parados_retirados
FOR SELECT TO authenticated
USING (public.meu_setor() = 'FINANCEIRO'::public.setor);

DROP POLICY IF EXISTS "financeiro retira pedidos parados"
  ON public.pedidos_parados_retirados;
CREATE POLICY "financeiro retira pedidos parados"
ON public.pedidos_parados_retirados
FOR INSERT TO authenticated
WITH CHECK (
  public.meu_setor() = 'FINANCEIRO'::public.setor
  AND length(btrim(motivo)) > 0
);

CREATE OR REPLACE FUNCTION public.validar_retirada_pedido_parado()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_numero text;
  v_empresa_codigo text;
BEGIN
  IF public.meu_setor() IS DISTINCT FROM 'FINANCEIRO'::public.setor THEN
    RAISE EXCEPTION 'Somente o Financeiro pode retirar pedidos desta lista';
  END IF;

  IF new.motivo IS NULL OR length(btrim(new.motivo)) = 0 THEN
    RAISE EXCEPTION 'Informe o motivo da retirada';
  END IF;

  SELECT p.numero, p.empresa_codigo
  INTO v_numero, v_empresa_codigo
  FROM public.pedidos p
  WHERE p.id = new.pedido_id
    AND p.setor_destino = 'FINANCEIRO'::public.setor
    AND p.status = 'confirmado'
    AND p.resolvido_em IS NOT NULL
    AND p.excluido_em IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.pedidos envio
      WHERE envio.setor_origem = 'FINANCEIRO'::public.setor
        AND envio.numero = p.numero
        AND envio.empresa_codigo IS NOT DISTINCT FROM p.empresa_codigo
        AND envio.excluido_em IS NULL
        AND envio.created_at > p.resolvido_em
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este pedido não está mais disponível na lista de Pedidos Parados';
  END IF;

  new.numero := v_numero;
  new.empresa_codigo := v_empresa_codigo;
  new.retirado_por_email := public.meu_email();
  new.retirado_em := now();

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS pedidos_parados_validar_retirada
  ON public.pedidos_parados_retirados;
CREATE TRIGGER pedidos_parados_validar_retirada
BEFORE INSERT ON public.pedidos_parados_retirados
FOR EACH ROW
EXECUTE FUNCTION public.validar_retirada_pedido_parado();

COMMIT;
