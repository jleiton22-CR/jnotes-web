// Fragmentos reunidos de un documento, agrupados por página (como Excerpts en Shapes.swift).
export function addExcerpt(excerpt, heading, body) {
  const clean = excerpt.split(/\s+/).filter(Boolean).join(' ');
  const lines = body ? body.split('\n') : [];
  const title = '# ' + heading, row = '- ' + [...clean].slice(0, 300).join('');
  const start = lines.indexOf(title);
  if (start >= 0) {
    let end = start + 1;
    while (end < lines.length && lines[end].startsWith('- ')) { if (lines[end] === row) return body; end++; }
    lines.splice(end, 0, row);
  } else lines.push(title, row);
  return lines.join('\n');
}
