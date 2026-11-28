// Mapa de leituras — versão com login e dados no Supabase.
// O visual e as telas vêm do index.html original; aqui os dados vão para a nuvem.
(() => {
'use strict';

// ---------------------------------------------------------------- constantes
const ST = ['lido', 'lendo', 'a ler'], PR = ['alta', 'média', 'baixa'];
const KD = ['livro', 'artigo', 'capítulo', 'tese/dissertação', 'outro'];
const stCls = { 'lido': 'read', 'lendo': 'reading', 'a ler': 'todo' };
const CLOTH = ['#5e1830','#1f4e5f','#2d5a3d','#6b4423','#3b3561','#7a2e2e','#2f4858','#4a3b2a','#55203f','#244a6e'];
const BUCKET = 'capas', URL_TTL = 6 * 3600;

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return CLOTH[h % CLOTH.length]; };
const prioRank = p => PR.indexOf(p);
const linkSeguro = u => /^https?:\/\/\S+$/i.test(u || '') ? u : '';
// aceita "www.site.com" e completa com https://; devolve null se não for um endereço válido
function normalizarLink(v) {
  v = String(v || '').trim(); if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
  try {
    const u = new URL(v);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || /\s/.test(v) || v.length > 2000) return null;
    return v;
  } catch { return null; }
}
const $ = id => document.getElementById(id);
const app = $('app'), dlg = $('dlg'), form = $('form');

// ---------------------------------------------------------------- estado
let sb = null;            // cliente Supabase
let user = null;          // pessoa logada
let role = null;          // 'dona' | 'leitora'
let S = null;             // { trabalho, parts, texts }
let acessos = [];         // e-mails com acesso de leitura (só para a dona)
const coverUrls = new Map();  // caminho da capa -> link temporário
let F = { q: '', st: '', pr: '', fi: '' };
let saveMsg = '', lastLoad = 0, loginStep = null, recuperando = false;

const canEdit = () => role === 'dona';

// ---------------------------------------------------------------- utilidades
function toast(msg, ms = 3500) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms);
}
function setMsg(m) { saveMsg = m; const e = $('sv'); if (e) e.textContent = m; }
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
function errText(e) {
  const m = String(e && (e.message || e.error_description || e) || '');
  if (/rate|too many|security purposes/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  if (/não tem acesso/i.test(m)) return 'Este e-mail não tem acesso ao Mapa de leituras.';
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(m)) return 'Este e-mail ainda não foi confirmado. No Supabase, crie a conta marcando “Auto Confirm User”.';
  if (/should be different/i.test(m)) return 'A nova senha precisa ser diferente da anterior.';
  if (/password.*(at least|characters|weak)/i.test(m)) return 'Senha fraca: use pelo menos 8 caracteres.';
  if (/expired|invalid.*(otp|token)|token.*(expired|invalid)/i.test(m)) return 'Código inválido ou vencido. Peça um novo.';
  if (/fetch|network|Failed to/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet.';
  return m || 'Algo deu errado.';
}
// Executa uma alteração no banco mostrando "Salvando… / Salvo"; se falhar, recarrega.
async function salvar(fn) {
  setMsg('Salvando…');
  try { await fn(); setMsg('Salvo'); }
  catch (e) { console.error(e); setMsg('Não foi possível salvar'); toast('Não foi possível salvar: ' + errText(e)); await carregar(); }
}

const fromRow = r => ({ id: r.id, part: r.parte, title: r.titulo, author: r.autor, kind: r.tipo, year: r.ano,
  venue: r.veiculo, link: r.link || '', status: r.status, prio: r.prioridade, fich: r.fichado, cover: r.capa });
const toRow = t => ({ parte: t.part, titulo: t.title, autor: t.author, tipo: t.kind, ano: t.year,
  veiculo: t.venue, link: t.link || '', status: t.status, prioridade: t.prio, fichado: !!t.fich, capa: t.cover || '' });
const partFromRow = r => ({ id: r.id, name: r.nome, desc: r.descricao, pos: r.posicao });

// ---------------------------------------------------------------- capas
function coverSrc(t) {
  const c = t.cover || '';
  if (/^(blob:|data:image\/|https:\/\/)/.test(c)) return c;   // pré-visualização local ou capa da internet
  return c ? coverUrls.get(c) || '' : '';
}
function cover(t, dot) {
  const u = coverSrc(t);
  const isArt = t.kind === 'artigo' && !u;
  // o título e o autor ficam por baixo da imagem: se ela não carregar, a capa gerada aparece
  return `<div class="cv${isArt ? ' art' : ''}" style="background:${hue(t.title + t.author)}"><div class="ct">${esc(t.title)}</div><div class="ca">${esc(t.author)}</div>${u ? `<img alt="" referrerpolicy="no-referrer" src="${esc(u)}">` : ''}${dot ? `<span class="dot" style="background:var(--${stCls[t.status]})"></span>` : ''}</div>`;
}
async function assinarCapas(paths) {
  const falta = [...new Set(paths.filter(p => p && !/^https?:/.test(p) && !coverUrls.has(p)))];
  if (!falta.length) return;
  try {
    const r = await q(sb.storage.from(BUCKET).createSignedUrls(falta, URL_TTL));
    for (const x of r || []) if (x.signedUrl) coverUrls.set(x.path, x.signedUrl);
  } catch (e) { console.warn('capas', e); }
}
// Reduz a imagem (largura máx. 480 px) e devolve um Blob JPEG
function shrink(file, w = 480) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, w / im.width), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('imagem')), 'image/jpeg', 0.82);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Não consegui ler essa imagem.')); };
    im.src = url;
  });
}
// Procura capas no Google Livros e na Open Library (os dois ao mesmo tempo)
async function buscarCapas(title, author) {
  const out = [], add = (url, fonte) => { if (url && !out.some(x => x.url === url)) out.push({ url, fonte }); };
  const sinal = () => (AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined);
  const key = (window.MAPA_CONFIG || {}).googleBooksKey;
  const google = (async () => {
    const qy = 'intitle:' + title + (author ? ' inauthor:' + author : '');
    const ps = new URLSearchParams({ q: qy, maxResults: '12', printType: 'books' }); if (key) ps.set('key', key);
    const r = await fetch('https://www.googleapis.com/books/v1/volumes?' + ps, { signal: sinal() });
    if (!r.ok) return [];
    return ((await r.json()).items || []).map(it => { const l = it.volumeInfo && it.volumeInfo.imageLinks; const u = l && (l.thumbnail || l.smallThumbnail); return u ? u.replace(/^http:/, 'https:').replace(/&edge=curl/, '') : null; }).filter(Boolean);
  })().catch(() => []);
  const ol = (async () => {
    const ps = new URLSearchParams({ title, limit: '12', fields: 'cover_i' }); if (author) ps.set('author', author);
    const r = await fetch('https://openlibrary.org/search.json?' + ps, { signal: sinal() });
    if (!r.ok) return [];
    return ((await r.json()).docs || []).filter(d => d.cover_i).map(d => `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg?default=false`);
  })().catch(() => []);
  const [g, o] = await Promise.all([google, ol]);
  g.forEach(u => add(u, 'Google Livros')); o.forEach(u => add(u, 'Open Library'));
  return out.filter(x => x.url.length <= 500);
}
// Confere se a imagem carrega e não é minúscula (alguns serviços devolvem 1×1 quando não há capa)
const imagemOk = url => new Promise(res => { const im = new Image(); im.referrerPolicy = 'no-referrer'; const t = setTimeout(() => res(false), 8000); im.onload = () => { clearTimeout(t); res(im.naturalWidth > 20 && im.naturalHeight > 20); }; im.onerror = () => { clearTimeout(t); res(false); }; im.src = url; });

