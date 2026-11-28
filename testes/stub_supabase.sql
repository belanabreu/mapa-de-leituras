-- Imitação mínima do Supabase para testar supabase.sql num Postgres comum.
create role anon nologin; create role authenticated nologin; create role supabase_auth_admin nologin;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, unique(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated, supabase_auth_admin;
grant execute on all functions in schema auth to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
-- Supabase dá permissões padrão a anon/authenticated em tabelas novas; imitamos isso
-- para provar que o script as revoga onde precisa.
alter default privileges in schema public grant all on tables to anon, authenticated;
