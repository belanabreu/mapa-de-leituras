-- Testes das regras de acesso. Rodar com: testes/rodar_testes_banco.sh
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
set client_min_messages = notice;

-- Pessoas de teste
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'ana@exemplo.com'),   -- dona
  ('00000000-0000-0000-0000-00000000000b', 'ori@exemplo.com'),   -- orientadora (leitora)
  ('00000000-0000-0000-0000-00000000000c', 'eve@exemplo.com'),   -- estranha
  ('00000000-0000-0000-0000-00000000000d', 'bia@exemplo.com');   -- outra dona
insert into public.donas values ('bia@exemplo.com');

create function pg_temp.como(u text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', false);
  perform set_config('request.jwt.claims', case u
    when 'ana' then '{"sub":"00000000-0000-0000-0000-00000000000a","email":"ana@exemplo.com"}'
    when 'ori' then '{"sub":"00000000-0000-0000-0000-00000000000b","email":"ORI@exemplo.com"}'
    when 'eve' then '{"sub":"00000000-0000-0000-0000-00000000000c","email":"eve@exemplo.com"}'
    when 'bia' then '{"sub":"00000000-0000-0000-0000-00000000000d","email":"bia@exemplo.com"}' end, false);
end $$;
create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
-- executa um comando e confirma que foi barrado (erro) ou não afetou nenhuma linha
create function pg_temp.barrado(cmd text, msg text) returns void language plpgsql as $$
declare n int;
begin
  execute cmd; get diagnostics n = row_count;
  if n > 0 then raise exception 'FALHOU (deveria ser barrado): %', msg; end if;
  raise notice 'ok  %  (0 linhas)', msg;
exception when insufficient_privilege or check_violation or foreign_key_violation or unique_violation or not_null_violation or raise_exception then
  raise notice 'ok  %  (recusado)', msg;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- Dona cria o trabalho, partes e textos ----------
select pg_temp.como('ana');
select pg_temp.ok(public.posso_criar_trabalho(), 'dona pode criar trabalho');
insert into public.trabalhos (titulo) values ('Dissertação da Ana') returning id \gset
select pg_temp.ok(true, 'dona cria trabalho e recebe o registro de volta (como o site faz)');
select pg_temp.ok((select count(*) = 1 from public.trabalhos), 'dona vê o próprio trabalho');
insert into public.partes (trabalho, nome, posicao) select id, 'Introdução', 0 from public.trabalhos;
insert into public.partes (trabalho, nome, posicao) select id, 'Capítulo 1', 1 from public.trabalhos returning id \gset
select pg_temp.ok(true, 'dona cria parte e recebe o registro de volta');
insert into public.textos (trabalho, parte, titulo, autor)
  select p.trabalho, p.id, 'Mrs Dalloway', 'Virginia Woolf' from public.partes p where nome = 'Introdução';
update public.textos set status = 'lido', fichado = true;
select pg_temp.ok((select status = 'lido' and fichado from public.textos), 'dona muda status e fichamento');
select pg_temp.barrado($$insert into public.trabalhos (titulo) values ('Segundo')$$, 'dona não cria segundo trabalho');
select pg_temp.barrado($$update public.textos set status = 'inventado'$$, 'status inválido é recusado');
update public.textos set link = 'https://www.scielo.br/artigo';
select pg_temp.ok((select link = 'https://www.scielo.br/artigo' from public.textos), 'dona salva link do texto');
select pg_temp.barrado($$update public.textos set link = 'javascript:alert(1)'$$, 'link perigoso (javascript:) é recusado pelo banco');
select pg_temp.barrado($$select * from public.donas$$, 'ninguém lê a lista de donas pelo site');

-- ---------- Estranha (sem acesso) ----------
select pg_temp.como('eve');
select pg_temp.ok(not public.posso_criar_trabalho(), 'estranha não pode criar trabalho');
select pg_temp.barrado($$insert into public.trabalhos (titulo) values ('Invasão')$$, 'estranha não cria trabalho');
select pg_temp.ok((select count(*) = 0 from public.trabalhos), 'estranha não vê trabalhos');
select pg_temp.ok((select count(*) = 0 from public.partes), 'estranha não vê nem os nomes das partes');
select pg_temp.ok((select count(*) = 0 from public.textos), 'estranha não vê textos');
select pg_temp.barrado($$update public.textos set titulo = 'x'$$, 'estranha não edita textos');
select pg_temp.barrado($$delete from public.partes$$, 'estranha não apaga partes');
select pg_temp.barrado($$insert into public.acessos select id, 'eve@exemplo.com' from public.trabalhos$$,
  'estranha não se dá acesso');
select pg_temp.barrado(
  $$insert into public.acessos values ((select id from public.trabalhos limit 1), 'eve@exemplo.com')$$,
  'estranha não se dá acesso (mesmo adivinhando o id)');

-- ---------- Dona dá acesso de leitura à orientadora ----------
select pg_temp.como('ana');
insert into public.acessos (trabalho, email) select id, 'ori@exemplo.com' from public.trabalhos;
select pg_temp.ok((select count(*) = 1 from public.acessos), 'dona vê a lista de acessos');

-- ---------- Orientadora (somente leitura) ----------
select pg_temp.como('ori');
select pg_temp.ok((select count(*) = 1 from public.trabalhos), 'leitora vê o trabalho');
select pg_temp.ok((select count(*) = 2 from public.partes), 'leitora vê as partes');
select pg_temp.ok((select count(*) = 1 from public.textos), 'leitora vê os textos');
select pg_temp.ok(not public.posso_criar_trabalho(), 'leitora não cria trabalho próprio');
select pg_temp.barrado($$update public.textos set status = 'a ler'$$, 'leitora não muda status');
select pg_temp.barrado($$update public.trabalhos set titulo = 'x'$$, 'leitora não renomeia');
select pg_temp.barrado($$delete from public.textos$$, 'leitora não apaga textos');
select pg_temp.barrado($$insert into public.partes (trabalho, nome) select id, 'x' from public.trabalhos$$, 'leitora não cria parte');
select pg_temp.barrado($$insert into public.acessos select id, 'amiga@exemplo.com' from public.trabalhos$$, 'leitora não dá acesso a outras');
select pg_temp.barrado($$delete from public.acessos$$, 'leitora não remove acessos');
select pg_temp.barrado($$select public.importar((select id from public.trabalhos), '{"partes":[]}')$$, 'leitora não importa backup');

-- ---------- Outra dona: trabalhos ficam separados ----------
select pg_temp.como('bia');
insert into public.trabalhos (titulo) values ('Tese da Bia') returning id \gset
select pg_temp.ok((select count(*) = 1 and min(titulo) = 'Tese da Bia' from public.trabalhos), 'outra dona só vê o próprio trabalho');
select pg_temp.ok((select count(*) = 0 from public.partes), 'outra dona não vê partes da Ana');
select pg_temp.barrado(
  $$insert into public.textos (trabalho, parte, titulo) select (select id from public.trabalhos), (select id from auth.users limit 0), 'x'$$,
  'texto sem parte válida é recusado');
-- tenta pôr um texto no próprio trabalho apontando para uma parte da Ana (id adivinhado)
reset role;
create temp table _ids as select (select id from public.partes where nome = 'Introdução') parte_ana,
  (select id from public.trabalhos where titulo = 'Tese da Bia') trab_bia,
  (select id from public.trabalhos where titulo = 'Dissertação da Ana') trab_ana;
grant select on _ids to authenticated;
select pg_temp.como('bia');
select pg_temp.barrado($$insert into public.textos (trabalho, parte, titulo) select trab_bia, parte_ana, 'x' from _ids$$,
  'não dá para pôr texto em parte de outro trabalho');
select pg_temp.barrado($$insert into public.partes (trabalho, nome) select trab_ana, 'x' from _ids$$,
  'outra dona não cria parte no trabalho da Ana');

-- ---------- Capas (armazenamento) ----------
reset role;
select pg_temp.ok((select not public from storage.buckets where id = 'capas'), 'balde de capas é privado');
select pg_temp.como('ana');
insert into storage.objects (bucket_id, name) select 'capas', trab_ana || '/capa1.jpg' from _ids;
select pg_temp.ok((select count(*) = 1 from storage.objects), 'dona envia e vê capa');
select pg_temp.como('ori');
select pg_temp.ok((select count(*) = 1 from storage.objects), 'leitora vê capa');
select pg_temp.barrado($$insert into storage.objects (bucket_id, name) select 'capas', trab_ana || '/x.jpg' from _ids$$, 'leitora não envia capa');
select pg_temp.barrado($$delete from storage.objects$$, 'leitora não apaga capa');
select pg_temp.como('eve');
select pg_temp.ok((select count(*) = 0 from storage.objects), 'estranha não vê capas');
select pg_temp.barrado($$insert into storage.objects (bucket_id, name) select 'capas', trab_ana || '/x.jpg' from _ids$$, 'estranha não envia capa');
select pg_temp.barrado($$insert into storage.objects (bucket_id, name) values ('capas', 'nao-e-uuid/x.jpg')$$, 'caminho inválido é recusado');
select pg_temp.como('bia');
select pg_temp.ok((select count(*) = 0 from storage.objects), 'outra dona não vê capas da Ana');

-- ---------- Importar backup ----------
select pg_temp.como('ana');
select public.importar((select trab_ana from _ids), $j${
  "titulo": "Dissertação importada",
  "partes": [{"ref":"p1","nome":"Parte A","descricao":"desc"},{"ref":"p2","nome":"Parte B"}],
  "textos": [{"parte_ref":"p2","titulo":"T1","autor":"X","status":"lendo","prioridade":"alta","fichado":true,"tipo":"artigo","link":"https://doi.org/10.1/x"},
             {"parte_ref":"p2","titulo":"T3","link":"javascript:alert(1)"},
             {"parte_ref":"p1","titulo":"T2"},
             {"parte_ref":"sumiu","titulo":"órfão"}]}$j$);
select pg_temp.ok((select titulo = 'Dissertação importada' from public.trabalhos), 'importar troca o título');
select pg_temp.ok((select string_agg(nome, ',' order by posicao) = 'Parte A,Parte B' from public.partes), 'importar recria partes na ordem');
select pg_temp.ok((select count(*) = 3 from public.textos), 'importar recria textos (ignora órfão)');
select pg_temp.ok((select link = 'https://doi.org/10.1/x' from public.textos where titulo = 'T1'), 'importar traz o link');
select pg_temp.ok((select link = '' from public.textos where titulo = 'T3'), 'importar descarta link perigoso');
select pg_temp.ok((select p.nome = 'Parte B' and t.status = 'lendo' and t.fichado from public.textos t join public.partes p on p.id = t.parte where t.titulo = 'T1'),
  'texto importado na parte certa');
-- importação com erro no meio não muda nada
do $$ begin
  perform public.importar((select trab_ana from _ids), '{"partes":[{"ref":"a","nome":"Nova"}],"textos":[{"parte_ref":"a","titulo":"x","status":"errado"}]}');
  raise exception 'FALHOU: importação inválida passou';
exception when check_violation then raise notice 'ok  importação inválida é recusada';
end $$;
select pg_temp.ok((select count(*) = 2 from public.partes), 'importação recusada não altera nada');

-- ---------- Remover acesso ----------
delete from public.acessos where email = 'ori@exemplo.com';
select pg_temp.como('ori');
select pg_temp.ok((select count(*) = 0 from public.trabalhos), 'leitora removida deixa de ver o trabalho');
select pg_temp.ok((select count(*) = 0 from public.partes), 'leitora removida deixa de ver as partes');
select pg_temp.ok((select count(*) = 0 from storage.objects), 'leitora removida deixa de ver as capas');

-- ---------- Visitante sem login ----------
reset role; set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.barrado($$select * from public.partes$$, 'sem login não lê partes');
select pg_temp.barrado($$select * from public.textos$$, 'sem login não lê textos');

-- ---------- Barreira de cadastro ----------
reset role;
set role supabase_auth_admin;
select pg_temp.ok(public.barreira_cadastro('{"user":{"email":"ANA@exemplo.com"}}') = '{}'::jsonb, 'barreira deixa a dona entrar');
select pg_temp.ok(public.barreira_cadastro('{"user":{"email":"eve@exemplo.com"}}') ? 'error', 'barreira barra estranha');
reset role;
select pg_temp.como('ana');
insert into public.acessos select trab_ana, 'nova@exemplo.com' from _ids;
reset role; set role supabase_auth_admin;
select pg_temp.ok(public.barreira_cadastro('{"user":{"email":"nova@exemplo.com"}}') = '{}'::jsonb, 'barreira deixa leitora autorizada criar conta');
reset role;
\echo 'TODOS OS TESTES DO BANCO PASSARAM'