async function enviarCapa(blob) {
  const path = `${S.trabalho.id}/${crypto.randomUUID()}.jpg`;
  await q(sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
  return path;
}
async function apagarCapas(paths) {
  paths = paths.filter(p => p && !/^(blob:|data:|https?:)/.test(p));
  if (!paths.length) return;
  try { await q(sb.storage.from(BUCKET).remove(paths)); } catch (e) { console.warn('remover capas', e); }
  paths.forEach(p => coverUrls.delete(p));
}

// ---------------------------------------------------------------- carregar dados
async function carregar() {
  const trabalhos = await q(sb.from('trabalhos').select('*').order('criado_em'));
  let t = trabalhos.find(w => w.dona === user.id);
  if (!t && !trabalhos.length) {
    const pode = await q(sb.rpc('posso_criar_trabalho'));
    if (pode) t = await q(sb.from('trabalhos').insert({ titulo: 'Meu trabalho' }).select().single());
  }
  t = t || trabalhos[0];
  if (!t) { S = null; role = null; return; }
  role = t.dona === user.id ? 'dona' : 'leitora';
  const [partes, textos, ac] = await Promise.all([
    q(sb.from('partes').select('*').eq('trabalho', t.id).order('posicao').order('criado_em')),
    q(sb.from('textos').select('*').eq('trabalho', t.id)),
    role === 'dona' ? q(sb.from('acessos').select('*').eq('trabalho', t.id).order('criado_em')) : Promise.resolve([])
  ]);
  S = { trabalho: t, parts: partes.map(partFromRow), texts: textos.map(fromRow) };
  acessos = ac.map(a => a.email);
  await assinarCapas(S.texts.map(x => x.cover));
  lastLoad = Date.now();
}

// ---------------------------------------------------------------- telas
const textsOf = id => S.texts.filter(t => t.part === id);
function counts(list) { const c = { lido: 0, lendo: 0, 'a ler': 0, fich: 0, n: list.length }; for (const t of list) { c[t.status] = (c[t.status] || 0) + 1; if (t.fich) c.fich++; } return c; }
function bar(c) { if (!c.n) return '<div class="bar"></div>'; return `<div class="bar" role="img" aria-label="${c.lido} lidos, ${c.lendo} em leitura, ${c['a ler']} a ler"><i class="b-read" style="width:${c.lido / c.n * 100}%"></i><i class="b-reading" style="width:${c.lendo / c.n * 100}%"></i></div>`; }
function header(inner) { return `<header class="band top"><div class="wrap">${inner}</div></header>`; }
function topButtons(extra = '') {
  return `<div class="toplinks"><span class="save" id="sv">${esc(saveMsg)}</span>${extra}${canEdit() ? '<a class="btn" href="#config" style="display:inline-flex;align-items:center;text-decoration:none">Configurações</a>' : '<button class="btn" data-a="sair">Sair</button>'}</div>`;
}
function stats(c, total) {
  return `<div class="stats"><div class="stat"><b>${c.n}</b><span>${total ? 'textos no total' : 'textos'}</span></div><div class="stat"><b>${c.lido}</b><span>lidos</span></div><div class="stat"><b>${c.lendo}</b><span>em leitura · ${c['a ler']} a ler</span></div><div class="stat"><b>${c.fich}</b><span>fichados</span></div></div>${bar(c)}`;
}
const roNote = () => canEdit() ? '' : '<span class="readonly-note">Acesso somente leitura</span>';

function overview() {
  const c = counts(S.texts);
  let h = header(`<div class="toprow"><div><div class="kicker">Mapa de leituras</div><h1>${esc(S.trabalho.titulo)}</h1>${roNote()}</div>${topButtons(canEdit() ? '<button class="btn" data-a="title">Renomear trabalho</button>' : '')}</div>${stats(c, true)}`);
  h += `<main class="band"><div class="wrap"><div class="toolbar" style="margin-top:0;justify-content:space-between"><h2>Partes do trabalho</h2>${canEdit() ? '<button class="btn pri" data-a="newpart">+ Nova parte</button>' : ''}</div><div class="shelves">`;
  if (!S.parts.length) h += `<div class="emptybox">${canEdit() ? 'Nenhuma parte ainda. Comece criando a primeira, por exemplo “Introdução”.' : 'Ainda não há partes neste trabalho.'}</div>`;
  for (const p of S.parts) {
    const L = textsOf(p.id).sort((a, b) => prioRank(a.prio) - prioRank(b.prio)), k = counts(L);
    h += `<button class="shelf" data-go="${esc(p.id)}"><div><h3>${esc(p.name)}</h3><div class="meta">${k.n} ${k.n === 1 ? 'texto' : 'textos'} · ${k.lido} lidos · ${k.fich} fichados</div>${bar(k)}</div><div class="row">${L.length ? L.map(t => cover(t, 1)).join('') : '<span class="empty">Prateleira vazia</span>'}</div></button>`;
  }
  return h + `</div></div></main>`;
}

function partView(p) {
  const all = textsOf(p.id), c = counts(all);
  const L = all.filter(t => (!F.q || (t.title + ' ' + t.author).toLowerCase().includes(F.q.toLowerCase())) && (!F.st || t.status === F.st) && (!F.pr || t.prio === F.pr) && (!F.fi || (F.fi === 'sim') === !!t.fich))
    .sort((a, b) => prioRank(a.prio) - prioRank(b.prio) || a.title.localeCompare(b.title, 'pt-BR'));
  const idx = S.parts.indexOf(p);
  let h = header(`<a class="back" href="#">← Todas as partes</a><div class="toprow" style="margin-top:8px"><div><div class="kicker">${esc(S.trabalho.titulo)} · parte ${idx + 1} de ${S.parts.length}</div><h1>${esc(p.name)}</h1>${p.desc ? `<p class="desc">${esc(p.desc)}</p>` : ''}${roNote()}</div>${topButtons(canEdit() ? '<button class="btn" data-a="editpart">Editar parte</button>' : '')}</div>${stats(c)}`);
  const opt = (arr, v, lab) => `<option value="">${lab}</option>` + arr.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
  h += `<main class="band"><div class="wrap"><div class="toolbar"><input id="q" type="search" placeholder="Buscar por título ou autor(a)" value="${esc(F.q)}" aria-label="Buscar"><select id="fst" aria-label="Status">${opt(ST, F.st, 'Todos os status')}</select><select id="fpr" aria-label="Prioridade">${opt(PR, F.pr, 'Todas as prioridades')}</select><select id="ffi" aria-label="Fichamento">${opt(['sim', 'não'], F.fi, 'Fichado ou não')}</select>${canEdit() ? '<button class="btn pri" data-a="newtext">+ Adicionar texto</button>' : ''}</div>`;
  if (!all.length) h += `<div class="emptybox">Ainda não há textos nesta parte.${canEdit() ? ' Use “Adicionar texto”.' : ''}</div>`;
  else if (!L.length) h += `<div class="emptybox">Nenhum texto corresponde aos filtros.</div>`;
  else h += `<div class="grid">${L.map(card).join('')}</div>`;
  return h + `</div></main>`;
}

function card(t) {
  const sel = (arr, v, f, lab) => `<select data-f="${f}" data-id="${esc(t.id)}" aria-label="${lab}">${arr.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
  const ctl = canEdit()
    ? `<div class="ctl"><label>Leitura${sel(ST, t.status, 'status', 'Leitura')}</label><label>Prioridade${sel(PR, t.prio, 'prio', 'Prioridade')}</label><label class="chk"><input type="checkbox" data-f="fich" data-id="${esc(t.id)}"${t.fich ? ' checked' : ''}> Já está fichado</label></div><button class="btn ghost editlink" data-edit="${esc(t.id)}">Editar detalhes e capa</button>`
    : '';
  return `<article class="card">${cover(t)}<div><h3>${esc(t.title)}</h3><p class="who">${esc(t.author)}</p><div class="kind">${esc(t.kind)}${t.year ? ' · ' + esc(t.year) : ''}${t.venue ? ' · ' + esc(t.venue) : ''}</div><div class="tags"><span class="tag t-${stCls[t.status]}">${esc(t.status)}</span>${t.prio === 'alta' ? '<span class="tag t-alta">prioridade alta</span>' : `<span class="tag">prioridade ${esc(t.prio)}</span>`}${t.fich ? '<span class="tag t-fich">fichado</span>' : ''}</div>${linkSeguro(t.link) ? `<a class="linkout" href="${esc(t.link)}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>` : ''}</div>${ctl}</article>`;
}

function configView() {
  const site = location.origin + location.pathname;
  let h = header(`<a class="back" href="#">← Todas as partes</a><div class="toprow" style="margin-top:8px"><div><div class="kicker">${esc(S.trabalho.titulo)}</div><h1>Configurações</h1></div><div class="toplinks"><span class="save" id="sv">${esc(saveMsg)}</span></div></div>`);
  h += `<main class="band"><div class="wrap"><div class="panels">
  <section class="panel"><h2>Acesso somente leitura</h2>
    <p>Pessoas desta lista podem entrar no site com o próprio e-mail e ver tudo, sem poder mudar nada.</p>
    ${acessos.length ? `<ul class="people">${acessos.map(e => `<li><span>${esc(e)}</span><button class="btn ghost danger" data-rm="${esc(e)}">Remover</button></li>`).join('')}</ul>` : '<p><em>Ninguém além de você tem acesso.</em></p>'}
    <form class="rowf" id="addform"><input id="addemail" type="email" required placeholder="email.da.orientadora@exemplo.com" aria-label="E-mail para dar acesso de leitura" autocomplete="off"><button class="btn pri" type="submit">Dar acesso de leitura</button></form>
    <p>Para a pessoa conseguir entrar, crie também uma conta para ela no Supabase, com uma senha (veja o GUIA, parte B). Depois, envie a ela o endereço do site e a senha:</p>
    <div class="rowf"><div class="siteurl" style="flex:1 1 220px">${esc(site)}</div><button class="btn" data-a="copiar">Copiar endereço</button></div>
  </section>
  <section class="panel"><h2>Backup</h2>
    <p>Baixa um arquivo com todas as partes, textos e capas. Guarde-o num lugar seguro (Google Drive, e-mail, pen drive).</p>
    <div class="rowf"><button class="btn pri" data-a="exportar">Exportar backup (JSON)</button><button class="btn" data-a="importar">Importar backup…</button><input type="file" id="impfile" accept=".json,application/json" hidden></div>
    <p>Importar <strong>substitui</strong> tudo o que está no site pelo conteúdo do arquivo. Você confirma antes.</p>
  </section>
  <section class="panel"><h2>Nome do trabalho</h2><p>${esc(S.trabalho.titulo)}</p><div class="rowf"><button class="btn" data-a="title">Renomear trabalho</button></div></section>
  <section class="panel"><h2>Sua conta</h2><p>Você entrou como <strong>${esc(user.email)}</strong>.</p><div class="rowf"><button class="btn" data-a="sair">Sair</button></div></section>
  </div></div></main>`;
  return h;
}

function loginView() {
  let inner;
  if (loginStep === 'esqueci') {
    inner = `<p>Digite seu e-mail. Vamos enviar um link para você criar uma senha nova.</p>
      <label>E-mail<input id="lemail" type="email" autocomplete="email" required></label>
      <button class="btn pri" type="submit">Enviar link</button>
      <button class="btn ghost" type="button" data-a="voltar">Voltar</button>`;
  } else if (loginStep === 'enviado') {
    inner = `<p class="okmsg">Pronto! Se este e-mail tiver uma conta, chegará um link em alguns minutos (olhe também o spam).</p>
      <p>Abra o link <strong>neste mesmo navegador</strong> para criar a senha nova.</p>
      <button class="btn ghost" type="button" data-a="voltar">Voltar</button>`;
  } else {
    inner = `<label>E-mail<input id="lemail" type="email" autocomplete="username" required></label>
      <label>Senha<input id="lsenha" type="password" autocomplete="current-password" required></label>
      <button class="btn pri" type="submit">Entrar</button>
      <button class="btn ghost" type="button" data-a="esqueci">Esqueci minha senha</button>`;
  }
  return `<div class="login"><form class="loginbox" id="loginform"><div><div class="kicker" style="color:var(--mut)">Acesso restrito</div><h1>Mapa de leituras</h1></div>${inner}<p class="err" id="lerr" role="alert"></p></form></div>`;
}
function novaSenhaView() {
  return `<div class="login"><form class="loginbox" id="senhaform"><div><div class="kicker" style="color:var(--mut)">${esc(user.email)}</div><h1>Criar nova senha</h1></div>
    <label>Nova senha (mínimo 8 caracteres)<input id="ns1" type="password" autocomplete="new-password" minlength="8" required></label>
    <label>Repita a nova senha<input id="ns2" type="password" autocomplete="new-password" minlength="8" required></label>
    <button class="btn pri" type="submit">Salvar nova senha</button><p class="err" id="lerr" role="alert"></p></form></div>`;
}

function semAcessoView() {
  return `<div class="login"><div class="loginbox"><h1>Sem acesso</h1><p>Você entrou como <strong>${esc(user.email)}</strong>, mas este e-mail ainda não tem acesso a nenhum Mapa de leituras.</p><p>Peça à dona do trabalho para adicionar este e-mail em Configurações.</p><button class="btn" data-a="sair">Sair</button></div></div>`;
}
function setupView(msg) {
  return `<div class="login"><div class="loginbox"><h1>Falta configurar</h1><p>${msg}</p></div></div>`;
}

const curPart = () => S && S.parts.find(p => p.id === location.hash.slice(1));
function render() {
  if (!user) { app.innerHTML = loginView(); bindLogin(); return; }
  if (recuperando) { app.innerHTML = novaSenhaView(); bindNovaSenha(); return; }
  if (!S) { app.innerHTML = semAcessoView(); return; }
  if (location.hash === '#config' && canEdit()) { app.innerHTML = configView(); bindConfig(); return; }
  const p = curPart();
  app.innerHTML = p ? partView(p) : overview();
  const qi = $('q');
  if (qi) {
    qi.oninput = () => { F.q = qi.value; const pos = qi.selectionStart; render(); const n = $('q'); n.focus(); n.setSelectionRange(pos, pos); };
    for (const [id, k] of [['fst', 'st'], ['fpr', 'pr'], ['ffi', 'fi']]) $(id).onchange = e => { F[k] = e.target.value; render(); };
  }
}

// ---------------------------------------------------------------- login
function bindLogin() {
  const f = $('loginform'), err = $('lerr');
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = '';
    const btn = f.querySelector('[type=submit]'); if (!btn) return; btn.disabled = true;
    try {
      const email = $('lemail').value.trim().toLowerCase();
      if (loginStep === 'esqueci') {
        await q(sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '?recuperar=1' }));
        loginStep = 'enviado'; render();
      } else {
        await q(sb.auth.signInWithPassword({ email, password: $('lsenha').value }));
        // onAuthStateChange cuida do resto
      }
    } catch (x) { err.textContent = errText(x); btn.disabled = false; }
  };
  const em = $('lemail'); if (em) em.focus();
}
function bindNovaSenha() {
  const f = $('senhaform'), err = $('lerr');
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = '';
    const a = $('ns1').value, b = $('ns2').value;
    if (a.length < 8) { err.textContent = 'Use pelo menos 8 caracteres.'; return; }
    if (a !== b) { err.textContent = 'As duas senhas não são iguais.'; return; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try { await q(sb.auth.updateUser({ password: a })); recuperando = false; render(); toast('Senha nova salva.'); }
    catch (x) { err.textContent = errText(x); btn.disabled = false; }
  };
  $('ns1').focus();
}

// ---------------------------------------------------------------- configurações
function bindConfig() {
  $('addform').onsubmit = async e => {
    e.preventDefault();
    const email = $('addemail').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('Digite um e-mail válido.'); return; }
    if (email === (user.email || '').toLowerCase()) { toast('Esse é o seu próprio e-mail.'); return; }
    if (acessos.includes(email)) { toast('Esse e-mail já tem acesso.'); return; }
    await salvar(async () => { await q(sb.from('acessos').insert({ trabalho: S.trabalho.id, email })); acessos.push(email); });
    render(); toast(`${email} agora pode ver o trabalho.`);
  };
  $('impfile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) prepararImport(f); };
}

// ---------------------------------------------------------------- diálogos
let pendingCover = null, uploadedNow = [];
function openText(t, partId) {
  const isNew = !t;
  t = t || { id: null, part: partId, title: '', author: '', kind: 'livro', year: '', status: 'a ler', prio: 'média', fich: false, cover: '', venue: '', link: '' };
  pendingCover = t.cover || ''; uploadedNow = [];
  const o = (arr, v) => arr.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
  form.innerHTML = `<h2>${isNew ? 'Novo texto' : 'Editar texto'}</h2>
  <label>Título<input name="title" required maxlength="1000" value="${esc(t.title)}"></label>
  <label>Autor(a)<input name="author" maxlength="1000" value="${esc(t.author)}" placeholder="Ex.: Virginia Woolf"></label>
  <div class="two"><label>Tipo<select name="kind">${o(KD, t.kind)}</select></label><label>Ano<input name="year" maxlength="20" inputmode="numeric" value="${esc(t.year)}"></label></div>
  <label>Periódico, editora ou coletânea (opcional)<input name="venue" maxlength="1000" value="${esc(t.venue || '')}"></label>
  <label>Link: onde encontrar o texto (opcional)<input name="link" inputmode="url" autocomplete="off" maxlength="2000" placeholder="https://… (artigo, PDF, livraria, biblioteca)" value="${esc(t.link || '')}"><span class="err" id="linkerr" role="alert"></span></label>
  <div class="two"><label>Leitura<select name="status">${o(ST, t.status)}</select></label><label>Prioridade<select name="prio">${o(PR, t.prio)}</select></label></div>
  <label class="chk" style="color:var(--ink)"><input type="checkbox" name="fich"${t.fich ? ' checked' : ''}> Já está fichado</label>
  <label>Parte do trabalho<select name="part">${S.parts.map(p => `<option value="${esc(p.id)}"${p.id === t.part ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
  <div class="coverpick"><div id="cvprev">${cover({ ...t, cover: pendingCover })}</div><div style="display:grid;gap:8px"><span id="cvmsg" role="status" style="font-size:14px;color:var(--mut)">${pendingCover ? '' : 'Ao digitar o título e o autor, procuro a capa na internet.'}</span><div style="display:flex;flex-wrap:wrap;gap:6px"><button type="button" class="btn" id="cvoutra" hidden>Outra opção</button><button type="button" class="btn" id="cvbusca">Buscar capa na internet</button><button type="button" class="btn ghost" id="cvdel"${pendingCover ? '' : ' hidden'}>Remover imagem</button></div><label>Ou envie uma foto/imagem sua<input type="file" id="cvfile" accept="image/*"></label></div></div>
  <div class="acts"><div>${isNew ? '' : '<button type="button" class="btn danger" id="del">Excluir texto</button>'}</div><div><button type="button" class="btn" id="cancel">Cancelar</button><button class="btn pri" type="submit">Salvar</button></div></div>`;
  const prev = () => { const fd = new FormData(form); $('cvprev').innerHTML = cover({ title: fd.get('title') || 'Título', author: fd.get('author') || '', kind: fd.get('kind'), cover: pendingCover }); };
  // ---- busca automática de capa
  let sug = [], sugI = 0, capaAuto = false, naoBuscar = !!pendingCover, buscaSeq = 0, buscaT = null;
  const msg = m => { $('cvmsg').textContent = m; };
  const botoes = () => { $('cvoutra').hidden = !(capaAuto && sug.length > 1); $('cvdel').hidden = !pendingCover; };
  async function mostrarSugestao(passo) {
    const seq = buscaSeq;
    for (let k = 0; k < sug.length; k++) {
      sugI = (sugI + passo + sug.length) % sug.length; passo = 1;
      msg('Carregando capa…');
      if (await imagemOk(sug[sugI].url)) {
        if (seq !== buscaSeq) return;
        pendingCover = sug[sugI].url; capaAuto = true; prev(); botoes();
        msg(`Capa encontrada (${sug[sugI].fonte}${sug.length > 1 ? `, opção ${sugI + 1} de ${sug.length}` : ''}). Não é essa? Use “Outra opção” ou “Remover imagem”.`);
        return;
      }
      if (seq !== buscaSeq) return;
      sug.splice(sugI, 1); sugI--; k--; if (!sug.length) break;
    }
    if (capaAuto) { pendingCover = ''; capaAuto = false; prev(); }
    botoes(); msg(pendingCover ? 'Não encontrei outra capa na internet; mantive a imagem atual.' : 'Não encontrei capa para este título. Você pode enviar uma imagem sua.');
  }
  async function buscar() {
    const fd = new FormData(form), title = String(fd.get('title') || '').trim(), author = String(fd.get('author') || '').trim();
    if (title.length < 3) { msg('Digite o título para eu procurar a capa.'); return; }
    const seq = ++buscaSeq; msg('Procurando capa na internet…');
    const r = await buscarCapas(title, author);
    if (seq !== buscaSeq) return;
    sug = r; sugI = 0;
    await mostrarSugestao(0);
  }
  const agendarBusca = () => { clearTimeout(buscaT); if (naoBuscar || (pendingCover && !capaAuto)) return; buscaT = setTimeout(() => { if (!naoBuscar && !(pendingCover && !capaAuto)) buscar(); }, 900); };
  form.oninput = e => {
    if (['title', 'author', 'kind'].includes(e.target.name)) prev();
    if (['title', 'author'].includes(e.target.name)) agendarBusca();
  };
  $('cvbusca').onclick = () => { naoBuscar = false; clearTimeout(buscaT); buscar(); };
  $('cvoutra').onclick = () => mostrarSugestao(1);
  if (!isNew && !pendingCover && t.kind !== 'artigo') { naoBuscar = false; setTimeout(buscar, 0); }
  $('cvfile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const m = $('cvmsg'), sub = form.querySelector('[type=submit]');
    m.textContent = 'Enviando imagem…'; sub.disabled = true; naoBuscar = true; buscaSeq++; clearTimeout(buscaT);
    try {
      const blob = await shrink(f), path = await enviarCapa(blob);
      uploadedNow.push(path); coverUrls.set(path, URL.createObjectURL(blob));
      pendingCover = path; capaAuto = false; naoBuscar = true; buscaSeq++; clearTimeout(buscaT); botoes(); m.textContent = 'Imagem pronta. Clique em Salvar.';
    } catch (x) { console.error(x); m.textContent = 'Não consegui enviar essa imagem: ' + errText(x); }
    sub.disabled = false; prev();
  };
  $('cvdel').onclick = () => { pendingCover = ''; capaAuto = false; naoBuscar = true; buscaSeq++; clearTimeout(buscaT); prev(); botoes(); msg('Sem imagem: a capa é gerada a partir do título. Para procurar de novo, use “Buscar capa na internet”.'); };
  const fechar = () => { buscaSeq++; clearTimeout(buscaT); apagarCapas(uploadedNow.filter(p => p !== t.cover)); uploadedNow = []; dlg.close(); };
  $('cancel').onclick = fechar;
  dlg.oncancel = () => { apagarCapas(uploadedNow.filter(p => p !== t.cover)); uploadedNow = []; };
  const del = $('del');
  if (del) del.onclick = async () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Clique de novo para confirmar'; return; }
    dlg.oncancel = null; fechar();
    S.texts = S.texts.filter(x => x.id !== t.id); render();
    await salvar(async () => { await q(sb.from('textos').delete().eq('id', t.id)); await apagarCapas([t.cover]); });
  };
  form.onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(form);
    const n = { ...t, title: fd.get('title').trim(), author: fd.get('author').trim(), kind: fd.get('kind'), year: fd.get('year').trim(), venue: fd.get('venue').trim(), link: normalizarLink(fd.get('link')), status: fd.get('status'), prio: fd.get('prio'), fich: !!fd.get('fich'), part: fd.get('part'), cover: pendingCover };
    if (!n.title) return;
    if (n.link === null) { $('linkerr').textContent = 'Esse link não parece um endereço de site. Exemplo: https://www.scielo.br/…'; form.elements.link.focus(); return; }
    buscaSeq++; clearTimeout(buscaT);
    const antigas = [t.cover, ...uploadedNow].filter(p => p && p !== n.cover);
    uploadedNow = []; dlg.oncancel = null; dlg.close();
    await salvar(async () => {
      if (isNew) {
        const r = await q(sb.from('textos').insert({ trabalho: S.trabalho.id, ...toRow(n) }).select().single());
        S.texts.push(fromRow(r));
      } else {
        await q(sb.from('textos').update(toRow(n)).eq('id', n.id));
        S.texts = S.texts.map(x => x.id === n.id ? n : x);
      }
      await apagarCapas(antigas);
    });
    render();
  };
  dlg.showModal();
}

function openPart(p) {
  const isNew = !p; p = p || { id: null, name: '', desc: '' };
  const i = S.parts.indexOf(p);
  form.innerHTML = `<h2>${isNew ? 'Nova parte' : 'Editar parte'}</h2><label>Nome da parte<input name="name" required maxlength="300" value="${esc(p.name)}" placeholder="Ex.: Capítulo 3 — Discussão"></label><label>Descrição (opcional)<textarea name="desc" rows="3" maxlength="5000">${esc(p.desc)}</textarea></label>
  ${isNew ? '' : `<div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="btn" id="up"${i === 0 ? ' disabled' : ''}>Mover para cima</button><button type="button" class="btn" id="down"${i === S.parts.length - 1 ? ' disabled' : ''}>Mover para baixo</button></div>`}
  <div class="acts"><div>${isNew ? '' : '<button type="button" class="btn danger" id="del">Excluir parte</button>'}</div><div><button type="button" class="btn" id="cancel">Cancelar</button><button class="btn pri" type="submit">Salvar</button></div></div>`;
  form.oninput = null; dlg.oncancel = null;
  $('cancel').onclick = () => dlg.close();
  if (!isNew) {
    const mv = async d => {
      const j = i + d; [S.parts[i], S.parts[j]] = [S.parts[j], S.parts[i]]; dlg.close(); render();
      await salvar(async () => {
        // regrava a posição de todas as partes que mudaram de lugar
        await Promise.all(S.parts.map((x, k) => x.pos === k ? null : q(sb.from('partes').update({ posicao: k }).eq('id', x.id)).then(() => { x.pos = k; })));
      });
    };
    $('up').onclick = () => mv(-1); $('down').onclick = () => mv(1);
    const del = $('del'), n = textsOf(p.id).length;
    del.onclick = async () => {
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = n ? `Confirmar: apaga também ${n} ${n === 1 ? 'texto' : 'textos'}` : 'Clique de novo para confirmar'; return; }
      const capas = textsOf(p.id).map(t => t.cover);
      S.parts = S.parts.filter(x => x.id !== p.id); S.texts = S.texts.filter(t => t.part !== p.id);
      dlg.close(); history.replaceState(null, '', location.pathname); render();
      await salvar(async () => { await q(sb.from('partes').delete().eq('id', p.id)); await apagarCapas(capas); });
    };
  }
  form.onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(form); const name = fd.get('name').trim(); if (!name) return;
    const desc = fd.get('desc').trim(); dlg.close();
    await salvar(async () => {
      if (isNew) {
        const pos = S.parts.reduce((m, x) => Math.max(m, x.pos), -1) + 1;
        const r = await q(sb.from('partes').insert({ trabalho: S.trabalho.id, nome: name, descricao: desc, posicao: pos }).select().single());
        const np = partFromRow(r); S.parts.push(np); location.hash = np.id;
      } else {
        await q(sb.from('partes').update({ nome: name, descricao: desc }).eq('id', p.id)); p.name = name; p.desc = desc;
      }
    });
    render();
  };
  dlg.showModal();
}

