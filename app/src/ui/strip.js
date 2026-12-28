// Todas las páginas de la sección una debajo de otra, para leer y escribir (PageStrip.swift).
import * as M from '../core/model.js';
import * as R from '../core/richtext.js';
import { samples } from '../core/ink.js';
import { sheetPoints } from '../core/connect.js';
import { vaultOf } from '../core/vault.js';
import { store, update, emit, subscribe, drawingFor, storeDrawing } from './store.js';
import { h, t, es } from './ui.js';
import { inkSurface, toolPalette, paperPattern } from './canvas.js';
import { doneTypingButton } from './pens.js';

/** Solo se escribe en una nota normal cuya tinta ya está aquí: en lo demás se taparía una capa o un dibujo sin descargar. */
const writable = (page, drawing) => !!drawing && !page.pdf && !page.isBoard && !page.sealed && !vaultOf(store.lib, page) && !M.layersOf(store.lib, page.id).length;

/** El tamaño al que se muestra: su hoja, o lo que ocupa lo que tiene. */
function stripSize(page, drawing) {
  let right = 0, low = 0;
  for (const e of M.elementsOf(store.lib, page.id)) { right = Math.max(right, e.x + e.width); low = Math.max(low, e.y + e.height); }
  for (const s of drawing?.strokes ?? []) for (const p of (s.samples ??= samples(s))) { right = Math.max(right, p.x); low = Math.max(low, p.y); }
  const sheet = sheetPoints(page.sheet);
  if (sheet) return { width: sheet.width, height: Math.max(sheet.height, Math.min(low + 24, 12000)) };
  return { width: Math.max(700, Math.min(right + 24, 4000)), height: Math.max(500, Math.min(low + 200, 12000)) };
}

export function pageStrip(current) {
  const pages = M.outline(store.lib, store.lib.pages[current].sectionID).map(x => x.page);
  const mounted = new Map(); // id → { surface, shown }
  let writing = false, active = null;
  const list = h('div', { class: 'strip-list' });
  const bar = toolPalette(() => mounted.forEach(m => m.surface?.refresh()), () => (active ? [active] : []));
  bar.hidden = true;
  const done = doneTypingButton(() => mounted.forEach(m => m.surface?.refresh()));
  // Solo mientras se escribe en la tira.
  const finish = h('span', { hidden: true }, done);

  const close = () => { observer.disconnect(); dispose(); removeEventListener('keydown', key, true); root.remove(); emit(); };
  const open = id => { close(); dispatchEvent(new CustomEvent('open-page', { detail: id })); };
  const key = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open], .menu')) { e.stopPropagation(); close(); } };
  const toggle = h('button', { onclick: () => { writing = !writing; toggle.classList.toggle('on', writing); bar.hidden = !writing; finish.hidden = !writing; pages.forEach(p => mounted.has(p.id) && mount(p.id)); } }, '✎ ' + t('Write'));

  const cards = new Map(pages.map(p => [p.id, h('article', { 'data-page': p.id })]));
  async function mount(id) {
    const page = store.lib.pages[id], card = cards.get(id);
    const title = h('button', { class: 'strip-title', onclick: () => open(id) }, h('b', null, page.title || t('Untitled')), h('span', null, '↗'));
    mounted.set(id, mounted.get(id) ?? {});
    // Una página cifrada sin abrir solo enseña su nombre.
    if (page.sealed) return card.replaceChildren(title, h('p', null, '🔒'));
    // Un PDF o una pizarra no caben aquí: se abren.
    if (page.pdf || page.isBoard) { card.style.minHeight = ''; return card.replaceChildren(title, h('small', null, page.pdf ? es('PDF: ábrelo para verlo.', 'PDF: open it to read.') : es('Pizarra: ábrela para verla.', 'Whiteboard: open it to see it.'))); }
    const drawing = await drawingFor(page.inkID).catch(() => null);
    if (!card.isConnected) return;
    const size = stripSize(page, drawing), can = writing && writable(page, drawing);
    let shown = page.inkID;
    const surface = inkSurface(id, {
      drawing: drawing ?? { strokes: [] }, tint: page.tint, ...size, sheet: true, fixed: false,
      get scale() { return Math.min(1, (list.clientWidth - 72) / size.width); },
      elements: () => M.elementsOf(store.lib, id),
      save: async (base, changes) => {
        const result = await storeDrawing(base, changes);
        mounted.get(id).shown = shown = result.id;
        update('pages', id, x => { if (result.id) x.inkID = result.id; else delete x.inkID; }, 'ink');
        return result.drawing;
      },
    }, { draw: can, arrange: false });
    const paper = paperPattern(page.paper, page.lineScale);
    if (paper) Object.assign(surface.root.style, { backgroundImage: paper.image, backgroundSize: paper.size });
    if (page.tint) surface.root.dataset.tint = page.tint;
    surface.root.classList.toggle('readonly', !can);
    surface.root.addEventListener('pointerdown', () => { active = surface; }, true);
    mounted.set(id, { surface, shown });
    card.style.minHeight = '';
    card.replaceChildren(title,
      page.body ? h('p', { class: 'strip-body' }, R.plain(page.body)) : '',
      !drawing ? h('small', null, t('Handwriting is still downloading')) : writing && !can ? h('small', null, es('Aquí no se puede escribir: ábrela.', 'Open the page to write on it.')) : '',
      surface.root);
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting && !mounted.has(entry.target.dataset.page)) mount(entry.target.dataset.page);
  }, { rootMargin: '600px' });
  // Lo que llegue de otro dispositivo se ve antes de seguir escribiendo encima.
  const dispose = subscribe(why => {
    if (why === 'typing' || why === 'ink' || why === 'status') return;
    for (const [id, m] of mounted) {
      const page = store.lib.pages[id];
      if (!page || page.stamp.isDeleted) { cards.get(id).remove(); mounted.delete(id); } else if (m.surface && page.inkID !== m.shown) mount(id); else m.surface?.refresh();
    }
  });

  const root = h('div', { class: 'page-strip' },
    h('header', null, toggle, finish, h('h2', null, t('All Pages')), h('button', { onclick: close }, t('Done'))), bar, list);
  list.append(...cards.values());
  for (const card of cards.values()) card.style.minHeight = '500px';
  // El editor de debajo no debe recibir teclas mientras tanto.
  document.activeElement?.blur();
  document.body.append(root);
  addEventListener('keydown', key, true);
  for (const card of cards.values()) observer.observe(card);
  requestAnimationFrame(() => cards.get(current)?.scrollIntoView({ block: 'start' }));
}
