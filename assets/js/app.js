import { store } from './store.js';
import { poster, GOAL_ICON } from './art.js';
import { icon } from './icons.js';
import { esc, inline, block } from './md.js';
import {
  search, SORTS, GROUPS, groupItems, similar, reminders, suggest, matchTasks, setGoals, goalLabel, goalOf, lastUse, daysSince,
  KIND, PRICE, priceLabel, LEVEL, STATUS, BANDS, bandOf, scoreText,
} from './smart.js';
import { parseFicha, splitFichas, norm, slugify } from './parser.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const view = () => $('#view');
const safeJSON = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };

// ================================================================ estado da tela (lembrado no aparelho)
const LS_UI = 'mykeys:ui';
const SCROLL = 'mykeys:scroll';
// As listas longas de música começam fechadas; o resto, aberto.
const FOLDED = { objetivo: ['musica/Piano', 'musica/Guitarra', 'musica/Baixo', 'musica/Cordas e orquestra', 'musica/Sintetizadores', 'musica/Marcas de plugins', 'musica/Aprender'] };
const defaultUI = () => ({ q: '', sort: 'sugestao', group: 'objetivo', layout: 'grid', f: {}, folded: structuredClone(FOLDED), pick: {}, need: '', seg: 'quero' });
let ui = { ...defaultUI(), ...safeJSON(localStorage.getItem(LS_UI)) };
const saveUI = () => { try { localStorage.setItem(LS_UI, JSON.stringify(ui)); } catch {} };

// ================================================================ pedaços de tela
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const fmtDate = (iso) => (iso ? new Date(iso + 'T12:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '') : '');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const pic = (it) => { const src = store.imageOf(it); return poster(it) + (src ? `<img class="${/\/reels\//.test(src) ? 'tall' : ''}" src="${esc(src)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''); };
const scoreTag = (it) => (it.score == null ? '' : `<span class="score" title="Avaliação do Claude, de 0 a 10">${scoreText(it)}</span>`);
const isTool = (it) => it.kind === 'ferramenta';
const bits = (it) => [it.via, it.kind !== 'ferramenta' ? KIND[it.kind] : '', it.price?.tier ? PRICE[it.price.tier] : '', it.level === 3 ? 'Avançado' : ''].filter(Boolean);


function cardHTML(it, { why = '', i = 0 } = {}) {
  const m = it.mark || {}; const u = safeUrl(it.url) || store.links(it)[0]?.url;
  const badges = [m.fav && icon('heart', 'fill'), m.status === 'quero' && icon('bookmark', 'fill'), m.status === 'uso' && icon('check')].filter(Boolean);
  return `<article class="card" style="animation-delay:${Math.min(i, 14) * 20}ms">
    <a href="#/i/${encodeURIComponent(it.id)}"><div class="poster">${pic(it)}</div><h3>${esc(it.title)}</h3></a>
    ${badges.length ? `<div class="badges">${badges.map((b) => `<span class="badge">${b}</span>`).join('')}</div>` : ''}
    ${u ? `<a class="go" href="${esc(u)}" target="_blank" rel="noopener" title="${it.url ? 'Abrir ' + esc(host(u)) : 'Abrir o reel'}">${icon(it.url ? 'external' : 'play')}</a>` : ''}
    <div class="meta">${scoreTag(it)}${bits(it).map(esc).join('<span class="faint">·</span>') || esc(goalLabel(it.goals[0]))}</div>
    ${why ? `<div class="why">${esc(why)}</div>` : ''}
  </article>`;
}
function rowHTML(it, extra) {
  const u = safeUrl(it.url) || store.links(it)[0]?.url;
  return `<div class="row"><a class="row-main" href="#/i/${encodeURIComponent(it.id)}"><div class="poster">${pic(it)}</div>
    <div><h3>${esc(it.title)}${it.mark?.fav ? icon('heart', 'fill xs') : ''}</h3><p>${esc(extra ?? it.what)}</p><div class="meta">${scoreTag(it)} ${[...bits(it), ...(it.platforms || []).slice(0, 2)].map(esc).join(' · ')}</div></div></a>
    ${u ? `<a class="icon-btn" href="${esc(u)}" target="_blank" rel="noopener" title="${it.url ? 'Abrir ' + esc(host(u)) : 'Abrir o reel'}">${icon(it.url ? 'external' : 'play', 's')}</a>` : ''}</div>`;
}
const listHTML = (items, k = { i: 0 }) => (ui.layout === 'grid' ? `<div class="grid">${items.map((r) => cardHTML(r, { i: k.i++ })).join('')}</div>` : `<div class="list">${items.map((r) => rowHTML(r)).join('')}</div>`);
const chip = (label, attrs, on) => `<button class="chip ${on ? 'on' : ''}" aria-pressed="${!!on}" ${attrs}>${label}</button>`;
const empty = (txt, act = '') => `<div class="empty">${icon('key')}<p>${txt}</p>${act}</div>`;

// ================================================================ aviso e painel
let toastT;
function toast(msg, undo) {
  $('.toast')?.remove();
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Desfazer'; b.onclick = () => { el.remove(); undo(); }; el.append(b); }
  document.body.append(el); clearTimeout(toastT); toastT = setTimeout(() => el.remove(), undo ? 6000 : 2800);
}
let lastFocus;
function openSheet(html, onMount) {
  closeSheet(); lastFocus = document.activeElement;
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.onclick = closeSheet;
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.tabIndex = -1; sh.innerHTML = html;
  document.body.append(bg, sh); document.body.style.overflow = 'hidden'; sh.focus({ preventScroll: true });
  onMount?.(sh); return sh;
}
function closeSheet() { if (!$('.sheet')) return; $$('.sheet, .sheet-bg').forEach((e) => e.remove()); document.body.style.overflow = ''; if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true }); }
function confirmSheet(title, text, label, fn) {
  openSheet(`<h2 class="h-l">${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="foot"><button class="btn ghost" data-act="close-sheet">Cancelar</button><button class="btn primary" id="yes">${esc(label)}</button></div>`, (sh) => { $('#yes', sh).onclick = () => { closeSheet(); fn(); }; });
}

// ================================================================ moldura
function shell() {
  document.body.insertAdjacentHTML('afterbegin', `
  <div id="app">
    <header class="topbar">
      <a class="brand" href="#/"><span class="brand-mark">${icon('key')}</span>MyKeys</a><span class="spacer"></span>
      <a class="sync" id="sync" href="#/ajustes"><i></i><span></span></a>
      <a class="icon-btn" href="#/nova" title="Adicionar">${icon('plus')}</a>
      <a class="icon-btn" href="#/ajustes" title="Ajustes">${icon('gear')}</a>
    </header>
    <main id="view"></main>
  </div>
  <nav class="tabs" aria-label="Principal">
    ${[['', 'explorar', 'grid', 'Explorar'], ['escolher', 'escolher', 'sparkle', 'Escolher'], ['preciso', 'preciso', 'target', 'Preciso'], ['uso', 'uso', 'book', 'Meu uso']].map(([h, t, ic, l]) => `<a href="#/${h}" data-tab="${t}" aria-label="${l}">${icon(ic)}<span>${l}</span></a>`).join('')}
  </nav>`);
}
const SYNC = { ok: 'salvo online', pending: 'a enviar', syncing: 'sincronizando', error: 'não salvou online', local: 'só neste aparelho' };
function renderSync() {
  const el = $('#sync'); el.dataset.s = store.status; el.querySelector('span').textContent = SYNC[store.status] || ''; el.title = store.statusMsg || 'Sincronização';
  const box = $('#sync-now'); if (box) box.innerHTML = syncLine();
}
const syncLine = () => `<span class="sync" data-s="${store.status}"><i></i>${esc(SYNC[store.status])}</span>${store.statusMsg ? ` <span class="muted">${esc(store.statusMsg)}</span>` : ''}`;

