-- =====================================================================
--  Mapa de leituras — estrutura do banco e regras de acesso (Supabase)
--
--  COMO USAR: no Supabase, abra "SQL Editor", cole este arquivo inteiro,
--  troque o e-mail na linha marcada com  >>>  logo abaixo e clique em "Run".
--  Pode rodar de novo sem medo: o script não apaga nada que já exista.
-- =====================================================================

-- >>> TROQUE PELO SEU E-MAIL (o mesmo que você vai usar para entrar no site)
create table if not exists public.donas (email text primary key);
insert into public.donas (email) values (lower(trim('COLOQUE-SEU-EMAIL-AQUI')))
  on conflict do nothing;
delete from public.donas where email = 'coloque-seu-email-aqui';
do $$ begin
  if not exists (select 1 from public.donas) then
    raise exception 'Troque COLOQUE-SEU-EMAIL-AQUI pelo seu e-mail (no começo do script) e rode de novo.';
  end if;
end $$;
-- A partir daqui não é preciso mudar nada.

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.trabalhos (
  id        uuid primary key default gen_random_uuid(),
  dona      uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  titulo    text not null default 'Meu trabalho' check (char_length(titulo) between 1 and 300),
  criado_em timestamptz not null default now()
);

create table if not exists public.partes (
  id        uuid primary key default gen_random_uuid(),
  trabalho  uuid not null references public.trabalhos(id) on delete cascade,
  nome      text not null check (char_length(nome) between 1 and 300),
  descricao text not null default '' check (char_length(descricao) <= 5000),
  posicao   integer not null default 0,
  criado_em timestamptz not null default now(),
  unique (id, trabalho)
);

create table if not exists public.textos (
  id         uuid primary key default gen_random_uuid(),
  trabalho   uuid not null references public.trabalhos(id) on delete cascade,
  parte      uuid not null,
  titulo     text not null check (char_length(titulo) between 1 and 1000),
  autor      text not null default '' check (char_length(autor) <= 1000),
  tipo       text not null default 'livro'
             check (tipo in ('livro','artigo','capítulo','tese/dissertação','outro')),
  ano        text not null default '' check (char_length(ano) <= 20),
  veiculo    text not null default '' check (char_length(veiculo) <= 1000),
  link       text not null default '' check (char_length(link) <= 2000 and (link = '' or link ~* '^https?://')),  -- onde encontrar o texto
  status     text not null default 'a ler' check (status in ('lido','lendo','a ler')),
  prioridade text not null default 'média' check (prioridade in ('alta','média','baixa')),
  fichado    boolean not null default false,
  capa       text not null default '' check (char_length(capa) <= 500),  -- caminho no armazenamento "capas"
  criado_em  timestamptz not null default now(),
  -- o texto só pode estar numa parte do mesmo trabalho
  foreign key (parte, trabalho) references public.partes(id, trabalho) on delete cascade
);

-- Pessoas com acesso "somente leitura" (por e-mail)
-- para bancos criados antes do campo "link" existir
alter table public.textos add column if not exists link text not null default '' check (char_length(link) <= 2000 and (link = '' or link ~* '^https?://'));

create table if not exists public.acessos (
  trabalho  uuid not null references public.trabalhos(id) on delete cascade,
  email     text not null check (email = lower(email) and email like '%_@_%' and char_length(email) <= 320),
  criado_em timestamptz not null default now(),
  primary key (trabalho, email)
);

create index if not exists partes_trabalho_idx on public.partes (trabalho, posicao);
create index if not exists textos_trabalho_idx on public.textos (trabalho);
create index if not exists textos_parte_idx    on public.textos (parte, trabalho);
create index if not exists acessos_email_idx   on public.acessos (email);

-- ---------------------------------------------------------------------
-- Funções de apoio às regras
-- ---------------------------------------------------------------------
create or replace function public.meu_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- A pessoa logada é dona deste trabalho?
create or replace function public.e_dona(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.trabalhos w where w.id = t and w.dona = auth.uid())
$$;

