-- Cronograma Letivo: histórico das versões de cada professor.
-- Antes de cada gravação, guarda a versão anterior (no máximo uma por hora,
-- mas sempre que o número de disciplinas diminui). Fica com as 200 mais recentes.
-- Colar no Supabase: SQL Editor › New query › Run. Pode correr-se mais do que uma vez.

create table if not exists public.cronogramas_historico (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  dados jsonb not null,
  atualizado timestamptz not null,
  guardado timestamptz not null default now()
);
create index if not exists cronogramas_historico_user on public.cronogramas_historico (user_id, id desc);

alter table public.cronogramas_historico enable row level security;
drop policy if exists "ler o próprio histórico" on public.cronogramas_historico;
create policy "ler o próprio histórico" on public.cronogramas_historico
  for select using (auth.uid() = user_id);

create or replace function public.guardar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
       select 1 from public.cronogramas_historico
       where user_id = old.user_id and guardado > now() - interval '1 hour')
     or coalesce(jsonb_array_length(new.dados -> 'disciplinas'), 0) < coalesce(jsonb_array_length(old.dados -> 'disciplinas'), 0)
  then
    insert into public.cronogramas_historico (user_id, dados, atualizado)
    values (old.user_id, old.dados, old.atualizado);
    delete from public.cronogramas_historico
    where user_id = old.user_id
      and id not in (select id from public.cronogramas_historico where user_id = old.user_id order by id desc limit 200);
  end if;
  return new;
end $$;

drop trigger if exists cronogramas_historico on public.cronogramas;
create trigger cronogramas_historico
  before update on public.cronogramas
  for each row execute function public.guardar_historico();
