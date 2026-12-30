// Editor de una página: escribir (texto con formato y lista), dibujar, audio y el menú «Más».
import * as M from '../core/model.js';
import { encodeDrawing, decodeDrawing } from '../core/ink.js';
import { buildModel, predict } from '../core/predict.js';
import { canSaveCopies } from './cloud.js';
import { layersMenu, activeLayer, pageOnly, studyTimer } from './extras.js';
import * as R from '../core/richtext.js';
import { askUse, addToPage, documentItems } from './editing.js';
import { isDocument } from './documents.js';
import { vaultOf } from '../core/vault.js';
import { store, device, changed, update, subscribe, drawingFor, storeDrawing, flush, saveSettings, keepVersion } from './store.js';
import { h, t, es, menu, ask, sheet, toast, blobURL, formatDate, labelName, COLOR_LABELS } from './ui.js';
import { requirePro } from './pro.js';
import { turnGesture } from './turn.js';
import { richEditor } from './richeditor.js';
import { pagesPanel, pageActions, rotatePage } from './pages.js';
import { linear } from '../core/latex.js';
import { sheetPoints, SHEETS } from '../core/connect.js';
import { doneTypingButton } from './pens.js';
import { inkSurface, toolPalette, addMenu, addPicture, paperPattern, shapesFromDrawing } from './canvas.js';
import * as tool from './tools.js';
import { inkText, canRecognize } from './handwriting.js';
import { diagram } from './diagram.js';
import { reader } from './reader.js';
import { pageStrip } from './strip.js';
import { openCompanion } from './companion.js';
import { zoomStrip } from './zoomstrip.js';
import { writingWindow } from './writingwindow.js';
import { imported, importFont } from './fonts.js';

export const PAPERS = [['', 'Blank'], ['lined', 'Lined'], ['narrow', 'Narrow Lines'], ['grid', 'Grid'], ['squared', 'Large Squares'], ['dotted', 'Dotted'], ['cornell', 'Cornell'], ['checklist', 'Checklist'], ['music', 'Music Staff'], ['isometric', 'Isometric'],
  ['legal', 'Legal'], ['singleColumn', 'Single Column'], ['columnMix', 'Column Mix'], ['twoColumns', 'Two Columns'], ['leftColumn', 'Left Column'], ['rightColumn', 'Right Column'], ['threeColumns', 'Three Columns'],
  ['accounting', 'Accounting'], ['monthly', 'Monthly Plan'], ['weekly', 'Weekly Plan'], ['monthlyNotes', 'Monthly Plan with Notes'], ['weeklyColumns', 'Weekly Plan in Columns'], ['guitarScore', 'Guitar Score'], ['guitarTab', 'Guitar Tablature']];

export function starButton(page, redraw) {
  return h('button', { class: page.isFavorite ? 'on' : '', title: t(page.isFavorite ? 'Remove Favorite' : 'Favorite'), onclick: () => { update('pages', page.id, p => { if (p.isFavorite) delete p.isFavorite; else p.isFavorite = true; }); redraw?.(); } }, page.isFavorite ? '★' : '☆');
}

export function labelMenu(page) {
  return { label: t('Color Label'), items: [...Object.keys(COLOR_LABELS).map(key => ({ label: labelName(key), checked: page.colorLabel === key, action: () => update('pages', page.id, p => { p.colorLabel = key; }) })),
    { label: t('No Label'), action: () => update('pages', page.id, p => { delete p.colorLabel; }) }] };
}

/** Devuelve { el, dispose } */
const SIZES = [8, 9, 10, 11, 12, 14, 17, 18, 20, 24, 28, 36, 48, 72];
const cap = c => c[0].toUpperCase() + c.slice(1);

// Al pasar de página se sigue escribiendo en la nueva.
let carry = false;

