// Junta a classificação manual (tools/curadoria) em data/items.json e confere a cobertura.
//   node tools/build-items.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'tools/curadoria');
const DATE = '2026-12-22';
const goals = (await import(pathToFileURL(path.join(dir, '0-objetivos.mjs')))).default.map(([id, name, subs]) => ({ id, name, subs }));
const tasks = (await import(pathToFileURL(path.join(dir, '0-tarefas.mjs')))).default.map(([title, tags, steps]) => ({ title, tags, steps: steps.map(([text, ids]) => ({ text, ids })) }));
const notas = (await import(pathToFileURL(path.join(dir, '0-notas.mjs')))).default;
const SEM_NOTA = new Set(['gentle-barn', 't-rex']); // um lugar; uma marca não identificada
// Aparecem em muitos reels só como apoio: o assunto do reel é outra ferramenta ligada a eles.
const APOIO = new Set(['chatgpt', 'claude', 'claude-code', 'gemini', 'github', 'youtube', 'google-maps', 'fl-studio']);
const raw = {};
for (const f of fs.readdirSync(dir).sort()) {
  if (f.startsWith('0-')) continue;
  for (const [id, x] of Object.entries((await import(pathToFileURL(path.join(dir, f)))).default)) {
    if (raw[id]) throw new Error('id repetido: ' + id);
    raw[id] = x;
  }
}
const reels = JSON.parse(fs.readFileSync(path.join(root, 'data/reels.json'))).reels;
const errs = [];
const KIND = ['ferramenta', 'metodo', 'dica', 'recurso', 'registro'];
const TIER = { gratis: 'gratis', freemium: 'freemium', pago: 'pago', nao: null };
const SITE = { ok: 'ok', busca: 'busca', mudou: 'mudou', nv: 'nv', sem: 'sem' };
const LOGOS = new Set('chatgpt claude claude-code gemini nano-banana google-flow elevenlabs dreamina kling runway minimax midjourney perplexity notebooklm ai-studio github capcut youtube google-maps search-console recuperacao-chromebook chromeos-flex meta-ads photoshop after-effects ableton ifixit shodan devtools'.split(' '));

const items = Object.entries(raw).map(([id, x], order) => {
  const need = (c, m) => { if (!c) errs.push(`${id}: ${m}`); };
  need(x.t && x.w && x.g?.length && x.r?.length, 'faltam campos');
  need(KIND.includes(x.k), 'tipo ' + x.k);
  for (const g of x.g) { const [a, b] = g.split('/'); const G = goals.find((q) => q.id === a); need(G && (!b || G.subs.includes(b)) && (b || !G.subs.length), 'objetivo ' + g); }
  for (const r of x.r) need(reels.some((q) => q.n === r), 'reel ' + r);
  for (const u of [...(x.u || []), ...(x.a || [])]) need(raw[u], 'referência ' + u);
  const [tier, ptext, psrc] = x.p || ['nao', 'Não informado no reel.', 'reel'];
  need(tier in TIER, 'preço ' + tier);
  const canal = x.r[0] === 51 && id !== 'youtube';
  const marca = x.g[0] === 'musica/Marcas de plugins' && x.k !== 'registro';
  const own = fs.existsSync(path.join(root, `images/itens/${id}.jpg`));
  const cov = !own && !canal && !marca && !x.curto ? x.r.find((n) => reels.find((q) => q.n === n)?.cover) : null;
  const v = x.v || (x.url ? ['nv'] : ['sem']);
  need(SITE[v[0]], 'site ' + v[0]);
  return {
    id, order, title: x.t, kind: x.k, goals: x.g, what: x.w, when: x.q || '', steps: x.s || [],
    price: { tier: TIER[tier], text: ptext, src: psrc }, signup: x.c ?? null, platforms: x.f || [], level: x.n || null, langs: x.i || [],
    alt: x.a || [], limits: x.l || [], tips: x.d || [], alerts: (x.x || []).map(([type, text]) => ({ type, text })), earn: x.e || null,
    reels: x.r, uses: x.u || [], url: x.url || null,
    site: x.k === 'metodo' || x.k === 'dica' || x.k === 'registro' ? null : { status: v[0], note: v[1] || '', date: DATE },
    img: own ? `images/itens/${id}.jpg` : cov ? `images/reels/${cov}.jpg` : null, imgSrc: own ? (LOGOS.has(id) ? 'logo' : id === 'gmaps-scraper' ? 'capa do reel' : 'site oficial') : cov ? 'capa do reel' : null,
    tags: `${x.tg || ''}${x.o ? ` conector mcp integracao skill ${x.o}` : ''}`, via: x.o || '', support: APOIO.has(id),
    score: notas[id]?.[0] ?? null, verdict: notas[id]?.[1] || '', guess: !!notas[id]?.[2],
  };
});
// Alternativas valem nos dois sentidos.
const by = Object.fromEntries(items.map((i) => [i.id, i]));
for (const i of items) for (const a of i.alt) if (by[a] && !by[a].alt.includes(i.id)) by[a].alt.push(i.id);

const covered = new Set(items.flatMap((i) => i.reels));
for (const r of reels) if (!covered.has(r.n)) errs.push('reel sem item: ' + r.n);
for (const t of tasks) for (const st of t.steps) for (const id of st.ids) if (!raw[id]) errs.push(`tarefa ${t.title}: ${id}`);
for (const id of Object.keys(notas)) if (!raw[id]) errs.push('nota sem item: ' + id);
for (const i of items) {
  const pede = i.kind !== 'registro' && !SEM_NOTA.has(i.id);
  if (pede && !(i.score >= 0 && i.score <= 10 && i.verdict)) errs.push('sem nota: ' + i.id);
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
fs.writeFileSync(path.join(root, 'data/items.json'), JSON.stringify({ v: 1, updated: DATE, goals, tasks, items }));

const count = (f) => items.reduce((m, i) => { for (const k of [].concat(f(i))) m[k] = (m[k] || 0) + 1; return m; }, {});
console.log(`${items.length} itens · ${covered.size}/${reels.length} reels`);
console.log('tipo', count((i) => i.kind));
console.log('objetivo', count((i) => [...new Set(i.goals.map((g) => g.split('/')[0]))]));
console.log('sub', count((i) => i.goals));
console.log('preço', count((i) => i.price.tier || 'não informado'), 'origem', count((i) => i.price.src));
console.log('nota', count((i) => (i.score == null ? 'sem nota' : Math.floor(i.score))));
console.log('site', count((i) => i.site?.status || 'não se aplica'));
console.log('imagem', count((i) => i.imgSrc || 'ilustração'));
console.log('sem imagem real:', items.filter((i) => !i.img && !raw[i.id].curto && !/^51|^50/.test(i.reels[0])).map((i) => i.id).join(', '));
