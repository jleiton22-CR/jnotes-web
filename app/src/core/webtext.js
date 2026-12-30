// Direcciones web sueltas y lo que se ve en cuadros, notas y figuras (Links.swift y RichText.object).

/** La dirección completa si el texto no es más que una, o null. */
export function webAddress(text) {
  const trimmed = (text ?? '').trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : /^www\./i.test(trimmed) ? 'https://' + trimmed : null;
  if (!full) return null;
  let host;
  try { host = new URL(full).hostname; } catch { return null; }
  return host.includes('.') && !host.endsWith('.') ? full : null;
}

/** Un cuadro de texto que solo tiene una dirección pasa a ser un enlace a ella. */
export function linkified(e) {
  const address = e.kind === 'text' && !e.shape && !e.ends && webAddress(e.text);
  return address ? { ...e, kind: 'link', url: address, text: e.text.trim() } : e;
}

/** Los renglones que empiezan por "- " llevan viñeta y lo que va entre "==" se resalta: trozos {text, mark}. */
export function objectText(text) {
  const shown = (text ?? '').split('\n').map(line => (line.startsWith('- ') ? '• ' + line.slice(2) : line)).join('\n');
  const parts = [];
  let at = 0;
  for (const found of shown.matchAll(/==(?=\S)([^=\n]*?[^\s=])==/g)) {
    if (found.index > at) parts.push({ text: shown.slice(at, found.index) });
    parts.push({ text: found[1], mark: true });
    at = found.index + found[0].length;
  }
  if (at < shown.length) parts.push({ text: shown.slice(at) });
  return parts;
}

/** Pone o quita las viñetas de todos los renglones. */
export function toggleBullets(text) {
  const lines = text.split('\n'), all = lines.every(l => !l || l.startsWith('- '));
  return lines.map(l => (!l ? l : all ? l.slice(2) : l.startsWith('- ') ? l : '- ' + l)).join('\n');
}

/** Resalta lo seleccionado [a, b) o, sin selección, cada renglón; si ya lo estaba, lo quita. */
export function toggleHighlight(text, a = 0, b = 0) {
  if (b > a) {
    const inside = text.slice(a, b);
    if (text.slice(a - 2, a) === '==' && text.slice(b, b + 2) === '==') return text.slice(0, a - 2) + inside + text.slice(b + 2);
    if (inside.startsWith('==') && inside.endsWith('==') && inside.length > 4) return text.slice(0, a) + inside.slice(2, -2) + text.slice(b);
    return text.slice(0, a) + '==' + inside + '==' + text.slice(b);
  }
  return text.split('\n').map(line => {
    const bullet = line.startsWith('- ') ? '- ' : '', words = line.slice(bullet.length);
    if (words.startsWith('==') && words.endsWith('==') && words.length > 4) return bullet + words.slice(2, -2);
    return words.trim() ? bullet + '==' + words.trim() + '==' : line;
  }).join('\n');
}
