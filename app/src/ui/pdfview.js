// Páginas de PDF con escritura y objetos encima, en puntos de la página como en iPad y Mac.
import * as pdfjs from '../../vendor/pdfjs-dist/build/pdf.mjs';
import * as M from '../core/model.js';
import { store, device, changed, update, subscribe, pdfDrawing, storeDrawing, flush } from './store.js';
import { h, t, es, menu, toast, confirmBox, sheet, ask } from './ui.js';
import { doneTypingButton } from './pens.js';
import { inkSurface, toolPalette, addMenu } from './canvas.js';
import { starButton, labelMenu } from './editor.js';
import * as tool from './tools.js';
import { saveToCloud } from './cloud.js';
import { addBookmark, pageOnly, studyTimer } from './extras.js';
import { addExcerpt } from '../core/excerpts.js';
import { diagram } from './diagram.js';
import { reader } from './reader.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;
export const openPDF = async data => pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;

export async function pdfText(data) {
  const doc = await openPDF(data);
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 300); i++) pages.push((await (await doc.getPage(i)).getTextContent()).items.map(x => x.str).join(' '));
  return pages.join('\n\n');
}

export function pdfEditor(pageID, back) {
  const root = h('section', { class: 'editor' });
  const current = () => store.lib.pages[pageID];
  const mode = { draw: true, arrange: false };
  let zoom = 1.25, surfaces = [], shown = '', document_ = null, visible = 0, observer = null, small = null;
  let thumbnails = false, selecting = false;
  const recorder = tool.audioBar(pageID);
  const markState = () => Object.values(store.lib.marks).filter(m => m.pageID === pageID && !m.stamp.isDeleted).map(m => m.inkID).sort().join() + current()?.pdf?.fileID;

  async function build() {
    const page = current();
    if (!page || page.stamp.isDeleted) { root.replaceChildren(h('button', { onclick: back }, '‹ ' + t('Back'))); return; }
    const data = await jn.readBlob('pdf', page.pdf.fileID);
    const toolbar = h('header', { class: 'toolbar' },
      h('button', { onclick: back }, '‹ ' + t('Back')),
      h('input', { class: 'title inline', placeholder: t('Title'), value: page.title, oninput: e => update('pages', pageID, p => { p.title = e.target.value; }, 'typing') }),
      !selecting && doneTypingButton(() => { mode.arrange = false; surfaces.forEach(s => s?.refresh()); }),
      h('span', { class: 'grow' }), recorder.button,
      h('button', { onclick: e => menu(e, addMenu(pageID, () => ({ x: 80, y: 80, pdfIndex: visible }), () => { mode.arrange = true; build(); })) }, '⊕'),
      h('button', { class: mode.arrange ? 'on' : '', onclick: () => { mode.arrange = !mode.arrange; build(); }, title: t('Arrange Objects') }, '✥'),
      starButton(page, build),
      h('button', { title: t('Split View'), onclick: () => dispatchEvent(new CustomEvent('split')) }, '◫'),
      h('button', { title: t('Zoom Window'), onclick: () => { zoom = Math.max(0.5, zoom - 0.25); build(); } }, '−'),
      h('button', { onclick: () => { zoom = Math.min(3, zoom + 0.25); build(); } }, '+'),
      h('button', { onclick: () => tool.organizePDF(pageID, build), title: t('Organize Pages') }, '▦'),
      h('button', { class: localStorage.getItem('twoUp') === '1' ? 'on' : '', title: t('Two Pages'), onclick: async () => {
        const two = localStorage.getItem('twoUp') !== '1';
        localStorage.setItem('twoUp', two ? '1' : '');
        localStorage.setItem('pdfAcross', '');
        // Se ajusta para que las dos quepan a lo ancho.
        const room = root.querySelector('.pdf-scroll')?.clientWidth, width = (await document_.getPage(1)).getViewport({ scale: 1 }).width;
        zoom = two && room ? Math.max(0.3, Math.min(zoom, (room - 48) / (2 * width))) : 1;
        build();
      } }, '▯▯'),
      h('button', { class: localStorage.getItem('pdfAcross') === '1' ? 'on' : '', title: es('Pasar de lado', 'Scroll Sideways'), onclick: () => {
        localStorage.setItem('pdfAcross', localStorage.getItem('pdfAcross') === '1' ? '' : '1');
        localStorage.setItem('twoUp', '');
        build();
      } }, '⇆'),
      h('button', { class: thumbnails ? 'on' : '', title: es('Miniaturas', 'Thumbnails'), onclick: () => { thumbnails = !thumbnails; build(); } }, '▥'),
      h('button', { class: selecting ? 'on' : '', title: es('Seleccionar texto', 'Select text'), onclick: () => { selecting = !selecting; build(); } }, 'T↔'),
      h('button', { onclick: () => tool.assistant(pageID), title: t('Assistant') }, '✨'),
      h('button', { onclick: async () => tool.takeNotes(pageID, await pdfText(await jn.readBlob('pdf', page.pdf.fileID))), title: t('Take Notes') }, '📝'),
      h('button', { onclick: e => menu(e, [{ label: 'PDF', action: () => tool.exportRange(pageID) }, { label: 'PDF · ' + t('Editable Annotations'), action: () => tool.exportEditablePDF(pageID) }, { label: t('Save to Cloud or Files…'), action: () => saveToCloud(pageID) }]) }, '⇪ ' + t('Export')),
      h('button', { onclick: e => menu(e, [
        { label: t('Study Cards'), action: () => tool.studyCards(pageID) },
        { label: t('Immersive Reader'), action: async () => reader(await pdfText(data.slice()), M.localeOf(store.lib, page)) },
        labelMenu(page),
        { label: es('Marcadores…', 'Bookmarks…'), action: bookmarks },
        { label: t('Print'), action: () => tool.printPDFPage(pageID) },
        { label: t('Page Only'), action: pageOnly },
        { label: t('Study Timer'), action: studyTimer },
        '-',
        { label: t('Erase All Handwriting'), danger: true, action: async () => { if (await confirmBox(t('Erase All Handwriting'), '', t('Delete'))) { for (const m of Object.values(store.lib.marks)) if (m.pageID === pageID && !m.stamp.isDeleted) update('marks', m.id, x => { x.stamp.isDeleted = true; }); build(); } } },
        { label: t('Delete Page'), danger: true, action: () => { M.deletePage(store.lib, pageID, device()); changed(); back(); } },
      ]) }, '⋯'));
    if (!data) { root.replaceChildren(toolbar, h('div', { class: 'empty-state' }, h('p', null, t('This file is still downloading.')))); return; }
    const twoUp = localStorage.getItem('twoUp') === '1';
    const scroller = h('div', { class: 'pdf-scroll' + (selecting ? ' selecting' : '') + (twoUp ? ' two' : localStorage.getItem('pdfAcross') === '1' ? ' across' : '') });
    const position = root.querySelector('.pdf-scroll')?.scrollTop ?? 0, across = root.querySelector('.pdf-scroll')?.scrollLeft ?? 0;
    observer?.disconnect();
    const strip = h('div', { class: 'thumbnails' });
    const bar = selecting ? h('div', { class: 'palette' },
      h('button', { onmousedown: e => e.preventDefault(), onclick: gather }, t('Add to Mind Map')),
      h('button', { onclick: showMap }, t('Show Mind Map'))) : toolPalette(() => { mode.arrange = false; surfaces.forEach(s => s?.refresh()); }, () => [surfaces[visible]].filter(Boolean),
      h('button', { title: t('Insert'), onclick: e => menu(e, addMenu(pageID, () => ({ x: 80, y: 80, pdfIndex: visible }), () => { mode.arrange = true; build(); })) }, '⊕', h('small', null, t('Insert'))));
    root.replaceChildren(toolbar, bar, scroller, thumbnails ? strip : '', recorder.el);
    document_ = await openPDF(data);
    small?.disconnect();
    if (thumbnails) drawThumbnails(strip);
    shown = markState();
    surfaces = [];
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        visible = +entry.target.dataset.index;
        if (!entry.target.dataset.loaded) { entry.target.dataset.loaded = '1'; render(entry.target); }
      }
    }, { root: scroller, rootMargin: '300px' });
    const first = (await document_.getPage(1)).getViewport({ scale: 1 });
    for (let i = 0; i < document_.numPages; i++) {
      const holder = h('div', { class: 'pdf-page', 'data-index': i, style: `width:${first.width * zoom}px;height:${first.height * zoom}px` });
      scroller.append(holder);
      observer.observe(holder);
    }
    scroller.scrollTop = position;
    scroller.scrollLeft = across;
  }

  const jump = index => root.querySelectorAll('.pdf-page')[index]?.scrollIntoView({ block: 'start', inline: 'start' });
  async function indexOfDest(dest) {
    const target = typeof dest === 'string' ? await document_.getDestination(dest) : dest;
    return target ? document_.getPageIndex(target[0]) : null;
  }
  async function bookmarks() {
    const entries = [];
    const walk = async (items, depth) => { for (const item of items ?? []) { const index = await indexOfDest(item.dest).catch(() => null); if (index !== null) entries.push({ title: item.title, index, depth }); await walk(item.items, depth + 1); } };
    await walk(await document_.getOutline(), 0);
    const s = sheet(es('Marcadores', 'Bookmarks'), [
      ...entries.map(x => h('button', { class: 'row-button', style: `padding-left:${10 + x.depth * 16}px`, onclick: () => { s.close(); jump(x.index); } }, `${x.title} · ${x.index + 1}`)),
      h('button', { onclick: async () => {
        s.close();
        const index = visible, r = await ask(t('Add Bookmark'), [{ value: `${es('Página', 'Page')} ${index + 1}` }]);
        if (!r?.[0]) return;
        const fileID = await jn.putBlob('pdf', await addBookmark(await jn.readBlob('pdf', current().pdf.fileID), index, r[0]));
        update('pages', pageID, p => { p.pdf = { ...p.pdf, fileID }; });
      } }, t('Add Bookmark'))]);
  }

  // Miniaturas: se dibujan al asomar.
  function drawThumbnails(strip) {
    const doc = document_;
    small = new IntersectionObserver(entries => entries.forEach(async entry => {
      if (!entry.isIntersecting || entry.target.firstElementChild.width > 0 && entry.target.dataset.loaded) return;
      entry.target.dataset.loaded = '1';
      const page = await doc.getPage(+entry.target.dataset.index + 1), one = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(88 / one.width, 120 / one.height) });
      const canvas = entry.target.firstElementChild;
      canvas.width = viewport.width; canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    }), { root: strip, rootMargin: '200px' });
    for (let i = 0; i < doc.numPages; i++) {
      const button = h('button', { 'data-index': i, onclick: () => jump(i) }, h('canvas', { width: 44, height: 60 }), h('small', null, i + 1));
      strip.append(button);
      small.observe(button);
    }
  }
  // Mapa mental: lo seleccionado se reúne en una nota de la misma sección, agrupado por página.
  const mapTitle = () => t('Mind map: %@', current().title || t('Untitled'));
  const findMap = () => Object.values(store.lib.pages).find(p => !p.stamp.isDeleted && p.sectionID === current().sectionID && p.title === mapTitle());
  function gather() {
    const selection = getSelection(), text = selection.toString().trim();
    const holder = selection.anchorNode?.parentElement?.closest('.pdf-page');
    if (!text || !holder || !root.contains(holder)) return toast(t('Select some text in the PDF first.'));
    let map = findMap();
    if (!map) {
      map = M.newPage(device(), current().sectionID, mapTitle());
      store.lib.pages[map.id] = map;
      changed();
    }
    update('pages', map.id, p => { p.body = addExcerpt(text, t('Page %lld', +holder.dataset.index + 1), p.body); });
    selection.removeAllRanges();
    toast(t('Add to Mind Map') + ' ✓');
  }
  function showMap() {
    const map = findMap();
    if (map) diagram(map); else toast(t('Select some text in the PDF and add it to the mind map first.'));
  }

  async function render(holder) {
    const index = +holder.dataset.index;
    const pdfPage = await document_.getPage(index + 1);
    const viewport = pdfPage.getViewport({ scale: 1 });
    holder.style.width = viewport.width * zoom + 'px'; holder.style.height = viewport.height * zoom + 'px';
    const scaled = pdfPage.getViewport({ scale: zoom * devicePixelRatio });
    const canvas = h('canvas', { class: 'pdf-image', width: Math.round(scaled.width), height: Math.round(scaled.height), style: 'width:100%;height:100%' });
    holder.append(canvas);
    await pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: scaled }).promise;
    if (selecting) {
      const layer = h('div', { class: 'textLayer' });
      layer.style.setProperty('--scale-factor', zoom);
      holder.append(layer);
      await new pdfjs.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: layer, viewport: pdfPage.getViewport({ scale: zoom }) }).render();
    }
    const drawing = await pdfDrawing(pageID, index);
    if (!drawing) return; // tinta aún sin descargar: no se escribe encima
    const surface = inkSurface(pageID, {
      drawing, width: viewport.width, height: viewport.height, fixed: true, scale: zoom, pdfIndex: index,
      elements: () => M.elementsOf(store.lib, pageID, index),
      save: async (base, changes) => {
        const result = await storeDrawing(base, changes);
        M.setMark(store.lib, pageID, index, result.id, device());
        changed('ink');
        shown = markState();
        return result.drawing;
      },
    }, mode);
    surfaces[index] = surface;
    holder.append(surface.root);
    // Enlaces del PDF: un botón pequeño en su esquina, para no estorbar al escribir.
    for (const link of await pdfPage.getAnnotations()) {
      if (link.subtype !== 'Link' || (!link.dest && !link.url)) continue;
      const [x1, , x2, y2] = viewport.convertToViewportRectangle(link.rect);
      holder.append(h('button', { class: 'pdf-link', style: `left:${Math.max(x1, x2) * zoom - 16}px;top:${Math.min(y2, viewport.convertToViewportRectangle(link.rect)[1]) * zoom}px`, title: link.url ?? '',
        onclick: async () => { if (link.url) jn.openExternal(link.url); else jump(await indexOfDest(link.dest)); } }, '↗'));
    }
  }

  const dispose = subscribe(why => {
    if (['typing', 'ink', 'status'].includes(why)) return;
    if (!current() || current().stamp.isDeleted || markState() !== shown) build(); else surfaces.forEach(s => s?.refresh());
  });
  build();
  return { el: root, dispose: () => { dispose(); small?.disconnect(); observer?.disconnect(); recorder.stop(); flush(); } };
}
