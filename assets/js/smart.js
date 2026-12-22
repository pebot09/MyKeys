// Busca em linguagem natural, sugestões, ordem, agrupamento e parecidas.
import { norm } from './parser.js';

// ---------------------------------------------------------------- rótulos
export const KIND = { ferramenta: 'Ferramenta', metodo: 'Método', dica: 'Dica', recurso: 'Recurso', registro: 'Só registro' };
export const PRICE = { gratis: 'Grátis', freemium: 'Tem plano grátis', pago: 'Pago' };
export const priceLabel = (it) => PRICE[it.price?.tier] || 'Preço não informado';
export const LEVEL = { 1: 'Fácil', 2: 'Médio', 3: 'Avançado' };
// Avaliação do Claude (0 a 10), em faixas que viram categoria
export const BANDS = [['b9', '9 a 10 · Essenciais', 9], ['b8', '8 a 8,9 · Muito fortes', 8], ['b7', '7 a 7,9 · Valem a pena', 7], ['b6', '6 a 6,9 · Úteis em alguns casos', 6], ['b0', 'Abaixo de 6 · Pode pular', 0]];
export const bandOf = (it) => (it.score == null ? 'sem' : BANDS.find((b) => it.score >= b[2])[0]);
export const scoreText = (it) => (it.score == null ? '' : String(it.score).replace('.', ','));
export const STATUS = { quero: 'Quero testar', uso: 'Já uso', descartei: 'Testei e descartei' };

// ---------------------------------------------------------------- palavras
const STOP = new Set('a o e as os um uma uns umas de do da dos das no na nos nas em para pra pro por com sem que qual quais como eu meu minha meus minhas me quero queria preciso precisava fazer faz usar uso algo alguma algum ferramenta ferramentas app aplicativo site sites programa coisa ideia ideias melhor bom boa ser esta esse essa isso tem ter ou mais muito tudo quando onde ao aos ate so ja the to for ajuda ajudar jeito forma'.split(' '));
const SYN = [
  ['musica', 'som', 'audio', 'faixa', 'track', 'cancao'], ['voz', 'vocal', 'fala', 'narracao', 'acapella', 'dublagem'], ['foto', 'imagem', 'retrato', 'fotografia'], ['video', 'clipe', 'filme', 'reels'],
  ['separar', 'isolar', 'extrair', 'stem', 'stems'], ['cliente', 'lead', 'prospeccao', 'prospectar'], ['dinheiro', 'renda', 'ganhar', 'lucro', 'bico', 'freelancer', 'vender'], ['senha', 'hash', 'vazamento', 'hackeado'],
  ['pessoa', 'rosto', 'alguem', 'usuario', 'perfil'], ['anuncio', 'ads', 'trafego', 'criativo', 'campanha'], ['roupa', 'costura', 'molde', 'moda', 'vestido'], ['viagem', 'roteiro', 'ferias', 'turismo', 'viajar'],
  ['notebook', 'computador', 'pc', 'laptop'], ['consertar', 'reparar', 'arrumar', 'quebrado'], ['bateria', 'drum', 'beat', 'batida', '808'], ['mixar', 'mixagem', 'mix'], ['masterizar', 'masterizacao', 'master'], ['synth', 'sintetizador', 'timbre'],
  ['aprender', 'curso', 'aula', 'tutorial', 'estudar'], ['codigo', 'programar', 'programacao', 'desenvolver'], ['animar', 'animacao', 'motion', 'movimento'], ['gancho', 'hook', 'abertura', 'legenda', 'frase'], ['email', 'e-mail', 'contato'],
  ['sample', 'samples', 'amostra', 'samplear'], ['google', 'seo', 'ranquear'], ['texto', 'escrever', 'copy', 'roteiro', 'letra'], ['violao', 'guitarra'], ['corda', 'violino', 'orquestra', 'cello'], ['editar', 'edicao', 'retocar'], ['velho', 'antigo', 'lento'],
  ['digitar', 'digitacao', 'teclado'], ['jogo', 'jogar', 'passatempo'], ['pesquisar', 'pesquisa', 'buscar', 'procurar', 'achar', 'encontrar'], ['divulgar', 'promover', 'viralizar', 'viral', 'lancar'], ['resumir', 'resumo'],
];
const stem = (w) => (w.length <= 3 ? w : w.replace(/(coes|cao)$/, 'c').replace(/(ando|endo|indo|ados|adas|ado|ada|ar|er|ir|agem|res|s)$/, '').replace(/[aeo]$/, ''));
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const synOf = new Map();
for (const g of SYN) for (const w of g) synOf.set(stem(norm(w)), [...(synOf.get(stem(norm(w))) || []), ...g.map((x) => stem(norm(x)))]);

