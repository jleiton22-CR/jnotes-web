// Editor como el del Mac: el texto guardado es exactamente el que hay, con las marcas ocultas y su efecto a la vista.
import * as R from '../core/richtext.js';
import { expandSnippet } from '../core/model.js';
import { suggestion } from '../core/math.js';
import { h } from './ui.js';

const FONTS = { serif: 'Georgia, serif', mono: 'Consolas, Menlo, monospace', rounded: '"Segoe UI", ui-rounded' };
export const HIGHLIGHT = { yellow: '#fff3a3', green: '#c9f2c7', blue: '#cfe6ff', red: '#ffcfcc', gray: '#dcdce0', pink: '#ffd1e3', orange: '#ffdcb0' };
const escape = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function styleFor(span) {
  const [kind, a] = span.style.split(':');
  if (kind === 'bold') return 'font-weight:700';
  if (kind === 'italic') return 'font-style:italic';
  if (kind === 'underline') return 'text-decoration-line:underline';
  if (kind === 'strikethrough') return 'text-decoration-line:line-through';
  if (kind === 'highlight') return 'background:var(--highlight)';
  if (kind === 'color') return `color:var(--${a})`;
  const v = span.value ?? '';
  switch (span.key) {
    case 'font': return `font-family:${FONTS[v.toLowerCase()] ?? `"${v.replace(/["';<>]/g, '')}"`}`;
    case 's': return /^\d+(\.\d+)?$/.test(v) ? `font-size:${Math.min(96, +v)}px` : '';
    case 'hl': return `background:${HIGHLIGHT[v] ?? 'var(--highlight)'}`;
    case 'fx': return v === 'shadow' ? 'text-shadow:1px 2px 3px #0006' : v === 'glow' ? 'text-shadow:0 0 6px var(--accent)' : '-webkit-text-stroke:0.6px currentColor;color:transparent';
    case 'sub': return 'vertical-align:sub;font-size:.75em';
    case 'sup': return 'vertical-align:super;font-size:.75em';
    case 'u': return `text-decoration-line:underline;text-decoration-style:${v === 'double' ? 'double' : v === 'dotted' ? 'dotted' : 'solid'};${v === 'thick' ? 'text-decoration-thickness:3px' : ''}`;
    default: return '';
  }
}

/** HTML de una línea; su textContent es la línea tal cual. */
function lineHTML(line) {
  const table = /^\s*\|.*\|\s*$/.test(line);
  const { marks, start } = table ? { marks: [], start: line.length } : R.lineMarks(line);
  const styles = Array(start).fill(''), hidden = Array(start).fill(false);
  const words = line.slice(0, start);
  for (const span of R.spans(words)) {
    for (let i = span.whole[0]; i < span.whole[1]; i++) {
      if (i < span.content[0] || i >= span.content[1]) hidden[i] = true;
      else styles[i] += styleFor(span) + ';';
    }
  }
  const heading = /^(#{1,3}) /.exec(words);
  if (heading) for (let i = 0; i <= heading[1].length; i++) hidden[i] = true;
  const prefix = /^\s*(- \[[ xX]\] |[-•◦▪✓] |\d{1,3}[.)] |[a-z]\) |[☐☑★?] |[▸▾] )/.exec(words)?.[0].length ?? 0;
  let html = '', i = 0;
  while (i < start) {
    let j = i + 1;
    while (j < start && styles[j] === styles[i] && hidden[j] === hidden[i] && (j < prefix) === (i < prefix)) j++;
    const piece = escape(words.slice(i, j));
    html += hidden[i] ? `<span class="mk">${piece}</span>`
      : styles[i] || i < prefix ? `<span class="${i < prefix ? 'prefix' : ''}" style="${styles[i]}">${piece}</span>` : piece;
    i = j;
  }
  if (start < line.length) html += `<span class="mk">${escape(line.slice(start))}</span>`;
  const classes = ['line'], css = [];
  if (heading) classes.push('h' + heading[1].length);
  if (table) classes.push('table');
  if (/^\s*- \[[xX]\] |^\s*☑ /.test(line)) classes.push('checked');
  for (const mark of marks) {
    if (['center', 'right', 'justify'].includes(mark)) css.push('text-align:' + mark);
    else if (mark.startsWith('lh:')) css.push('line-height:' + 1.45 * Math.min(4, +mark.slice(3) || 1));
    else if (mark.startsWith('shade:')) classes.push('shade'), css.push(`--shade:${HIGHLIGHT[mark.slice(6)] ?? 'var(--fill)'}`);
    else if (mark === 'box') classes.push('boxed');
    else if (mark === 'quote' || mark === 'code') classes.push(mark);
  }
  return `<span class="${classes.join(' ')}" style="${css.join(';')}">${html || ''}</span>`;
}
export function render(text) {
  const hidden = new Set(R.folded(text).map(r => r[0]));
  let at = 0, html = '';
  for (const [i, line] of text.split('\n').entries()) {
    // Lo plegado se oculta junto con el salto que lo precede; el texto sigue entero.
    const piece = (i ? '\n' : '') + lineHTML(line);
    html += hidden.has(at - 1) ? `<span class="folded">${piece}</span>` : piece;
    at += line.length + 1;
  }
  return html;
}

