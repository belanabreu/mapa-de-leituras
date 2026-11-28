# Guia do Mapa de leituras

Este guia explica, passo a passo, como colocar o site no ar, como entrar no celular e no computador, como fazer backup e, se um dia precisar, como dar acesso de leitura a outra pessoa. Nada aqui exige programar.

**Como funciona:** o site (as telas) fica no **GitHub Pages**, de graça. Os seus dados (partes, textos e capas) ficam no **Supabase**, protegidos por **e-mail e senha**.

> **O que é público e o que é privado?** O *código* do site fica num repositório público do GitHub, e isso é normal e seguro. Os *dados* só aparecem para quem entra com e-mail e senha autorizados. Quem abre o site sem login vê apenas a tela de entrar.

---

## Parte A — Publicar o site (só uma vez)

### A1. Repositório no GitHub
No GitHub, clique em **+ → New repository**, dê o nome `mapa-de-leituras`, marque **Public**, não marque mais nada e clique em **Create repository**. *(Já feito.)*

### A2. Projeto no Supabase
Em **supabase.com**, clique em **Start your project**, depois em **New project**. Use o nome `mapa-de-leituras`, gere e guarde a senha do banco, escolha a região **South America (São Paulo)** e o plano **Free**. *(Já feito.)*

### A3. Banco de dados
1. Abra `supabase.sql` no GitHub e clique no botão **Copy raw file**.
2. No Supabase, abra o **SQL Editor** e cole o texto.
3. Troque `COLOQUE-SEU-EMAIL-AQUI` pelo seu e-mail, mantendo as aspas simples.
4. Clique em **Run**. Deve aparecer "Success". *(Já feito.)*

### A4. Criar a sua conta (e-mail e senha)
1. No Supabase, menu da esquerda: **Authentication → Users**.
2. Clique em **Add user** e depois em **Create new user**.
3. **Email:** o **mesmo** e-mail que você colocou no passo A3.
4. **Password:** escolha uma senha com pelo menos 8 caracteres e anote num lugar seguro.
5. Deixe marcado **Auto Confirm User**.
6. Clique em **Create user**.

### A5. Desligar o cadastro público
Isso impede que qualquer outra pessoa crie conta no seu projeto.
1. **Authentication → Sign In / Providers** (em algumas versões: **Authentication → Settings**).
2. Desligue a chave **Allow new users to sign up** ("Permitir que novos usuários se cadastrem").
3. Clique em **Save**.

### A6. Endereço e chave pública
1. No Supabase, clique em **Connect** no topo, ou vá em **Project Settings → API Keys**.
2. Copie o **Project URL** (`https://….supabase.co`) e a chave **publishable** (`sb_publishable_…`). Se só houver a antiga, use a **anon public** (`eyJ…`).
3. ⚠️ **Nunca** use a chave **secret** nem a **service_role**.
4. Essas duas informações vão no arquivo `config.js`. No GitHub, abra o arquivo, clique no **lápis**, cole os dois valores entre as aspas e clique em **Commit changes**.

### A7. Colocar o site no ar (GitHub Pages)
1. No repositório do GitHub, vá em **Settings → Pages**.
2. Em **Source**, escolha **Deploy from a branch**. Em **Branch**, escolha **main** e **/ (root)**. Clique em **Save**.
3. Depois de 1 a 3 minutos, o site fica em: **https://belanabreu.github.io/mapa-de-leituras/**

### A8. Endereço do site no Supabase (para o "Esqueci minha senha")
1. **Authentication → URL Configuration**.
2. Em **Site URL**, coloque `https://belanabreu.github.io/mapa-de-leituras/`.
3. Em **Redirect URLs**, clique em **Add URL** e cole o mesmo endereço. Salve.

### A9. Entrar no computador e no celular
1. Abra **https://belanabreu.github.io/mapa-de-leituras/**.
2. Digite o seu e-mail e a sua senha e clique em **Entrar**.
3. Se o navegador oferecer **salvar a senha**, aceite.
4. Faça o mesmo no navegador do celular (Chrome ou Safari). Dica: no celular, toque em **Compartilhar → Adicionar à tela de início** para ter um ícone do site, como se fosse um app.

