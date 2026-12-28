// Tarjetas como CSV: una por línea, pregunta y respuesta (igual que CardCSV en el Mac).
const quote = v => '"' + v.replaceAll('"', '""') + '"';
export const encodeCards = cards => cards.map(c => quote(c.front) + ',' + quote(c.back)).join('\n') + '\n';

/** Acepta comas, punto y coma o tabuladores, con o sin comillas. */
export function decodeCards(source) {
  const text = source.replaceAll('\r\n', '\n').replace(/^\ufeff/, ''), first = text.split('\n')[0];
  const sep = first.includes('\t') ? '\t' : first.includes('",') || !first.includes(';') ? ',' : ';';
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
    } else if (c === '"' && !field) quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length >= 2 && r[0] && r[1]).map(([front, back]) => ({ front, back }));
}
