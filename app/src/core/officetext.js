// Port de OfficeText.swift: Word, Excel y PowerPoint como notas que se pueden editar. Se conservan títulos,
// listas, tablas, negrita, cursiva, subrayado y alineación; el diseño, las fotos y las fórmulas quedan solo
// en el original. Sin DOMParser, para que las pruebas corran en Node.
import { tableText } from './richtext.js';

const ROWS = 2000, COLUMNS = 100;

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const entities = s => s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (all, name) => {
  if (name[0] !== '#') return NAMED[name] ?? all;
  const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

/** Recorre el XML en orden. Los nombres llegan con su prefijo (`w:p`). */
export function readXML(xml, { start = () => {}, end = () => {}, found = () => {} }) {
  if (!xml) return;
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const m of xml.replace(/\r\n?/g, '\n').matchAll(token)) {
    const [, cdata, closed, opened, rest, selfClosed, text] = m;
    if (cdata !== undefined) found(cdata);
    else if (closed) end(closed);
    else if (opened) {
      const attributes = {};
      for (const a of rest.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attributes[a[1]] = entities(a[2] ?? a[3]);
      start(opened, attributes);
      if (selfClosed) end(opened);
    } else if (text !== undefined) found(entities(text));
  }
}

const tidy = lines => lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');

/** Palabras envueltas en sus marcas, línea por línea, con los espacios por fuera. */
function marked(runs) {
  const joined = [];
  for (const run of runs.filter(r => r.text)) {
    const last = joined.at(-1);
    if (last && last.marks.join() === run.marks.join()) last.text += run.text;
    else joined.push({ ...run });
  }
  return joined.map(run => (run.marks.length ? run.text.split('\n').map(line => {
    const inner = line.trim();
    if (!inner) return line;
    const at = line.indexOf(inner), wrapped = run.marks.reduceRight((text, mark) => mark + text + mark, inner);
    return line.slice(0, at) + wrapped + line.slice(at + inner.length);
  }).join('\n') : run.text)).join('');
}

const MARKS = { 'w:b': '**', 'w:i': '*', 'w:u': '++', 'w:strike': '~~' };
const ALIGN = { center: 'center', right: 'right', end: 'right', both: 'justify' };

function word(entries, title) {
  const lines = [];
  let runs = [], run = { text: '', marks: [] }, style = '', align = '', isList = false;
  let inRun = false, inRunStyle = false, inText = false, tables = 0, rows = [], row = [], cell = [];
  const paragraph = () => {
    const plain = runs.map(r => r.text).join('');
    if (!plain.trim()) return '';
    const name = style.toLowerCase();
    if (name.startsWith('heading') || name.startsWith('ttulo') || name.startsWith('titulo') || name === 'title') {
      const level = Math.min(Math.max(Number(name.replace(/\D/g, '')) || 1, 1), 3);
      return '#'.repeat(level) + ' ' + plain;
    }
    const line = (isList ? '- ' : '') + marked(runs);
    return ALIGN[align] ? `${line} {${ALIGN[align]}}` : line;
  };
  readXML(entries['word/document.xml'], {
    start(name, attributes) {
      if (name === 'w:p') { runs = []; style = ''; align = ''; isList = false; }
      else if (name === 'w:pStyle') style = attributes['w:val'] ?? '';
      else if (name === 'w:jc') align = attributes['w:val'] ?? '';
      else if (name === 'w:numPr') isList = true;
      else if (name === 'w:r') { inRun = true; run = { text: '', marks: [] }; }
      else if (name === 'w:rPr') inRunStyle = inRun;
      else if (MARKS[name]) { if (inRunStyle && !['0', 'false', 'none'].includes(attributes['w:val'] ?? '')) run.marks.push(MARKS[name]); }
      else if (name === 'w:t') inText = true;
      else if (name === 'w:tab' && inRun) run.text += '\t';
      else if (name === 'w:br' || name === 'w:cr') run.text += '\n';
      else if (name === 'w:tbl') { if (++tables === 1) rows = []; }
      else if (name === 'w:tr' && tables === 1) row = [];
      else if (name === 'w:tc' && tables === 1) cell = [];
    },
    found(text) { if (inText) run.text += text; },
    end(name) {
      if (name === 'w:t') inText = false;
      else if (name === 'w:rPr') inRunStyle = false;
      else if (name === 'w:r') { inRun = false; runs.push(run); }
      else if (name === 'w:p') {
        if (tables > 0) { const text = runs.map(r => r.text).join(''); if (text) cell.push(text); }
        else lines.push(paragraph());
      } else if (name === 'w:tc' && tables === 1) row.push(cell.join(' '));
      else if (name === 'w:tr' && tables === 1) rows.push(row);
      else if (name === 'w:tbl' && --tables === 0 && rows.length) lines.push('', tableText(rows), '');
    },
  });
  const body = tidy(lines);
  return body ? [{ title, body }] : [];
}

/** Sin la cola que dejan las fracciones binarias, como en 0.30000000000000004. */
const number = value => (value.length > 12 && value.includes('.') && Number.isFinite(Number(value)) ? String(Number(Number(value).toPrecision(10))) : value);

/** Excel guarda las fechas como días desde el 30-12-1899. */
function date(value) {
  const days = Number(value);
  if (!(days > 0 && days < 2958466)) return value;
  const minutes = Math.round(days * 1440);
  const iso = new Date(Date.UTC(1899, 11, 30) + minutes * 60000).toISOString();
  return minutes % 1440 === 0 ? iso.slice(0, 10) : iso.slice(0, 10) + ' ' + iso.slice(11, 16);
}

function excel(entries, title) {
  // El texto de las celdas se guarda una vez, aparte de las hojas.
  const shared = [];
  let current = '', inText = false, phonetic = false;
  readXML(entries['xl/sharedStrings.xml'], {
    start(name) {
      if (name === 'si') current = '';
      if (name === 'rPh') phonetic = true;
      if (name === 't') inText = !phonetic;
    },
    found(text) { if (inText) current += text; },
    end(name) {
      if (name === 't') inText = false;
      if (name === 'rPh') phonetic = false;
      if (name === 'si') shared.push(current);
    },
  });

  // Qué estilos de celda muestran una fecha.
  const custom = {}, formats = [];
  let inCellStyles = false;
  readXML(entries['xl/styles.xml'], {
    start(name, attributes) {
      if (name === 'numFmt') custom[Number(attributes.numFmtId)] = attributes.formatCode ?? '';
      if (name === 'cellXfs') inCellStyles = true;
      if (name === 'xf' && inCellStyles) formats.push(Number(attributes.numFmtId) || 0);
    },
    end(name) { if (name === 'cellXfs') inCellStyles = false; },
  });
  const isDate = style => {
    const id = formats[style];
    if (id === undefined) return false;
    if ((id >= 14 && id <= 17) || id === 22) return true;
    const bare = (custom[id] ?? '').toLowerCase().replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    return bare.includes('y') || bare.includes('d');
  };

  const targets = {};
  readXML(entries['xl/_rels/workbook.xml.rels'], {
    start(name, attributes) {
      const { Id, Target } = attributes;
      if (name === 'Relationship' && Id && Target) targets[Id] = Target.startsWith('/') ? Target.slice(1) : 'xl/' + Target;
    },
  });
  const sheets = [];
  readXML(entries['xl/workbook.xml'], {
    start(name, attributes) {
      if (name === 'sheet') sheets.push({ name: attributes.name ?? '', path: targets[attributes['r:id']] ?? `xl/worksheets/sheet${sheets.length + 1}.xml` });
    },
  });

  const found = [];
  for (const sheet of sheets) {
    const rows = [];
    let cells = new Map(), column = -1, type = '', style = 0, value = '', inValue = false;
    readXML(entries[sheet.path], {
      start(name, attributes) {
        if (name === 'row') { cells = new Map(); column = -1; }
        else if (name === 'c') {
          const letters = /^[a-z]*/i.exec(attributes.r ?? '')[0].toUpperCase();
          column = letters ? [...letters].reduce((n, c) => Math.min(n * 26 + c.charCodeAt(0) - 64, 100000), 0) - 1 : column + 1;
          type = attributes.t ?? '';
          style = Number(attributes.s) || 0;
          value = '';
        } else if (name === 'v' || name === 't') inValue = true;
      },
      found(text) { if (inValue) value += text; },
      end(name) {
        if (name === 'v' || name === 't') inValue = false;
        else if (name === 'c') {
          if (column < 0 || column >= COLUMNS || !value) return;
          cells.set(column, type === 's' ? shared[Number(value)] ?? '' : type === 'b' ? (value === '1' ? 'TRUE' : 'FALSE')
            : type === '' ? (isDate(style) ? date(value) : number(value)) : value);
        } else if (name === 'row') {
          if (rows.length >= ROWS || !cells.size) return;
          rows.push(Array.from({ length: Math.max(...cells.keys()) + 1 }, (_, i) => cells.get(i) ?? ''));
        }
      },
    });
    if (rows.length) found.push({ name: sheet.name, rows });
  }
  return found.map(sheet => ({ title: found.length === 1 ? title : `${title} – ${sheet.name}`, body: tableText(sheet.rows) }));
}

function slides(entries, title) {
  const order = name => Number(name.replace(/\D/g, '')) || 0;
  const names = Object.keys(entries).filter(n => n.startsWith('ppt/slides/slide') && n.endsWith('.xml')).sort((a, b) => order(a) - order(b));
  const blocks = [];
  names.forEach((name, index) => {
    const paragraphs = [];
    let line = '', inText = false;
    readXML(entries[name], {
      start(element) {
        if (element === 'a:p') line = '';
        if (element === 'a:t') inText = true;
        if (element === 'a:br') line += ' ';
      },
      found(text) { if (inText) line += text; },
      end(element) {
        if (element === 'a:t') inText = false;
        if (element === 'a:p' && line.trim()) paragraphs.push(line);
      },
    });
    if (paragraphs.length) blocks.push([`## ${index + 1}. ${paragraphs[0]}`, ...paragraphs.slice(1).map(p => '- ' + p)].join('\n'));
  });
  return blocks.length ? [{ title, body: blocks.join('\n\n') }] : [];
}

const KINDS = { docx: word, xlsx: excel, pptx: slides };
export const isOffice = kind => kind in KINDS;
/** `entries`: nombre → texto de los XML que hay dentro del documento (un ZIP). */
export const officeNotes = (entries, kind, title) => KINDS[kind]?.(entries, title) ?? [];

// RTF: solo el texto. El Mac lo convierte con el sistema; Windows no tiene con qué.
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const SKIPPED = /^(fonttbl|colortbl|stylesheet|info|pict|object|header[lrf]?|footer[lrf]?|listtable|listoverridetable|rsidtbl|generator|fldinst|themedata|datastore)$/;
const SYMBOLS = { par: '\n', line: '\n', sect: '\n', page: '\n', row: '\n', tab: '\t', cell: '\t', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”' };

export function rtfText(source) {
  if (!source.startsWith('{\\rtf')) return '';
  const token = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-z'])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  const stack = [];
  let out = '', hidden = false, fallback = 1, skip = 0;
  const write = text => { if (!hidden) out += text; };
  for (const [, word, argument, hex, symbol, brace, text] of source.matchAll(token)) {
    if (brace === '{') { stack.push({ hidden, fallback }); skip = 0; }
    else if (brace === '}') { ({ hidden, fallback } = stack.pop() ?? { hidden, fallback }); skip = 0; }
    else if (word) {
      if (SKIPPED.test(word)) hidden = true;
      else if (word === 'uc') fallback = Number(argument) || 0;
      else if (word === 'u') { write(String.fromCharCode((Number(argument) + 65536) % 65536)); skip = fallback; }
      else if (SYMBOLS[word]) write(SYMBOLS[word]);
    } else if (hex) {
      const code = parseInt(hex, 16);
      if (skip) skip--; else write(code >= 0x80 && code < 0xa0 ? CP1252[code - 0x80] : String.fromCharCode(code));
    } else if (symbol) {
      if (symbol === '*') hidden = true;
      else if ('{}\\'.includes(symbol)) write(symbol);
      else if (symbol === '~') write('\u00a0');
      else if (symbol === '\n' || symbol === '\r') write('\n');
    } else if (text) {
      const drop = Math.min(skip, text.length);
      skip -= drop;
      write(text.slice(drop));
    }
  }
  return tidy([out.replace(/[ \t]+\n/g, '\n')]);
}