const idx = new WeakMap();
const goalName = {}; export const setGoals = (goals) => goals.forEach((g) => { goalName[g.id] = g.name; });
export const goalLabel = (g) => { const [a, b] = g.split('/'); return b || goalName[a] || a; };
export const goalOf = (g) => g.split('/')[0];
function index(it) {
  if (idx.has(it)) return idx.get(it);
  const F = [[it.title, 7], [it.tags, 4.5], [(it.goals || []).map((g) => `${goalName[goalOf(g)] || ''} ${goalLabel(g)}`).join(' '), 3.5], [it.what, 2.5], [it.when, 2], [[...(it.steps || []), ...(it.tips || [])].join(' '), 1], [(it.links || []).map((l) => l.by).join(' '), 1]];
  const m = new Map();
  for (const [t, w] of F) for (const x of words(t || '')) { const k = stem(x); if ((m.get(k) || 0) < w) m.set(k, w); }
  idx.set(it, m); return m;
}
function hit(m, t) {
  let best = m.get(t) || 0;
  if (t.length >= 4) for (const [k, w] of m) if (w * 0.85 > best && k.length >= 4 && (k.startsWith(t) || (t.startsWith(k) && k.length >= t.length - 2))) best = w * 0.85;
  return best;
}
function termScore(m, t) {
  let best = hit(m, t);
  for (const s of synOf.get(t) || []) if (s !== t) best = Math.max(best, (m.get(s) || 0) * 0.62);
  return best;
}

// ---------------------------------------------------------------- intenções
const has = (f) => (it) => (it.platforms || []).includes(f);
const INTENTS = [
  [/\b(100% |totalmente |so )gratis\b|\bsem pagar nada\b/, 'só grátis', (it) => it.price?.tier === 'gratis'],
  [/\b(gratis|gratuit[oa]s?|free|de graca|sem gastar|sem pagar)\b/, 'grátis ou com plano grátis', (it) => ['gratis', 'freemium'].includes(it.price?.tier)],
  [/\bpag[oa]s?\b/, 'pago', (it) => it.price?.tier === 'pago'],
  [/\bsem (cadastro|conta|login|me cadastrar)\b/, 'sem cadastro', (it) => it.signup === 'nao'],
  [/\b(no|pelo|para|pro) (celular|telefone|iphone|android)\b/, 'no celular', has('Celular')],
  [/\b(no navegador|online|sem (instalar|baixar)( nada)?|web)\b/, 'no navegador', has('Web')],
  [/\bplugins?\b|\bvsts?\b/, 'plugin de áudio', (it) => has('Plugin de áudio')(it) || /plugin|vst/.test(norm(it.tags))],
  [/\bextens(ao|oes)\b/, 'extensão do navegador', has('Extensão')],
  [/\b(facil|faceis|simples|iniciantes?|sem complicacao)\b/, 'fácil', (it) => it.level === 1],
  [/\bem portugues\b/, 'em português', (it) => (it.langs || []).includes('Português')],
  [/\bmetodos?\b/, 'métodos', (it) => it.kind === 'metodo'], [/\bdicas?\b/, 'dicas', (it) => it.kind === 'dica'],
  [/\b(minhas )?favorit[oa]s?\b/, 'favoritas', (it) => it.mark?.fav], [/\bque (eu )?ja uso\b/, 'que já uso', (it) => it.mark?.status === 'uso'], [/\bquero testar\b/, 'quero testar', (it) => it.mark?.status === 'quero'],
];
export function parseQuery(q, all = []) {
  let t = ` ${norm(q)} `; const filters = [];
  const alt = t.match(/\balternativas?\s+(?:a|ao|aos|para|pro|pra|do|de)\s+(?:o |a )?(.+?)\s*(gratis.*)?$/);
  if (alt) {
    const w = alt[1].trim(); const src = all.find((i) => norm(i.title) === w) || all.find((i) => w.length > 2 && norm(i.title).includes(w));
    if (src) { filters.push({ label: `alternativas a ${src.title}`, test: (it) => it.id !== src.id && (src.alt?.length ? src.alt.includes(it.id) || (it.alt || []).includes(src.id) : it.kind === 'ferramenta' && it.goals.some((g) => src.goals.includes(g))) }); t = t.replace(alt[0].replace(/gratis.*$/, ''), ' '); }
  }
  for (const [re, label, test] of INTENTS) if (re.test(t) && !(label.startsWith('grátis') && filters.some((f) => f.label === 'só grátis'))) { filters.push({ label, test }); t = t.replace(re, ' '); }
  const n = t.match(/\bnota (?:acima de |maior que |a partir de |minima |de )?(\d+(?:[.,]\d)?)(?: ou mais| pra cima)?\b/);
  if (n) { const v = +n[1].replace(',', '.'); filters.push({ label: `nota ${n[1]} ou mais`, test: (it) => it.score >= v }); t = t.replace(n[0], ' '); }
  const top = /\b(melhor|melhores|top|mais bem avaliad[oa]s?)\b/;
  if (top.test(t)) { filters.push({ label: 'melhores notas primeiro', best: true, test: () => true }); t = t.replace(top, ' '); }
  const terms = []; for (const [re, w, test] of ACTIONS) if (re.test(t)) { terms.push({ w, s: w, re: test }); t = t.replace(re, ' '); }
  for (const w of words(t)) { if (STOP.has(w) || (w.length < 2)) continue; if (!terms.some((x) => x.s === stem(w))) terms.push({ w: String(q).split(/[^\p{L}\p{N}]+/u).find((x) => norm(x) === w)?.toLowerCase() || w, s: stem(w) }); }
  return { filters, terms };
}

