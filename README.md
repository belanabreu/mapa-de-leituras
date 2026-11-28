# Mapa de leituras

Site para acompanhar as leituras de um trabalho acadêmico: cada parte do trabalho é uma "prateleira" com as capas dos textos, o status de leitura, a prioridade e o fichamento.

- **Telas:** HTML + JavaScript puro, sem etapa de compilação, publicado pelo GitHub Pages.
- **Dados, login e capas:** Supabase, com Postgres + Row Level Security e armazenamento privado.
- **Guia passo a passo (publicar, dar acesso, backup):** [GUIA.md](GUIA.md)

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html`, `estilo.css`, `app.js` | O site |
| `config.js` | Endereço e chave **pública** do Supabase (preencher) |
| `supabase.sql` | Tabelas, regras de acesso, armazenamento das capas e barreira de cadastro |
| `vendor/supabase-2.118.0.js` | Biblioteca oficial `@supabase/supabase-js` (cópia local, licença MIT em `vendor/supabase-LICENSE`) |
| `testes/` | Testes automáticos do banco e da interface |

## Testes

```bash
# Regras do banco (precisa de um Postgres local; aponte PGHOST/PGPORT/PGUSER para ele)
testes/rodar_testes_banco.sh

# Interface, com um Supabase falso (precisa do Playwright)
node testes/testar_site.js
```
