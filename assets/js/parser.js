// Lê uma ficha de texto no formato do arquivo de ferramentas (ou algo parecido) e devolve campos de item.
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (s) => norm(s).replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'item';

const clean = (s) => (s || '').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const firstSentences = (s, max = 320) => {
  s = clean(s); if (s.length <= max) return cap(s);
  const cut = s.slice(0, max); const p = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  return cap(p > 80 ? cut.slice(0, p + 1).replace(/;$/, '.') : cut.replace(/\s\S*$/, '') + '…');
};

function sections(text) {
  const out = { head: '' }; let k = 'head';
  for (const line of text.split('\n')) {
    const h = line.match(/^\s*#{3,}\s+(.+)$/) || line.match(/^\s*\*{0,2}(Passo a passo|Como usar|Casos de uso|Limita[çc][õo]es[^:*]*|Observa[çc][õo]es|Categorias|Dicas)[^:*]*\*{0,2}:?\s*$/i);
    if (h) { k = norm(h[1]).replace(/[^a-z ]/g, '').trim(); out[k] = ''; } else out[k] += line + '\n';
  }
  const find = (re) => Object.entries(out).find(([n]) => re.test(n))?.[1] || '';
  return { head: out.head, cat: find(/^categorias/), steps: find(/^(passo a passo|como usar)/), cases: find(/^casos de uso/), limits: find(/^limita/), tips: find(/^dicas/) };
}
const field = (text, re) => {
  const m = text.match(new RegExp(`^\\s*[-*]?\\s*\\*{0,2}(?:${re})[^:*\\n]*:?\\*{0,2}:?\\s*(.+)$`, 'im'));
  return m ? m[1].trim() : '';
};
const bullets = (s) => (s || '').split('\n').map((l) => l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/)?.[1]).filter(Boolean).map(clean);

