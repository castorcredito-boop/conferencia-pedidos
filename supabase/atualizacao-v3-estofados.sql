-- Atualização incremental: adiciona o setor Estofados sem recriar tabelas ou alterar dados existentes.
-- Execute este comando uma única vez no Supabase SQL Editor antes de cadastrar usuários de Estofados.
ALTER TYPE public.setor ADD VALUE IF NOT EXISTS 'ESTOFADOS';

NOTIFY pgrst, 'reload schema';
