// Panel de páginas y «añadir, copiar, pegar, girar», como PagesPanel.swift.
import { store, device, changed, update, keepVersion, drawingFor, storeDrawing } from './store.js';
import { inkThumb } from './canvas.js';
import * as M from '../core/model.js';
import * as R from '../core/richtext.js';
import { vaultOf } from '../core/vault.js';
import { sheetPoints } from '../core/connect.js';
import { decodeDrawing, encodeDrawing } from '../core/ink.js';
import { h, t, es, sheet, menu, toast, formatDate } from './ui.js';

const pagesBeside = id => M.outline(store.lib, store.lib.pages[id].sectionID).map(x => x.page);
const open = id => dispatchEvent(new CustomEvent('open-page', { detail: id }));
const sortKey = p => p.order ?? p.createdAt;

/** Una página justo antes (-1), después (1) o al final (null) de otra. */
export function addPageBeside(id, offset, paper) {
  const old = store.lib.pages[id], order = pagesBeside(id);
  const page = M.newPage(device(), old.sectionID);
  if (old.parentPageID) page.parentPageID = old.parentPageID;
  if (paper) page.paper = paper;
  if (offset) {
    const near = order[order.findIndex(p => p.id === id) + offset];
    page.order = (sortKey(old) + (near ? sortKey(near) : sortKey(old) + offset)) / 2;
  } else page.order = Math.max(...order.map(sortKey)) + 1;
  store.lib.pages[page.id] = page;
  changed();
  return page.id;
}

function paste(beside) {
  const source = store.lib.pages[localStorage.getItem('copiedPage')], section = store.lib.pages[beside].sectionID;
  if (!source || source.stamp.isDeleted || vaultOf(store.lib, source)) return toast(es('No hay ninguna página copiada.', 'No page has been copied.'));
  const copy = M.duplicatePage(store.lib, source.id, device());
  if (store.lib.pages[copy].sectionID !== section) M.movePage(store.lib, copy, section, device());
  changed();
  open(copy);
}

/** Gira un cuarto una hoja con bordes, con su tinta, sus capas y sus objetos. */
export async function rotatePage(id) {
  const page = store.lib.pages[id], size = sheetPoints(page.sheet);
  if (page.pdf || !size) return toast(es('Solo se giran las hojas con tamaño de página.', 'Only pages with a page size can be turned.'));
  const layers = M.layersOf(store.lib, id).filter(e => e.fileID);
  const [drawing, ...files] = await Promise.all([drawingFor(page.inkID), ...layers.map(e => jn.readBlob('img', e.fileID))]);
  if (!drawing || files.some(f => !f)) return toast(t('Handwriting is still downloading'));
  keepVersion(id);
  for (const [i, layer] of layers.entries()) {
    const fileID = await jn.putBlob('img', encodeDrawing(decodeDrawing(files[i]), { turn: size.height }));
    update('elements', layer.id, r => { r.fileID = fileID; });
  }
  const inkID = drawing.strokes.length ? (await storeDrawing(drawing, { turn: size.height })).id : null;
  for (const e of Object.values(store.lib.elements).filter(e => e.pageID === id && !e.stamp.isDeleted && e.kind !== 'layer' && !e.ends)) {
    update('elements', e.id, r => {
      const x = size.height - (r.y + r.height / 2) - r.width / 2, y = r.x + r.width / 2 - r.height / 2;
      r.x = x; r.y = y;
      if (!r.ends) { const angle = ((r.angle ?? 0) + 90) % 360; if (angle) r.angle = angle; else delete r.angle; }
    });
  }
  update('pages', id, p => {
    if (inkID) p.inkID = inkID;
    p.sheet = p.sheet.endsWith('-wide') ? p.sheet.slice(0, -5) : p.sheet + '-wide';
  });
}

export function pageActions(id, papers, done = () => {}) {
  const add = offset => [{ label: es('Igual que esta', 'Same as This Page'), action: () => { done(); open(addPageBeside(id, offset, store.lib.pages[id].paper)); } },
    ...papers.map(([value, label]) => ({ label: t(label), action: () => { done(); open(addPageBeside(id, offset, value || undefined)); } }))];
  return [
    { label: es('Añadir página después', 'Add Page After'), items: add(1) },
    { label: es('Añadir página antes', 'Add Page Before'), items: add(-1) },
    { label: es('Añadir página al final', 'Add Page at the End'), items: add(null) },
    { label: es('Copiar página', 'Copy Page'), action: () => { localStorage.setItem('copiedPage', id); toast(es('Página copiada', 'Page copied')); } },
    { label: es('Pegar página aquí', 'Paste Page Here'), disabled: !store.lib.pages[localStorage.getItem('copiedPage')], action: () => { done(); paste(id); } },
  ];
}

export function pagesPanel(pageID, papers) {
  const body = h('div', { class: 'pages-panel' });
  const tabs = h('div', { class: 'row-buttons' });
  let tab = +localStorage.getItem('pagesTab') || 0;
  const title = p => p.title || t('Untitled');
  const go = id => { panel.close(); if (id !== pageID) open(id); };
  const row = (p, label, depth = 0) => h('button', { class: 'row-button' + (p.id === pageID ? ' on' : ''), style: `padding-left:${8 + depth * 16}px`, onclick: () => go(p.id) }, h('span', null, label));
  const draw = () => {
    tabs.replaceChildren(...[es('Miniaturas', 'Thumbnails'), es('Esquema', 'Outline'), es('Marcadores', 'Bookmarks'), es('Grabaciones', 'Recordings')]
      .map((label, i) => h('button', { class: i === tab ? 'primary' : '', onclick: () => { tab = i; localStorage.setItem('pagesTab', i); draw(); } }, label)));
    const pages = pagesBeside(pageID);
    body.className = 'pages-panel' + (tab === 0 ? ' thumbs' : '');
    if (tab === 0) {
      body.replaceChildren(...pages.map(p => h('button', { class: 'thumb' + (p.id === pageID ? ' on' : ''), onclick: () => go(p.id), oncontextmenu: e => menu(e, pageActions(p.id, papers, () => panel.close())) },
        h('b', null, title(p)), p.inkID && !p.body && !p.sealed ? inkThumb(p) : h('small', null, R.plain(p.body || p.inkText).slice(0, 140)), h('small', null, formatDate(M.toDate(p.stamp.updatedAt))))));
    } else if (tab === 1) body.replaceChildren(...M.outline(store.lib, store.lib.pages[pageID].sectionID).map(x => row(x.page, title(x.page), x.depth)));
    else if (tab === 2) {
      const marked = pages.filter(p => p.isFavorite);
      body.replaceChildren(...(marked.length ? marked.map(p => row(p, '★ ' + title(p))) : [h('p', { class: 'hint' }, es('Marca una página como favorita para verla aquí.', 'Mark a page as favorite to see it here.'))]));
    } else {
      const rows = pages.flatMap(p => M.recordingsOf(store.lib, p.id).map(r => row(p, `〰 ${title(p)} · ${r.title ?? formatDate(M.toDate(r.startedAt))} · ${Math.floor(r.duration / 60)}:${String(Math.floor(r.duration % 60)).padStart(2, '0')}`)));
      body.replaceChildren(...(rows.length ? rows : [h('p', { class: 'hint' }, es('Sin grabaciones', 'No recordings'))]));
    }
  };
  const panel = sheet(es('Páginas', 'Pages'), [tabs, body, h('div', { class: 'row-buttons' }, h('button', { onclick: e => menu(e, pageActions(pageID, papers, () => panel.close())) }, es('Añadir o copiar…', 'Add or copy…')))], { wide: true });
  draw();
}
