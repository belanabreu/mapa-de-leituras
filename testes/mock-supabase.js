// Supabase FALSO, só para os testes automáticos da interface (testes/testar_site.js).
// Guarda tudo no localStorage do navegador de teste e imita as regras de supabase.sql.
(() => {
const KEY = 'mock-db';
const DONAS = ['ana@exemplo.com'];
const load = () => JSON.parse(localStorage.getItem(KEY) || '{"trabalhos":[],"partes":[],"textos":[],"acessos":[],"files":{}}');
const save = db => localStorage.setItem(KEY, JSON.stringify(db));
const uid = () => crypto.randomUUID();
const idOf = email => '00000000-0000-4000-8000-' + [...email].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(12, '0').slice(-12);
const getUser = () => JSON.parse(localStorage.getItem('mock-user') || 'null');
const err = m => ({ data: null, error: { message: m } });
const ENUM = { tipo: ['livro','artigo','capítulo','tese/dissertação','outro'], status: ['lido','lendo','a ler'], prioridade: ['alta','média','baixa'] };
window.__mockCalls = [];

function readable(db, t, u) { const w = db.trabalhos.find(x => x.id === t); return !!(u && w && (w.dona === u.id || db.acessos.some(a => a.trabalho === t && a.email === u.email))); }
function owner(db, t, u) { const w = db.trabalhos.find(x => x.id === t); return !!(u && w && w.dona === u.id); }
const trabOf = (table, r) => table === 'trabalhos' ? r.id : r.trabalho;
function check(table, r) {
  for (const k in ENUM) if (k in r && !ENUM[k].includes(r[k])) return 'violates check constraint ' + k;
  return null;
}

class B {
  constructor(t) { this.t = t; this.op = 'select'; this.f = []; this.one = false; this.ord = []; }
  select() { return this; } insert(v) { this.op = 'insert'; this.v = v; return this; }
  update(v) { this.op = 'update'; this.v = v; return this; } delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.f.push([c, v]); return this; } order(c) { this.ord.push(c); return this; }
  single() { this.one = true; return this; }
  then(a, b) { return this.run().then(a, b); }
  async run() {
    await new Promise(r => setTimeout(r, 5));
    const db = load(), u = getUser(), T = this.t;
    window.__mockCalls.push([T, this.op, this.v, this.f]);
    if (!u) return err('permission denied');
    const match = r => this.f.every(([c, v]) => r[c] === v);
    if (this.op === 'select') {
      let rows = db[T].filter(r => T === 'acessos' ? (owner(db, r.trabalho, u) || r.email === u.email) : readable(db, trabOf(T, r), u)).filter(match);
      for (const c of this.ord.slice().reverse()) rows.sort((a, b) => a[c] < b[c] ? -1 : a[c] > b[c] ? 1 : 0);
      return { data: this.one ? rows[0] : rows, error: null };
    }
    if (this.op === 'insert') {
      const r = { ...this.v };
      if (T === 'trabalhos') {
        if (!DONAS.includes(u.email) || db.trabalhos.some(w => w.dona === u.id)) return err('new row violates row-level security policy');
        Object.assign(r, { id: uid(), dona: u.id, criado_em: new Date().toISOString() });
      } else {
        if (!owner(db, r.trabalho, u)) return err('new row violates row-level security policy');
        if (T === 'acessos' && db.acessos.some(a => a.trabalho === r.trabalho && a.email === r.email)) return err('duplicate key');
        if (T !== 'acessos') r.id = uid();
        r.criado_em = new Date().toISOString();
        if (T === 'textos') r.capa = r.capa || '';
        const c = check(T, r); if (c) return err(c);
      }
      db[T].push(r); save(db); return { data: r, error: null };
    }
    const rows = db[T].filter(match).filter(r => owner(db, trabOf(T, r), u));
    if (this.op === 'update') { const c = check(T, this.v); if (c) return err(c); rows.forEach(r => Object.assign(r, this.v)); }
    if (this.op === 'delete') {
      db[T] = db[T].filter(r => !rows.includes(r));
      if (T === 'partes') db.textos = db.textos.filter(x => !rows.some(p => p.id === x.parte));
    }
    save(db); return { data: null, error: null };
  }
}

let cb = () => {};
const sessionOf = u => u ? { user: u, access_token: 'x' } : null;
const client = {
  from: t => new B(t),
  async rpc(name, args) {
    const db = load(), u = getUser();
    window.__mockCalls.push(['rpc', name, args]);
    if (name === 'posso_criar_trabalho') return { data: !!u && DONAS.includes(u.email), error: null };
    if (name === 'importar') {
      if (!owner(db, args.t, u)) return err('Somente a dona do trabalho pode importar.');
      for (const x of args.dados.textos) { const c = check('textos', x); if (c) return err(c); }
      if (args.dados.titulo) db.trabalhos.find(w => w.id === args.t).titulo = args.dados.titulo;
      const velhas = db.partes.filter(p => p.trabalho === args.t).map(p => p.id);
      db.partes = db.partes.filter(p => p.trabalho !== args.t); db.textos = db.textos.filter(x => !velhas.includes(x.parte));
      const mapa = {};
      args.dados.partes.forEach((p, i) => { const id = uid(); mapa[p.ref] = id; db.partes.push({ id, trabalho: args.t, nome: p.nome || 'Parte sem nome', descricao: p.descricao || '', posicao: i, criado_em: new Date().toISOString() }); });
      for (const x of args.dados.textos) { if (!mapa[x.parte_ref]) continue; const { parte_ref, ...r } = x; db.textos.push({ id: uid(), trabalho: args.t, parte: mapa[parte_ref], ...r }); }
      save(db); return { data: null, error: null };
    }
    return err('rpc desconhecida');
  },
  auth: {
    async getSession() { return { data: { session: sessionOf(getUser()) }, error: null }; },
    onAuthStateChange(f) { cb = f; setTimeout(() => f('INITIAL_SESSION', sessionOf(getUser())), 0); return { data: { subscription: { unsubscribe() {} } } }; },
    async signInWithPassword({ email, password }) {
      const senhas = JSON.parse(localStorage.getItem('mock-senhas') || '{}');
      if ((senhas[email] || 'senha1234') !== password || !['ana@exemplo.com','ori@exemplo.com','eve@exemplo.com'].includes(email)) return err('Invalid login credentials');
      const u = { id: idOf(email), email }; localStorage.setItem('mock-user', JSON.stringify(u));
      setTimeout(() => cb('SIGNED_IN', sessionOf(u)), 0); return { data: { session: sessionOf(u) }, error: null };
    },
    async resetPasswordForEmail(email, opts) { window.__reset = [email, opts && opts.redirectTo]; return { data: {}, error: null }; },
    async updateUser({ password }) {
      const u = getUser(); if (!u) return err('not logged');
      const senhas = JSON.parse(localStorage.getItem('mock-senhas') || '{}'); senhas[u.email] = password;
      localStorage.setItem('mock-senhas', JSON.stringify(senhas)); return { data: { user: u }, error: null };
    },
    async signOut() { localStorage.removeItem('mock-user'); setTimeout(() => cb('SIGNED_OUT', null), 0); return { error: null }; }
  },
  storage: {
    from: () => ({
      async upload(path, blob) {
        const db = load(), u = getUser();
        if (!owner(db, path.split('/')[0], u)) return err('new row violates row-level security policy');
        const d = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
        db.files[path] = d; save(db); return { data: { path }, error: null };
      },
      async createSignedUrls(paths) {
        const db = load(), u = getUser();
        return { data: paths.map(p => ({ path: p, signedUrl: readable(db, p.split('/')[0], u) && db.files[p] ? db.files[p] : null })), error: null };
      },
      async remove(paths) {
        const db = load(), u = getUser();
        for (const p of paths) if (owner(db, p.split('/')[0], u)) delete db.files[p];
        save(db); return { data: [], error: null };
      }
    })
  }
};
window.supabase = { createClient: () => client };
})();