/** Las tablas del texto: dónde empiezan y acaban. */
function tables(text) {
  const found = [];
  for (let at = 0; at <= text.length;) {
    const end = text.indexOf('\n', at), range = R.tableRange(text, at);
    if (range) { found.push(range); at = range[1] + 1; } else at = end < 0 ? text.length + 1 : end + 1;
  }
  return found;
}

export function richEditor({ value, onChange, spanish, placeholder, onCell, onSlash, answers, suggest }) {
  const el = h('div', { class: 'rich', contenteditable: 'plaintext-only', spellcheck: suggest ? 'true' : 'false', 'data-placeholder': placeholder });
  let text = value, undo = [], redo = [], lastPush = 0, composing = false, selection = [value.length, value.length];

  const offsetOf = (node, offset) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.setEnd(node, offset);
    return range.toString().length;
  };
  const read = () => {
    const s = getSelection();
    if (!s.rangeCount || !el.contains(s.anchorNode) || !el.contains(s.focusNode)) return selection;
    const a = offsetOf(s.anchorNode, s.anchorOffset), b = offsetOf(s.focusNode, s.focusOffset);
    return (selection = [Math.min(a, b, text.length), Math.min(Math.max(a, b), text.length)]);
  };
  const locate = target => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node, seen = 0, last = null;
    while ((node = walker.nextNode())) {
      if (seen + node.length >= target) return [node, target - seen];
      seen += node.length;
      last = node;
    }
    return last ? [last, last.length] : [el, 0];
  };
  const select = ([a, b]) => {
    selection = [a, b];
    getSelection().setBaseAndExtent(...locate(a), ...locate(b));
  };
  const paint = () => {
    el.innerHTML = render(text);
    // Una línea final vacía necesita un <br> para que el cursor pueda estar ahí.
    if (text.endsWith('\n') || !text) el.append(document.createElement('br'));
    el.classList.toggle('empty', !text);
    requestAnimationFrame(drawTables);
  };
  const grids = h('div', { class: 'grids' });
  function drawTables() {
    grids.replaceChildren();
    if (!el.isConnected || el.classList.contains('show-marks')) { el.classList.remove('drawn'); return; }
    el.classList.add('drawn');
    const lines = [...el.querySelectorAll('.line')], base = wrap.getBoundingClientRect();
    for (const range of tables(text)) {
      const first = text.slice(0, range[0]).split('\n').length - 1, last = text.slice(0, range[1]).split('\n').length - 1;
      const top = lines[first]?.getClientRects()[0], bottom = [...(lines[last]?.getClientRects() ?? [])].at(-1);
      if (!top || !bottom) continue;
      const rows = R.tableRows(text.slice(...range));
      const grid = h('div', { class: 'grid-table', style: `top:${top.top - base.top}px;min-height:${bottom.bottom - top.top}px;grid-template-columns:repeat(${rows[0]?.length ?? 1}, minmax(0, 1fr))` });
      for (const cell of R.tableLayout(rows)) {
        const box = h('div', { style: `grid-area:${cell.row + 1}/${cell.column + 1}/span ${cell.rows}/span ${cell.columns};${cell.color ? 'background:' + (HIGHLIGHT[cell.color] ?? 'var(--fill)') : ''}` });
        box.innerHTML = lineHTML(cell.text);
        box.addEventListener('click', () => onCell?.(range, cell));
        box.addEventListener('contextmenu', e => onCell?.(range, cell, e));
        grid.append(box);
      }
      grids.append(grid);
    }
  }
  const set = (next, caret, record = true) => {
    if (record && next !== text) {
      if (Date.now() - lastPush > 700) { undo.push([text, selection]); if (undo.length > 200) undo.shift(); lastPush = Date.now(); }
      redo = [];
    }
    const changed = next !== text;
    text = next;
    paint();
    if (caret) { el.focus(); select(caret); }
    if (changed) onChange(text);
  };

  const input = () => {
    let next = el.textContent, caret = read();
    const s = getSelection();
    if (s.rangeCount && el.contains(s.anchorNode)) {
      const at = offsetOf(s.anchorNode, s.anchorOffset);
      caret = [at, at];
    }
    const expanded = expandSnippet(next, spanish);
    if (expanded) { next = expanded; caret = [next.length, next.length]; }
    // «/» al principio de una línea ofrece los bloques.
    const at = caret?.[0] ?? 0;
    const asked = onSlash && next.length === text.length + 1 && next[at - 1] === '/' && (at === 1 || next[at - 2] === '\n');
    set(next, caret);
    if (asked) onSlash(getSelection().getRangeAt(0).getBoundingClientRect());
  };
  const replace = piece => {
    const [a, b] = read();
    lastPush = 0;
    set(text.slice(0, a) + piece + text.slice(b), [a + piece.length, a + piece.length]);
  };

  /** Las marcas de línea ({center}…) van ocultas al final: lo que se escribe va antes de ellas. */
  const lineAt = pos => {
    const from = pos ? text.lastIndexOf('\n', pos - 1) + 1 : 0, end = text.indexOf('\n', from);
    const line = text.slice(from, end < 0 ? text.length : end), { marks, start } = R.lineMarks(line);
    return { words: from + start, end: from + line.length, marked: marks.length > 0 };
  };
  el.addEventListener('beforeinput', () => {
    const [a, b] = read(), line = lineAt(a);
    if (a === b && line.marked && a > line.words) select([line.words, line.words]);
  });
  el.addEventListener('compositionstart', () => { composing = true; });
  el.addEventListener('compositionend', () => { composing = false; input(); });
  el.addEventListener('input', () => { if (!composing) input(); });
  el.addEventListener('paste', e => { e.preventDefault(); replace(e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')); });
  el.addEventListener('drop', e => e.preventDefault());
  el.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    if (e.key === 'Enter') {
      e.preventDefault();
      let [a] = read();
      const at = lineAt(a);
      // Al final de una línea con marcas, el salto va después de ellas.
      if (at.marked && a >= at.words) select([a = at.end, at.end]);
      const line = text.slice(text.lastIndexOf('\n', a - 1) + 1 && a ? text.lastIndexOf('\n', a - 1) + 1 : 0, a);
      // Continúa la lista, como en el Mac.
      const found = /^(\s*)(- \[[ xX]\] |[-•◦▪✓] |(\d{1,3})([.)]) |[☐☑] )/.exec(line);
      if (found && found[0].length === line.length) { set(text.slice(0, a - line.length) + text.slice(a), [a - line.length, a - line.length]); return; }
      let next = '';
      if (found) next = found[1] + (found[3] ? `${+found[3] + 1}${found[4]} ` : found[2].replace(/\[[xX]\]/, '[ ]').replace('☑', '☐'));
      replace('\n' + next);
    } else if (e.key === 'Tab' && !e.shiftKey && offered.length && !R.prefixLength(text.slice(text.lastIndexOf('\n', read()[0] - 1) + 1, read()[0]))) {
      e.preventDefault();
      accept(0);
    } else if (e.key === 'Escape' && offered.length) {
      e.preventDefault(); e.stopPropagation();
      offered = []; bar.replaceChildren();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      api.command(R.indent, e.shiftKey ? -1 : 1);
    } else if (mod && (key === 'z' || key === 'y')) {
      e.preventDefault();
      const back = key === 'z' && !e.shiftKey;
      const from = back ? undo : redo, to = back ? redo : undo;
      const state = from.pop();
      if (state) { to.push([text, read()]); lastPush = 0; set(state[0], state[1], false); }
    } else if (mod && ['b', 'i', 'u'].includes(key)) {
      e.preventDefault();
      api.toggle({ b: 'bold', i: 'italic', u: 'underline' }[key]);
    }
  });
  el.addEventListener('keyup', read);
  el.addEventListener('pointerup', () => setTimeout(read));
  el.addEventListener('click', e => {
    // Clic sobre la casilla "- [ ]" la marca.
    if (!e.target.classList.contains('prefix')) return;
    const at = offsetOf(e.target, 0), rest = text.slice(at, at + 8);
    if (rest.startsWith('▸') || rest.startsWith('▾')) { set(text.slice(0, at) + (rest[0] === '▸' ? '▾' : '▸') + text.slice(at + 1), null); return; }
    const box = /^\s*- \[( |x|X)\]|^\s*[☐☑]/.exec(rest);
    if (!box) return;
    const i = at + box[0].length - (box[1] !== undefined ? 2 : 1);
    const flipped = box[1] !== undefined ? (box[1] === ' ' ? 'x' : ' ') : text[i] === '☐' ? '☑' : '☐';
    set(text.slice(0, i) + flipped + text.slice(i + 1), null);
  });

  // Las sugerencias van fuera del campo: nada de ellas puede quedar en la nota.
  const bar = h('div', { class: 'predictions' });
  let offered = [];
  const offer = () => {
    const [a, b] = read(), line = lineAt(a);
    offered = suggest && a === b && !composing && (a >= line.words || !/\p{L}/u.test(text[a] ?? '')) ? suggest(R.plain(text.slice(0, Math.min(a, line.words)))) : [];
    const found = answers && a === b && !composing ? answer(a, line) : null;
    bar.replaceChildren(...(found ?? []), ...offered.map((piece, i) => h('button', { onmousedown: e => e.preventDefault(), onclick: () => accept(i) },
      (/[\p{L}'’]+$/u.exec(text.slice(0, a))?.[0] ?? '') + piece.trim(), i ? '' : h('small', null, 'Tab'))));
  };
  // La respuesta en tenue de una cuenta o ecuación, con su botón para descartarla.
  const refused = new Set();
  const answer = (caret, line) => {
    const from = caret ? text.lastIndexOf('\n', caret - 1) + 1 : 0, written = text.slice(from, line.words);
    const hint = !written.includes('→') && !refused.has(written) && suggestion(written);
    if (!hint) return null;
    const added = written.trim().endsWith('=') ? ' ' + hint.answer : '  →  ' + hint.answer;
    const keep = e => e.preventDefault();
    return [h('button', { class: 'answer', onmousedown: keep, onclick: () => { lastPush = 0; set(text.slice(0, line.words) + added + text.slice(line.words), [line.words + added.length, line.words + added.length]); setTimeout(offer); } }, hint.shown),
      h('button', { onmousedown: keep, onclick: () => { refused.add(written); offer(); } }, '✕')];
  };
  const accept = i => { const piece = offered[i]; offered = []; bar.replaceChildren(); replace(piece); setTimeout(offer); };
  el.addEventListener('input', () => setTimeout(offer));
  el.addEventListener('pointerup', () => setTimeout(offer));
  el.addEventListener('blur', () => { offered = []; bar.replaceChildren(); });
  const wrap = h('div', { class: 'rich-wrap' }, el, grids, bar);
  new ResizeObserver(() => drawTables()).observe(el);

  const api = {
    el: wrap, field: el,
    toggleMarks() { el.classList.toggle('show-marks'); drawTables(); },
    get text() { return text; },
    selection: () => read(),
    /** Aplica una función de RichText(…, texto, selección). */
    command(fn, ...args) {
      const result = fn(...args, text, read());
      lastPush = 0;
      set(result.text, result.selection);
    },
    toggle: style => api.command(R.toggle, style),
    insert: replace,
    replaceRange(a, b, piece) { lastPush = 0; set(text.slice(0, a) + piece + text.slice(b), [a + piece.length, a + piece.length]); },
    /** Cambio que llegó de otro dispositivo. */
    refresh(next) {
      if (next === text) return;
      const focused = document.activeElement === el, caret = focused ? read() : null;
      text = next;
      paint();
      if (caret) select(caret.map(c => Math.min(c, text.length)));
    },
  };
  paint();
  return api;
}
