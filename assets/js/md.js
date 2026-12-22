// Markdown mínimo para as fichas.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function inline(s) {
  let h = esc(s);
  h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  h = h.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, '$1<i>$2</i>');
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/(https?:\/\/[^\s<)]+)/g, '<a class="link" href="$1" target="_blank" rel="noopener">$1</a>');
  h = h.replace(/(^|[\s(])@([\w.]*\w)/g, '$1<a class="link" href="https://www.instagram.com/$2/" target="_blank" rel="noopener">@$2</a>');
  return h;
}


/** Converte a lista de passos em itens. */
export function stepsList(md) {
  const out = [];
  let cur = null;
  for (const raw of (md || '').split('\n')) {
    const line = raw.trim();
    if (!line) { cur = null; continue; }
    const g = line.match(/^\*\*(.+?)\*\*:?$/);
    const num = line.match(/^(\d+)[.)]\s+(.*)$/);
    const bul = line.match(/^[-*]\s+(.*)$/);
    if (g) { out.push({ grp: g[1] }); cur = null; }
    else if (num) { cur = { text: num[2] }; out.push(cur); }
    else if (bul) { cur = { text: bul[1], plain: false }; out.push(cur); }
    else if (cur) cur.text += ' ' + line;
    else { cur = { text: line, plain: true }; out.push(cur); }
  }
  return out;
}

export function block(md) {
  const lines = (md || '').split('\n');
  let html = ''; let inList = false;
  for (const raw of lines) {
    const line = raw.trim();
    const li = line.match(/^[-*]\s+(.*)$/) || line.match(/^\d+[.)]\s+(.*)$/);
    if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(li[1])}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (line) html += `<p>${inline(line)}</p>`;
  }
  if (inList) html += '</ul>';
  return html;
}