// Ações compostas: as palavras soltas enganam ("samples separados por gênero" não separa voz).
const ACTIONS = [
  [/\b(separar|isolar|extrair|tirar|remover)\b.{0,14}\b(voz|vocal|vocais|instrumental|stems?)\b/, 'separar voz', /(separ|isol|extrai|remov)\w*.{0,14}(voz|vocal|stem|instrumental)/],
  [/\b(remover|tirar|apagar)\b.{0,10}\bfundo\b/, 'remover fundo', /(remov|tir|recort)\w*.{0,10}fundo/],
  [/\b(transcrever|transcricao)\b/, 'transcrever', /transcrev|transcri(ca|be)/],
  [/\b(traduzir|traducao)\b/, 'traduzir', /traduz|traduca/],
];
const textOf = (it) => norm(`${it.title}. ${it.what}. ${it.when}. ${it.tags}`);

/** Devolve itens ordenados por relevância. Se nada casar com tudo, mostra o mais próximo e diz o que faltou. */
export function search(all, q) {
  const { filters, terms } = parseQuery(q, all);
  const pool = all.filter((it) => filters.every((f) => f.test(it)));
  const best1 = filters.some((f) => f.best);
  if (!terms.length) return { items: pool.map((r) => ({ r, s: best1 ? r.score ?? 0 : 0 })), filters, terms: [], missing: [], best: best1 };
  const N = all.length;
  const score = (it, t) => (t.re ? (t.re.test(textOf(it)) ? 5 : 0) : termScore(index(it), t.s));
  const info = terms.map((t) => { const df = all.reduce((n, it) => n + (score(it, t) > 0), 0); return { ...t, df, idf: Math.log(1 + N / (df + 1)) }; });
  const tot = info.reduce((n, t) => n + t.idf, 0);
  let rows = pool.map((r) => { let s = 0; let cov = 0; for (const t of info) { const x = score(r, t); if (x) { s += x * t.idf; cov += t.idf * (x >= 1.4 ? 1 : 0.6); } } if (norm(r.title) === norm(terms.map((t) => t.w).join(' '))) s *= 2; s *= 1 + ((r.score ?? 6) - 6) * 0.05; if (r.support && norm(r.title) !== norm(q)) s *= 0.55; if (r.kind === 'dica' || r.kind === 'registro') s *= 0.7; return { r, s, cov: cov / tot, hits: info.filter((t) => score(r, t) >= 1.4).map((t) => t.w) }; }).filter((x) => x.s > 0);
  const best = Math.max(0, ...rows.map((x) => x.cov));
  const full = best > 0.999;
  rows = rows.filter((x) => x.cov >= (full ? 0.999 : best - 0.12)).sort((a, b) => b.s - a.s);
  if (rows.length > 4) rows = rows.filter((x) => x.s >= rows[0].s * 0.22);
  if (!full) rows = rows.slice(0, 12);
  if (best1) rows.sort((a, b) => (b.r.score ?? 0) - (a.r.score ?? 0));
  const seen = new Set(rows.slice(0, 6).flatMap((x) => x.hits));
  return { items: rows, filters, terms: info, best: best1, missing: full ? [] : info.filter((t) => !seen.has(t.w)).map((t) => t.w) };
}