-- A pessoa logada pode ver este trabalho (dona ou leitora autorizada)?
create or replace function public.pode_ler(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.e_dona(t) or (public.meu_email() <> '' and exists (
    select 1 from public.acessos a where a.trabalho = t and a.email = public.meu_email()))
$$;

-- A pessoa logada está na lista de donas (pode criar o próprio trabalho)?
create or replace function public.posso_criar_trabalho() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public.meu_email() <> '' and exists (
    select 1 from public.donas d where d.email = public.meu_email())
$$;

-- Versões para caminhos de arquivo "id-do-trabalho/nome-do-arquivo"
create or replace function public.pasta_trabalho(caminho text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return split_part(caminho, '/', 1)::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security: cada consulta só enxerga o que pode
-- ---------------------------------------------------------------------
alter table public.donas     enable row level security;  -- sem regras = ninguém lê pelo site
alter table public.trabalhos enable row level security;
alter table public.partes    enable row level security;
alter table public.textos    enable row level security;
alter table public.acessos   enable row level security;

revoke all on public.donas, public.trabalhos, public.partes, public.textos, public.acessos from anon, public;
revoke all on public.donas from authenticated;
grant select, insert, update, delete on public.trabalhos, public.partes, public.textos, public.acessos to authenticated;

-- trabalhos
drop policy if exists trabalhos_ler     on public.trabalhos;
drop policy if exists trabalhos_criar   on public.trabalhos;
drop policy if exists trabalhos_mudar   on public.trabalhos;
drop policy if exists trabalhos_excluir on public.trabalhos;
-- (dona = auth.uid() vem primeiro para a dona enxergar o trabalho no mesmo instante em que o cria)
create policy trabalhos_ler     on public.trabalhos for select to authenticated
  using (dona = auth.uid() or public.pode_ler(id));
create policy trabalhos_criar   on public.trabalhos for insert to authenticated
  with check (dona = auth.uid() and public.posso_criar_trabalho());
create policy trabalhos_mudar   on public.trabalhos for update to authenticated
  using (dona = auth.uid()) with check (dona = auth.uid());
create policy trabalhos_excluir on public.trabalhos for delete to authenticated using (dona = auth.uid());

-- partes
drop policy if exists partes_ler     on public.partes;
drop policy if exists partes_criar   on public.partes;
drop policy if exists partes_mudar   on public.partes;
drop policy if exists partes_excluir on public.partes;
create policy partes_ler     on public.partes for select to authenticated using (public.pode_ler(trabalho));
create policy partes_criar   on public.partes for insert to authenticated with check (public.e_dona(trabalho));
create policy partes_mudar   on public.partes for update to authenticated
  using (public.e_dona(trabalho)) with check (public.e_dona(trabalho));
create policy partes_excluir on public.partes for delete to authenticated using (public.e_dona(trabalho));

-- textos
drop policy if exists textos_ler     on public.textos;
drop policy if exists textos_criar   on public.textos;
drop policy if exists textos_mudar   on public.textos;
drop policy if exists textos_excluir on public.textos;
create policy textos_ler     on public.textos for select to authenticated using (public.pode_ler(trabalho));
create policy textos_criar   on public.textos for insert to authenticated with check (public.e_dona(trabalho));
create policy textos_mudar   on public.textos for update to authenticated
  using (public.e_dona(trabalho)) with check (public.e_dona(trabalho));
create policy textos_excluir on public.textos for delete to authenticated using (public.e_dona(trabalho));

-- acessos: só a dona vê e muda a lista; a leitora vê apenas a própria linha
drop policy if exists acessos_ler     on public.acessos;
drop policy if exists acessos_criar   on public.acessos;
drop policy if exists acessos_excluir on public.acessos;
create policy acessos_ler     on public.acessos for select to authenticated
  using (public.e_dona(trabalho) or email = public.meu_email());
create policy acessos_criar   on public.acessos for insert to authenticated with check (public.e_dona(trabalho));
create policy acessos_excluir on public.acessos for delete to authenticated using (public.e_dona(trabalho));

revoke execute on function public.e_dona(uuid), public.pode_ler(uuid), public.posso_criar_trabalho(),
  public.meu_email(), public.pasta_trabalho(text) from anon, public;
grant execute on function public.e_dona(uuid), public.pode_ler(uuid), public.posso_criar_trabalho(),
  public.meu_email(), public.pasta_trabalho(text) to authenticated;

-- ---------------------------------------------------------------------
-- Importar backup: troca TODAS as partes e textos de uma vez
-- (se algo der errado no meio, nada é alterado)
-- ---------------------------------------------------------------------
create or replace function public.importar(t uuid, dados jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  p jsonb; x jsonb; nova uuid; mapa jsonb := '{}'::jsonb; pos integer := 0; alvo uuid;
begin
  if not public.e_dona(t) then
    raise exception 'Somente a dona do trabalho pode importar.';
  end if;
  if nullif(trim(dados ->> 'titulo'), '') is not null then
    update public.trabalhos set titulo = left(trim(dados ->> 'titulo'), 300) where id = t;
  end if;
  delete from public.partes where trabalho = t;   -- apaga também os textos
  for p in select value from jsonb_array_elements(coalesce(dados -> 'partes', '[]'::jsonb)) loop
    insert into public.partes (trabalho, nome, descricao, posicao)
    values (t, left(coalesce(nullif(trim(p ->> 'nome'), ''), 'Parte sem nome'), 300),
            left(coalesce(p ->> 'descricao', ''), 5000), pos)
    returning id into nova;
    pos := pos + 1;
    mapa := mapa || jsonb_build_object(coalesce(p ->> 'ref', nova::text), nova);
  end loop;
  for x in select value from jsonb_array_elements(coalesce(dados -> 'textos', '[]'::jsonb)) loop
    alvo := (mapa ->> (x ->> 'parte_ref'))::uuid;
    continue when alvo is null;
    insert into public.textos (trabalho, parte, titulo, autor, tipo, ano, veiculo, link, status, prioridade, fichado, capa)
    values (t, alvo,
            left(coalesce(nullif(trim(x ->> 'titulo'), ''), 'Sem título'), 1000),
            left(coalesce(x ->> 'autor', ''), 1000),
            coalesce(x ->> 'tipo', 'livro'),
            left(coalesce(x ->> 'ano', ''), 20),
            left(coalesce(x ->> 'veiculo', ''), 1000),
            case when coalesce(x ->> 'link', '') ~* '^https?://' then left(x ->> 'link', 2000) else '' end,
            coalesce(x ->> 'status', 'a ler'),
            coalesce(x ->> 'prioridade', 'média'),
            coalesce((x ->> 'fichado')::boolean, false),
            left(coalesce(x ->> 'capa', ''), 500));
  end loop;
end $$;
revoke execute on function public.importar(uuid, jsonb) from anon, public;
grant execute on function public.importar(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Armazenamento privado das capas
--   cada arquivo fica em  capas/<id-do-trabalho>/<nome-do-arquivo>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capas', 'capas', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = false;

drop policy if exists capas_ler     on storage.objects;
drop policy if exists capas_criar   on storage.objects;
drop policy if exists capas_mudar   on storage.objects;
drop policy if exists capas_excluir on storage.objects;
create policy capas_ler on storage.objects for select to authenticated
  using (bucket_id = 'capas' and public.pode_ler(public.pasta_trabalho(name)));
create policy capas_criar on storage.objects for insert to authenticated
  with check (bucket_id = 'capas' and public.e_dona(public.pasta_trabalho(name)));
create policy capas_mudar on storage.objects for update to authenticated
  using (bucket_id = 'capas' and public.e_dona(public.pasta_trabalho(name)))
  with check (bucket_id = 'capas' and public.e_dona(public.pasta_trabalho(name)));
create policy capas_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'capas' and public.e_dona(public.pasta_trabalho(name)));

-- ---------------------------------------------------------------------
-- Barreira de cadastro (opcional; com login por senha basta desligar
-- "Allow new users to sign up" em Authentication — veja o GUIA, passo A5):
-- só criam conta os e-mails da lista de donas ou com acesso de leitura.
-- Para ligar: Authentication → Hooks → "Before User Created" →
--   tipo "Postgres" → função  public.barreira_cadastro
-- ---------------------------------------------------------------------
create or replace function public.barreira_cadastro(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if e <> '' and (exists (select 1 from public.donas d where d.email = e)
               or exists (select 1 from public.acessos a where a.email = e)) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'message', 'Este e-mail não tem acesso ao Mapa de leituras.', 'http_code', 403));
end $$;
revoke execute on function public.barreira_cadastro(jsonb) from anon, authenticated, public;
grant execute on function public.barreira_cadastro(jsonb) to supabase_auth_admin;
