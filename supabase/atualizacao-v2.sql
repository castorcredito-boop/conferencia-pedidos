-- BANCO EXISTENTE: não execute schema.sql novamente. Faça backup antes.
begin;
alter table public.pedidos add column if not exists excluido_em timestamptz;
alter table public.pedidos add column if not exists divergencia boolean not null default false;

drop index if exists public.pedidos_ativos_unicos;
create unique index pedidos_ativos_unicos on public.pedidos (numero, setor_destino) where status <> 'confirmado' and excluido_em is null;

create or replace function public.antes_update_pedido() returns trigger language plpgsql set search_path to 'public' as $$
begin
  new.updated_at := now();
  if old.excluido_em is not null then raise exception 'Pedido excluído não pode ser alterado'; end if;
  if new.numero is distinct from old.numero and old.status <> 'devolvido' then
    raise exception 'Só é possível alterar o número de pedidos devolvidos';
  end if;
  if new.excluido_em is not null and old.status <> 'devolvido' then
    raise exception 'Só é possível excluir pedidos devolvidos';
  end if;
  new.setor_origem := old.setor_origem; new.setor_destino := old.setor_destino; new.criado_por := old.criado_por; new.divergencia := old.divergencia;
  return new;
end $$;

create or replace function public.registrar_evento() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_email text; v_setor public.setor; v_acao text; v_det text;
begin
  v_email := public.meu_email(); v_setor := public.meu_setor();
  if tg_op = 'INSERT' then
    if new.divergencia then
      v_acao := 'Físico recebido pelo ' || new.setor_origem || ' sem estar na relação — aguardando confirmação de envio do ' || new.setor_destino;
    else
      v_acao := 'Enviado para ' || new.setor_destino;
    end if;
    v_det := new.observacao;
  elsif new.excluido_em is not null and old.excluido_em is null then
    v_acao := 'Pedido excluído pelo ' || new.setor_origem; v_det := null;
  elsif new.status is distinct from old.status or new.observacao is distinct from old.observacao or new.numero is distinct from old.numero then
    if new.status = 'confirmado' then
      v_acao := case when new.divergencia then 'Envio confirmado — registrado como enviado e recebido' else 'Recebimento físico confirmado' end; v_det := null;
    elsif new.status = 'devolvido' then v_acao := 'Devolvido ao ' || new.setor_origem; v_det := new.devolutiva;
    else v_acao := 'Reenviado para ' || new.setor_destino; v_det := new.observacao; end if;
    if new.numero is distinct from old.numero then
      v_acao := v_acao || ' (número alterado de ' || old.numero || ' para ' || new.numero || ')';
      insert into public.pedido_eventos (pedido_id, numero, acao, detalhe, setor, usuario_email)
      values (new.id, old.numero, 'Número corrigido para ' || new.numero, null, v_setor, v_email);
    end if;
  else
    return new;
  end if;
  insert into public.pedido_eventos (pedido_id, numero, acao, detalhe, setor, usuario_email)
  values (new.id, new.numero, v_acao, v_det, v_setor, v_email);
  return new;
end $$;
alter table public.pedidos add column if not exists seq bigint generated always as identity;
create index if not exists pedidos_seq_idx on public.pedidos (seq);
alter table public.acessos add column if not exists trocar_senha boolean not null default false;
-- Preserve existing password-change flags.

create or replace function public.preciso_trocar_senha() returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select trocar_senha from public.acessos where email = public.meu_email()), false)
$$;

create or replace function public.senha_trocada() returns void language sql security definer set search_path to 'public' as $$
  update public.acessos set trocar_senha = false where email = public.meu_email()
$$;
grant execute on function public.senha_trocada() to authenticated;
grant execute on function public.preciso_trocar_senha() to authenticated;
grant all on public.acessos, public.administradores, public.pedidos, public.pedido_eventos, public.profiles to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on function public.senha_trocada() from public, anon;
revoke all on function public.preciso_trocar_senha() from public, anon;
grant execute on function public.senha_trocada() to authenticated;
grant execute on function public.preciso_trocar_senha() to authenticated;
revoke insert, update, delete on public.pedido_eventos from authenticated, anon;
notify pgrst, 'reload schema';
commit;