// Nomes em negrito na linha "Ferramentas": o que parece URL, versão, menu ou número fica de fora.
function toolNames(line) {
  if (/^nenhuma/i.test(clean(line))) return [];
  const noParens = line.replace(/\([^()]*\)/g, '').replace(/\[[^\]]*\]/g, '').split(/\.\s+(?=[A-ZÀ-Ú*“])|;|nos frames|nos quadros|na tela:|, usado dentro|\bURL\b/i)[0];
  const bold = [...noParens.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => clean(m[1]));
  const list = (bold.length ? bold : clean(noParens).split(/,|;|\s\+\s|\se\s/)).map((x) => x.trim().replace(/[.,;:]$/, ''));
  const seen = new Set();
  return list.map((x) => x.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))
    .filter((x) => x.length > 1 && x.length < 42 && !/^[“"+@]|^n[ãa]o /.test(x) && !/^v?\d[\d.]*$/.test(x) && !/^(sim|n[ãa]o|gr[áa]tis|settings|sign in|url)$/i.test(x) && !/^\d+ /.test(x))
    .filter((x) => { const k = norm(x).replace(/\.(com|so|io|ai|me|media|video)$/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
}

const GOAL_HINTS = [
  ['dados', 'Vazamentos e senhas', /vazament|hash|breach/], ['dados', 'Pessoas e contas', /osint|pegada digital|username|reconhecimento facial/], ['dados', 'Empresas e domínios', /subdomin|dominio/],
  ['dinheiro', 'Achar clientes', /\bleads?\b|prospec/], ['dinheiro', 'Criar e vender sites', /criacao de sites|construtor de site|vender site|landing page/], ['dinheiro', 'Criativos de anúncio', /criativo/],
  ['musica', 'Samples e beats', /\bsampl|beat|drum/], ['musica', 'Mixar e masterizar', /mixag|masteriz/], ['musica', 'Estúdio e técnica', /producao musical|\bdaw\b|\bmidi\b|\bvst/],
  ['divulgar', 'Divulgar música', /divulgacao (de musica|musical)|promocao musical|spotify/], ['divulgar', 'Ganchos para vídeos', /\bhooks?\b|gancho/], ['divulgar', 'Anúncios', /anuncio|trafego pago/], ['divulgar', 'SEO', /\bseo\b/],
  ['ia-criar', 'Vídeo', /(ia|inteligencia artificial)[^.]{0,40}video|video[^.]{0,30}\bia\b|geracao de video/], ['ia-criar', 'Imagem', /geracao de imag|imagem com ia|editar? (de )?imagem/], ['ia-criar', 'Música e voz', /voz com ia|sintese de voz/],
  ['ia-trabalhar', 'Agentes e código', /agente|programacao|codigo|\bapi\b/], ['ia-trabalhar', 'Pesquisar e estudar', /pesquisa|estud/], ['ia-trabalhar', 'Assistentes', /produtividade|assistente/],
  ['editar', 'Vídeo e motion', /motion|edicao de video|efeitos? (visua|de video)/], ['editar', 'Foto e design', /fotografia|design|photoshop/],
  ['aparelhos', null, /notebook|reaproveit|aparelho/], ['moda', null, /costura|moda|roupa/], ['vida', 'Viagem', /viage|turismo/],
];
export function guessGoals(text) {
  const t = norm(text); const out = [];
  for (const [g, s, re] of GOAL_HINTS) if (re.test(t)) out.push(s ? `${g}/${s}` : g);
  return out.slice(0, 2);
}

export function parsePrice(s) {
  const t = norm(s);
  if (!t) return { tier: null, text: 'Não informado.', src: 'você' };
  const free = /gratis|gratuit|\bfree\b/.test(t); const paid = /\bpago|assinatura|r\$|us\$|\$\s?\d|\d\s*(reais|dolares)|plano pro/.test(t);
  const none = /^\W*(preco )?nao (e )?(informad|citad|mencionad)/.test(t);
  const tier = none ? null : /freemium|plano gratis|creditos? gratis|teste gratis/.test(t) || (free && paid) ? 'freemium' : free ? 'gratis' : paid ? 'pago' : null;
  return { tier, text: firstSentences(s, 260), src: 'reel' };
}
export const parsePlatforms = (s) => {
  const t = norm(s);
  return [[/\bweb\b|navegador|site|online/, 'Web'], [/celular|android|iphone|ios\b|mobile/, 'Celular'], [/computador|desktop|windows|mac|linux|notebook|terminal/, 'Computador'], [/extensao/, 'Extensão'], [/\bplugin|\bvst/, 'Plugin de áudio']].filter(([re]) => re.test(t)).map(([, v]) => v);
};
const parseLevel = (s) => { const t = norm(s); return /avancad/.test(t) && !/iniciante|basico/.test(t) ? 3 : /intermedi/.test(t) ? 2 : /iniciante|basic|facil/.test(t) ? 1 : null; };

/** Separa um texto com várias fichas ("## 12. Título"). */
export function splitFichas(text) {
  const idx = [...text.matchAll(/^##\s+(?!#).+$/gm)].map((m) => m.index);
  return idx.length < 2 ? [text] : idx.map((i, k) => text.slice(i, idx[k + 1])).filter((t) => /reel|ferramenta/i.test(t));
}

/** Interpreta uma ficha. Nada é inventado: o que não estiver no texto fica vazio. */
export function parseFicha(text) {
  text = text.replace(/\r/g, '').trim();
  const sec = sections(text);
  const all = sec.head + '\n' + sec.cat;
  const h = text.match(/^\s*#{1,2}\s+(?:\d+[.)]\s*)?(.+)$/m);
  const firstLine = text.split('\n').find((l) => l.trim()) || '';
  const title = clean(h ? h[1] : firstLine.replace(/^[-*>#\s]+/, '')).slice(0, 90);
  const toolsLine = field(all, 'Ferramentas?(?:\\(s\\))?|Nome');
  const tools = toolNames(toolsLine);
  const urls = [...text.matchAll(/https?:\/\/[^\s)<>*`”"]+/g)].map((m) => m[0].replace(/[.,;]$/, ''));
  const reel = urls.find((u) => /instagram\.com|tiktok\.com|youtu/.test(u)) || null;
  const site = (field(all, 'Site|Link da ferramenta|URL').match(/https?:\/\/[^\s)*`]+/) || [])[0] || urls.find((u) => !/instagram\.com|tiktok\.com|youtu/.test(u)) || null;
  const by = (field(all, 'Autor').match(/@([\w.]+)/) || [])[1] || null;
  const area = field(all, '[ÁA]rea'); const custo = field(all, 'Custo|Pre[çc]o'); const nivel = field(all, 'N[íi]vel|Dificuldade'); const plat = field(all, 'Plataforma'); const tipo = field(all, 'Tipo');
  const what = field(all, 'O que faz') || (h ? '' : text.split('\n').slice(1).join(' '));
  const t = norm(`${title} ${tipo}`);
  const kind = !tools.length && /metodo|passo a passo|fluxo|tecnica/.test(t) ? 'metodo' : !tools.length && /dica|lista|nenhuma|prompt/.test(norm(`${title} ${tipo} ${toolsLine}`)) ? 'dica' : 'ferramenta';
  const nonum = (s) => (s || '').split('\n').filter((l) => l.trim()).map((l) => clean(l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))).filter(Boolean);
  return {
    title, tools, kind, by, reel, url: site, goals: guessGoals(`${area} ${field(all, 'Tarefa')}`).length ? guessGoals(`${area} ${field(all, 'Tarefa')}`) : guessGoals(`${title} ${what}`),
    what: firstSentences(what), when: bullets(sec.cases).slice(0, 2).join(' '), steps: (bullets(sec.steps).length ? bullets(sec.steps) : nonum(sec.steps)).map((s) => firstSentences(s, 220)).slice(0, 14),
    price: parsePrice(custo), platforms: parsePlatforms(plat), level: parseLevel(nivel), limits: bullets(sec.limits).map((s) => firstSentences(s, 200)).slice(0, 6), tips: bullets(sec.tips).slice(0, 8),
    signup: /sem (cadastro|conta|login)/.test(norm(text)) ? 'nao' : null,
    tags: clean(`${area} ${field(all, 'Tarefa')}`).slice(0, 200), found: { autor: !!by, reel: !!reel, site: !!site, preco: !!custo, passos: !!sec.steps.trim() },
  };
}
