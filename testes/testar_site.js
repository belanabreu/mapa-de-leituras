// Teste automático da interface com um Supabase falso (testes/mock-supabase.js).
// Uso: node testes/testar_site.js   (precisa do Playwright instalado)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = process.env.SAIDA || path.join(ROOT, 'testes', 'saida');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/config.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end("window.MAPA_CONFIG={supabaseUrl:'https://teste.supabase.co',supabaseKey:'chave-de-teste'}"); }
  if (p.startsWith('/vendor/supabase')) p = '/testes/mock-supabase.js';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

let passou = 0;
function ok(c, msg) { if (!c) throw new Error('FALHOU: ' + msg); passou++; console.log('ok ', msg); }

(async () => {
  await new Promise(r => server.listen(0, r));
  const URL = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  // Serviços de capas falsos (Google Livros e Open Library)
  const PIX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const buscas = [];
  await ctx.route('https://www.googleapis.com/books/**', r => { const q = new (require('url').URL)(r.request().url()).searchParams.get('q'); buscas.push(q);
    const items = /Room/.test(q) ? [{ volumeInfo: { imageLinks: { thumbnail: 'http://books.google.com/capa-room.png?x=1&edge=curl' } } }, { volumeInfo: { imageLinks: { thumbnail: 'http://books.google.com/capa-room-2.png' } } }] : [];
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items }) }); });
  await ctx.route('https://openlibrary.org/**', r => { const t = new (require('url').URL)(r.request().url()).searchParams.get('title');
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ docs: /Room/.test(t) ? [{ cover_i: 111 }] : [] }) }); });
  await ctx.route('https://books.google.com/**', r => r.fulfill({ contentType: 'image/png', body: fs.readFileSync(path.join(OUT, 'capa-teste.png')) }));
  await ctx.route('https://covers.openlibrary.org/**', r => r.fulfill({ contentType: 'image/png', body: PIX }));  // 1x1: deve ser descartada
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', e => erros.push(e.message));
  page.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
  const txt = () => page.locator('#app').innerText();

  async function login(email, senha = 'senha1234') {
    await page.goto(URL);
    await page.fill('#lemail', email); await page.fill('#lsenha', senha); await page.click('#loginform [type=submit]');
  }
  async function sair() { await page.goto(URL + 'testes/exemplo-formato-antigo.json'); await page.evaluate(() => localStorage.removeItem('mock-user')); }

  // 1. Tela de login; nada do trabalho aparece sem entrar
  await page.goto(URL);
  await page.waitForSelector('#loginform');
  ok(/Acesso restrito/.test(await txt()), 'sem login aparece só a tela de entrar');

  // 2. Senha errada
  await page.fill('#lemail', 'ana@exemplo.com'); await page.fill('#lsenha', 'errada'); await page.click('#loginform [type=submit]');
  await page.waitForFunction(() => document.getElementById('lerr').textContent);
  ok(/E-mail ou senha incorretos/.test(await page.textContent('#lerr')), 'senha errada mostra aviso em português');

  // 2b. Esqueci minha senha
  await page.click('[data-a=esqueci]'); await page.fill('#lemail', 'ana@exemplo.com'); await page.click('#loginform [type=submit]');
  await page.waitForSelector('text=neste mesmo navegador');
  ok(/\?recuperar=1$/.test((await page.evaluate(() => window.__reset))[1]), 'esqueci a senha envia link de volta ao site');
  await page.click('[data-a=voltar]'); await page.waitForSelector('#lsenha');

  // 3. Dona entra e o site começa vazio
  await login('ana@exemplo.com');
  await page.waitForSelector('text=Nenhuma parte ainda');
  ok(/Meu trabalho/.test(await txt()), 'dona entra e o trabalho começa vazio');

  // 4. Renomear trabalho
  await page.click('[data-a=title]'); await page.fill('[name=t]', 'Dissertação da Ana'); await page.click('#form [type=submit]');
  await page.waitForSelector('h1:has-text("Dissertação da Ana")');
  ok(true, 'renomear trabalho');

  // 5. Criar partes
  for (const [nome, desc] of [['Introdução', 'Panorama'], ['Capítulo 1', ''], ['Conclusão', '']]) {
    await page.goto(URL + '#'); await page.click('[data-a=newpart]');
    await page.fill('[name=name]', nome); await page.fill('[name=desc]', desc); await page.click('#form [type=submit]');
    await page.waitForSelector(`h1:has-text("${nome}")`);
  }
  ok(true, 'criar três partes (abre a página da parte criada)');

  // 6. Adicionar textos na Conclusão (estamos nela), um com capa
  const png = path.join(OUT, 'capa-teste.png');
  const shot = await (await browser.newPage()).evaluate(() => { const c = document.createElement('canvas'); c.width = 200; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 200, 300); g.fillStyle = '#fff'; g.font = '40px serif'; g.fillText('CAPA', 40, 160); return c.toDataURL('image/png'); });
  fs.writeFileSync(png, Buffer.from(shot.split(',')[1], 'base64'));
  async function addText(o, capa) {
    await page.click('[data-a=newtext]');
    await page.fill('[name=title]', o.title); await page.fill('[name=author]', o.author || '');
    if (o.kind) await page.selectOption('[name=kind]', o.kind);
    if (o.year) await page.fill('[name=year]', o.year);
    if (o.link) await page.fill('[name=link]', o.link);
    if (o.status) await page.selectOption('[name=status]', o.status);
    if (o.prio) await page.selectOption('[name=prio]', o.prio);
    if (capa) { await page.setInputFiles('#cvfile', capa); await page.waitForSelector('text=Imagem pronta'); }
    await page.click('#form [type=submit]');
    await page.waitForSelector(`article h3:has-text("${o.title}")`);
  }
  await addText({ title: 'Mrs Dalloway', author: 'Virginia Woolf', year: '1925', prio: 'alta', link: 'www.exemplo.com/dalloway' }, png);
  const lk = page.locator('article', { hasText: 'Mrs Dalloway' }).locator('a.linkout');
  ok(await lk.getAttribute('href') === 'https://www.exemplo.com/dalloway' && await lk.getAttribute('target') === '_blank', 'link salvo (completa https://) e abre em nova aba');
  await addText({ title: 'Literary History as a Challenge', author: 'Hans Robert Jauss', kind: 'artigo', prio: 'baixa' });
  ok(!/Dalloway/.test(buscas.join()), 'enviar imagem própria cancela a busca automática');
  // capa buscada automaticamente
  await page.click('[data-a=newtext]');
  await page.fill('[name=title]', 'A Room of One’s Own'); await page.fill('[name=author]', 'Virginia Woolf'); await page.selectOption('[name=status]', 'lendo');
  await page.waitForSelector('#cvmsg:has-text("Capa encontrada (Google Livros, opção 1 de 3)")');
  ok(await page.locator('#cvprev img').getAttribute('src') === 'https://books.google.com/capa-room.png?x=1', 'capa encontrada sozinha pelo título e autor');
  await page.locator('dialog').screenshot({ path: path.join(OUT, '7-capa-encontrada.png') });
  await page.click('#cvoutra'); await page.waitForSelector('#cvmsg:has-text("opção 2 de 3")');
  ok(/capa-room-2/.test(await page.locator('#cvprev img').getAttribute('src')), '“Outra opção” mostra a próxima capa');
  await page.click('#cvoutra'); await page.waitForSelector('#cvmsg:has-text("opção 1 de 2")');
  ok(/capa-room\.png/.test(await page.locator('#cvprev img').getAttribute('src')), 'imagem vazia (1×1) da Open Library é descartada');
  await page.click('#form [type=submit]');
  await page.waitForSelector('article h3:has-text("A Room")');
  ok(await page.locator('article .cv img').count() === 2, 'capas enviada e encontrada aparecem nas fichas');
  // artigo sem capa na internet
  await page.click('[data-a=newtext]'); await page.fill('[name=title]', 'Teste sem capa'); await page.fill('[name=author]', 'Ninguém');
  await page.waitForSelector('#cvmsg:has-text("Não encontrei capa")');
  ok(await page.locator('#cvprev img').count() === 0, 'sem resultado: fica a capa gerada');
  await page.click('#cancel');
  const ordem = await page.locator('article h3').allInnerTexts();
  ok(ordem[0] === 'Mrs Dalloway' && ordem[2].startsWith('Literary'), 'fichas ordenadas por prioridade');

  // 7. Mudar status, prioridade e fichamento direto na ficha
  const fichaJauss = page.locator('article', { hasText: 'Jauss' });
  await fichaJauss.locator('[data-f=status]').selectOption('lido');
  await page.waitForSelector('#sv:has-text("Salvo")');
  await page.locator('article', { hasText: 'Jauss' }).locator('[data-f=fich]').check();
  await page.waitForSelector('#sv:has-text("Salvo")');
  await page.locator('article', { hasText: 'Jauss' }).locator('[data-f=prio]').selectOption('alta');
  await page.waitForSelector('#sv:has-text("Salvo")');
  let db = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-db')));
  const j = db.textos.find(t => t.autor === 'Hans Robert Jauss');
  ok(j.status === 'lido' && j.fichado === true && j.prioridade === 'alta', 'status/fichado/prioridade salvos no banco');

  // 8. Busca e filtros
  await page.fill('#q', 'woolf');
  ok(await page.locator('article').count() === 2, 'busca por autora');
  await page.fill('#q', ''); await page.selectOption('#fst', 'lendo');
  ok(await page.locator('article').count() === 1, 'filtro por status');
  await page.selectOption('#fst', ''); await page.selectOption('#ffi', 'sim');
  ok(await page.locator('article').count() === 1, 'filtro por fichamento');
  await page.selectOption('#ffi', ''); await page.selectOption('#fpr', 'alta');
  ok(await page.locator('article').count() === 2, 'filtro por prioridade');
  await page.selectOption('#fpr', '');

  // 9. Editar texto e mover para outra parte
  await page.locator('article', { hasText: 'A Room' }).locator('[data-edit]').click();
  ok(await page.locator('#cvprev img').count() === 1, 'editar mostra a capa salva');
  await page.click('#cvdel');
  ok(await page.locator('#cvprev img').count() === 0, 'remover imagem volta para a capa gerada');
  await page.fill('[name=author]', 'Virginia Woolf ');
  await page.waitForTimeout(1300);
  ok(await page.locator('#cvprev img').count() === 0, 'depois de remover, não busca sozinha de novo');
  await page.click('#cvbusca'); await page.waitForSelector('#cvmsg:has-text("Capa encontrada")');
  ok(await page.locator('#cvprev img').count() === 1, 'botão “Buscar capa na internet” busca de novo');
  await page.fill('[name=venue]', 'Hogarth Press');
  await page.fill('[name=link]', 'javascript:alert(1)'); await page.click('#form [type=submit]');
  ok(/não parece um endereço/.test(await page.textContent('#linkerr')) && await page.locator('dialog[open]').count() === 1, 'link inválido é recusado com aviso');
  await page.fill('[name=link]', 'https://www.hogarth.co.uk/room');
  const introId = db.partes.find(p => p.nome === 'Introdução').id;
  await page.selectOption('[name=part]', introId); await page.click('#form [type=submit]');
  await page.waitForSelector('#sv:has-text("Salvo")');
  ok(await page.locator('article', { hasText: 'A Room' }).count() === 0, 'texto movido sai desta parte');

  // 10. Excluir texto pede confirmação
  await page.locator('article', { hasText: 'Jauss' }).locator('[data-edit]').click();
  await page.click('#del');
  ok(await page.locator('#del:has-text("Clique de novo")').count() === 1 && await page.locator('dialog[open]').count() === 1, 'excluir pede um segundo clique');
  await page.click('#del'); await page.waitForSelector('#sv:has-text("Salvo")');
  ok(await page.locator('article', { hasText: 'Jauss' }).count() === 0, 'texto excluído');

  // 11. Reordenar partes: Conclusão sobe para o topo
  await page.click('[data-a=editpart]'); await page.click('#up'); await page.waitForSelector('#sv:has-text("Salvo")');
  await page.click('[data-a=editpart]'); await page.click('#up'); await page.waitForSelector('#sv:has-text("Salvo")');
  await page.goto(URL + '#'); await page.reload();
  await page.waitForSelector('.shelf');
  const prat = await page.locator('.shelf h3').allInnerTexts();
  ok(prat.join('|') === 'Conclusão|Introdução|Capítulo 1', 'ordem das partes salva e mantida depois de recarregar');
  ok(/3\s*textos no total/.test((await txt()).replace(/\n/g, ' ')) || await page.locator('.stat b').first().innerText() === '2', 'resumo geral');
  await page.screenshot({ path: path.join(OUT, '1-inicio-dona.png'), fullPage: true });

  // 12. Configurações: dar acesso de leitura
  await page.click('a[href="#config"]');
  await page.fill('#addemail', 'Ori@Exemplo.com'); await page.click('#addform [type=submit]');
  await page.waitForSelector('.people li:has-text("ori@exemplo.com")');
  ok(true, 'dona dá acesso de leitura por e-mail');
  await page.screenshot({ path: path.join(OUT, '2-configuracoes.png'), fullPage: true });

  // 13. Exportar backup
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-a=exportar]')]);
  const bk = path.join(OUT, 'backup.json'); await dl.saveAs(bk);
  const B = JSON.parse(fs.readFileSync(bk, 'utf8'));
  ok(B.parts.length === 3 && B.texts.length === 2 && B.title === 'Dissertação da Ana', 'backup tem partes, textos e título');
  ok(B.texts.some(t => /^data:image\/jpeg;base64,/.test(t.cover)), 'backup inclui a imagem da capa enviada');
  ok(B.texts.some(t => t.cover === 'https://books.google.com/capa-room.png?x=1'), 'backup guarda o link da capa da internet');
  ok(B.texts.some(t => t.link === 'https://www.exemplo.com/dalloway'), 'backup guarda o link do texto');

  // 14. Leitora entra: vê tudo, não edita
  await sair(); await login('ori@exemplo.com');
  await page.waitForSelector('.shelf');
  ok(/Acesso somente leitura/.test(await txt()), 'leitora vê o aviso de somente leitura');
  ok(await page.locator('[data-a=newpart], [data-a=title], a[href="#config"]').count() === 0, 'leitora não vê botões de edição');
  await page.click('.shelf:has-text("Conclusão")');
  await page.waitForSelector('article');
  ok(await page.locator('article select, article input, [data-edit], [data-a=newtext]').count() === 0, 'ficha da leitora sem campos editáveis');
  ok(await page.locator('article .cv img').count() === 1, 'leitora vê a capa');
  ok(await page.locator('article a.linkout').count() === 1, 'leitora vê o link');
  await page.goto(URL + '#config'); await page.waitForSelector('.shelf');
  ok(!/Configurações/.test(await page.locator('h1').innerText()), 'leitora não abre configurações');
  await page.screenshot({ path: path.join(OUT, '3-leitora.png'), fullPage: true });

  // 15. Estranha
  await sair(); await login('eve@exemplo.com');
  await page.waitForSelector('text=Sem acesso');
  ok(!/Conclusão|Introdução|Dissertação/.test(await txt()), 'estranha não vê nada do trabalho');
  await page.click('[data-a=sair]'); await page.waitForSelector('#loginform');
  ok(true, 'botão sair volta para o login');

  // 16. Voltando do link "esqueci minha senha": cria senha nova e entra com ela
  await login('ana@exemplo.com'); await page.waitForSelector('.shelf');
  await page.goto(URL + '?recuperar=1&code=abc'); await page.waitForSelector('#senhaform');
  ok(await page.evaluate(() => location.search === ''), 'código do link some do endereço');
  await page.fill('#ns1', 'nova-senha-1'); await page.fill('#ns2', 'outra-coisa'); await page.click('#senhaform [type=submit]');
  ok(/não são iguais/.test(await page.textContent('#lerr')), 'senhas diferentes são recusadas');
  await page.fill('#ns2', 'nova-senha-1'); await page.click('#senhaform [type=submit]');
  await page.waitForSelector('.shelf');
  await sair(); await login('ana@exemplo.com', 'nova-senha-1'); await page.waitForSelector('.shelf');
  ok(true, 'nova senha funciona');
  await page.evaluate(() => localStorage.removeItem('mock-senhas'));
  await sair(); await page.goto(URL); await page.waitForSelector('#loginform');

  // 17. Dona remove o acesso
  await login('ana@exemplo.com'); await page.waitForSelector('.shelf');
  await page.goto(URL + '#config'); await page.waitForSelector('.people');
  await page.click('[data-rm="ori@exemplo.com"]'); await page.click('[data-rm="ori@exemplo.com"]');
  await page.waitForSelector('text=Ninguém além de você');
  ok(true, 'remover acesso (com confirmação)');

  // 18. Importar arquivo no formato do index.html antigo
  await page.setInputFiles('#impfile', path.join(__dirname, 'exemplo-formato-antigo.json'));
  await page.waitForSelector('dialog[open]:has-text("Importar backup?")');
  ok(/4 partes e 7 textos/.test(await page.locator('dialog').innerText()), 'importar mostra o que vai acontecer');
  await page.click('#cancel');
  db = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-db')));
  ok(db.partes.length === 3, 'cancelar importação não muda nada');
  await page.setInputFiles('#impfile', path.join(__dirname, 'exemplo-formato-antigo.json'));
  await page.click('#form [type=submit]');
  await page.waitForSelector('#toast:has-text("Backup importado")');
  await page.goto(URL + '#'); await page.waitForSelector('.shelf');
  ok((await page.locator('.shelf').count()) === 4 && /Minha dissertação/.test(await txt()), 'importar arquivo antigo: 4 partes e título');
  db = await page.evaluate(() => JSON.parse(localStorage.getItem('mock-db')));
  ok(db.textos.length === 7 && Object.keys(db.files).length === 0, 'textos importados e capa antiga apagada do armazenamento');

  // 19. Restaurar o backup exportado (com capa)
  await page.goto(URL + '#config'); await page.waitForSelector('#impfile', { state: 'attached' });
  await page.evaluate(() => document.getElementById('toast').textContent = '');
  await page.setInputFiles('#impfile', bk); await page.click('#form [type=submit]');
  await page.waitForSelector('#toast:has-text("Backup importado")');
  await page.goto(URL + '#'); await page.waitForSelector('.shelf');
  ok((await page.locator('.shelf h3').allInnerTexts()).join('|') === 'Conclusão|Introdução|Capítulo 1', 'backup restaurado com a ordem certa');
  ok(await page.locator('.shelf .cv img').count() === 2, 'capas restauradas do backup (enviada e da internet)');

  // 20. Excluir parte com textos pede confirmação explicando
  await page.click('.shelf:has-text("Introdução")'); await page.waitForSelector('article');
  await page.click('[data-a=editpart]'); await page.click('#del');
  ok(/apaga também 1 texto/.test(await page.locator('#del').innerText()), 'excluir parte avisa quantos textos serão apagados');
  await page.click('#del'); await page.waitForSelector('.shelf');
  ok(await page.locator('.shelf').count() === 2, 'parte excluída');

  // 21. Celular e modo escuro
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload(); await page.waitForSelector('.shelf');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'celular: sem rolagem lateral na página inicial');
  await page.screenshot({ path: path.join(OUT, '4-celular.png'), fullPage: true });
  await page.click('.shelf:has-text("Conclusão")'); await page.waitForSelector('article');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'celular: sem rolagem lateral na parte');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: path.join(OUT, '5-celular-escuro.png'), fullPage: true });
  await page.goto(URL + '#config'); await page.waitForSelector('.panel');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'celular: sem rolagem lateral nas configurações');
  await page.evaluate(() => localStorage.removeItem('mock-user')); await page.goto(URL); await page.waitForSelector('#loginform');
  await page.screenshot({ path: path.join(OUT, '6-login-celular.png') });

  ok(erros.length === 0, 'nenhum erro no console' + (erros.length ? ': ' + erros.join(' | ') : ''));
  console.log(`\nTODOS OS ${passou} TESTES DA INTERFACE PASSARAM`);
  await browser.close(); server.close();
})().catch(async e => { console.error(e); process.exit(1); });