export function pageEditor(pageID, back) {
  const root = h('section', { class: 'editor' });
  let page = store.lib.pages[pageID];
  let writing = !!(carry || page.isBoard || page.inkID || M.elementsOf(store.lib, pageID).length);
  carry = false;
  const mode = { draw: true, arrange: false };
  const zooming = {};
  let surface = null, rich = null, checklist = null, title = null, shownInk = null, shownLayer, readOnly = false, zoomed = 1;
  const layerFile = () => { const l = store.lib.elements[activeLayer.get(pageID)]; return l && !l.stamp.isDeleted ? l.fileID : undefined; };
  const recorder = tool.audioBar(pageID, state => surface?.replay(state));
  const current = () => store.lib.pages[pageID];

  function toolbar() {
    const p = current();
    return h('header', { class: 'toolbar' },
      h('button', { onclick: back, title: t('Back') }, '‹ ' + t('Back')),
      h('div', { class: 'segmented' },
        h('button', { class: writing ? '' : 'on', onclick: () => setMode(false) }, '⌨︎ ' + t('Type')),
        h('button', { class: writing ? 'on' : '', onclick: () => setMode(true) }, '✎ ' + t('Write'))),
      writing && doneTypingButton(() => { mode.arrange = false; surface.refresh(); }),
      h('span', { class: 'grow' }),
      recorder.button,
      !readOnly && h('button', { onclick: e => menu(e, addMenu(pageID, insertionPoint, () => { writing = true; mode.arrange = true; build(); }, () => { writing = false; build(); })) }, '⊕ ' + t('Add to Page')),
      writing && !readOnly && h('button', { class: mode.arrange ? 'on' : '', onclick: () => { mode.arrange = !mode.arrange; build(); } }, '✥ ' + t('Arrange Objects')),
      starButton(p, build),
      h('button', { title: t('Split View'), onclick: () => dispatchEvent(new CustomEvent('split')) }, '◫'),
      h('button', { onclick: () => tool.assistant(pageID), title: t('Assistant') }, '✨'),
      h('button', { 'data-action': 'export', onclick: e => menu(e, tool.exportMenu(pageID, surface)) }, '⇪ ' + t('Export')),
      h('button', { title: es('Páginas', 'Pages'), onclick: () => pagesPanel(pageID, PAPERS) }, '▦'),
      h('button', { onclick: e => menu(e, more()) }, '⋯'));
  }

  function insertionPoint() {
    const box = root.querySelector('.canvas-scroll');
    return box ? { x: box.scrollLeft + box.clientWidth / 2 - 100, y: box.scrollTop + box.clientHeight / 2 - 60,
      // Lo que se ve, en puntos de la hoja: ahí entran las fotos.
      view: { x: box.scrollLeft / zoomed, y: box.scrollTop / zoomed, width: box.clientWidth / zoomed, height: box.clientHeight / zoomed } } : { x: 120, y: 120 };
  }

  const setMode = value => { writing = value; build(); };

  /** La página de al lado en la sección, en el orden del esquema. */
  function turn(step) {
    if (!(store.settings.swipeTurnsPages ?? true)) return;
    const order = M.outline(store.lib, current().sectionID).map(x => x.page.id), to = order[order.indexOf(pageID) + step];
    if (!to) return;
    carry = true;
    dispatchEvent(new CustomEvent('turn-page', { detail: { from: pageID, to } }));
    carry = false;
  }

  function ribbon() {
    const cmd = (fn, ...args) => () => rich.command(fn, ...args);
    const btn = (label, title, action, css) => h('button', { title, style: css, onmousedown: e => e.preventDefault(), onclick: action }, label);
    const drop = (label, title, items) => h('button', { title, onmousedown: e => e.preventDefault(), onclick: e => menu(e, items()) }, label);
    const tag = (key, value) => cmd(R.applyTag, key, value);
    const copyFormat = () => {
      const [a] = rich.selection();
      store.copiedFormat = R.spans(rich.text).filter(s => a >= s.content[0] && a <= s.content[1]).map(s => s.style);
      toast(t('Copy Format'));
    };
    const resize = n => tag('s', n === 17 ? null : String(n));
    const step = direction => {
      const [a] = rich.selection();
      const current = +(R.spans(rich.text).find(s => s.key === 's' && a >= s.whole[0] && a <= s.content[1])?.value ?? 17);
      const next = direction > 0 ? SIZES.find(n => n > current) : SIZES.findLast(n => n < current);
      if (next) resize(next)();
    };
    return h('div', { class: 'ribbon' },
      h('span', { class: 'group' },
        btn('✂︎', t('Cut'), () => { rich.field.focus(); document.execCommand('cut'); }),
        btn('⧉', t('Copy'), () => { rich.field.focus(); document.execCommand('copy'); }),
        btn('📋', t('Paste'), async () => rich.insert(await navigator.clipboard.readText())),
        drop('🖌', t('Copy Format'), () => [{ label: t('Copy Format'), action: copyFormat }, { label: t('Paste'), disabled: !store.copiedFormat?.length, action: () => store.copiedFormat.forEach(s => rich.toggle(s)) }])),
      h('span', { class: 'group' },
        drop('Aa ▾', t('Font'), () => [[t('System'), null], ['Serif', 'serif'], ['Mono', 'mono'], ['Arial', 'Arial'], ['Georgia', 'Georgia'], ['Calibri', 'Calibri'], ['Segoe Print', 'Segoe Print'], ...imported.map(f => [f.family, f.family])].map(([label, v]) => ({ label, action: tag('font', v) })).concat({ label: t('Import Font') + '…', action: async () => { const added = await importFont(); if (added) rich.command(R.applyTag, 'font', added.family); } })),
        drop('17 ▾', t('Text Size'), () => SIZES.map(n => ({ label: String(n), action: resize(n) }))),
        btn('A⁺', t('Larger'), () => step(1)), btn('A⁻', t('Smaller'), () => step(-1)),
        btn('B', t('Bold'), () => rich.toggle('bold'), 'font-weight:800'),
        btn('I', t('Italic'), () => rich.toggle('italic'), 'font-style:italic'),
        btn('U', t('Underline'), () => rich.toggle('underline'), 'text-decoration:underline'),
        drop('▾', t('Underline Style'), () => [['Double', 'double'], ['Thick', 'thick'], ['Dotted', 'dotted'], ['None', null]].map(([l, v]) => ({ label: t(l), action: tag('u', v) }))),
        btn('S', t('Strikethrough'), () => rich.toggle('strikethrough'), 'text-decoration:line-through'),
        btn('x₂', t('Subscript'), tag('sub', '')), btn('x²', t('Superscript'), tag('sup', '')),
        drop('A✦', t('Text Effects'), () => [['Outline', 'outline'], ['Shadow', 'shadow'], ['Glow', 'glow'], ['None', null]].map(([l, v]) => ({ label: t(l), action: tag('fx', v) }))),
        drop('🖍 ▾', t('Highlight'), () => [{ label: t('Yellow'), action: () => rich.toggle('highlight') }, ...R.HIGHLIGHTS.slice(1).map(c => ({ label: t(cap(c)), action: tag('hl', c) })), { label: t('None'), action: tag('hl', null) }]),
        drop('🎨 ▾', t('Color'), () => R.COLORS.map(c => ({ label: t(c[0].toUpperCase() + c.slice(1)), action: () => rich.toggle('color:' + c) }))),
        drop('Ab ▾', t('Change Case'), () => [['UPPERCASE', 'upper'], ['lowercase', 'lower'], ['Capitalize Each Word', 'words'], ['Sentence case', 'sentence']].map(([l, v]) => ({ label: t(l), action: cmd(R.changeCase, v) }))),
        btn('⌫A', t('Clear Formatting'), cmd(R.clearMarks))),
      h('span', { class: 'group' },
        drop('• ▾', t('Bullets'), () => [{ label: '-', action: cmd(R.block, 'bullet') }, ...['•', '◦', '▪', '✓'].map(s => ({ label: s, action: cmd(R.block, 'list:' + s) }))]),
        drop('1. ▾', t('Numbering'), () => [{ label: '1.', action: cmd(R.block, 'number') }, { label: '1)', action: cmd(R.block, 'list:1)') }, { label: 'a)', action: cmd(R.block, 'list:a)') }]),
        btn('☐', t('Task'), cmd(R.block, 'list:- [ ]')),
        btn('⇤', t('Decrease Indent'), cmd(R.indent, -1)), btn('⇥', t('Increase Indent'), cmd(R.indent, 1)),
        btn('A↓Z', t('Sort'), cmd(R.sortLines)),
        btn('¶', t('Show Paragraph Marks'), () => rich.toggleMarks()),
        drop('☑ ▾', t('Mark Line'), () => [['☐', 'Task'], ['☑', 'Done'], ['❗', 'Important'], ['❓', 'Question']].map(([mark, name]) => ({ label: `${mark} ${t(name)}`, action: cmd(markLine, mark) })))),
      h('span', { class: 'group' },
        btn('⯇', t('Align Left'), cmd(R.align, null)), btn('≡', t('Center'), cmd(R.align, 'center')), btn('⯈', t('Align Right'), cmd(R.align, 'right')), btn('☰', t('Justify'), cmd(R.align, 'justify')),
        drop('↕ ▾', t('Line Spacing'), () => ['1.0', '1.15', '1.5', '2.0', '3.0'].map(v => ({ label: v, action: cmd(R.setLine, 'spacing', v === '1.0' ? null : 'lh:' + v) }))),
        btn('⇳0', t('No Spacing'), cmd(R.setLine, 'nospace', 'nospace')),
        drop('▦ ▾', t('Shading'), () => [...R.HIGHLIGHTS, null].map(c => ({ label: c ? t(cap(c)) : t('None'), action: cmd(R.setLine, 'shade', c && 'shade:' + c) }))),
        drop('▢ ▾', t('Borders'), () => [{ label: t('Box'), action: cmd(R.setLine, 'box', 'box') }, { label: t('None'), action: cmd(R.setLine, 'box', null) }])),
      h('span', { class: 'group' },
        drop(t('Styles') + ' ▾', t('Styles'), () => [['Normal', 0, null], ['No Spacing', 0, 'nospace'], ['Heading 1', 1], ['Heading 2', 2], ['Heading 3', 3]].map(([l, n, space]) => ({ label: t(l), action: () => {
          rich.command(R.block, 'level:' + n);
          if (space !== undefined) rich.command(R.setLine, 'nospace', space);
        } }))),
        btn('⊞', t('Table'), () => tool.tableEditor(rich)),
        drop('＋▾', es('Insertar bloque', 'Insert Block'), () => blocks()),
        btn('🎤', t('Dictate'), () => toast(es('Usa el dictado de tu sistema', 'Use your system dictation')))));
  }

  /** Los bloques del menú «/» y del botón, como TextBlock. */
  function blocks() {
    // La «/» que pidió el menú deja sitio al bloque.
    const clear = () => { const [a] = rich.selection(); if (rich.text[a - 1] === '/') rich.replaceRange(a - 1, a, ''); };
    const put = words => () => { clear(); rich.insert(words); };
    const line = mark => () => {
      clear();
      const [a] = rich.selection(), empty = (a === 0 || rich.text[a - 1] === '\n') && (a === rich.text.length || rich.text[a] === '\n');
      // En una línea vacía el cursor se queda delante de la marca, que va al final.
      if (empty) rich.command((text, [at]) => ({ text: text.slice(0, at) + ` {${mark}}` + text.slice(at), selection: [at, at] }));
      else rich.command(R.setLine, 'block', mark);
    };
    return [
      { label: es('Título', 'Heading'), action: put('# ') }, { label: es('Lista con viñetas', 'Bulleted List'), action: put('- ') },
      { label: es('Casilla', 'Task'), action: put('- [ ] ') }, { label: es('Lista plegable', 'Toggle List'), action: () => { clear(); rich.command(R.toggleFold); } },
      { label: es('Cita', 'Quote'), action: line('quote') }, { label: es('Código', 'Code'), action: line('code') },
      { label: es('Divisor', 'Divider'), action: put('────────────\n') }, { label: es('Tabla', 'Table'), action: (table => () => { if (requirePro()) table(); })(put('|   |   |\n|---|---|\n|   |   |\n')) },
      { label: es('Ecuación…', 'Equation…'), action: async () => { clear(); const [source] = await ask(es('Ecuación (LaTeX)', 'Equation (LaTeX)'), [{ label: '\\frac{a}{b} + x^2' }]) ?? []; if (source) rich.insert(linear(source) + ' '); } },
      { label: es('Fecha', 'Date'), action: put(new Date().toLocaleDateString(document.documentElement.lang, { dateStyle: 'long' }) + ' ') },
    ];
  }
  const offerBlocks = at => menu({ preventDefault() {}, stopPropagation() {}, clientX: at.left, clientY: at.bottom + 4 }, blocks());

  /** Tocar una celda la edita; el botón derecho la une o le da color. */
  function cellAction(range, cell, event) {
    const table = rich.text.slice(...range), rows = R.tableRows(table);
    const save = () => rich.replaceRange(range[0], range[1], R.tableText(rows));
    if (!event) return tool.tableEditor(rich, range[0]);
    const put = (row, column, value) => { rows[row][column] = value; save(); };
    menu(event, [
      { label: t('Merge with Left'), disabled: !cell.column, action: () => { for (let y = cell.row; y < cell.row + cell.rows; y++) rows[y][cell.column] = '<'; save(); } },
      { label: t('Merge with Above'), disabled: !cell.row, action: () => { for (let x = cell.column; x < cell.column + cell.columns; x++) rows[cell.row][x] = '^'; save(); } },
      { label: t('Split'), disabled: cell.rows * cell.columns === 1, action: () => {
        for (let y = cell.row; y < cell.row + cell.rows; y++) for (let x = cell.column; x < cell.column + cell.columns; x++) if (y !== cell.row || x !== cell.column) rows[y][x] = '';
        save();
      } },
      { label: t('Cell Color'), items: [...R.HIGHLIGHTS, null].map(c => ({ label: c ? t(cap(c)) : t('None'), action: () => put(cell.row, cell.column, R.cellText(cell.text, c)) })) },
    ]);
  }

  function checklistView() {
    const p = current();
    const add = h('input', { placeholder: t('Add checklist item'), onkeydown: e => {
      if (e.key !== 'Enter' || !e.target.value.trim()) return;
      update('pages', pageID, x => x.checklist.push({ id: M.uuid(), text: e.target.value.trim(), isDone: false }));
      drawChecklist(true);
    } });
    return [p.checklist.map(item => h('div', { class: 'check' + (item.isDone ? ' done' : '') },
      h('input', { type: 'checkbox', checked: item.isDone, onchange: () => { update('pages', pageID, x => { const c = x.checklist.find(i => i.id === item.id); c.isDone = !c.isDone; }); drawChecklist(); } }),
      h('input', { class: 'text', value: item.text, oninput: e => update('pages', pageID, x => { x.checklist.find(i => i.id === item.id).text = e.target.value; }, 'typing') }),
      h('button', { onclick: () => { update('pages', pageID, x => { x.checklist = x.checklist.filter(i => i.id !== item.id); }); drawChecklist(); } }, '✕'))), add];
  }
  function drawChecklist(focus) {
    checklist?.replaceChildren(...checklistView().flat());
    if (focus) checklist.querySelector('input[placeholder]')?.focus();
  }

  async function canvasView() {
    const p = current();
    const layer = store.lib.elements[activeLayer.get(pageID)];
    let drawing = await drawingFor(p.inkID);
    if (layer && !layer.stamp.isDeleted) {
      const data = layer.fileID && await jn.readBlob('img', layer.fileID);
      drawing = layer.fileID && !data ? null : decodeDrawing(data);
    }
    const writingOn = layer && !layer.stamp.isDeleted ? layer.id : undefined;
    if (!drawing) return h('div', { class: 'empty-state' }, h('h3', null, t('Handwriting is still downloading')), h('p', null, store.status), h('button', { onclick: () => import('./store.js').then(s => s.sync()) }, t('Sync Now')));
    shownInk = p.inkID;
    shownLayer = layerFile();
    surface = inkSurface(pageID, {
      drawing, tint: p.tint, width: p.isBoard ? 8000 : sheetPoints(p.sheet)?.width ?? 700, height: p.isBoard ? 8000 : sheetPoints(p.sheet)?.height ?? 1400,
      fixed: !!p.isBoard, sheet: !p.isBoard && !!sheetPoints(p.sheet),
      get scale() { return zoomed; },
      elements: () => M.elementsOf(store.lib, pageID),
      layer: writingOn,
      save: async (base, changes) => {
        if (writingOn) {
          const bytes = encodeDrawing(base, changes), next = decodeDrawing(bytes);
          const fileID = next.strokes.length ? await jn.putBlob('img', bytes) : null;
          shownLayer = fileID ?? undefined;
          update('elements', writingOn, x => { if (fileID) x.fileID = fileID; else delete x.fileID; }, 'ink');
          return next;
        }
        const result = await storeDrawing(base, changes);
        shownInk = result.id;
        update('pages', pageID, x => { if (result.id) x.inkID = result.id; else delete x.inkID; }, 'ink');
        return result.drawing;
      },
    }, mode);
    const scroll = h('div', { class: 'canvas-scroll' }, surface.root);
    if (!page.isBoard) turnGesture(scroll, { vertical: () => !!store.settings.turnVertically, turn });
    const paper = paperPattern(p.paper, p.lineScale);
    if (paper) Object.assign(surface.root.style, { backgroundImage: paper.image, backgroundSize: paper.size });
    if (p.tint) surface.root.dataset.tint = p.tint;
    if (!p.isBoard && sheetPoints(p.sheet)) surface.root.classList.add('sheet');
    if (p.isBoard && !p.inkID) requestAnimationFrame(() => scroll.scrollTo(3600, 3700));
    const bar = toolPalette(() => { mode.arrange = false; surface.refresh(); }, () => [surface],
      h('button', { title: t('Insert'), onclick: e => menu(e, [store.clipping && { label: t('Paste'), action: () => surface.paste() }, ...addMenu(pageID, insertionPoint, () => { mode.arrange = true; build(); }, () => { writing = false; build(); })].filter(Boolean)) }, '⊕', h('small', null, t('Insert'))));
    if (!vaultOf(store.lib, p)) bar.append(h('button', { class: writingOn ? 'on' : '', title: t('Layers'), onclick: e => menu(e, layersMenu(pageID, build)) }, '❏'));
    const zoom = h('input', { type: 'range', class: 'zoom', min: 0.25, max: 3, step: 0.05, value: zoomed, title: es('Zoom', 'Zoom'), oninput: e => { zoomed = +e.target.value; surface.refresh(); } });
    bar.append(h('button', { 'data-action': 'zoom-window', class: zooming.on ? 'on' : '', title: t('Zoom Window') + ' (Ctrl+Shift+K)', onclick: () => { zooming.on = !zooming.on; build(); } }, '🔍'), zoom);
    const strip = zooming.on && !readOnly ? zoomStrip(surface, scroll, p.isBoard ? 8000 : sheetPoints(p.sheet)?.width ?? 700, zooming, () => { zooming.on = false; build(); }) : '';
    return h('div', { class: 'write' }, readOnly ? '' : bar, scroll, strip);
  }

  let generation = 0, drawFiles = () => {};
  async function build() {
    const mine = ++generation;
    page = current();
    if (!page || page.stamp.isDeleted) { root.replaceChildren(toolbarBack(), h('div', { class: 'empty-state' }, t('This page was deleted'))); return; }
    title = h('input', { class: 'title', placeholder: t('Title'), value: page.title, oninput: e => update('pages', pageID, p => { p.title = e.target.value; }, 'typing') });
    const date = h('p', { class: 'date' }, formatDate(M.toDate(page.createdAt), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }));
    surface = null; rich = null; checklist = null;
    let body;
    if (writing) body = await canvasView();
    else {
      const predicting = store.settings.writingPrediction ?? true;
      let model = null;
      rich = richEditor({ suggest: predicting ? before => predict(model ??= buildModel([...M.livePages(store.lib).filter(p => canSaveCopies(p)).map(p => R.plain(p.body)), ...Array(3).fill((store.settings.dictionaryWords ?? []).join('\n'))]), before) : null, onCell: (range, cell, event) => cellAction(range, cell, event), onSlash: offerBlocks, answers: store.settings.mathSuggestions ?? true, value: page.body, spanish: M.localeOf(store.lib, page).startsWith('es'), placeholder: es('Escribe aquí…', 'Start typing…'),
        onChange: text => update('pages', pageID, p => { p.body = text; }, 'typing') });
      if (readOnly) rich.field.contentEditable = 'false';
      checklist = h('div', { class: 'checklist' });
      body = h('div', { class: 'type' + (readOnly ? ' locked' : '') }, readOnly ? '' : ribbon(), h('div', { class: 'type-scroll' }, rich.el, attachments(), checklist, backlinks()));
    }
    if (mine !== generation) return;
    root.replaceChildren(toolbar(), h('div', { class: 'heading' }, title, date), body, recorder.el);
    drawChecklist();
  }
  const toolbarBack = () => h('header', { class: 'toolbar' }, h('button', { onclick: back }, '‹ ' + t('Back')));

  async function fromPicture(from) {
    const [file] = await jn.openFiles({ title: t('Photo'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] });
    if (!file) return;
    const page = M.newPage(device(), from.sectionID, (file.name ?? '').replace(/\.[^.]+$/, ''));
    store.lib.pages[page.id] = page;
    await addPicture(page.id, file, { x: 40, y: 40 }, 660);
    changed();
    dispatchEvent(new CustomEvent('open-page', { detail: page.id }));
  }
  async function clearPage() {
    const r = await ask(t('Clear Page'), [['Handwriting'], ['Highlighter'], ['Objects']].map(([label]) => ({ label: t(label), options: [['1', t('Delete')], ['', t('Keep')]] })), { ok: t('Delete') });
    const kinds = ['ink', 'marker', 'objects'].filter((_, i) => r?.[i]);
    if (!kinds.length) return;
    if (!writing) { writing = true; await build(); }
    await surface?.clearKinds(kinds);
  }

  /** Pone la marca al principio del renglón, cambia otra o quita la misma, como «Marcar línea» de Apple. */
  function markLine(mark, text, [a]) {
    const from = a ? text.lastIndexOf('\n', a - 1) + 1 : 0, at = from + /^[ \t]*/.exec(text.slice(from))[0].length;
    const had = /^[☐☑❗❓] ?/u.exec(text.slice(at))?.[0] ?? '', piece = had.startsWith(mark) ? '' : mark + ' ';
    const next = text.slice(0, at) + piece + text.slice(at + had.length), caret = Math.max(at + piece.length, a + piece.length - had.length);
    return { text: next, selection: [caret, caret] };
  }

  // La fila se redibuja sola: un archivo editado fuera cambia mientras la nota está abierta.
  function attachments() {
    const row = h('div', { class: 'files' });
    drawFiles = () => {
      const files = M.filesOf(store.lib, pageID);
      row.hidden = !files.length;
      row.replaceChildren(...files.map(f => h('button', {
        // El archivo se lee al pulsar: puede haber cambiado desde que se dibujó.
        onclick: () => jn.openAttachment(store.lib.elements[f.id].fileID, f.text || 'archivo'),
        oncontextmenu: e => menu(e, [...documentItems(store.lib.elements[f.id]), { label: t('Delete'), danger: true, action: () => { update('elements', f.id, x => { x.stamp.isDeleted = true; }); build(); } }]) }, '📎 ' + (f.text || 'archivo'))));
    };
    drawFiles();
    return row;
  }
  function backlinks() {
    const name = current().title.trim();
    const links = M.livePages(store.lib).filter(p => p.id !== pageID && ((name && p.body.includes(`[[${name}]]`))
      || Object.values(store.lib.elements).some(e => e.pageID === p.id && e.targetPageID === pageID && !e.stamp.isDeleted)));
    const outgoing = [...current().body.matchAll(/\[\[([^\]\n]+)\]\]/g)].map(m => M.livePages(store.lib).find(p => p.title === m[1])).filter(Boolean);
    if (!links.length && !outgoing.length) return '';
    const row = (label, list) => list.length && h('p', null, h('b', null, label + ' '), list.map(p => h('button', { class: 'link', onclick: () => dispatchEvent(new CustomEvent('open-page', { detail: p.id })) }, p.title || t('Untitled'))));
    return h('div', { class: 'backlinks' }, row(es('Enlaces', 'Links'), outgoing), row(es('Enlazada desde', 'Linked from'), links));
  }

  async function attach() {
    const chosen = await jn.openFiles({ title: t('Attach File'), multiple: true });
    // Los documentos preguntan cómo agregarlos.
    const documents = chosen.filter(f => isDocument(f.name));
    for (const file of chosen.filter(f => !isDocument(f.name))) {
      if (file.data.length > 50e6) { toast(t('%@ is larger than 50 MB and was not attached.', file.name)); continue; }
      const element = M.newElement(device(), pageID, 'link', 0, 0, 220, 30);
      element.text = file.name;
      element.fileID = await jn.putBlob('img', file.data);
      store.lib.elements[element.id] = element;
      changed();
    }
    const use = documents.length ? await askUse(documents, { pageID }) : null;
    if (use) await addToPage(documents, pageID, use);
    writing = use === 'pages';
    build();
  }

  async function toShapes() {
    const p = current(), drawing = await drawingFor(p.inkID);
    if (!drawing) return toast(t('Handwriting is still downloading'));
    const { elements, removed } = shapesFromDrawing(drawing);
    if (!elements.length) return toast(es('No se encontraron cajas, óvalos, líneas ni flechas.', 'No boxes, ovals, lines or arrows were found.'));
    keepVersion(pageID);
    for (const made of elements) {
      const element = M.newElement(device(), pageID, 'text', made.x, made.y, made.width, made.height);
      element.shape = made.shape;
      if (made.color) element.color = made.color;
      store.lib.elements[element.id] = element;
    }
    const result = await storeDrawing(drawing, { removed });
    update('pages', pageID, x => { if (result.id) x.inkID = result.id; else delete x.inkID; });
    writing = true;
    build();
  }

  const more = () => {
    const p = current();
    const sealed = !!vaultOf(store.lib, p);
    return [
      { label: t('Immersive Reader'), action: () => reader(R.plain(p.body || p.inkText), M.localeOf(store.lib, p)) },
      { label: t('Graph'), action: () => tool.graph() },
      { label: t('Attach File'), disabled: sealed, action: attach },
      { label: t('Translate'), action: () => tool.translate(pageID) },
      { label: t('Diagram'), action: () => diagram(p) },
      { label: t('Version History'), action: () => tool.historySheet(pageID, build) },
      canRecognize() && { label: es('Escritura a texto', 'Handwriting to Text'), disabled: sealed || !p.inkID, action: async () => {
        if (!requirePro()) return;
        const drawing = await drawingFor(p.inkID);
        if (!drawing) return toast(t('Handwriting is still downloading'));
        const text = await inkText(drawing.strokes);
        if (text) { keepVersion(pageID); update('pages', pageID, x => { x.body = x.body ? x.body + '\n\n' + text : text; }); writing = false; build(); }
      } },
      canRecognize() && { label: es('Resolver cuentas escritas', 'Solve Handwritten Math'), disabled: sealed || !p.inkID, action: async () => {
        if (!writing) await setMode(true);
        for (let i = 0; i < 20 && !surface; i++) await new Promise(r => setTimeout(r, 100));
        surface?.showMath();
      } },
      canRecognize() && { label: es('Mostrar resultados al escribir', 'Show Math Results'), checked: !!store.settings.mathResults, action: () => { saveSettings({ mathResults: !store.settings.mathResults }); if (store.settings.mathResults) surface?.showMath(true); else document.querySelectorAll('.ink-answer').forEach(n => n.remove()); } },
      canRecognize() && { label: es('Revisar ortografía a mano', 'Check Handwriting Spelling'), disabled: sealed || !p.inkID, action: async () => {
        if (!writing) await setMode(true);
        for (let i = 0; i < 20 && !surface; i++) await new Promise(r => setTimeout(r, 100));
        surface?.checkSpelling();
      } },
      { label: t('Drawing to Shapes'), disabled: sealed || !p.inkID, action: toShapes },
      { label: t('Gestures'), items: [['circleSelects', true, 'Circle and Hold to Select'], ['holdShapes', true, 'Draw and Hold Makes a Shape'], ['scribbleErases', false, 'Scribble to Erase']]
        .map(([key, fallback, label]) => ({ label: t(label), checked: store.settings[key] ?? fallback, action: () => saveSettings({ [key]: !(store.settings[key] ?? fallback) }) })) },
      '-',
      { label: t('Present'), action: () => tool.present([pageID]) },
      { label: t('Page Only'), action: pageOnly },
      { label: t('Study Timer'), action: studyTimer },
      { label: t('Study Cards'), action: () => tool.studyCards(pageID) },
      { label: t('Save as Template'), action: () => tool.saveTemplate(pageID) },
      { label: t('Paper'), items: PAPERS.map(([value, label]) => ({ label: t(label), checked: (p.paper ?? '') === value, action: () => { update('pages', pageID, x => { if (value) x.paper = value; else delete x.paper; }); writing = true; build(); } })) },
      { label: t('Paper Color'), items: [[undefined, t('System')], ['white', t('White')], ['yellow', t('Yellow')], ['dark', t('Dark')]].map(([v, label]) => ({ label, checked: p.tint === v, action: () => { update('pages', pageID, x => { if (v) x.tint = v; else delete x.tint; }); writing = true; build(); } })) },
      { label: t('Page Size'), disabled: !!p.isBoard, items: [[undefined, es('Sin bordes', 'Endless')], ...Object.keys(SHEETS).flatMap(k => { const name = k.length < 3 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1); return [[k, name], [k + '-wide', name + es(' horizontal', ' landscape')]]; })]
        .map(([v, label]) => ({ label, checked: p.sheet === v, action: () => { update('pages', pageID, x => { if (v) x.sheet = v; else delete x.sheet; }); writing = true; build(); } })) },
      { label: es('Girar página', 'Rotate Page'), disabled: !!p.isBoard || !sheetPoints(p.sheet), action: () => rotatePage(pageID).then(() => { writing = true; build(); }) },
      ...pageActions(pageID, PAPERS),
      { label: t('All Pages'), disabled: !!p.isBoard, action: () => pageStrip(pageID) },
      { label: t('Line Darkness'), items: [['Faint', 0], ['Normal', 1], ['Strong', 2]].map(([l, v]) => ({ label: t(l), checked: (store.settings.lineStrength ?? 1) === v, action: () => { saveSettings({ lineStrength: v }); build(); } })) },
      { label: t('Line Spacing'), items: [['Tight', 0.75], ['Normal', 1], ['Wide', 1.35]].map(([l, v]) => ({ label: t(l), checked: (p.lineScale ?? 1) === v, action: () => { update('pages', pageID, x => { x.lineScale = v; }); build(); } })) },
      { label: t('Page Language'), items: ['es-ES', 'es-US', 'es-MX', 'en-US', 'en-GB', 'fr-FR', 'de-DE', 'it-IT', 'pt-BR', 'ja-JP', 'zh-CN', 'ko-KR'].map(code => ({ label: new Intl.DisplayNames(document.documentElement.lang, { type: 'language' }).of(code), checked: M.localeOf(store.lib, p) === code, action: () => update('pages', pageID, x => { x.primaryLocale = code; }) })) },
      labelMenu(p),
      { label: t('Split View'), action: () => dispatchEvent(new CustomEvent('split')), hint: 'Ctrl+Shift+D' },
      { label: t('Open in New Window'), disabled: sealed, action: () => openCompanion(pageID) },
      { label: es('Escribir en otra ventana', 'Write in Another Window'), disabled: sealed || !!current().pdf, action: () => writingWindow(pageID) },
      '-',
      { label: t('Read Only'), checked: readOnly, action: () => { readOnly = !readOnly; mode.arrange = false; mode.draw = !readOnly; mode.locked = readOnly; build(); } },
      { label: t('Page Tools'), items: [
        { label: t('Go to Page'), action: () => goToPage(pageID) },
        { label: t('Comments'), action: () => commentList(pageID) },
        { label: t('Select All Handwriting'), disabled: sealed || !!p.pdf, action: async () => { if (!writing) { writing = true; await build(); } surface?.selectAll(); } },
        { label: t('New Page from a Picture…'), disabled: sealed, action: () => fromPicture(p) },
        { label: t('Clear Page…'), disabled: sealed || !!p.pdf, action: () => clearPage() },
        { label: t('Remove All Tape on This Page'), disabled: !M.elementsOf(store.lib, pageID).some(e => e.kind === 'tape' && !e.isLocked),
          action: () => { for (const e of M.elementsOf(store.lib, pageID)) if (e.kind === 'tape' && !e.isLocked) update('elements', e.id, r => { r.stamp.isDeleted = true; }); } },
      ] },
      '-',
      { label: t('Delete Page'), danger: true, action: () => { M.deletePage(store.lib, pageID, device()); changed(); back(); } },
    ];
  };

  // Cambios que llegan de otros dispositivos.
  const dispose = subscribe(why => {
    if (why === 'typing' || why === 'ink' || why === 'status') return;
    const p = current();
    if (!p || p.stamp.isDeleted) return build();
    if (title && document.activeElement !== title) title.value = p.title;
    if (writing) {
      if (p.inkID !== shownInk || layerFile() !== shownLayer) build(); else surface?.refresh();
    } else if (rich) {
      drawFiles();
      rich.refresh(p.body);
      if (!checklist.contains(document.activeElement)) drawChecklist();
    }
  });
  root.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.key === '1') setMode(false);
    else if (e.key === '2') setMode(true);
    else if (e.key.toLowerCase() === 'e' && !e.shiftKey) [...root.querySelectorAll('.toolbar button')].find(b => b.textContent.includes('⇪'))?.click();
    else if (e.shiftKey && e.key.toLowerCase() === 'a') tool.assistant(pageID);
    else if (e.shiftKey && e.key.toLowerCase() === 'r') recorder.button.click();
    else if (writing && e.key === 'z') e.shiftKey ? surface?.redo() : surface?.undo();
    else if (writing && e.key === 'v') navigator.clipboard.read().then(async items => {
      let pasted = false;
      for (const item of items) { const type = item.types.find(x => x.startsWith('image/')); if (type) { pasted = true; await addPicture(pageID, { name: 'pegada.png', data: await (await item.getType(type)).arrayBuffer() }, insertionPoint()); } }
      // Sin imagen en el portapapeles, se pega lo copiado con el lazo.
      if (!pasted && store.clipping) surface?.paste?.();
    }).catch(() => { if (store.clipping) surface?.paste?.(); });
    else return;
    e.preventDefault();
  });
  root.tabIndex = -1;
  build();
  // Los mismos atajos que en la Mac.
  const shortcuts = e => {
    if (!(e.ctrlKey || e.metaKey) || document.querySelector('dialog:modal') || !root.isConnected) return;
    const key = e.key.toLowerCase(), run = action => { e.preventDefault(); action(); };
    if (!e.shiftKey && key === 'e') run(() => root.querySelector('[data-action=export]')?.click());
    else if (e.shiftKey && key === 'k') run(() => root.querySelector('[data-action=zoom-window]')?.click());
    else if (e.shiftKey && key === 'a') run(() => tool.assistant(pageID));
    else if (e.shiftKey && key === 'r') run(() => recorder.button.click());
  };
  addEventListener('keydown', shortcuts);
  return { el: root, dispose: () => { document.querySelector('dialog.side')?.close(); removeEventListener('keydown', shortcuts); dispose(); recorder.stop(); flush(); } };
}