Cada aparelho continua conectado. Não é preciso entrar toda vez, e os dois mostram sempre os mesmos dados.

### Esqueci minha senha
Na tela de entrar, toque em **Esqueci minha senha**, digite o seu e-mail e abra o link que chegar **no mesmo navegador** em que você pediu. O site vai pedir uma senha nova.
Se o e-mail não chegar (olhe o spam), há outro caminho: no Supabase, vá em **Authentication → Users**, clique no seu usuário e escolha **Send password recovery**, ou apague o usuário e crie de novo com o passo A4. Seus dados **não** se perdem, porque estão ligados ao trabalho e não à senha.

### Capas
Ao digitar o **título** e o **autor(a)** de um texto, o site procura a capa sozinho no **Google Livros** e na **Open Library**.
- Se a capa não for a certa, clique em **Outra opção** para ver a próxima.
- Se não quiser imagem, clique em **Remover imagem**. Fica a capa gerada com o título.
- Também dá para enviar uma foto sua em **Ou envie uma foto/imagem sua**.
- Para textos sem capa, abra **Editar detalhes e capa**: o site procura de novo. Se quiser, use o botão **Buscar capa na internet**.

Artigos raramente têm capa na internet. Para eles, a capa gerada com o título é o normal.

---

## Parte B — Backup

### Fazer backup (recomendo uma vez por mês)
1. No site, clique em **Configurações → Exportar backup (JSON)**.
2. Um arquivo `mapa-de-leituras-AAAA-MM-DD.json` é baixado, com **tudo**: partes, textos e imagens das capas.
3. Guarde o arquivo em mais de um lugar, por exemplo no Google Drive e num e-mail para você mesma.

### Restaurar um backup
1. Clique em **Configurações → Importar backup…** e escolha o arquivo.
2. O site mostra o que vai ser substituído. Confirme em **Substituir tudo**.
3. Se der erro no meio, **nada** é alterado.

O importador também aceita os dados do seu `index.html` antigo.

---

## Parte C — Dar acesso de leitura a outra pessoa (se um dia precisar)

1. No site, clique em **Configurações**, digite o e-mail da pessoa e clique em **Dar acesso de leitura**.
2. No Supabase, crie uma conta para ela, como no passo **A4**: **Authentication → Users → Add user → Create new user**, com o e-mail dela, uma senha e **Auto Confirm User** marcado.
3. Mande para ela o endereço do site e a senha. Ela poderá ver tudo, mas não poderá mudar nada.

Para tirar o acesso, clique em **Configurações → Remover** ao lado do e-mail. Se quiser, apague também o usuário em **Authentication → Users**.

> O "Esqueci minha senha" de outras pessoas só funciona depois de configurar um envio de e-mail próprio (SMTP) no Supabase, porque o envio de fábrica só entrega para você. Enquanto isso, se ela esquecer a senha, apague e recrie o usuário dela no Supabase.

---

## Parte D — Bom saber

- **Pausa do plano gratuito:** o Supabase **pausa o projeto depois de 7 dias sem nenhum acesso**. Os dados não se perdem. Se o site parar de carregar, entre em supabase.com, abra o projeto e clique em **Restore project**.
- **Limites do plano gratuito:** 500 MB de banco e 1 GB de arquivos, muito mais do que este site vai usar. As capas são reduzidas automaticamente antes do envio.
- **Segurança:** as regras de acesso estão dentro do banco (`supabase.sql`). Mesmo quem copiar o código do site não vê nada sem e-mail e senha autorizados.

## Parte E — Problemas comuns

| O que aparece | O que fazer |
|---|---|
| "Falta configurar" | O `config.js` ainda não foi preenchido (passo A6). |
| "E-mail ou senha incorretos" | Confira o e-mail e a senha. Se precisar, use "Esqueci minha senha". |
| "Sem acesso" depois de entrar | A conta criada no passo A4 tem um e-mail diferente do que foi usado no passo A3. Rode o `supabase.sql` de novo com o e-mail certo. |
| O link de "Esqueci minha senha" dá erro | Peça um novo e abra o link **no mesmo navegador** em que fez o pedido. Confira também o passo A8. |
| O site não carrega nada | O projeto pode estar pausado (veja a Parte D). |
