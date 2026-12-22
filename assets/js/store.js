// Dados: itens base (data/items.json) + ficha original (data/reels.json) + o que é seu (data/user.json),
// este último sincronizado com o repositório pela API de conteúdo do GitHub.
// Tudo no navegador usa o prefixo "mykeys", porque outros apps dividem o mesmo domínio github.io.

const LS_USER = 'mykeys:user';
const LS_CFG = 'mykeys:sync';
const USER_PATH = 'data/user.json';
const HOME = { owner: 'pebot09', repo: 'MyKeys', branch: 'claude/busy-lamport-7fbvl7' };

const emptyUser = () => ({ v: 1, items: {}, deleted: {}, marks: {}, prefs: {} });
let lastT = 0;
const now = () => (lastT = Math.max(Date.now(), lastT + 1));
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(o) { return Array.isArray(o) ? o.map(sortKeys) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])) : o; }

function detectRepo() {
  const { hostname, pathname } = location;
  if (!hostname.endsWith('.github.io')) return HOME;
  const owner = hostname.split('.')[0];
  const repo = pathname.split('/').filter(Boolean)[0] || `${owner}.github.io`;
  return { owner, repo, branch: owner === HOME.owner && repo.toLowerCase() === HOME.repo.toLowerCase() ? HOME.branch : '' };
}

// ---- fotos do aparelho: IndexedDB, para não disputar o limite do localStorage
const idb = {
  open: () => new Promise((ok, no) => { const r = indexedDB.open('mykeys', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }),
  async run(mode, fn) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction('photos', mode); const rq = fn(t.objectStore('photos')); t.oncomplete = () => { db.close(); ok(rq.result); }; t.onerror = () => { db.close(); no(t.error); }; }); },
  async all() { const keys = await this.run('readonly', (s) => s.getAllKeys()); const vals = await this.run('readonly', (s) => s.getAll()); return Object.fromEntries(keys.map((k, i) => [k, vals[i]])); },
  put(k, v) { return this.run('readwrite', (s) => s.put(v, k)); },
  del(k) { return this.run('readwrite', (s) => s.delete(k)); },
};