// ---------------------------------------------------------------- sugestões
const day = 864e5;
const daySeed = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / day);
const rnd = (id) => { let h = daySeed() * 7919; for (const c of id) h = (h * 33 + c.charCodeAt(0)) >>> 0; return (h % 1000) / 1000; };
export const lastUse = (it) => { const l = Object.values(it.mark?.log || {}).filter((x) => !x.del).map((x) => x.d).sort(); return l[l.length - 1] || null; };
export const daysSince = (iso) => (iso ? Math.round((new Date(new Date().toDateString()) - new Date(iso + 'T00:00')) / day) : null);

export function suggest(it) {
  const m = it.mark || {}; let s = 0;
  s += { ferramenta: 3, metodo: 2, dica: 1, recurso: 0, registro: -6 }[it.kind] || 0;
  if (m.status === 'descartei') s -= 20;
  if (m.fav) s += 3; if (m.status === 'quero') s += 2.5; if (m.status === 'uso') s += 1.5; if (m.stars) s += m.stars - 3;
  if (it.img) s += 1.5; if (['ok', 'busca'].includes(it.site?.status)) s += 1; if (['gratis', 'freemium'].includes(it.price?.tier)) s += 0.7;
  if (it.support) s -= 3; // o que interessa costuma ser a ferramenta ligada a ele
  if (it.score != null) s += (it.score - 6) * 0.8;
  if ((it.reels || []).length > 1) s += 0.6; if (it.level === 1) s += 0.4;
  return s + rnd(it.id) * 0.5;
}
/** Faixa "Para lembrar": o que você quis testar, favoritas paradas e uma redescoberta por dia. */
export function reminders(all) {
  const out = [];
  for (const it of all) {
    const m = it.mark || {}; const d = daysSince(lastUse(it)); if (m.status === 'descartei' || it.kind === 'registro') continue;
    if (m.status === 'quero') out.push({ it, why: 'Você quis testar', s: 3 + rnd(it.id) });
    else if ((m.fav || m.status === 'uso') && (d == null || d >= 14)) out.push({ it, why: d == null ? (m.fav ? 'Favorita sem registro de uso' : 'Já usa, sem registro') : `Parada há ${d} dias`, s: 2 + rnd(it.id) });
    else if (!m.status && !m.fav && it.img && it.kind !== 'recurso') out.push({ it, why: '', s: rnd(it.id) });
  }
  return out.sort((a, b) => b.s - a.s).slice(0, 8);
}

