# Guia do Mapa de leituras

Este guia explica, passo a passo, como colocar o site no ar, como dar acesso de leitura a outra pessoa e como fazer backup. Nada aqui exige programar: são cadastros, cópias e cliques.

**Como o site funciona, em uma frase:** o site (as telas) fica hospedado de graça no **GitHub Pages**, e os seus dados (partes, textos e capas) ficam guardados no **Supabase**, protegidos por login.

> **O que é público e o que é privado?**
> O *código* do site fica num repositório público do GitHub, e isso é normal e seguro. Os *dados* (títulos, autores, capas) ficam no Supabase e só aparecem para quem entra com um e-mail autorizado. Quem abre o site sem login vê apenas a tela de entrar.

---

## Parte A — Publicar o site (só uma vez)

São cerca de 30 a 40 minutos no total.

### A1. Criar o projeto no Supabase

1. Acesse **supabase.com** e clique em **Start your project**. Crie a conta com o seu GitHub ou com o seu e-mail.
2. Clique em **New project**.
   - **Name:** `mapa-de-leituras`
   - **Database Password:** clique em **Generate a password** e guarde essa senha num lugar seguro. O site não usa essa senha, mas ela é sua.
   - **Region:** escolha **South America (São Paulo)**.
   - Plano: **Free**.
3. Clique em **Create new project** e espere 1 a 2 minutos até ele ficar pronto.

### A2. Criar o banco de dados (colar um arquivo)

1. No menu da esquerda do Supabase, clique em **SQL Editor**.
2. Abra o arquivo **`supabase.sql`** deste projeto, selecione tudo (Ctrl+A ou Cmd+A) e copie.
3. Cole no SQL Editor.
4. **Importante:** perto do topo há a linha
   `insert into public.donas (email) values (lower(trim('COLOQUE-SEU-EMAIL-AQUI')))`.
   Troque `COLOQUE-SEU-EMAIL-AQUI` pelo **seu e-mail**, aquele que você vai usar para entrar no site. Mantenha as aspas simples em volta.
5. Clique em **Run** (canto inferior direito).
6. Deve aparecer **"Success. No rows returned"**.
   - Se aparecer *"Troque COLOQUE-SEU-EMAIL-AQUI…"*, você esqueceu o passo 4. Corrija e clique em **Run** de novo.
   - Pode rodar o script de novo quantas vezes quiser: ele não apaga nada.
   - Se aparecer um aviso sobre "destructive operations", pode confirmar. O script só *recria regras*, sem apagar dados.

### A3. Fazer o e-mail de login mostrar também um código

O site manda um link e um código de 6 dígitos. O código é útil no celular, quando o link abre num navegador diferente. Para o código aparecer no e-mail:

1. No Supabase, vá em **Authentication → Emails** (em algumas versões: **Authentication → Email Templates**).
2. Abra o modelo **Magic Link**. Troque o **Subject** por `Seu acesso ao Mapa de leituras` e o corpo (**Message body**) por:

   ```html
   <h2>Mapa de leituras</h2>
   <p>Seu código de acesso é: <strong style="font-size:22px">{{ .Token }}</strong></p>
   <p>Ou clique no link para entrar: <a href="{{ .ConfirmationURL }}">Entrar no Mapa de leituras</a></p>
   <p>Se não foi você que pediu, ignore este e-mail.</p>
   ```

3. Clique em **Save**.
4. Faça o mesmo no modelo **Confirm signup**. Esse é o modelo usado no **primeiro** acesso de cada pessoa.

### A4. Pegar o endereço e a chave pública do Supabase

1. No Supabase, clique no botão **Connect** no topo da página, ou vá em **Project Settings → API Keys**.
2. Copie duas informações:
   - o **Project URL**, algo como `https://abcdefghij.supabase.co`;
   - a chave **publishable**, que começa com `sb_publishable_…`. Se você só encontrar a chave antiga, use a **anon public**, que começa com `eyJ…`.
3. ⚠️ **Nunca** copie a chave **secret** nem a **service_role**. Elas dão acesso total e não podem ir para o site.

