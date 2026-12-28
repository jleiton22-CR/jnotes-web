// Port de RichText.swift y TextTable.swift. Los índices son UTF-16, igual que NSRange.
export const COLORS = ['red', 'orange', 'green', 'blue', 'purple'];
const LINE_MARK = /\{(center|right|justify|nospace|box|quote|code|lh:[0-9.]+|shade:[a-z]+)\}/g;
const LINE_MARKS = /(?:[ \t]?\{(?:center|right|justify|nospace|box|quote|code|lh:[0-9.]+|shade:[a-z]+)\})+(?=$)/gm;
const inner = '(\\S|\\S.*?\\S)';
const PATTERNS = [
  ['bold', new RegExp(`\\*\\*${inner}\\*\\*(?!\\*)`, 'dg')],
  ['italic', /(?<!\*)\*(?!\*)([^\s*]|[^\s*][^*\n]*?[^\s*])\*(?!\*)/dg],
  ['italic', /(?<=\*\*)\*(?!\*)([^\s*]|[^\s*][^*\n]*?[^\s*])\*(?=\*\*)/dg],
  ['underline', new RegExp(`\\+\\+${inner}\\+\\+`, 'dg')],
  ['strikethrough', new RegExp(`~~${inner}~~`, 'dg')],
  ['highlight', new RegExp(`==${inner}==`, 'dg')],
  ...COLORS.map(c => ['color:' + c, new RegExp(`\\{${c}\\}(.+?)\\{/\\}`, 'dg')]),
];
const TAG = /\{(font|s|hl|fx|sub|sup|u)(?::([^{}\n]+))?\}(.+?)\{\/\1\}/dg;
const MARKS = { bold: ['**', '**'], italic: ['*', '*'], underline: ['++', '++'], strikethrough: ['~~', '~~'], highlight: ['==', '=='] };

/** style: 'bold' | … | 'color:red' | 'tag:key:value' */
const marksFor = style => {
  if (MARKS[style]) return MARKS[style];
  const [kind, a, ...rest] = style.split(':');
  if (kind === 'color') return [`{${a}}`, '{/}'];
  const value = rest.join(':');
  return [value ? `{${a}:${value}}` : `{${a}}`, `{/${a}}`];
};

export function spans(text) {
  const found = [];
  for (const [style, pattern] of PATTERNS) {
    for (const m of text.matchAll(pattern)) found.push({ style, whole: m.indices[0], content: m.indices[1] });
  }
  for (const m of text.matchAll(TAG)) found.push({ style: `tag:${m[1]}:${m[2] ?? ''}`, key: m[1], value: m[2], whole: m.indices[0], content: m.indices[3] });
  return found;
}

export function lineMarks(line) {
  const tail = [...line.matchAll(LINE_MARKS)][0];
  return tail ? { marks: [...tail[0].matchAll(LINE_MARK)].map(m => m[1]), start: tail.index } : { marks: [], start: line.length };
}