/** Las páginas de la sección, para saltar a una. */
function goToPage(current) {
  const pages = M.outline(store.lib, store.lib.pages[current].sectionID).map(x => x.page);
  const dialog = sheet(t('Go to Page'), h('div', { class: 'jump' }, pages.map((p, i) => h('button', { class: p.id === current ? 'on' : '', onclick: () => { dialog.close(); dispatchEvent(new CustomEvent('open-page', { detail: p.id })); } }, `${i + 1}. ${p.title || t('Untitled')}`))));
}
/** Los comentarios de la página, que se pueden dar por resueltos. */
function commentList(pageID) {
  const list = h('div', { class: 'jump' });
  let all = false;
  const draw = () => {
    const found = Object.values(store.lib.elements).filter(e => e.pageID === pageID && e.kind === 'comment' && !e.stamp.isDeleted && (all || !e.isResolved)).sort((a, b) => a.createdAt - b.createdAt);
    list.replaceChildren(...found.map(c => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: !!c.isResolved, onchange: () => { update('elements', c.id, r => { if (r.isResolved) delete r.isResolved; else r.isResolved = true; }); draw(); } }),
      h('span', { style: c.isResolved ? 'text-decoration:line-through' : '' }, c.text || t('Empty comment')))));
  };
  draw();
  sheet(t('Comments'), h('div', null, h('label', { class: 'row' }, h('input', { type: 'checkbox', onchange: e => { all = e.target.checked; draw(); } }), t('Show Resolved Comments')), list));
}