function openTitle() {
  form.innerHTML = `<h2>Nome do trabalho</h2><label>Título<input name="t" required maxlength="300" value="${esc(S.trabalho.titulo)}"></label><div class="acts"><div></div><div><button type="button" class="btn" id="cancel">Cancelar</button><button class="btn pri" type="submit">Salvar</button></div></div>`;
  form.oninput = null; dlg.oncancel = null; $('cancel').onclick = () => dlg.close();
  form.onsubmit = async e => {
    e.preventDefault(); const v = new FormData(form).get('t').trim(); if (!v) return; dlg.close();
    await salvar(async () => { await q(sb.from('trabalhos').update({ titulo: v }).eq('id', S.trabalho.id)); S.trabalho.titulo = v; });
    render();
  };
  dlg.showModal();
}

function confirmar(titulo, texto, botao) {
  return new Promise(res => {
    form.innerHTML = `<h2>${esc(titulo)}</h2><p>${texto}</p><div class="acts"><div></div><div><button type="button" class="btn" id="cancel">Cancelar</button><button class="btn pri" type="submit">${esc(botao)}</button></div></div>`;
    form.oninput = null;
    let ok = false;
    $('cancel').onclick = () => dlg.close();
    form.onsubmit = e => { e.preventDefault(); ok = true; dlg.close(); };
    dlg.onclose = () => { dlg.onclose = null; res(ok); };
    dlg.oncancel = null; dlg.showModal();
  });
}