// ---------------------------------------------------------------- ordenar e agrupar
const PO = { gratis: 0, freemium: 1, pago: 2 };
const byName = (a, b) => a.title.localeCompare(b.title, 'pt', { sensitivity: 'base' });
export const SORTS = {
  sugestao: { label: 'Sugeridas', fn: (a, b) => suggest(b) - suggest(a) },
  avaliacao: { label: 'Melhor avaliadas', fn: (a, b) => (b.score ?? -1) - (a.score ?? -1) || suggest(b) - suggest(a) },
  nome: { label: 'A a Z', fn: byName },
  preco: { label: 'Grátis primeiro', fn: (a, b) => (PO[a.price?.tier] ?? 3) - (PO[b.price?.tier] ?? 3) || suggest(b) - suggest(a) },
  facil: { label: 'Mais fáceis', fn: (a, b) => (a.level || 9) - (b.level || 9) || suggest(b) - suggest(a) },
  salvas: { label: 'Ordem em que salvei', fn: (a, b) => a.order - b.order },
  nota: { label: 'Minha nota', fn: (a, b) => (b.mark?.stars || 0) - (a.mark?.stars || 0) || suggest(b) - suggest(a) },
  paradas: { label: 'Há mais tempo sem usar', fn: (a, b) => (lastUse(a) || '0').localeCompare(lastUse(b) || '0') || suggest(b) - suggest(a) },
};
const one = (order, f) => ({ order, f });
export const GROUPS = {
  objetivo: { label: 'Objetivo', sub: true },
  avaliacao: { label: 'Avaliação', ...one([...BANDS.map((b) => b[1]), 'Sem avaliação'], (it) => [BANDS.find((b) => b[0] === bandOf(it))?.[1] || 'Sem avaliação']) },
  preco: { label: 'Preço', ...one([...Object.values(PRICE), 'Preço não informado'], (it) => [priceLabel(it)]) },
  plataforma: { label: 'Onde funciona', ...one(['Web', 'Celular', 'Computador', 'Plugin de áudio', 'Extensão', 'Câmera', 'Não informado'], (it) => (it.platforms?.length ? it.platforms : ['Não informado'])) },
  nivel: { label: 'Dificuldade', ...one(['Fácil', 'Médio', 'Avançado', 'Não informado'], (it) => [LEVEL[it.level] || 'Não informado']) },
  cadastro: { label: 'Cadastro', ...one(['Sem cadastro', 'Pede cadastro', 'Não informado'], (it) => [it.signup === 'nao' ? 'Sem cadastro' : it.signup === 'sim' ? 'Pede cadastro' : 'Não informado']) },
  tipo: { label: 'Tipo', ...one(Object.values(KIND), (it) => [KIND[it.kind]]) },
  uso: { label: 'Meu uso', ...one([...Object.values(STATUS), 'Ainda não testei'], (it) => [STATUS[it.mark?.status] || 'Ainda não testei']) },
  nenhum: { label: 'Sem grupos' },
};
export function groupItems(list, key, goals) {
  const G = GROUPS[key] || GROUPS.objetivo;
  if (key === 'nenhum') return [{ name: '', items: list }];
  if (G.sub) {
    return goals.map((g) => {
      const items = list.filter((it) => it.goals.some((x) => goalOf(x) === g.id));
      const subs = g.subs.map((s) => ({ name: s, key: `${g.id}/${s}`, items: list.filter((it) => it.goals.includes(`${g.id}/${s}`)) })).filter((s) => s.items.length);
      return { name: g.name, id: g.id, items, subs: subs.length > 1 ? subs : null };
    }).filter((g) => g.items.length);
  }
  const m = new Map();
  for (const it of list) for (const k of G.f(it)) { if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
  return [...m].sort((a, b) => G.order.indexOf(a[0]) - G.order.indexOf(b[0])).map(([name, items]) => ({ name, items }));
}

export function similar(it, all, n = 6) {
  const tg = new Set(words(it.tags).filter((w) => w.length > 3).map(stem));
  return all.filter((x) => x.id !== it.id && x.kind !== 'registro' && x.mark?.status !== 'descartei').map((x) => {
    let s = 0;
    if ((it.alt || []).includes(x.id)) s += 8;
    for (const g of x.goals) { if (it.goals.includes(g)) s += g.includes('/') ? 3 : 2; else if (it.goals.some((y) => goalOf(y) === goalOf(g))) s += 0.5; }
    let c = 0; for (const w of new Set(words(x.tags).filter((y) => y.length > 3).map(stem))) if (tg.has(w)) c++;
    s += Math.min(4, c * 0.8); if (x.kind === it.kind) s += 0.8;
    return { x, s };
  }).filter((o) => o.s >= 3).sort((a, b) => b.s - a.s).slice(0, n).map((o) => o.x);
}

/** "O que preciso fazer?": tarefas prontas mais próximas do texto. */
export function matchTasks(tasks, text) {
  const { terms } = parseQuery(text); if (!terms.length) return [];
  return tasks.map((t) => {
    const m = new Map(); for (const [s, w] of [[t.title, 3], [t.tags, 2], [t.steps.map((x) => x.text).join(' '), 1]]) for (const x of words(s)) { const k = stem(x); if ((m.get(k) || 0) < w) m.set(k, w); }
    let s = 0; let c = 0; for (const x of terms) { const v = termScore(m, x.s); if (v) { s += v; c++; } }
    return { t, s: s * (c / terms.length), c: c / terms.length };
  }).filter((x) => x.c >= 0.5).sort((a, b) => b.s - a.s).slice(0, 2).map((x) => x.t);
}