const listeners = new Set();
export const store = {
  base: [], goals: [], tasks: [], reels: new Map(), updated: '',
  user: emptyUser(),
  cfg: { ...detectRepo(), token: '', auto: true },
  status: 'local', // local | pending | syncing | ok | error
  statusMsg: '', lastSync: 0,
  sha: null, photos: {},
  _timer: null, _all: null, _rev: 0, _busy: null,

  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(kind) { this._all = null; listeners.forEach((fn) => fn(kind)); },

  async init() {
    try { this.cfg = { ...this.cfg, ...JSON.parse(localStorage.getItem(LS_CFG) || '{}') }; } catch {}
    try { this.user = { ...emptyUser(), ...JSON.parse(localStorage.getItem(LS_USER) || '{}') }; } catch {}
    const [a, b] = await Promise.all(['data/items.json', 'data/reels.json'].map((u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json())));
    this.base = a.items; this.goals = a.goals; this.tasks = a.tasks; this.updated = a.updated;
    this.reels = new Map(b.reels.map((r) => [r.n, r]));
    try { this.photos = await idb.all(); } catch {}
    this._all = null;
    if (this.cfg.token) this.status = 'syncing';
    this.pull();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { if (this.status === 'pending') this.push(); } else if (Date.now() - this.lastSync > 60000) this.pull();
    });
    addEventListener('online', () => this.pull());
  },

  // ---------------------------------------------------------- itens
  all() {
    if (this._all) return this._all;
    const map = new Map(this.base.map((r) => [r.id, r]));
    for (const [id, it] of Object.entries(this.user.items)) { const b = map.get(id); map.set(id, { ...it, score: b?.score ?? null, verdict: b?.verdict || '', guess: !!b?.guess, edited: map.has(id), order: map.get(id)?.order ?? 1000 + (it.createdAt || 0) / 1e10 }); }
    for (const [id, t] of Object.entries(this.user.deleted)) if (t > (this.user.items[id]?.updatedAt || 0)) map.delete(id);
    this._all = [...map.values()].map((r) => ({ ...r, mark: this.user.marks[r.id] || {} })).sort((a, b) => a.order - b.order);
    return this._all;
  },
  get(id) { return this.all().find((r) => r.id === id); },
  links(it) {
    return [...(it.reels || []).map((n) => this.reels.get(n)).filter(Boolean).map((r) => ({ url: r.url, by: r.by, n: r.n })), ...(it.links || [])];
  },
  saveItem(it) {
    const { mark, _s, edited, order, score, verdict, guess, ...clean } = it;
    clean.updatedAt = now();
    clean.createdAt ||= clean.updatedAt;
    this.user.items[clean.id] = clean;
    this.persist();
    return clean;
  },
  deleteItem(id) { this.user.deleted[id] = now(); this.persist(); },
  restore(id) {
    const it = this.user.items[id] || this.base.find((b) => b.id === id);
    if (it) { this.user.items[id] = { ...it, updatedAt: now() }; this.persist(); }
  },
  revert(id) { // volta um item da base ao texto original
    const b = this.base.find((x) => x.id === id); if (!b) return;
    this.user.items[id] = { ...b, updatedAt: now() }; this.persist();
  },
  deletedList() {
    return Object.entries(this.user.deleted).filter(([id, t]) => t > (this.user.items[id]?.updatedAt || 0)).map(([id]) => ({ id, title: this.user.items[id]?.title || this.base.find((b) => b.id === id)?.title || id }));
  },

  // ---------------------------------------------------------- marcas
  mark(id) { return this.user.marks[id] || {}; },
  setMark(id, patch) {
    this.user.marks[id] = { ...(this.user.marks[id] || {}), ...patch, updatedAt: now() };
    this.persist();
    return this.user.marks[id];
  },
  logs(id) { return Object.values(this.mark(id).log || {}).filter((l) => !l.del).sort((a, b) => b.d.localeCompare(a.d) || b.t - a.t); },
  addLog(id, d, note) { const t = now(); return this.setMark(id, { log: { ...(this.mark(id).log || {}), [t.toString(36)]: { id: t.toString(36), d, note, t } } }); },
  delLog(id, lid) { const log = { ...(this.mark(id).log || {}) }; log[lid] = { id: lid, d: log[lid]?.d || '', t: now(), del: true }; return this.setMark(id, { log }); },
  pref(key, def) { return this.user.prefs?.[key]?.value ?? def; },
  setPref(key, value) { this.user.prefs[key] = { value, updatedAt: now() }; this.persist(); },

  // ---------------------------------------------------------- persistência
  saveLocal() { try { localStorage.setItem(LS_USER, JSON.stringify(this.user)); return true; } catch { this.setStatus('error', 'Sem espaço neste navegador para salvar.'); return false; } },
  persist() {
    this._rev++;
    const ok = this.saveLocal();
    this.emit('data');
    if (this.cfg.token) {
      if (ok) this.setStatus('pending');
      clearTimeout(this._timer);
      this._timer = setTimeout(() => this.push(), 2500);
    }
  },
  setStatus(s, msg = '') { this.status = s; this.statusMsg = msg; if (s === 'ok') this.lastSync = Date.now(); listeners.forEach((fn) => fn('status')); },
  saveCfg(cfg) { this.cfg = { ...this.cfg, ...cfg }; this.sha = null; localStorage.setItem(LS_CFG, JSON.stringify(this.cfg)); },

  api(path, opts = {}, cfg = this.cfg) {
    return fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path ? '/' + path : ''}`, {
      ...opts, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}), ...(opts.headers || {}) },
    });
  },

  // Descobre a branch que o Pages publica. Nunca supõe "main".
  async findBranch(cfg = this.cfg) {
    const has = async (b) => b && (await this.api(`contents/index.html?ref=${encodeURIComponent(b)}`, {}, cfg)).ok;
    try { const r = await this.api('pages', {}, cfg); if (r.ok) { const b = (await r.json()).source?.branch; if (await has(b)) return { branch: b, from: 'pages' }; } } catch {}
    const r = await this.api('', {}, cfg);
    if (r.ok) { const b = (await r.json()).default_branch; if (await has(b)) return { branch: b, from: 'default' }; }
    if (await has(cfg.branch)) return { branch: cfg.branch, from: 'cfg' };
    return null;
  },

  async connect(next) { // testa antes de gravar
    const cfg = { ...this.cfg, ...next };
    const res = await this.api('', {}, cfg);
    if (!res.ok) throw new Error(res.status === 401 ? 'Token inválido ou vencido.' : res.status === 404 ? 'Esse token não enxerga o repositório.' : `O GitHub respondeu ${res.status}.`);
    const j = await res.json();
    if (j.permissions && !j.permissions.push) throw new Error('Falta a permissão Contents: Read and write.');
    if (next.branch) {
      if (!(await this.api(`contents/index.html?ref=${encodeURIComponent(next.branch)}`, {}, cfg)).ok) throw new Error(`A branch “${next.branch}” não tem este app.`);
      cfg.auto = false;
    } else {
      const f = await this.findBranch(cfg);
      if (!f) throw new Error('Não achei a branch publicada. Informe-a nas opções avançadas.');
      cfg.branch = f.branch; cfg.auto = true;
    }
    this.saveCfg(cfg);
    await this.pull();
    if (this.status === 'error') throw new Error(this.statusMsg);
    this.sendPhotos();
    return cfg;
  },
  disconnect() { this.saveCfg({ token: '' }); clearTimeout(this._timer); this.setStatus('local'); },

  async fetchRemote() {
    if (this.cfg.token) {
      const res = await this.api(`contents/${USER_PATH}?ref=${encodeURIComponent(this.cfg.branch)}`);
      if (res.status === 404) {
        // Arquivo ainda não existe ou a branch está errada: confirma antes de gravar.
        if (!(await this.api(`contents/index.html?ref=${encodeURIComponent(this.cfg.branch)}`)).ok) throw new Error(`A branch “${this.cfg.branch}” não existe ou o token não a enxerga.`);
        return { data: emptyUser(), sha: null };
      }
      if (!res.ok) throw new Error(res.status === 401 ? 'Token inválido ou vencido.' : `O GitHub respondeu ${res.status}.`);
      const j = await res.json();
      return { data: JSON.parse(b64decode(j.content)), sha: j.sha };
    }
    const res = await fetch(`${USER_PATH}?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? { data: await res.json(), sha: null } : null;
  },

  async pull() {
    if (this._busy) return this._busy;
    try {
      const remote = await this.fetchRemote();
      if (!remote) { this.setStatus('local'); return; }
      this.sha = remote.sha;
      const merged = merge(this.user, remote.data);
      const changed = !same(merged, this.user);
      this.user = merged;
      this.saveLocal();
      if (changed) this.emit('data');
      if (!this.cfg.token) this.setStatus('local');
      else if (!same(merged, { ...emptyUser(), ...remote.data })) await this.push();
      else this.setStatus('ok');
    } catch (e) { this.fail(e); }
  },
  fail(e) {
    if (!this.cfg.token) return this.setStatus('local');
    const offline = !navigator.onLine || e instanceof TypeError;
    this.setStatus(offline ? 'pending' : 'error', offline ? 'Sem conexão. Salvo neste aparelho; envia quando voltar.' : String(e.message || e));
  },
  push() {
    if (!this.cfg.token) return Promise.resolve();
    this._busy ||= this._push().finally(() => { this._busy = null; });
    return this._busy;
  },
  async _push() {
    clearTimeout(this._timer);
    this.setStatus('syncing');
    try {
      for (let tries = 0; tries < 5; tries++) {
        const remote = await this.fetchRemote();
        const merged = merge(this.user, remote.data);
        if (!same(merged, this.user)) { this.user = merged; this.saveLocal(); this.emit('data'); }
        this.sha = remote.sha;
        const rev = this._rev;
        if (remote.sha && same(this.user, { ...emptyUser(), ...remote.data })) break;
        const res = await this.api(`contents/${USER_PATH}`, { method: 'PUT', body: JSON.stringify({ message: 'Atualiza meus dados pelo app', content: b64encode(JSON.stringify(this.user, null, 1)), branch: this.cfg.branch, ...(this.sha ? { sha: this.sha } : {}) }) });
        if (res.status === 409 || res.status === 422) { await new Promise((r) => setTimeout(r, 400 * (tries + 1))); if (tries === 4) throw new Error('Outro aparelho está salvando ao mesmo tempo. Tente de novo.'); continue; }
        if (!res.ok) throw new Error(res.status === 401 ? 'Token inválido ou vencido.' : [403, 404].includes(res.status) ? 'O token não pode gravar neste repositório (Contents: Read and write).' : `O GitHub respondeu ${res.status}.`);
        this.sha = (await res.json()).content.sha;
        if (rev === this._rev) break; // nada mudou enquanto enviava
      }
      this.setStatus('ok');
    } catch (e) { this.fail(e); }
  },

  // ---------------------------------------------------------- imagens
  imageOf(it) {
    const p = this.mark(it.id).photo; const loc = this.photos[it.id];
    if (p === 'art') return null;
    if (loc && (!loc.path || loc.path === p)) return loc.data;
    if (p === 'reel') return this.coverOf(it) || it.img;
    return p || it.img || null;
  },
  coverOf(it) { const r = (it.reels || []).map((n) => this.reels.get(n)).find((x) => x?.cover); return r ? `images/reels/${r.n}.jpg` : null; },
  async setPhoto(id, data) {
    this.photos[id] = { data, path: null };
    try { await idb.put(id, this.photos[id]); } catch {}
    this.setMark(id, { photo: null });
    if (!this.cfg.token) return 'local';
    await this.sendPhoto(id);
    return 'online';
  },
  async sendPhoto(id) {
    const loc = this.photos[id]; const path = `images/user/${id}-${Date.now().toString(36)}.jpg`;
    const res = await this.api(`contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: 'Troca a imagem de um item', content: loc.data.split(',')[1], branch: this.cfg.branch }) });
    if (!res.ok) throw new Error(`O GitHub respondeu ${res.status}.`);
    loc.path = path;
    try { await idb.put(id, loc); } catch {}
    this.setMark(id, { photo: path });
  },
  async sendPhotos() { for (const [id, p] of Object.entries(this.photos)) if (!p.path) try { await this.sendPhoto(id); } catch {} },
  async usePhoto(id, kind) { delete this.photos[id]; try { await idb.del(id); } catch {} this.setMark(id, { photo: kind }); },

  exportJSON() { return JSON.stringify(this.user, null, 2); },
  importJSON(text) {
    const j = JSON.parse(text);
    if (!j || typeof j !== 'object' || !j.marks || !j.items) throw new Error('Esse arquivo não é um backup do MyKeys.');
    this.user = merge(this.user, j); this.persist();
  },
};

// ---------------------------------------------------------------- junção: vence o mais recente
function mergeMap(a = {}, b = {}, combine) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const x = out[k];
    if (x === undefined) out[k] = v;
    else { const newer = (v?.updatedAt || v?.t || 0) > (x?.updatedAt || x?.t || 0); out[k] = combine ? combine(x, v, newer) : newer ? v : x; }
  }
  return out;
}
export function merge(a, b) {
  a = { ...emptyUser(), ...a }; b = { ...emptyUser(), ...(b || {}) };
  return {
    v: 1,
    items: mergeMap(a.items, b.items),
    // apagado = data; restaurar grava o item com data mais nova que a da exclusão
    deleted: mergeMap(a.deleted, b.deleted, (x, y) => Math.max(x, y)),
    marks: mergeMap(a.marks, b.marks, (x, y, newer) => { const log = mergeMap(x.log, y.log); return { ...(newer ? y : x), ...(Object.keys(log).length ? { log } : {}) }; }),
    prefs: mergeMap(a.prefs, b.prefs),
  };
}

function b64encode(str) {
  const bytes = new TextEncoder().encode(str); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) { return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0))); }
