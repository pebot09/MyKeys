// Gera data/reels.json a partir do arquivo de fichas (que fica FORA do repositório).
//   node tools/build-reels.mjs caminho/Ferramentas_completo.md [ocultar.json]
// ocultar.json (opcional, também fora do repositório): [["trecho pessoal","substituto"], …]
// A seção "Observações" não entra: são notas de conferência e comentários de terceiros.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const [src, hide] = process.argv.slice(2);
if (!src) { console.error('uso: node tools/build-reels.mjs arquivo.md [ocultar.json]'); process.exit(1); }
let md = fs.readFileSync(src, 'utf8');
for (const [a, b] of hide ? JSON.parse(fs.readFileSync(hide, 'utf8')) : []) md = md.split(a).join(b);

const heads = [...md.matchAll(/^## (\d+)\. (.+)$/gm)];
const reels = heads.map((m, i) => {
  const body = md.slice(m.index + m[0].length, heads[i + 1]?.index ?? md.length);
  const parts = body.split(/^### /m);
  const sec = {};
  for (const p of parts.slice(1)) { const k = p.split('\n')[0].trim(); sec[k.split(' (')[0]] = p.slice(p.indexOf('\n')).replace(/^# .*$/gm, '').replace(/^---\s*$/gm, '').trim(); }
  const line = (label) => parts[0].match(new RegExp(`^- \\*\\*${label}[^*]*\\*\\*\\s*(.+(?:\\n  .+)*)`, 'm'))?.[1].trim();
  const n = +m[1];
  return {
    n, title: m[2].trim(), by: line('Autor')?.match(/@([\w.]+)/)?.[1]?.replace(/\.$/, '') || null, url: line('Link do reel')?.match(/https?:\S+/)?.[0] || null,
    cover: fs.existsSync(path.join(root, `images/reels/${n}.jpg`)),
    what: line('O que faz') || '', steps: sec['Passo a passo'] || '', cases: sec['Casos de uso'] || '', limits: sec['Limitações e ressalvas'] || '',
  };
}).filter((r) => r.url);
fs.writeFileSync(path.join(root, 'data/reels.json'), JSON.stringify({ reels }, null, 0));
console.log(`${reels.length} reels; sem autor: ${reels.filter((r) => !r.by).map((r) => r.n)}; sem capa: ${reels.filter((r) => !r.cover).map((r) => r.n)}; sem resumo: ${reels.filter((r) => !r.what).map((r) => r.n)}; sem passos: ${reels.filter((r) => !r.steps).map((r) => r.n)}`);