export const prefixLength = line => /^\s*(#{1,3} |- \[[ xX]\] |[-•◦▪✓] |\d{1,3}[.)] |[a-z]\) |[☐☑★?] )/.exec(line)?.[0].length ?? 0;

export function plain(text) {
  const removed = new Set();
  for (const s of spans(text)) {
    for (const [a, b] of [[s.whole[0], s.content[0]], [s.content[1], s.whole[1]]]) for (let i = a; i < b; i++) removed.add(i);
  }
  let out = '';
  for (let i = 0; i < text.length; i++) if (!removed.has(i)) out += text[i];
  return out.replace(/^#{1,3} /gm, '').replace(LINE_MARKS, '').replace(/\{bg:[a-z]+\}/g, '');
}

const insert = (s, at, piece) => s.slice(0, at) + piece + s.slice(at);

export function toggle(style, text, [start, end]) {
  const [open, close] = marksFor(style);
  const span = spans(text).find(s => s.style === style && start >= s.whole[0] && start < s.whole[1] && end <= s.whole[1]);
  if (span) {
    const words = text.slice(...span.content);
    return { text: text.slice(0, span.whole[0]) + words + text.slice(span.whole[1]), selection: [span.whole[0], span.whole[0] + words.length] };
  }
  if (start === end) return { text: insert(text, start, open + close), selection: [start + open.length, start + open.length] };
  const pieces = [];
  let line = start;
  while (line < end) {
    const from0 = text.lastIndexOf('\n', line - 1) + 1;
    const next = text.indexOf('\n', line);
    const stop = next < 0 ? text.length : next + 1;
    let from = Math.max(start, (line === 0 ? 0 : from0) + prefixLength(text.slice(from0, stop))), to = Math.min(end, stop);
    while (to > from && /\s/.test(text[to - 1])) to--;
    while (from < to && /[ \t]/.test(text[from])) from++;
    if (to > from) pieces.push([from, to]);
    line = stop;
  }
  if (!pieces.length) return { text, selection: [start, end] };
  let result = text;
  for (const [a, b] of [...pieces].reverse()) result = insert(insert(result, b, close), a, open);
  const last = pieces.at(-1)[1] + open.length * pieces.length + close.length * (pieces.length - 1);
  return { text: result, selection: [pieces[0][0] + open.length, last] };
}

export function applyTag(key, value, text, selection) {
  let [start, end] = selection;
  for (;;) {
    const s = spans(text).find(s => s.key === key && ((end > start && s.whole[0] < end && s.whole[1] > start) || (start >= s.content[0] && start < s.content[1])));
    if (!s) break;
    const moved = p => p - Math.max(0, Math.min(p, s.whole[1]) - s.content[1]) - Math.max(0, Math.min(p, s.content[0]) - s.whole[0]);
    const words = text.slice(...s.content);
    [start, end] = [moved(start), moved(end)];
    text = text.slice(0, s.whole[0]) + words + text.slice(s.whole[1]);
  }
  if (value === null) return { text, selection: [start, end] };
  return toggle(`tag:${key}:${value}`, text, [start, end]);
}

/** Abre o cierra la lista plegable de la línea del cursor, o la convierte en una. */
export const toggleFold = (text, selection) => lines(text, selection, rows => rows.map(row =>
  row.startsWith('▸ ') ? '▾ ' + row.slice(2) : row.startsWith('▾ ') ? '▸ ' + row.slice(2) : '▾ ' + row));
/** Rangos que oculta una lista cerrada: las líneas sangradas bajo una «▸». */
export function folded(text) {
  const hidden = [];
  let closed = false, location = 0;
  for (const row of text.split('\n')) {
    if (row.startsWith('▸ ')) closed = true;
    else if (closed && row.startsWith('  ')) hidden.push([location - 1, location + row.length]);
    else closed = false;
    location += row.length + 1;
  }
  return hidden;
}

/** Cambia las líneas seleccionadas. */
function lines(text, [start, end], change) {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const probe = end > start && text[end - 1] === '\n' ? end - 1 : end;
  let to = text.indexOf('\n', probe);
  if (to < 0) to = text.length;
  const rows = change(text.slice(start === 0 ? 0 : from, to).split('\n'));
  const joined = rows.join('\n');
  const head = start === 0 ? 0 : from;
  const cursor = Math.min(start, head + (rows[0]?.length ?? 0));
  return { text: text.slice(0, head) + joined + text.slice(to), selection: start === end ? [start === end ? head + joined.length : cursor, head + joined.length] : [head, head + joined.length] };
}

const belongs = (mark, setting) => ({
  alignment: () => ['center', 'right', 'justify'].includes(mark), spacing: () => mark.startsWith('lh:'),
  shade: () => mark.startsWith('shade:'), box: () => mark === 'box', nospace: () => mark === 'nospace', block: () => mark === 'quote' || mark === 'code',
}[setting]());

export function setLine(setting, mark, text, selection) {
  return lines(text, selection, rows => rows.map(row => {
    if (!row || row.startsWith('|')) return row;
    const marks = lineMarks(row).marks.filter(m => !belongs(m, setting));
    if (mark) marks.push(mark);
    const words = row.slice(0, lineMarks(row).start);
    return words + (marks.length ? ' ' + marks.map(m => `{${m}}`).join('') : '');
  }));
}
export function align(name, text, selection) {
  const from = text.lastIndexOf('\n', selection[0] - 1) + 1;
  const line = text.slice(selection[0] === 0 ? 0 : from).split('\n')[0];
  return setLine('alignment', name && lineMarks(line).marks.includes(name) ? null : name, text, selection);
}
export const indent = (levels, text, selection) => lines(text, selection, rows => rows.map(row => {
  if (levels > 0) return '  '.repeat(levels) + row;
  for (let i = 0; i < -levels; i++) row = row.replace(/^ {1,2}/, '');
  return row;
}));
export const sortLines = (text, selection) => lines(text, selection, rows => [...rows].sort((a, b) => plain(a).localeCompare(plain(b), undefined, { numeric: true, sensitivity: 'base' })));
export const clearMarks = (text, selection) => lines(text, selection, rows => rows.map(r => (r.startsWith('|') ? r : plain(r))));

export function changeCase(kind, text, [start, end]) {
  if (end <= start) return { text, selection: [start, end] };
  let capital = true;
  const turn = piece => {
    if (kind === 'upper') return piece.toLocaleUpperCase();
    if (kind === 'lower') return piece.toLocaleLowerCase();
    if (kind === 'words') return piece.toLocaleLowerCase().replace(/(^|[^\p{L}\p{N}'])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase());
    return [...piece.toLocaleLowerCase()].map(c => {
      if (capital && /\p{L}/u.test(c)) { capital = false; return c.toLocaleUpperCase(); }
      if ('.!?\n'.includes(c)) capital = true;
      return c;
    }).join('');
  };
  const source = text.slice(start, end);
  let result = '', from = 0;
  for (const m of source.matchAll(/\{\/?[a-z]*(?::[^{}\n]*)?\}/g)) {
    result += turn(source.slice(from, m.index)) + m[0];
    from = m.index + m[0].length;
  }
  result += turn(source.slice(from));
  return { text: text.slice(0, start) + result + text.slice(end), selection: [start, start + result.length] };
}

/** block: 'level:0'…'level:3' | 'bullet' | 'number' | 'list:•' | 'list:1)' | 'list:a)' */
export function block(kind, text, selection) {
  if (kind.startsWith('level:')) {
    const level = +kind.slice(6);
    return lines(text, selection, rows => rows.map(r => { const w = r.replace(/^#{1,3} /, ''); return level ? '#'.repeat(level) + ' ' + w : w; }));
  }
  const symbol = kind.startsWith('list:') ? kind.slice(5) : null;
  const pattern = kind === 'bullet' ? /^\s*[-•◦▪✓] / : kind === 'number' ? /^\s*\d{1,3}\. / : symbol === '1)' ? /^\s*\d{1,3}\) / : symbol === 'a)' ? /^\s*[a-z]\) / : new RegExp(`^\\s*${symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `);
  return lines(text, selection, rows => {
    const off = rows.every(r => pattern.test(r));
    return rows.map((row, i) => {
      const words = row.slice(prefixLength(row));
      const mark = kind === 'bullet' ? '- ' : kind === 'number' ? `${i + 1}. ` : symbol === '1)' ? `${i + 1}) ` : symbol === 'a)' ? `${String.fromCharCode(97 + (i % 26))}) ` : symbol + ' ';
      const depth = /^ */.exec(row)[0];
      return off ? depth + words : depth + mark + words;
    });
  });
}

// Tablas
const isRow = line => { const t = line.trim(); return t.length > 1 && t.startsWith('|') && t.endsWith('|'); };
export function tableRange(text, at) {
  const all = text.split('\n');
  let offset = 0, current = 0;
  const starts = all.map(l => { const s = offset; offset += l.length + 1; return s; });
  for (let i = 0; i < all.length; i++) if (starts[i] <= at) current = i;
  if (!isRow(all[current])) return null;
  let a = current, b = current;
  while (a > 0 && isRow(all[a - 1])) a--;
  while (b < all.length - 1 && isRow(all[b + 1])) b++;
  return [starts[a], starts[b] + all[b].length];
}
export function tableRows(table) {
  const rows = table.split('\n').filter(isRow).map(line => line.trim().slice(1, -1).replaceAll('\\|', '\u0001').split('|').map(c => c.trim().replaceAll('\u0001', '|')))
    .filter(cells => !cells.every(c => /^[-:]+$/.test(c)));
  const width = Math.max(0, ...rows.map(r => r.length));
  return rows.map(r => [...r, ...Array(width - r.length).fill('')]);
}
export function tableText(rows) {
  const cells = rows.map(r => r.map(c => c.replaceAll('\n', ' ').replaceAll('|', '\\|')));
  const width = Math.max(0, ...cells.map(r => r.length));
  if (!width) return '';
  const widths = Array.from({ length: width }, (_, c) => Math.max(3, ...cells.map(r => [...(r[c] ?? '')].length)));
  const line = (row, fill = ' ') => '| ' + widths.map((w, c) => { const v = row[c] ?? ''; return v + fill.repeat(w - [...v].length); }).join(' | ') + ' |';
  const out = cells.map(r => line(r));
  out.splice(1, 0, line(Array(width).fill(''), '-'));
  return out.join('\n');
}

export const HIGHLIGHTS = ['yellow', 'green', 'blue', 'red', 'gray']; // los nombres del Mac
/** «<» une con la celda de la izquierda y «^» con la de arriba; «{bg:color}» es el fondo. */
export function cellContent(cell) {
  const end = cell.indexOf('}');
  return cell.startsWith('{bg:') && end >= 0 ? { text: cell.slice(end + 1), color: cell.slice(4, end) } : { text: cell, color: null };
}
export const cellText = (text, color) => (color ? `{bg:${color}}${text}` : text);
/** Qué dibujar: las celdas unidas llegan como una. */
export function tableLayout(rows) {
  const cells = [], owner = rows.map(r => Array(r.length).fill(-1));
  rows.forEach((values, row) => values.forEach((value, column) => {
    if (value === '<' && column > 0 && owner[row][column - 1] >= 0) {
      const i = owner[row][column - 1];
      if (cells[i].row === row) cells[i].columns = column - cells[i].column + 1;
      owner[row][column] = i;
    } else if (value === '^' && row > 0 && column < owner[row - 1].length && owner[row - 1][column] >= 0) {
      const i = owner[row - 1][column];
      cells[i].rows = row - cells[i].row + 1;
      owner[row][column] = i;
    } else {
      owner[row][column] = cells.length;
      cells.push({ row, column, rows: 1, columns: 1, ...cellContent(value) });
    }
  }));
  return cells;
}