// ---------------------------------------------------------------- backup
const blobToDataUrl = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
async function exportar(btn) {
  btn.disabled = true; const label = btn.textContent; btn.textContent = 'Preparando…';
  try {
    await assinarCapas(S.texts.map(t => t.cover));
    let falhas = 0;
    const texts = [];
    for (const t of S.texts) {
      let c = '';
      if (/^https:\/\//.test(t.cover || '')) c = t.cover;   // capa da internet: guarda o link
      else if (t.cover) {
        try { const r = await fetch(coverUrls.get(t.cover)); if (!r.ok) throw 0; c = await blobToDataUrl(await r.blob()); } catch { falhas++; }
      }
      texts.push({ id: t.id, part: t.part, title: t.title, author: t.author, kind: t.kind, year: t.year, venue: t.venue, link: t.link || '', status: t.status, prio: t.prio, fich: !!t.fich, cover: c });
    }
    const dados = { formato: 'mapa-de-leituras', versao: 1, exportado_em: new Date().toISOString(), title: S.trabalho.titulo,
      parts: S.parts.map(p => ({ id: p.id, name: p.name, desc: p.desc })), texts };
    const blob = new Blob([JSON.stringify(dados, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `mapa-de-leituras-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(falhas ? `Backup baixado. ${falhas} capa(s) não puderam ser incluídas.` : 'Backup baixado.');
  } catch (e) { console.error(e); toast('Não foi possível exportar: ' + errText(e)); }
  btn.disabled = false; btn.textContent = label;
}

async function prepararImport(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch { toast('Esse arquivo não é um backup válido (JSON).'); return; }
  if (!d || !Array.isArray(d.parts) || !Array.isArray(d.texts)) { toast('Esse arquivo não parece um backup do Mapa de leituras.'); return; }
  const n = d.parts.length, m = d.texts.length;
  const ok = await confirmar('Importar backup?',
    `Isto vai <strong>apagar</strong> o que está no site agora (${S.parts.length} partes e ${S.texts.length} textos) e colocar no lugar o conteúdo do arquivo: <strong>${n} ${n === 1 ? 'parte' : 'partes'} e ${m} ${m === 1 ? 'texto' : 'textos'}</strong>${d.title ? `, com o título “${esc(d.title)}”` : ''}. Se tiver dúvida, exporte um backup antes.`,
    'Substituir tudo');
  if (ok) await importar(d);
}
async function importar(d) {
  const pick = (v, arr, def) => arr.includes(v) ? v : def;
  const s = (v, max) => String(v ?? '').slice(0, max);
  const novas = [];
  let semCapa = 0;
  setMsg('Importando…'); toast('Importando… não feche a página.', 60000);
  try {
    const textos = [];
    for (const t of d.texts) {
      let capa = '';
      if (typeof t.cover === 'string' && /^data:image\//.test(t.cover)) {
        try { const b = await shrink(await (await fetch(t.cover)).blob()); capa = await enviarCapa(b); novas.push(capa); } catch (e) { console.warn(e); semCapa++; }
      } else if (typeof t.cover === 'string' && /^https:\/\//.test(t.cover) && t.cover.length <= 500) capa = t.cover;
      else if (t.cover) semCapa++;
      textos.push({ parte_ref: String(t.part ?? ''), titulo: s(t.title, 1000).trim() || 'Sem título', autor: s(t.author, 1000), tipo: pick(t.kind, KD, 'outro'),
        ano: s(t.year, 20), veiculo: s(t.venue, 1000), link: linkSeguro(String(t.link || '').slice(0, 2000)), status: pick(t.status, ST, 'a ler'), prioridade: pick(t.prio, PR, 'média'), fichado: !!t.fich, capa });
    }
    const dados = { titulo: s(d.title, 300), partes: d.parts.map(p => ({ ref: String(p.id ?? ''), nome: s(p.name, 300), descricao: s(p.desc, 5000) })), textos };
    const antigas = S.texts.map(t => t.cover);
    await q(sb.rpc('importar', { t: S.trabalho.id, dados }));
    await apagarCapas(antigas);
    await carregar(); render();
    setMsg('Salvo');
    toast(semCapa ? `Backup importado. ${semCapa} capa(s) não vieram no arquivo e ficaram com a capa gerada.` : 'Backup importado.', 6000);
  } catch (e) {
    console.error(e); await apagarCapas(novas); setMsg('Não foi possível importar');
    toast('Não foi possível importar: ' + errText(e) + ' Nada foi alterado.', 8000);
  }
}

// ---------------------------------------------------------------- eventos
document.addEventListener('error', e => { const el = e.target; if (el && el.tagName === 'IMG' && el.closest('.cv')) el.remove(); }, true);
app.addEventListener('click', async e => {
  const g = e.target.closest('[data-go]'); if (g) { location.hash = g.dataset.go; return; }
  const ed = e.target.closest('[data-edit]'); if (ed && canEdit()) { openText(S.texts.find(t => t.id === ed.dataset.edit)); return; }
  const rm = e.target.closest('[data-rm]');
  if (rm && canEdit()) {
    const email = rm.dataset.rm;
    if (!rm.dataset.sure) { rm.dataset.sure = 1; rm.textContent = 'Confirmar remoção'; return; }
    await salvar(async () => { await q(sb.from('acessos').delete().eq('trabalho', S.trabalho.id).eq('email', email)); acessos = acessos.filter(x => x !== email); });
    render(); toast(`${email} não tem mais acesso.`); return;
  }
  const a = e.target.closest('[data-a]'); if (!a) return;
  const k = a.dataset.a;
  if (k === 'sair') { await sb.auth.signOut(); return; }
  if (k === 'voltar') { loginStep = null; render(); return; }
  if (k === 'esqueci') { loginStep = 'esqueci'; render(); return; }
  if (!canEdit()) return;
  if (k === 'newpart') openPart();
  else if (k === 'editpart') openPart(curPart());
  else if (k === 'newtext') openText(null, curPart().id);
  else if (k === 'title') openTitle();
  else if (k === 'exportar') exportar(a);
  else if (k === 'importar') $('impfile').click();
  else if (k === 'copiar') { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast('Endereço copiado.'); } catch { toast('Selecione o endereço e copie manualmente.'); } }
});
app.addEventListener('change', async e => {
  const el = e.target; if (!el.dataset.f || !el.dataset.id || !canEdit()) return;
  const t = S.texts.find(x => x.id === el.dataset.id); if (!t) return;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  t[el.dataset.f] = v; render();
  const col = { status: 'status', prio: 'prioridade', fich: 'fichado' }[el.dataset.f];
  await salvar(() => q(sb.from('textos').update({ [col]: v }).eq('id', t.id)));
});
window.addEventListener('hashchange', () => { F = { q: '', st: '', pr: '', fi: '' }; if (user) render(); window.scrollTo(0, 0); });
// Ao voltar para a aba (ex.: depois de editar no celular), busca os dados de novo
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !user || dlg.open || Date.now() - lastLoad < 20000) return;
  try { await carregar(); if (!dlg.open && document.activeElement?.id !== 'q') render(); } catch (e) { console.warn(e); }
});

// ---------------------------------------------------------------- início
async function entrar(session) {
  const novo = session?.user || null;
  if (entrar.feito && (novo && novo.id) === (user && user.id)) return;
  entrar.feito = true; user = novo; S = null; role = null; coverUrls.clear();
  if (!user) { loginStep = null; recuperando = false; render(); return; }
  app.innerHTML = '<div class="band"><div class="wrap"><p class="loading">Carregando seu mapa…</p></div></div>';
  try { await carregar(); } catch (e) { console.error(e); app.innerHTML = setupView('Não foi possível carregar os dados: ' + esc(errText(e))); return; }
  render();
}
async function iniciar() {
  const cfg = window.MAPA_CONFIG || {};
  if (!/^https:\/\//.test(cfg.supabaseUrl || '') || !cfg.supabaseKey || /COLE-AQUI/.test(cfg.supabaseKey)) {
    app.innerHTML = setupView('Abra o arquivo <strong>config.js</strong> e cole o endereço do projeto e a chave pública do Supabase.'); return;
  }
  if (!window.supabase) { app.innerHTML = setupView('Não foi possível carregar a biblioteca do Supabase.'); return; }
  sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const params = new URLSearchParams(location.search);
  const { data } = await sb.auth.getSession();
  // veio do link "Esqueci minha senha"?
  if (params.has('recuperar') && data.session) recuperando = true;
  // remove o código do link do endereço depois de usado
  if (location.search) {
    const err = params.get('error_description');
    history.replaceState(null, '', location.pathname + location.hash);
    if (err && !data.session) toast('O link não funcionou (' + err + '). Peça um novo em “Esqueci minha senha”, neste mesmo navegador.', 9000);
  }
  await entrar(data.session);
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY' && session) recuperando = true;
    setTimeout(async () => { await entrar(session); if (recuperando && user) render(); }, 0);
  });
}
iniciar();
})();