Essas duas informações são públicas por natureza, então você pode colar as duas aqui no chat para eu preencher o `config.js`. Se preferir fazer sozinha, veja o passo A6.

### A5. Criar o repositório no GitHub

1. Entre em **github.com** com a sua conta (`belanabreu`).
2. Clique no **+** no canto superior direito e depois em **New repository**.
   - **Repository name:** `mapa-de-leituras`
   - Marque **Public**. O GitHub Pages gratuito exige repositório público; os dados continuam privados no Supabase.
   - **Não** marque "Add a README" nem nenhuma outra opção. O repositório precisa nascer **vazio**.
3. Clique em **Create repository** e me avise. Eu envio o código para lá.

### A6. Preencher o `config.js` (se você mesma for fazer)

1. No GitHub, abra o repositório e clique no arquivo **`config.js`**.
2. Clique no ícone de **lápis** (Edit this file).
3. Troque `COLE-AQUI-O-ENDERECO-DO-PROJETO` pelo Project URL e `COLE-AQUI-A-CHAVE-PUBLICA` pela chave publishable. Mantenha as aspas simples.
4. Clique em **Commit changes…** e depois em **Commit changes** de novo.

### A7. Ligar o GitHub Pages (colocar o site no ar)

1. No repositório, clique em **Settings** (aba no topo) e depois em **Pages** (menu da esquerda).
2. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
3. Em **Branch**, escolha **main** e a pasta **/ (root)**. Clique em **Save**.
4. Espere 1 a 3 minutos e recarregue a página. Vai aparecer: **"Your site is live at `https://belanabreu.github.io/mapa-de-leituras/`"**.

### A8. Avisar ao Supabase qual é o endereço do site

Sem isso, o link do e-mail não leva de volta ao site.

1. No Supabase, vá em **Authentication → URL Configuration**.
2. Em **Site URL**, coloque `https://belanabreu.github.io/mapa-de-leituras/`.
3. Em **Redirect URLs**, clique em **Add URL**, cole o mesmo endereço e salve.

### A9. (Recomendado) Barreira de cadastro

O site já não mostra nada a quem não tem acesso. Esta barreira vai além: impede que estranhos sequer **criem conta**.

1. No Supabase, vá em **Authentication → Hooks** (às vezes aparece como **Auth Hooks**).
2. Procure **Before User Created** e clique em **Add hook** (ou **Enable**).
3. Tipo: **Postgres**. Schema: **public**. Função: **barreira_cadastro**.
4. Salve.

> Não consegui abrir a documentação do Supabase do ambiente onde montei o site, então os nomes dos menus podem estar um pouco diferentes. Se este passo não existir na sua tela ou der erro, **pule-o**. A proteção principal (as regras do banco) já está ativa sem ele.

### A10. Primeiro acesso

1. Abra `https://belanabreu.github.io/mapa-de-leituras/`.
2. Digite o seu e-mail, aquele do passo A2, e clique em **Enviar link de acesso**.
3. Abra o e-mail e clique no link, **ou** digite o código de 6 dígitos no site.
4. O site abre vazio, com o título "Meu trabalho". Clique em **Renomear trabalho** e depois em **+ Nova parte** para começar.

Depois de entrar, o navegador lembra de você e não é preciso fazer login toda vez. Faça o mesmo no celular para ter acesso lá também.

---

## Parte B — Dar acesso "somente leitura" a alguém (ex.: sua orientadora)

### B1. Antes da primeira vez: configurar o envio de e-mails (uma vez só)

O envio de e-mails que vem de fábrica no Supabase **só entrega mensagens para os membros da sua conta no Supabase**, e é limitado a poucos e-mails por hora. Para a sua orientadora receber o código de acesso, conecte o seu Gmail ao Supabase:

