#!/usr/bin/env bash
# Cria um banco temporário, imita o Supabase, aplica supabase.sql e roda os testes.
# Uso: PGHOST=... PGPORT=... PGUSER=postgres testes/rodar_testes_banco.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=mapa_teste
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
for r in anon authenticated supabase_auth_admin; do psql -q -d postgres -c "drop role if exists $r" 2>/dev/null || true; done
psql -q -v ON_ERROR_STOP=1 -d $DB -f testes/stub_supabase.sql
echo "--- 1) script sem trocar o e-mail deve parar com aviso"
SAIDA=$(psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase.sql 2>&1 || true)
if grep -q 'Troque COLOQUE-SEU-EMAIL-AQUI' <<<"$SAIDA"; then echo "ok  aviso exibido"; else echo "FALHOU: sem aviso"; exit 1; fi
echo "--- 2) script com e-mail, duas vezes (deve poder repetir)"
sed "s/COLOQUE-SEU-EMAIL-AQUI/Ana@Exemplo.com/" supabase.sql > /tmp/_mapa.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f /tmp/_mapa.sql
psql -q -v ON_ERROR_STOP=1 -d $DB -f /tmp/_mapa.sql
echo "--- 3) regras de acesso"
psql -q -v ON_ERROR_STOP=1 -d $DB -f testes/testes_rls.sql 2>&1 | sed 's/^psql:[^:]*:[0-9]*: NOTICE:  //'