// ================================================================ rotas
let current = null; let currentArg = '';
function route() {
  const [name, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  let arg = rest.join('/'); try { arg = decodeURIComponent(arg); } catch {}
  const pages = { '': explore, i: detail, escolher: choose, preciso: need, uso: usage, nova: () => editor(), editar: editor, ajustes: settings };
  const page = pages[name] ? name : '';
  const tab = { '': 'explorar', i: 'explorar', escolher: 'escolher', preciso: 'preciso', uso: 'uso' }[page];
  $$('.tabs a').forEach((a) => { const on = a.dataset.tab === tab; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  closeSheet(); flushNote();
  const back = page === '' && current !== null && current !== '';
  current = page; currentArg = arg;
  pages[page](arg);
  document.title = page === 'i' && store.get(arg) ? `${store.get(arg).title} · MyKeys` : 'MyKeys';
  window.scrollTo(0, back ? +sessionStorage.getItem(SCROLL) || 0 : 0);
}

// ================================================================ EXPLORAR
const FILTERS = [
  ['goal', 'Objetivo', () => store.goals.map((g) => [g.id, g.name]), (it, v) => it.goals.some((g) => goalOf(g) === v)],
  ['band', 'Avaliação', () => [...BANDS.map((b) => [b[0], b[1]]), ['sem', 'Sem avaliação']], (it, v) => bandOf(it) === v],
  ['price', 'Preço', () => [...Object.entries(PRICE), ['ni', 'Não informado']], (it, v) => (it.price?.tier || 'ni') === v],
  ['signup', 'Cadastro', () => [['nao', 'Sem cadastro'], ['sim', 'Pede cadastro'], ['ni', 'Não informado']], (it, v) => (it.signup || 'ni') === v],
  ['platform', 'Onde funciona', () => ['Web', 'Celular', 'Computador', 'Plugin de áudio', 'Extensão', 'Câmera'].filter((p) => store.all().some((i) => i.platforms?.includes(p))).map((p) => [p, p]), (it, v) => it.platforms?.includes(v)],
  ['level', 'Dificuldade', () => Object.entries(LEVEL), (it, v) => String(it.level) === v],
  ['kind', 'Tipo', () => Object.entries(KIND), (it, v) => it.kind === v],
  ['lang', 'Idioma', () => [['Português', 'Em português']], (it, v) => it.langs?.includes(v)],
  ['status', 'Meu uso', () => [['fav', 'Favoritas'], ...Object.entries(STATUS), ['novo', 'Ainda não testei']], (it, v) => (v === 'fav' ? !!it.mark?.fav : v === 'novo' ? !it.mark?.status : it.mark?.status === v)],
  ['extra', 'Cuidados', () => [['site', 'Site confirmado'], ['limpo', 'Sem alertas']], (it, v) => (v === 'site' ? ['ok', 'busca'].includes(it.site?.status) : !(it.alerts || []).length && !it.earn)],
];
const passes = (it, f = ui.f) => FILTERS.every(([k, , , test]) => !f[k]?.length || (k === 'extra' ? f[k].every((v) => test(it, v)) : f[k].some((v) => test(it, v))));
const activeFilters = () => FILTERS.flatMap(([k, , opts]) => (ui.f[k] || []).map((v) => [k, v, opts().find(([o]) => o === v)?.[1] || v]));

function explore() {
  const all = store.all();
  view().innerHTML = `
    <section class="hero"><div class="eyebrow">${plural(all.filter(isTool).length, 'ferramenta', 'ferramentas')}</div>
      <h1 class="h-xl">O que você quer fazer hoje?</h1>
      <div class="search">${icon('search')}<input id="q" type="search" autocomplete="off" aria-label="Buscar" placeholder="animar uma foto, achar clientes…" value="${esc(ui.q)}">
        <button class="icon-btn clear ${ui.q ? '' : 'hidden'}" data-act="clear-q" title="Limpar">${icon('x', 's')}</button></div>
      <div class="interp" id="interp" aria-live="polite"></div></section>
    <div id="remind"></div>
    <div class="toolbar">
      <label class="select"><span class="lbl">Ordem</span><select id="sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label class="select"><span class="lbl">Agrupar</span><select id="group">${Object.entries(GROUPS).map(([k, v]) => `<option value="${k}" ${ui.group === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <button class="chip" data-act="filters" title="Filtros">${icon('sliders', 's')} <span>Filtros</span></button><span class="spacer"></span><span class="count" id="count"></span>
      <button class="icon-btn hidden" id="foldall" data-act="fold-all"></button>
      <button class="icon-btn" data-act="layout" title="${ui.layout === 'grid' ? 'Ver em lista' : 'Ver em grade'}">${icon(ui.layout === 'grid' ? 'list' : 'grid')}</button>
    </div>
    <div class="views" id="views" role="group" aria-label="O que mostrar"></div>
    <div class="chips" id="fchips"></div><div id="results"></div>`;
  const q = $('#q'); let deb;
  q.oninput = () => { clearTimeout(deb); $('.search .clear').classList.toggle('hidden', !q.value); deb = setTimeout(() => { ui.q = q.value; saveUI(); results(); }, 130); };
  $('#sort').onchange = (e) => { ui.sort = e.target.value; saveUI(); results(); };
  $('#group').onchange = (e) => { ui.group = e.target.value; saveUI(); results(); };
  results();
}

const foldKeys = () => ((ui.folded ||= {})[ui.group] ||= []);
const isFolded = (k) => !ui.q && foldKeys().includes(k);
function sectionHTML(key, name, n, body, { sub = false, ic = '' } = {}) {
  const f = isFolded(key);
  return `<section class="group ${sub ? 'sub' : ''} ${f ? 'folded' : ''}"><button class="group-h" data-fold="${esc(key)}" aria-expanded="${!f}">${ic ? `<span class="g-ico">${icon(ic, 's')}</span>` : ''}<${sub ? 'h3' : 'h2'}>${esc(name)}</${sub ? 'h3' : 'h2'}><span class="n">${n}</span><span class="chev">${icon('down', 's')}</span></button><div class="group-b">${body}</div></section>`;
}
function results() {
  if (!$('#results')) return; // a busca pode terminar depois de sair da tela
  const all = store.all(); const res = search(all, ui.q);
  // Sem busca, o catálogo é de ferramentas; métodos, canais, marcas e dicas ficam na outra aba.
  const both = !!ui.q.trim() || !!ui.f.kind?.length; const other = ui.view === 'refs';
  $('#views').innerHTML = both ? '' : [['', 'Ferramentas'], ['refs', 'Métodos e referências']].map(([v, l]) => `<button data-act="view" data-v="${v}" aria-pressed="${other === !!v}">${l} <span>${all.filter((it) => isTool(it) !== !!v && passes(it)).length}</span></button>`).join('');
  let list = res.items.filter((x) => passes(x.r) && (both || isTool(x.r) !== other)); const score = new Map(list.map((x) => [x.r.id, x.s]));
  list = list.map((x) => x.r).sort((ui.group === 'avaliacao' && ui.sort === 'sugestao' ? SORTS.avaliacao : SORTS[ui.sort] || SORTS.sugestao).fn);
  const ranked = res.terms.length > 0 || res.best; if (ranked) list.sort((a, b) => score.get(b.id) - score.get(a.id));

  const inter = $('#interp');
  inter.innerHTML = !ui.q.trim() ? '' : `<span class="faint">Entendi:</span>${res.filters.map((f) => `<span class="chip tag soft">${esc(f.label)}</span>`).join('')}${res.terms.map((t) => `<span class="chip tag line ${res.missing.includes(t.w) ? 'miss' : ''}">${esc(t.w)}</span>`).join('')}
    ${res.missing.length && list.length ? `<p>Nada do que você salvou fala em “${esc(res.missing.join(' ou '))}”. Estes são os mais próximos.</p>` : ''}`;
  const chips = activeFilters();
  $('#fchips').innerHTML = chips.map(([k, v, l]) => `<button class="chip tag on" data-unf="${k}" data-v="${esc(v)}">${esc(l)} <span class="x">×</span></button>`).join('') + (chips.length > 1 ? '<button class="chip tag" data-act="clear-f">limpar</button>' : '') + (chips.length || ui.q.trim() ? `<span class="count small">${plural(list.length, 'item', 'itens')}</span>` : '');
  $('#count').textContent = plural(list.length, 'item', 'itens');
  const rem = !ui.q && !chips.length && !other ? reminders(all) : [];
  $('#remind').innerHTML = rem.length ? `<section class="remind"><h2>Para lembrar hoje</h2><div class="strip">${rem.map((r, i) => cardHTML(r.it, { why: r.why, i })).join('')}</div></section>` : '';

  const box = $('#results'); box.classList.toggle('still', !!ui.q);
  if (!list.length) box.innerHTML = empty('Nada com esses critérios.', '<button class="btn small" data-act="clear-all">Limpar busca e filtros</button>');
  else if (ranked) {
    const k = { i: 0 }; const tools = list.filter(isTool); const refs = list.filter((it) => !isTool(it));
    box.innerHTML = (tools.length ? listHTML(tools, k) : '') + (refs.length ? `<h2 class="refs">Métodos e referências</h2>${listHTML(refs, k)}` : '');
  }
  else {
    const k = { i: 0 };
    box.innerHTML = groupItems(list, ui.group, store.goals).map((g) => (!g.name ? listHTML(g.items, k) : sectionHTML(g.id || g.name, g.name, g.items.length,
      g.subs ? g.subs.map((s) => sectionHTML(s.key, s.name, s.items.length, listHTML(s.items, k), { sub: true })).join('') + rest(g, k) : listHTML(g.items, k), { ic: GOAL_ICON[g.id] || '' }))).join('');
  }
  syncFoldAll();
}
// itens do objetivo sem subcategoria (podem vir de itens adicionados à mão)
const rest = (g, k) => { const r = g.items.filter((it) => !g.subs.some((s) => s.items.includes(it))); return r.length ? listHTML(r, k) : ''; };
function toggleFold(b) {
  const l = foldKeys(); const k = b.dataset.fold; const i = l.indexOf(k); if (i >= 0) l.splice(i, 1); else l.push(k);
  saveUI(); const sec = b.closest('.group'); sec.classList.toggle('folded', i < 0); b.setAttribute('aria-expanded', String(i >= 0));
  if (i < 0 && sec.getBoundingClientRect().top < 0) sec.scrollIntoView({ block: 'start' });
  syncFoldAll();
}
const topSections = () => $$('#results > .group > .group-h');
function syncFoldAll() {
  const b = $('#foldall'); if (!b) return; const hs = topSections(); b.classList.toggle('hidden', hs.length < 2);
  const closed = hs.every((h) => h.parentElement.classList.contains('folded'));
  b.dataset.state = closed ? 'open' : 'close'; b.title = closed ? 'Abrir todas as categorias' : 'Fechar todas as categorias'; b.innerHTML = icon(closed ? 'down' : 'up');
}
function foldAll() {
  const close = $('#foldall').dataset.state === 'close';
  // fechar mexe só nas categorias; abrir abre também as subcategorias
  if (close) ui.folded[ui.group] = [...new Set([...foldKeys(), ...topSections().map((h) => h.dataset.fold)])]; else ui.folded[ui.group] = [];
  saveUI(); results();
}
function filterSheet() {
  openSheet(`${FILTERS.map(([k, l, opts]) => `<h3>${l}</h3><div class="chips">${opts().map(([v, t]) => chip(esc(t), `data-fk="${k}" data-fv="${esc(v)}"`, ui.f[k]?.includes(v))).join('')}</div>`).join('')}
    <div class="foot"><button class="btn ghost" data-act="clear-f">Limpar</button><button class="btn primary" data-act="close-sheet">Ver <span id="fcount"></span></button></div>`, (sh) => {
    const upd = () => { saveUI(); results(); $('#fcount', sh).textContent = $('#count').textContent; };
    sh.addEventListener('click', (e) => { const c = e.target.closest('[data-fk]'); if (!c) return; const { fk, fv } = c.dataset; const a = ui.f[fk] || []; ui.f[fk] = a.includes(fv) ? a.filter((x) => x !== fv) : [...a, fv]; c.classList.toggle('on'); c.setAttribute('aria-pressed', ui.f[fk].includes(fv)); upd(); });
    upd();
  });
}

// ================================================================ PÁGINA DO ITEM
const PSRC = { reel: () => 'Segundo o reel.', site: (d) => `Visto no site oficial em ${d}.`, busca: (d) => `Encontrado em busca na web em ${d}.`, você: () => 'Informado por você.' };
const ALERT = { privacidade: 'Dados pessoais', termos: 'Regras de uso', direitos: 'Direitos autorais', publi: 'Conteúdo patrocinado', engano: 'Risco de enganar', seguranca: 'Segurança', saude: 'Saúde', pirataria: 'Pirataria', preco: 'Confira o preço', ganho: 'Promessa de ganho' };
function detail(id) {
  const it = store.get(id);
  if (!it) { view().innerHTML = empty('Item não encontrado.', '<a class="btn small" href="#/">Voltar</a>'); return; }
  const m = it.mark; const all = store.all(); const links = store.links(it); const url = safeUrl(it.url); const d = fmtDate(it.site?.date || store.updated);
  const items = (ids) => (ids || []).map((x) => all.find((i) => i.id === x)).filter(Boolean);
  const uses = items(it.uses); const usedIn = all.filter((x) => x.uses?.includes(it.id)); const alts = items(it.alt);
  const known = new Set([...uses, ...usedIn, ...alts].map((x) => x.id));
  const sims = similar(it, all, 12).filter((x) => !known.has(x.id)).slice(0, 6);
  const siteTip = it.site ? `${it.site.date ? `Visto em ${d}. ` : ''}${it.site.note || (it.site.status === 'nv' ? 'Não consegui abrir daqui, o que não prova que saiu do ar.' : '')}` : '';
  const facts = [
    ['Preço', it.price?.tier ? PRICE[it.price.tier] : 'Não informado', /^(O reel não informa|Não informado( no reel)?)\.?$/.test(it.price?.text || '') ? '' : `${it.price?.text || ''} ${it.price?.text && !/^Não informado/.test(it.price.text) ? (PSRC[it.price.src] || PSRC.reel)(fmtDate(store.updated)) : ''}`],
    ['Cadastro', it.signup === 'nao' ? 'Não pede' : it.signup === 'sim' ? 'Pede' : 'Não informado'],
    ['Funciona em', it.platforms?.join(', ') || 'Não informado'], ['Dificuldade', LEVEL[it.level] || 'Não informado'], ['Idioma', it.langs?.join(', ') || 'Não informado'],
    ...(it.via ? [['Como se usa', it.via, it.uses?.length ? 'O trabalho é feito por esta ferramenta; a IA só recebe o pedido.' : '']] : []),
    ...(it.site ? [['Site', { ok: 'Conferido', busca: 'Confirmado por busca', mudou: 'Mudou', nv: 'Não verificado', sem: 'Não informado' }[it.site.status] || 'Não informado', siteTip]] : []),
  ];
  const linkChips = (l) => `<div class="minis">${l.map((x) => `<a class="mini" href="#/i/${encodeURIComponent(x.id)}"><span class="poster">${pic(x)}</span><span>${esc(x.title)}${x.mark.status === 'uso' ? '<small>você já usa</small>' : ''}</span></a>`).join('')}</div>`;
  const reelLinks = links.map((l) => `<a class="link quiet" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${icon('play', 'xs')}reel${l.by ? ` de @${esc(l.by)}` : ''}</a>`).join('');
  const plugged = usedIn.filter((x) => x.via); const others = usedIn.filter((x) => !x.via);
  const ul = (l) => `<ul class="plain">${l.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
  const sec = (t, h) => (h ? `<section class="section"><h2>${t}</h2>${h}</section>` : '');
  view().innerHTML = `<article class="detail">
    <button class="icon-btn back" data-act="back" title="Voltar">${icon('back')}</button>
    <div class="d-hero"><div class="poster">${pic(it)}<button class="icon-btn photo" data-act="photo" title="Trocar imagem">${icon('camera', 's')}</button></div>
      <div><div class="eyebrow">${[KIND[it.kind], ...new Set(it.goals.map((g) => store.goals.find((x) => x.id === goalOf(g))?.name || ''))].filter(Boolean).map(esc).join(' · ')}</div>
        <h1 class="d-title">${esc(it.title)}</h1><p class="d-what">${esc(it.what)}</p>
        <div class="d-links">${url ? `<a class="link main" href="${esc(url)}" target="_blank" rel="noopener">${esc(host(url))}${icon('external', 'xs')}</a>` : it.kind === 'ferramenta' || it.kind === 'recurso' ? `<a class="link quiet" href="https://www.google.com/search?q=${encodeURIComponent(it.title + ' site oficial')}" target="_blank" rel="noopener">procurar o site oficial</a>` : ''}
          ${it.support ? '' : reelLinks}</div>
      </div></div>
    <div class="actions">
      <button class="icon-btn ${m.fav ? 'on' : ''}" data-act="fav" aria-pressed="${!!m.fav}" title="Favorita">${icon('heart', m.fav ? 'fill' : '')}</button>
      <div class="seg" role="group" aria-label="Meu uso">${[['quero', 'Quero testar'], ['uso', 'Já uso'], ['descartei', 'Descartei']].map(([k, l]) => `<button data-act="status" data-v="${k}" aria-pressed="${m.status === k}">${l}</button>`).join('')}</div>
      <span class="spacer"></span><button class="icon-btn" data-act="share" title="Compartilhar">${icon('share')}</button><a class="icon-btn" href="#/editar/${encodeURIComponent(it.id)}" title="Editar">${icon('edit')}</a>
    </div>
    ${(it.alerts || []).length ? `<div class="alerts">${it.alerts.map((a) => `<p>${icon('alert', 's')}<span><b>${ALERT[a.type] || 'Atenção'}.</b> ${esc(a.text)}</span></p>`).join('')}</div>` : ''}
    ${it.score == null ? '' : `<div class="verdict"><b>${scoreText(it)}</b><p>${esc(it.verdict)}<small>Avaliação do Claude${it.guess ? '. Conheço pouco este item, então é um palpite' : ''}.</small></p></div>`}
    <dl class="facts">${facts.map(([k, v, tip]) => `<div class="fact"><dt>${k}</dt><dd>${esc(v)}</dd>${tip?.trim() ? `<dd class="tip">${esc(tip.trim())}</dd>` : ''}</div>`).join('')}</dl>
    ${sec('Quando usar', it.when ? `<p class="lead">${esc(it.when)}</p>` : '')}
    ${it.earn ? sec('O que o reel promete', `<dl class="kv"><dt>Promessa</dt><dd>${esc(it.earn.promise)} <span class="faint">É o que o reel diz, não um resultado comprovado.</span></dd><dt>Custo</dt><dd>${esc(it.earn.cost || 'Não informado')}</dd><dt>Precisa de</dt><dd>${esc(it.earn.req || 'Não informado')}</dd>${it.earn.flags?.length ? `<dt>Atenção</dt><dd>${it.earn.flags.map(esc).join('. ')}.</dd>` : ''}</dl>`) : ''}
    ${sec('Como começar', it.steps?.length ? `<ol class="steps">${it.steps.map((s) => `<li>${inline(s)}</li>`).join('')}</ol>` : '')}
    ${sec(it.kind === 'ferramenta' ? 'Funciona junto com' : 'Usa', uses.length ? linkChips(uses) : '')}
    ${sec('Dicas', it.tips?.length ? ul(it.tips) : '')}
    ${sec('Limitações', it.limits?.length ? ul(it.limits) : '')}
    ${sec('Ferramentas que você liga aqui', plugged.length ? linkChips(plugged) : '')}
    ${sec('Usada com', others.length ? linkChips(others) : '')}
    ${sec('Reels em que aparece', it.support && links.length ? `<div class="d-links">${reelLinks}</div>` : '')}
    ${sec('Alternativas', alts.length ? linkChips(alts) : '')}
    <section class="section"><h2>Minhas anotações</h2>
      <div class="stars" role="group" aria-label="Nota">${[1, 2, 3, 4, 5].map((n) => `<button data-act="star" data-v="${n}" class="${(m.stars || 0) >= n ? 'on' : ''}" aria-label="${plural(n, 'estrela', 'estrelas')}">${icon('star', (m.stars || 0) >= n ? 'fill' : '')}</button>`).join('')}</div>
      <textarea class="note" id="note" rows="3" aria-label="Anotações" placeholder="O que achou, para que serviu…">${esc(m.note || '')}</textarea>
      <div class="log">${store.logs(it.id).map((l) => `<div><time>${fmtDate(l.d)}</time><span>${esc(l.note || 'Testei')}</span><button class="icon-btn" data-act="del-log" data-v="${l.id}" title="Apagar registro">${icon('x', 'xs')}</button></div>`).join('')}</div>
      <button class="btn small" data-act="log">Registrar um teste</button></section>
    ${sec('Parecidas', sims.length ? `<div class="grid small">${sims.map((x, i) => cardHTML(x, { i })).join('')}</div>` : '')}
    ${(it.reels || []).map((n) => store.reels.get(n)).filter(Boolean).map((r) => `<details class="more"><summary>Ficha do reel: ${esc(r.title)}</summary><div class="prose">${[['O que faz', r.what], ['Passo a passo', r.steps], ['Casos de uso', r.cases], ['Limitações e ressalvas', r.limits]].filter(([, t]) => t).map(([h, t]) => `<h4>${h}</h4>${block(t)}`).join('')}</div></details>`).join('')}
  </article>`;
  const note = $('#note'); note.oninput = () => { pendingNote = { id: it.id, note: note.value }; clearTimeout(noteT); noteT = setTimeout(flushNote, 700); };
}
let noteT; let pendingNote = null;
function flushNote() { clearTimeout(noteT); if (!pendingNote) return; const { id, note } = pendingNote; pendingNote = null; quiet = true; store.setMark(id, { note }); quiet = false; }

function logSheet(it) {
  openSheet(`<h2 class="h-l">Como foi com ${esc(it.title)}?</h2><label class="field"><span>Data</span><input type="date" id="ld" value="${today()}" max="${today()}"></label><label class="field"><span>O que fiz ou achei</span><textarea id="ln" rows="3"></textarea></label>
    <h3>Agora ela fica como</h3><div class="chips">${Object.entries(STATUS).map(([k, l]) => chip(l, `data-ls="${k}"`, it.mark.status === k)).join('')}</div>
    <div class="foot"><button class="btn ghost" data-act="close-sheet">Cancelar</button><button class="btn primary" id="ls">Salvar</button></div>`, (sh) => {
    let st = it.mark.status || null;
    sh.addEventListener('click', (e) => { const b = e.target.closest('[data-ls]'); if (b) { st = st === b.dataset.ls ? null : b.dataset.ls; $$('[data-ls]', sh).forEach((x) => { x.classList.toggle('on', x.dataset.ls === st); x.setAttribute('aria-pressed', x.dataset.ls === st); }); } });
    $('#ls', sh).onclick = () => { const dt = $('#ld', sh).value || today(); const n = $('#ln', sh).value.trim(); closeSheet(); if (st !== (it.mark.status || null)) store.setMark(it.id, { status: st }); store.addLog(it.id, dt, n); toast('Teste registrado'); };
  });
}
function photoSheet(it) {
  const reel = store.coverOf(it);
  openSheet(`<h2 class="h-l">Imagem</h2><p class="muted">${it.imgSrc && !it.mark.photo && !store.photos[it.id] ? `A atual é: ${esc(it.imgSrc)}.` : 'Escolha a imagem deste item.'}</p>
    <div class="menu"><label>${icon('image')}Escolher uma foto<input type="file" accept="image/*" id="pf" class="sr"></label>${it.img ? `<button data-p="">${icon('sync')}Usar a original</button>` : ''}${reel && reel !== it.img ? `<button data-p="reel">${icon('play')}Usar a capa do reel</button>` : ''}<button data-p="art">${icon('sparkle')}Usar a ilustração</button></div>
    <p class="faint">Você também pode colar uma imagem copiada (Ctrl+V).</p>`, (sh) => {
    const use = async (file) => { try { const d = await resize(file); closeSheet(); toast((await store.setPhoto(it.id, d)) === 'online' ? 'Imagem salva online' : 'Imagem salva neste aparelho'); } catch (e) { toast(`Não deu para enviar a imagem. ${e.message || ''}`); } };
    $('#pf', sh).onchange = (e) => e.target.files[0] && use(e.target.files[0]);
    sh.onpaste = (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) use(f); };
    $$('[data-p]', sh).forEach((b) => { b.onclick = () => { closeSheet(); store.usePhoto(it.id, b.dataset.p || null); }; });
  });
}
async function resize(file) {
  const im = await createImageBitmap(file).catch(() => { throw new Error('Formato não reconhecido.'); }); const k = Math.min(1, 900 / Math.max(im.width, im.height));
  const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82);
}

// ================================================================ ESCOLHER
function choose() {
  const p = ui.pick; const g = store.goals.find((x) => x.id === p.goal);
  const pool = store.all().filter((it) => it.kind !== 'registro' && it.mark.status !== 'descartei' && (!p.goal || it.goals.some((x) => goalOf(x) === p.goal)) && (!p.sub || it.goals.includes(`${p.goal}/${p.sub}`))
    && (!p.free || ['gratis', ...(p.free === '1' ? ['freemium'] : [])].includes(it.price?.tier)) && (!p.where || it.platforms?.includes(p.where)) && (!p.level || it.level === 1) && (!p.fresh || !it.mark.status));
  const q = (k, title, opts) => `<div class="q"><h2>${title}</h2><div class="chips">${opts.map(([v, l]) => chip(esc(l), `data-pk="${k}" data-pv="${esc(v)}"`, (p[k] || '') === v)).join('')}</div></div>`;
  const top = [...pool].sort((a, b) => suggest(b) - suggest(a)).slice(0, 6);
  view().innerHTML = `<section class="hero"><h1 class="h-xl">Me ajude a escolher</h1></section>
    ${q('goal', 'Para quê?', store.goals.map((x) => [x.id, x.name]))}
    ${g?.subs.length ? q('sub', 'Mais exatamente', [['', 'Tanto faz'], ...g.subs.map((s) => [s, s])]) : ''}
    ${q('free', 'Quanto quer gastar?', [['', 'Tanto faz'], ['1', 'Ter um plano grátis já serve'], ['2', 'Nada']])}
    ${q('where', 'Onde vai usar?', [['', 'Tanto faz'], ['Web', 'No navegador'], ['Celular', 'No celular'], ['Computador', 'Instalada no computador'], ['Plugin de áudio', 'No meu programa de música']])}
    ${q('level', 'Quer algo fácil?', [['', 'Tanto faz'], ['1', 'Sim']])}${q('fresh', 'Já conhecidas entram?', [['', 'Sim'], ['1', 'Só as que ainda não testei']])}
    <section class="section"><h2>${pool.length ? plural(pool.length, 'opção', 'opções') : 'Nenhuma opção'}</h2>
    ${pool.length ? `<div class="grid small">${top.map((x, i) => cardHTML(x, { i })).join('')}</div><div class="foot-l">${pool.length > 1 ? `<button class="btn small" data-act="draw">${icon('dice', 's')} Sortear uma para experimentar</button>` : ''}${pool.length > 6 && p.goal ? '<button class="btn small ghost" data-act="see-all">Ver todas em Explorar</button>' : ''}</div>`
      : '<p class="muted">O preço ou a plataforma de muitos itens não foi informado no reel, e eles ficam de fora desses filtros. Tente “Tanto faz” em alguma resposta.</p>'}</section>`;
  choose.pool = pool;
}
function draw() {
  const it = choose.pool[Math.floor(Math.random() * choose.pool.length)];
  openSheet(`<div class="drawn">${cardHTML(it)}<p>${esc(it.what)}</p></div><div class="foot"><button class="btn ghost" id="again">Outra</button><button class="btn primary" id="want">Quero testar</button></div>`, (sh) => {
    $('#again', sh).onclick = draw; $('#want', sh).onclick = () => { closeSheet(); store.setMark(it.id, { status: 'quero' }); location.hash = `#/i/${encodeURIComponent(it.id)}`; toast('Guardada em Quero testar'); };
  });
}

// ================================================================ PRECISO
const mine = () => store.all().filter((i) => i.mark.status === 'uso');
function need() {
  view().innerHTML = `<section class="hero"><h1 class="h-xl">O que você precisa fazer?</h1>
      <div class="search">${icon('target')}<input id="nq" type="search" autocomplete="off" aria-label="Descreva a tarefa" placeholder="Descreva a tarefa" value="${esc(ui.need)}"></div></section>
    <div class="chips" id="tasks">${store.tasks.map((t) => chip(esc(t.title), `data-task="${esc(t.title)}"`, ui.need === t.title)).join('')}</div>
    <div class="have"><span class="faint">Já uso:</span><span id="have"></span></div><div id="nres"></div>`;
  let deb; $('#nq').oninput = (e) => { clearTimeout(deb); deb = setTimeout(() => { ui.need = e.target.value; saveUI(); needResults(); }, 180); };
  needResults();
}
function needResults() {
  if (!$('#nres')) return;
  const have = mine(); const ids = new Set(have.map((x) => x.id));
  $('#have').innerHTML = have.map((x) => `<button class="chip tag" data-unuse="${x.id}" title="Tirar de Já uso">${esc(x.title)} <span class="x">×</span></button>`).join('') + `<button class="chip tag dash" data-act="add-have">${icon('plus', 'xs')} marcar</button>`;
  $$('#tasks .chip').forEach((c) => { const on = c.dataset.task === ui.need; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
  const box = $('#nres'); const q = ui.need.trim(); $('#tasks').classList.toggle('scroll', !!q); if (!q) { box.innerHTML = ''; return; }
  const all = store.all(); const by = new Map(all.map((x) => [x.id, x])); const exact = store.tasks.find((t) => t.title === q);
  const tasks = exact ? [exact] : matchTasks(store.tasks, q);
  const flow = tasks.map((t) => {
    const steps = t.steps.map((s) => ({ text: s.text, opts: s.ids.map((i) => by.get(i)).filter((x) => x && x.mark.status !== 'descartei').sort((a, b) => ids.has(b.id) - ids.has(a.id)) })).filter((s) => s.opts.length);
    const ok = steps.filter((s) => s.opts.some((o) => ids.has(o.id))).length;
    return `<section class="section"><h2>${esc(t.title)}</h2>${ok ? `<p class="muted">Você já tem ${ok} de ${plural(steps.length, 'etapa', 'etapas')}.</p>` : ''}<ol class="flow">${steps.map((s) => `<li class="${ids.has(s.opts[0].id) ? 'ok' : ''}"><b>${esc(s.text)}</b><div class="minis">${s.opts.map((x) => `<a class="mini ${ids.has(x.id) ? 'mine' : ''}" href="#/i/${encodeURIComponent(x.id)}"><span class="poster">${pic(x)}</span><span>${esc(x.title)}<small>${ids.has(x.id) ? 'você já usa' : esc(priceLabel(x))}</small></span></a>`).join('')}</div></li>`).join('')}</ol></section>`;
  }).join('');
  const methods = all.filter((x) => x.uses?.length > 1 && x.kind !== 'registro' && !isTool(x) && x.uses.some((u) => ids.has(u)));
  const res = exact ? { items: [], missing: [] } : search(all.filter((x) => x.kind !== 'registro' && x.mark.status !== 'descartei'), q);
  const direct = res.items.slice(0, 6).map((x) => x.r); const dset = new Set(direct.map((x) => x.id));
  const combos = methods.filter((x) => dset.has(x.id) || tasks.some((t) => t.steps.some((s) => s.ids.includes(x.id)))).slice(0, 3);
  box.innerHTML = (direct.length ? `<section class="section"><h2>${res.missing?.length ? 'Mais próximas' : 'Resolvem direto'}</h2>${res.missing?.length ? `<p class="muted">Nada do que você salvou fala em “${esc(res.missing.join(' ou '))}”.</p>` : ''}<div class="list">${direct.map((x) => rowHTML(x, ids.has(x.id) ? `Você já usa. ${x.what}` : x.what)).join('')}</div></section>` : '') + flow
    + (combos.length ? `<section class="section"><h2>Métodos com o que você já usa</h2><div class="list">${combos.map((x) => rowHTML(x, `Você já usa ${x.uses.filter((u) => ids.has(u)).map((u) => by.get(u)?.title).join(', ')}. Falta: ${x.uses.filter((u) => !ids.has(u)).map((u) => by.get(u)?.title).filter(Boolean).join(', ') || 'nada'}.`)).join('')}</div></section>` : '');
  if (!box.innerHTML) box.innerHTML = empty('Nada do que você salvou resolve isso ainda.', by.get('taaft') ? '<a class="btn small" href="#/i/taaft">Procurar em um diretório de IA</a>' : '');
}
function haveSheet() {
  const opts = store.all().filter((x) => x.kind === 'ferramenta');
  openSheet(`<h2 class="h-l">O que você já usa?</h2><label class="field"><input type="search" id="hq" placeholder="Filtrar" aria-label="Filtrar"></label><div class="chips" id="hl"></div><div class="foot"><span></span><button class="btn primary" data-act="close-sheet">Pronto</button></div>`, (sh) => {
    const draw2 = () => { const t = norm($('#hq', sh).value); const l = opts.filter((x) => !t || norm(x.title).includes(t)).sort((a, b) => (store.mark(b.id).status === 'uso') - (store.mark(a.id).status === 'uso') || (b.reels?.length || 0) - (a.reels?.length || 0) || suggest(b) - suggest(a)).slice(0, 48); $('#hl', sh).innerHTML = l.map((x) => chip(esc(x.title), `data-h="${x.id}"`, store.mark(x.id).status === 'uso')).join(''); };
    $('#hq', sh).oninput = draw2; draw2();
    $('#hl', sh).onclick = (e) => { const b = e.target.closest('[data-h]'); if (!b) return; const on = store.mark(b.dataset.h).status !== 'uso'; store.setMark(b.dataset.h, { status: on ? 'uso' : null }); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
  });
}

// ================================================================ MEU USO
function usage() {
  const all = store.all(); const c = (f) => all.filter(f);
  const logs = all.flatMap((it) => store.logs(it.id).map((l) => ({ it, l }))).sort((a, b) => b.l.d.localeCompare(a.l.d) || b.l.t - a.l.t);
  const segs = { quero: ['Quero testar', c((i) => i.mark.status === 'quero')], uso: ['Já uso', c((i) => i.mark.status === 'uso')], fav: ['Favoritas', c((i) => i.mark.fav)], descartei: ['Descartadas', c((i) => i.mark.status === 'descartei')], diario: ['Diário', logs] };
  const [, items] = segs[ui.seg] || segs.quero;
  const hint = { quero: 'Marque “Quero testar” em um item e ele aparece aqui.', uso: 'O que você marcar como “Já uso” aparece aqui e entra nas sugestões de Preciso.', fav: 'Toque no coração de um item para guardá-lo aqui.', descartei: 'O que você descartar deixa de ser sugerido e fica guardado aqui.', diario: 'Registre um teste na página de um item para começar o diário.' };
  let month = '';
  const body = !items.length ? empty(hint[ui.seg]) : ui.seg === 'diario' ? `<ul class="timeline">${logs.map(({ it, l }) => { const mo = new Date(l.d + 'T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); const h = mo !== month ? `<li class="mo">${esc(mo)}</li>` : ''; month = mo; return `${h}<li><time>${+l.d.slice(8)}</time><a href="#/i/${encodeURIComponent(it.id)}"><b>${esc(it.title)}</b><span>${esc(l.note || 'Testei')}</span></a></li>`; }).join('')}</ul>`
    : `<div class="list">${items.map((x) => { const d = daysSince(lastUse(x)); return rowHTML(x, [x.mark.stars ? '★'.repeat(x.mark.stars) : '', x.mark.note?.trim() || '', d == null ? '' : d === 0 ? 'Usada hoje' : `Usada há ${plural(d, 'dia', 'dias')}`].filter(Boolean).join(' · ') || x.what); }).join('')}</div>`;
  view().innerHTML = `<section class="hero"><h1 class="h-xl">Meu uso</h1></section><div class="chips scroll">${Object.entries(segs).map(([k, [l, x]]) => chip(`${l}${x.length ? ` <span class="faint">${x.length}</span>` : ''}`, `data-seg="${k}"`, ui.seg === k)).join('')}</div><div class="use-body">${body}</div>`;
}

// ================================================================ ADICIONAR E EDITAR
const PROMPT = `Transcreva este reel e escreva uma ficha neste formato, sem inventar. O que não aparecer, escreva "não informado".

## Nome da ferramenta e para que serve
- **Autor:** @perfil
- **Link do reel:** https://www.instagram.com/reel/…
- **Ferramentas:** **Nome**, **Outra**
- **Site:** https://…
- **O que faz:** uma ou duas frases

### Categorias
- **Área:** …
- **Plataforma/dispositivo:** web, celular, computador, extensão ou plugin
- **Custo:** …
- **Nível:** iniciante, intermediário ou avançado

### Passo a passo
1. …

### Casos de uso
- …

### Limitações
- …`;
function editor(id) {
  const old = id ? store.get(id) : null;
  if (id && !old) { view().innerHTML = empty('Item não encontrado.', '<a class="btn small" href="#/">Voltar</a>'); return; }
  let it = old ? structuredClone(old) : { title: '', kind: 'ferramenta', goals: [], what: '', when: '', steps: [], price: { tier: null, text: '' }, signup: null, platforms: [], level: null, langs: [], limits: [], tips: [], links: [], tags: '', url: '' };
  let many = null; // ficha que cita várias ferramentas
  const link = () => (old ? store.links(old).map((l) => l.url).join('\n') : (it.links || []).map((l) => l.url).join('\n'));
  const area = (k, l, rows, v, hint = '') => `<label class="field"><span>${l}</span><textarea id="e-${k}" rows="${rows}">${esc(v || '')}</textarea>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const sel = (k, l, opts, v) => `<label class="field"><span>${l}</span><select id="e-${k}">${opts.map(([a, b]) => `<option value="${a}" ${String(v ?? '') === a ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`;
  const form = () => `
    ${many ? `<div class="note-box"><p>A ficha cita ${plural(many.tools.length, 'ferramenta', 'ferramentas')}. Cada uma marcada vira um item, ligado ao mesmo reel.</p><div class="chips">${many.tools.map((t, i) => chip(esc(t), `data-many="${i}"`, many.on.has(i))).join('')}</div></div>` : `<label class="field"><span>Nome</span><input id="e-title" value="${esc(it.title)}" autocomplete="off"></label>`}
    <label class="field"><span>Site oficial</span><input id="e-url" type="url" inputmode="url" value="${esc(it.url || '')}" placeholder="https://"></label>
    ${area('links', 'Link do reel', 1, link(), 'Um por linha.')}
    ${area('what', 'O que faz', 3, it.what)}${area('when', 'Quando usar', 2, it.when)}
    <div class="field"><span>Objetivo</span><small>Marque todos em que ela serve.${it.guess ? ' Os marcados são um palpite pelo texto: confira.' : ''}</small><div class="goals">${store.goals.map((g) => `<div><b>${esc(g.name)}</b><div class="chips">${(g.subs.length ? g.subs.map((s) => [`${g.id}/${s}`, s]) : [[g.id, g.name]]).map(([v, l]) => chip(esc(l), `data-goal="${esc(v)}"`, it.goals.includes(v))).join('')}</div></div>`).join('')}</div></div>
    ${area('steps', 'Como começar', 4, (it.steps || []).join('\n'), 'Um passo por linha.')}
    <div class="cols">${sel('kind', 'Tipo', Object.entries(KIND), it.kind)}${sel('tier', 'Preço', [['', 'Não informado'], ...Object.entries(PRICE)], it.price?.tier)}${sel('signup', 'Cadastro', [['', 'Não informado'], ['nao', 'Não pede'], ['sim', 'Pede']], it.signup)}${sel('level', 'Dificuldade', [['', 'Não informado'], ...Object.entries(LEVEL)], it.level)}</div>
    <label class="field"><span>Detalhe do preço</span><input id="e-ptext" value="${esc(it.price?.text || '')}"></label>
    <div class="field"><span>Funciona em</span><div class="chips">${['Web', 'Celular', 'Computador', 'Plugin de áudio', 'Extensão', 'Câmera'].map((p) => chip(p, `data-plat="${p}"`, it.platforms?.includes(p))).join('')}</div></div>
    <div class="field"><span>Idioma</span><div class="chips">${['Português', 'Inglês', 'Espanhol'].map((p) => chip(p, `data-lang="${p}"`, it.langs?.includes(p))).join('')}</div></div>
    ${area('limits', 'Limitações', 2, (it.limits || []).join('\n'))}${area('tips', 'Dicas', 2, (it.tips || []).join('\n'))}
    <label class="field"><span>Palavras para a busca</span><input id="e-tags" value="${esc(it.tags || '')}"></label>
    <div class="foot">${old ? `<button class="btn ghost" id="e-del">${icon('trash', 's')} Apagar</button>` : '<span></span>'}<button class="btn primary" id="e-save">${many && many.on.size > 1 ? `Criar ${many.on.size} itens` : 'Salvar'}</button></div>`;
  view().innerHTML = `<div class="form"><button class="icon-btn back" data-act="back" title="Voltar">${icon('back')}</button><h1 class="h-xl">${old ? 'Editar' : 'Adicionar'}</h1>
    ${old ? '' : `<details class="paste" open><summary>Colar uma ficha</summary><p>Cole o texto e eu preencho os campos. Dá para colar várias fichas de uma vez. <button class="link" id="p-copy">Copiar um pedido pronto</button> para uma IA escrever a ficha do reel.</p><textarea id="p-text" rows="5" aria-label="Ficha" placeholder="## Nome da ferramenta…"></textarea><div class="foot-l"><button class="btn small" id="p-go">Preencher</button><span class="muted" id="p-msg" role="status"></span></div></details>`}
    <div id="form">${form()}</div></div>`;

  const val = (k) => $(`#e-${k}`)?.value.trim() ?? ''; const lines = (k) => val(k).split('\n').map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
  const read = () => {
    const p = val('ptext'); const by = Object.fromEntries((old ? store.links(old) : it.links || []).map((l) => [l.url, l]));
    const rs = lines('links').map((u) => by[u] || { url: u, by: null });
    Object.assign(it, { title: many ? it.title : val('title'), url: val('url') || null, what: val('what'), when: val('when'), steps: lines('steps'), kind: val('kind'), signup: val('signup') || null, level: +val('level') || null, limits: lines('limits'), tips: lines('tips'), tags: val('tags'),
      price: { tier: val('tier') || null, text: p, src: old && p === old.price?.text && (val('tier') || null) === (old.price?.tier || null) ? old.price.src : it.price?.src === 'reel' && !old ? 'reel' : 'você' }, reels: rs.filter((l) => l.n).map((l) => l.n), links: rs.filter((l) => !l.n).map(({ url, by: b }) => ({ url, by: b })) });
  };
  const redraw = () => { $('#form').innerHTML = form(); wire(); };
  const flip = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const fresh = (x) => { let sid = slugify(x.title); const b = sid; let n = 2; while (store.base.some((i) => i.id === sid) || store.user.items[sid]) sid = `${b}-${n++}`; return sid; };
  // Se a ferramenta já existe, só junta o link do reel novo.
  const put = (x) => {
    const key = (s) => norm(s).replace(/\(.*?\)|\.(com|so|io|ai|me|media|video|net|us|eu)\b/g, '').replace(/[^a-z0-9]/g, '');
    const ex = store.all().find((i) => key(i.title) === key(x.title));
    if (ex) { const have = new Set(store.links(ex).map((l) => l.url.replace(/[/?].*$/, '') + l.url)); const add = (x.links || []).filter((l) => ![...have].some((h) => h.includes(l.url.replace(/\/?(\?.*)?$/, '')))); if (add.length) store.saveItem({ ...ex, links: [...(ex.links || []), ...add] }); return { id: ex.id, merged: true }; }
    const { guess, ...c } = x; const uid = fresh(c); store.saveItem({ ...c, id: uid, site: c.kind === 'ferramenta' || c.kind === 'recurso' ? { status: c.url ? 'nv' : 'sem', note: c.url ? 'Informado por você.' : '' } : null, userAdded: true, alerts: c.alerts || [], uses: c.uses || [], alt: c.alt || [] }); return { id: uid, merged: false };
  };
  const check = () => { if (!many && !it.title) { toast('Falta o nome.'); $('#e-title').focus(); return false; } if (it.url && !safeUrl(it.url)) { toast('O site precisa começar com https://'); $('#e-url').focus(); return false; } if ((it.links || []).some((l) => !safeUrl(l.url))) { toast('O link do reel precisa começar com https://'); $('#e-links').focus(); return false; } if (!it.goals.length) { toast('Marque pelo menos um objetivo.'); $('.goals').scrollIntoView({ block: 'center' }); return false; } return true; };
  function wire() {
    const f = $('#form');
    f.onclick = (e) => {
      const b = e.target.closest('.chip'); if (!b) return; const { goal, plat, lang, many: mi } = b.dataset;
      if (goal) it.goals = flip(it.goals, goal); else if (plat) it.platforms = flip(it.platforms || [], plat); else if (lang) it.langs = flip(it.langs || [], lang);
      else if (mi) { if (many.on.has(+mi)) many.on.delete(+mi); else many.on.add(+mi); $('#e-save').textContent = many.on.size > 1 ? `Criar ${many.on.size} itens` : 'Salvar'; }
      b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on'));
    };
    $('#e-save').onclick = () => {
      read(); if (!check()) return;
      if (old) {
        if (it.url !== old.url && it.site) it.site = { status: it.url ? 'nv' : 'sem', note: it.url ? 'Informado por você.' : '' };
        if (!it.site && ['ferramenta', 'recurso'].includes(it.kind)) it.site = { status: it.url ? 'nv' : 'sem', note: '' };
        store.saveItem(it); toast('Salvo'); location.hash = `#/i/${encodeURIComponent(it.id)}`; return;
      }
      if (many) {
        const names = many.tools.filter((_, i) => many.on.has(i)); if (!names.length) { toast('Marque pelo menos uma ferramenta.'); return; }
        const out = names.map((t) => put({ ...structuredClone(it), title: t, url: names.length === 1 ? it.url : null })); const mg = out.filter((x) => x.merged).length;
        toast(`${plural(out.length - mg, 'item criado', 'itens criados')}${mg ? `, ${mg} já existia${mg > 1 ? 'm' : ''} e ganhou o link` : ''}`); location.hash = out.length === 1 ? `#/i/${out[0].id}` : '#/'; return;
      }
      const o = put(it); toast(o.merged ? 'Esse item já existia. Juntei o link do reel.' : 'Adicionado'); location.hash = `#/i/${encodeURIComponent(o.id)}`;
    };
    if (old) $('#e-del').onclick = () => confirmSheet(`Apagar ${old.title}?`, 'Você pode restaurar depois em Ajustes.', 'Apagar', () => { store.deleteItem(old.id); location.hash = '#/'; toast('Apagado', () => store.restore(old.id)); });
  }
  wire();
  if (!old) {
    $('#p-copy').onclick = () => navigator.clipboard.writeText(PROMPT).then(() => toast('Pedido copiado'), () => openSheet(`<pre class="code">${esc(PROMPT)}</pre>`));
    $('#p-go').onclick = () => {
      const text = $('#p-text').value.trim(); const msg = $('#p-msg'); if (!text) { msg.textContent = 'Cole a ficha primeiro.'; return; }
      const parts = splitFichas(text);
      if (parts.length > 1) { batch(parts, put); return; }
      const r = parseFicha(text); fill(r);
      const miss = Object.entries({ 'link do reel': r.found.reel, site: r.found.site, preço: r.price.tier, passos: r.found.passos }).filter(([, v]) => !v).map(([k]) => k);
      msg.textContent = `Preenchi o que achei.${miss.length ? ` Não encontrei: ${miss.join(', ')}.` : ''}`; $('#form').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }
  function fill(r) {
    many = r.tools.length > 1 ? { tools: r.tools, on: new Set(r.tools.map((_, i) => i)) } : null;
    const { tools, by, reel, found, ...rest2 } = r; it = { ...it, ...rest2, title: r.tools.length === 1 ? r.tools[0] : r.title, links: reel ? [{ url: reel, by }] : [], langs: [], guess: r.goals.length > 0 }; redraw();
  }
}
function batch(parts, put) {
  const rs = parts.map(parseFicha); const rows = rs.flatMap((r) => (r.tools.length ? r.tools : [r.title]).map((t) => ({ t, r, one: r.tools.length <= 1 })));
  openSheet(`<h2 class="h-l">${plural(parts.length, 'ficha', 'fichas')}, ${plural(rows.length, 'item', 'itens')}</h2><p class="muted">Desmarque o que não for ferramenta. O objetivo é um palpite pelo texto; ajuste depois em cada item.</p><div class="chips">${rows.map((x, i) => chip(esc(x.t), `data-b="${i}"`, true)).join('')}</div><div class="foot"><button class="btn ghost" data-act="close-sheet">Cancelar</button><button class="btn primary" id="b-go">Adicionar</button></div>`, (sh) => {
    sh.addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b) { b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); } });
    $('#b-go', sh).onclick = () => {
      let n = 0; let mg = 0; for (const b of $$('[data-b].on', sh)) { const { t, r, one: o } = rows[+b.dataset.b]; const { tools, by, reel, found, ...x } = r; const res = put({ ...x, title: t, url: o ? r.url : null, links: reel ? [{ url: reel, by }] : [], langs: [], goals: r.goals.length ? r.goals : ['vida/Fora do tema'] }); if (res.merged) mg++; else n++; }
      closeSheet(); location.hash = '#/'; toast(`${plural(n, 'item criado', 'itens criados')}${mg ? `, ${mg} já existiam` : ''}`);
    };
  });
}

// ================================================================ AJUSTES
let installEvt = null;
function settings() {
  const c = store.cfg; const del = store.deletedList(); const tokenUrl = `https://github.com/settings/personal-access-tokens/new?name=MyKeys&description=${encodeURIComponent('App MyKeys')}&contents=write&target_name=${encodeURIComponent(c.owner)}`;
  view().innerHTML = `<div class="form"><h1 class="h-xl">Ajustes</h1>
    <section class="section"><h2>Sincronização</h2><p id="sync-now">${syncLine()}</p>
      ${c.token ? `<p class="muted">Salvando em ${esc(c.owner)}/${esc(c.repo)}, branch ${esc(c.branch)}.</p><div class="foot-l"><button class="btn small" id="s-now">${icon('sync', 's')} Sincronizar agora</button><button class="btn small ghost" id="s-off">Remover token deste aparelho</button></div>`
      : `<p class="muted">Sem token, o que você marca fica só neste navegador. Com ele, vai para o repositório e aparece nos seus outros aparelhos.</p>
        <ol class="steps"><li><a class="link" href="${tokenUrl}" target="_blank" rel="noopener">Abra a criação de token no GitHub</a> e escolha uma validade.</li><li>Em Repository access, marque Only select repositories e escolha <b>${esc(c.repo)}</b>.</li><li>Em Permissions, deixe só <b>Contents: Read and write</b>. Metadata entra sozinha.</li><li>Clique em Generate token, copie e cole aqui.</li></ol>`}
      <label class="field"><span>${c.token ? 'Trocar o token' : 'Token'}</span><input id="s-token" type="password" autocomplete="off" placeholder="github_pat_…"></label>
      <details class="more"><summary>Opções avançadas</summary><div class="cols"><label class="field"><span>Dono</span><input id="s-owner" value="${esc(c.owner)}"></label><label class="field"><span>Repositório</span><input id="s-repo" value="${esc(c.repo)}"></label></div><label class="field"><span>Branch</span><input id="s-branch" value="${c.auto ? '' : esc(c.branch)}" placeholder="descobrir sozinho${c.branch ? ` (${esc(c.branch)})` : ''}"><small>Precisa ser a mesma que o GitHub Pages publica.</small></label></details>
      <button class="btn primary" id="s-save">Conectar</button> <span class="muted" id="s-msg" role="status"></span>
      <p class="faint fine">O token fica só neste aparelho. O repositório é público, então notas, diário e itens que você criar também ficam visíveis em data/user.json. Não anote senhas.</p></section>
    <section class="section"><h2>Backup</h2><div class="foot-l"><button class="btn small" id="b-exp">Baixar meus dados</button><label class="btn small">Restaurar de um arquivo<input type="file" accept=".json,application/json" id="b-imp" class="sr"></label></div></section>
    ${del.length ? `<section class="section"><h2>Apagados</h2><div class="log">${del.map((x) => `<div><span>${esc(x.title)}</span><button class="btn small ghost" data-restore="${esc(x.id)}">Restaurar</button></div>`).join('')}</div></section>` : ''}
    <section class="section"><h2>Instalar</h2>${matchMedia('(display-mode: standalone)').matches ? '<p class="muted">Já está instalado.</p>' : installEvt ? '<button class="btn small" id="s-inst">Instalar na tela inicial</button>' : '<p class="muted">No iPhone: Safari, Compartilhar, Adicionar à Tela de Início. No Android: menu do Chrome, Instalar app.</p>'}</section>
    <section class="section"><h2>Sobre os dados</h2><p class="muted">${store.base.length} itens tirados de ${store.reels.size} reels. Sites e preços conferidos em ${fmtDate(store.updated)}. O que o reel não dizia aparece como “não informado”.</p></section></div>`;
  $('#s-save').onclick = async (e) => {
    const msg = $('#s-msg'); const token = $('#s-token').value.trim() || c.token; if (!token) { msg.textContent = 'Cole o token primeiro.'; return; }
    e.target.disabled = true; msg.textContent = 'Testando…';
    try { const cfg = await store.connect({ token, owner: $('#s-owner').value.trim() || c.owner, repo: $('#s-repo').value.trim() || c.repo, branch: $('#s-branch').value.trim() }); toast(`Conectado à branch ${cfg.branch}`); settings(); } catch (err) { msg.textContent = err instanceof TypeError ? 'Sem conexão com o GitHub.' : err.message; e.target.disabled = false; }
  };
  if (c.token) { $('#s-now').onclick = () => store.pull(); $('#s-off').onclick = () => { store.disconnect(); settings(); }; }
  $('#b-exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.exportJSON()], { type: 'application/json' })); a.download = `mykeys-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('#b-imp').onchange = async (e) => { try { store.importJSON(await e.target.files[0].text()); toast('Backup restaurado'); } catch (err) { toast(err instanceof SyntaxError ? 'Esse arquivo não é um backup do MyKeys.' : err.message); } };
  $$('[data-restore]').forEach((b) => { b.onclick = () => { store.restore(b.dataset.restore); toast('Restaurado'); settings(); }; });
  if ($('#s-inst')) $('#s-inst').onclick = async () => { await installEvt.prompt(); installEvt = null; settings(); };
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });

// ================================================================ cliques
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#/i/"]'); if (link && current === '') sessionStorage.setItem(SCROLL, scrollY);
  const f = e.target.closest('[data-fold]'); if (f) { toggleFold(f); return; }
  const un = e.target.closest('[data-unf]'); if (un) { ui.f[un.dataset.unf] = ui.f[un.dataset.unf].filter((x) => x !== un.dataset.v); saveUI(); results(); return; }
  const pk = e.target.closest('[data-pk]'); if (pk) { const { pk: k, pv: v } = pk.dataset; ui.pick[k] = ui.pick[k] === v && k === 'goal' ? '' : v; if (k === 'goal') ui.pick.sub = ''; saveUI(); const y = scrollY; choose(); scrollTo(0, y); return; }
  const tk = e.target.closest('[data-task]'); if (tk) { ui.need = ui.need === tk.dataset.task ? '' : tk.dataset.task; $('#nq').value = ui.need; saveUI(); needResults(); return; }
  const uu = e.target.closest('[data-unuse]'); if (uu) { store.setMark(uu.dataset.unuse, { status: null }); return; }
  const sg = e.target.closest('[data-seg]'); if (sg) { ui.seg = sg.dataset.seg; saveUI(); usage(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const it = current === 'i' ? store.get(currentArg) : null; const v = b.dataset.v;
  ({
    view: () => { ui.view = v; saveUI(); results(); },
    'close-sheet': closeSheet, filters: filterSheet, 'fold-all': foldAll, 'add-have': haveSheet, draw,
    'clear-q': () => { ui.q = ''; saveUI(); explore(); $('#q').focus(); }, 'clear-f': () => { ui.f = {}; saveUI(); const s = !!$('.sheet'); closeSheet(); results(); if (s) filterSheet(); }, 'clear-all': () => { ui.q = ''; ui.f = {}; saveUI(); explore(); },
    layout: () => { ui.layout = ui.layout === 'grid' ? 'list' : 'grid'; saveUI(); b.innerHTML = icon(ui.layout === 'grid' ? 'list' : 'grid'); b.title = ui.layout === 'grid' ? 'Ver em lista' : 'Ver em grade'; results(); },
    back: () => { if (history.length > 1 && sessionStorage.getItem('mykeys:nav')) history.back(); else location.hash = '#/'; },
    'see-all': () => { const p = ui.pick; ui.q = ''; ui.f = { goal: [p.goal], ...(p.free ? { price: p.free === '1' ? ['gratis', 'freemium'] : ['gratis'] } : {}), ...(p.where ? { platform: [p.where] } : {}), ...(p.level ? { level: ['1'] } : {}), ...(p.fresh ? { status: ['novo'] } : {}) }; saveUI(); location.hash = '#/'; },
    fav: () => store.setMark(it.id, { fav: !it.mark.fav }), status: () => store.setMark(it.id, { status: it.mark.status === v ? null : v }), star: () => store.setMark(it.id, { stars: it.mark.stars === +v ? 0 : +v }),
    log: () => { flushNote(); logSheet(store.get(it.id)); }, 'del-log': () => store.delLog(it.id, v), photo: () => photoSheet(it),
    share: async () => { const d = { title: it.title, text: `${it.title}: ${it.what}`, url: safeUrl(it.url) || store.links(it)[0]?.url || location.href }; try { if (navigator.share) await navigator.share(d); else { await navigator.clipboard.writeText(`${d.text}\n${d.url}`); toast('Copiado'); } } catch (err) { if (err.name !== 'AbortError') toast('Não deu para compartilhar.'); } },
  })[b.dataset.act]?.();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'Tab' && $('.sheet')) { const els = $$('a[href],button,input,select,textarea', $('.sheet')).filter((x) => x.offsetParent); const a = els[0]; const z = els[els.length - 1]; if (e.shiftKey && (document.activeElement === a || document.activeElement === $('.sheet'))) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); } }
  if (e.key === '/' && !e.target.closest('input,textarea,select') && $('#q, #nq')) { e.preventDefault(); $('#q, #nq').focus(); }
});

// Redesenha quando os dados mudam, sem atrapalhar quem está digitando ou preenchendo.
let quiet = false; let raf;
function refresh() {
  if (quiet || ['nova', 'editar', 'ajustes'].includes(current)) return;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    if (current === 'i' && document.activeElement?.id === 'note') { refresh.later = true; return; }
    const y = scrollY; document.body.classList.add('still');
    if (current === '') results(); else if (current === 'i') { const op = $$('details.more').map((d) => d.open); detail(currentArg); $$('details.more').forEach((d, i) => { d.open = op[i]; }); } else if (current === 'preciso') needResults(); else if (current === 'uso') usage(); else if (current === 'escolher') choose();
    scrollTo(0, y); setTimeout(() => document.body.classList.remove('still'), 60);
  });
}
document.addEventListener('focusout', (e) => { if (e.target.id === 'note') { flushNote(); if (refresh.later) { refresh.later = false; refresh(); } } });

// ================================================================ início
(async () => {
  shell(); store.on((k) => { if (k === 'status') renderSync(); else refresh(); });
  try { await store.init(); } catch { view().innerHTML = empty('Não consegui carregar os dados. Verifique a conexão e recarregue.'); return; }
  setGoals(store.goals); renderSync(); route();
  addEventListener('hashchange', () => { sessionStorage.setItem('mykeys:nav', '1'); route(); });
  addEventListener('pagehide', flushNote);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then((r) => { if (!navigator.connection?.saveData) setTimeout(() => r.active?.postMessage({ type: 'images', list: [...new Set(store.base.map((i) => i.img).filter(Boolean))] }), 4000); }).catch(() => {});
  }
})();