1. **Ative a verificação em duas etapas no Google**, se ainda não estiver ativa: **myaccount.google.com → Segurança → Verificação em duas etapas**.
2. Crie uma **senha de app**: acesse **myaccount.google.com/apppasswords**, dê o nome `Supabase` e clique em **Criar**. Aparece uma senha de 16 letras. Copie essa senha. Ela só serve para o Supabase enviar e-mails e não é a senha da sua conta.
3. No Supabase, vá em **Authentication → Emails → SMTP Settings** (ou **Project Settings → Authentication → SMTP**) e ligue **Enable Custom SMTP**:
   - **Sender email:** seu Gmail
   - **Sender name:** `Mapa de leituras`
   - **Host:** `smtp.gmail.com`
   - **Port:** `587`
   - **Username:** seu Gmail
   - **Password:** a senha de app de 16 letras
4. Clique em **Save**.

(Se preferir não usar o Gmail, serviços como o **Brevo** também funcionam e têm plano gratuito. Os campos são os mesmos.)

### B2. Dar o acesso

1. No site, clique em **Configurações** (canto superior direito da página inicial).
2. Em **Acesso somente leitura**, digite o e-mail da pessoa e clique em **Dar acesso de leitura**.
3. Clique em **Copiar endereço** e mande o link do site para ela, junto com o recado: *"Entre com este e-mail; você vai receber um código."*

A pessoa entra com o próprio e-mail, vê todas as partes, textos e capas, com o aviso **"Acesso somente leitura"**, e não consegue mudar nada.

### B3. Tirar o acesso

Em **Configurações**, clique em **Remover** ao lado do e-mail e depois em **Confirmar remoção**. A partir da próxima vez que a pessoa abrir ou recarregar o site, ela não vê mais nada.

---

## Parte C — Backup

### Fazer backup (recomendo uma vez por mês, e antes de qualquer mudança grande)

1. **Configurações → Exportar backup (JSON)**.
2. Um arquivo `mapa-de-leituras-AAAA-MM-DD.json` é baixado. Ele contém **tudo**: título, partes, textos e as imagens das capas.
3. Guarde o arquivo em mais de um lugar: Google Drive, e-mail para você mesma, pen drive.

### Restaurar um backup

1. **Configurações → Importar backup…** e escolha o arquivo `.json`.
2. O site mostra o que vai acontecer, por exemplo: *"vai apagar o que está no site agora (4 partes e 12 textos) e colocar no lugar… 4 partes e 15 textos"*.
3. Clique em **Substituir tudo** para confirmar, ou em **Cancelar**.
4. Se der algum erro no meio, **nada** é alterado.

O importador também aceita os dados do seu `index.html` antigo, no mesmo formato.

---

## Parte D — Bom saber

- **Pausa do plano gratuito:** o Supabase gratuito **pausa o projeto depois de 7 dias sem nenhum acesso**. Os dados não se perdem. Se o site parar de carregar, entre em **supabase.com**, abra o projeto e clique em **Restore project**. Usar o site pelo menos uma vez por semana evita a pausa.
- **Limites do plano gratuito:** 500 MB de banco e 1 GB de arquivos, muito mais do que este site vai usar. As capas são reduzidas automaticamente antes do envio.
- **Ver os dados por dentro:** no Supabase, **Table Editor** mostra as tabelas `partes`, `textos` e `acessos`, e **Storage → capas** mostra as imagens. Evite editar por lá. Use o site.
- **Segurança:** as regras de acesso estão no banco (`supabase.sql`). Mesmo que alguém copie o código do site, sem um e-mail autorizado não vê nada.

## Parte E — Problemas comuns

| O que aparece | O que fazer |
|---|---|
| "Falta configurar" | O `config.js` ainda não foi preenchido (passo A6). |
| "Este e-mail não tem acesso" ao pedir o código | O e-mail não é o do passo A2 nem está na lista de acesso. Confira se foi digitado igual. |
| O e-mail com o código não chega | Olhe a caixa de spam. Para outras pessoas, confira o passo B1. Espere alguns minutos: há limite de envios por hora. |
| "Muitas tentativas seguidas" | Espere uns 15 minutos e tente de novo. |
| O link do e-mail abre uma página de erro | Use o código de 6 dígitos. Confira também o passo A8. |
| "Sem acesso" depois de entrar | Você entrou com um e-mail que não é o da dona nem está na lista de acesso. Clique em **Sair** e entre com o e-mail certo. |
| O site não carrega nada | O projeto pode estar pausado (veja a Parte D). |
