// Capas, imágenes, temporizador, planificador, plantillas de papel, marcadores e impresión.
import { PDFDocument, StandardFonts, rgb, PDFName, PDFString, PDFHexString } from '../../vendor/pdf-lib/dist/pdf-lib.esm.js';
import * as M from '../core/model.js';
import { store, device, changed, update, saveSettings } from './store.js';
import { h, t, es, sheet, ask, toast, formatDate, blobURL } from './ui.js';
import { requirePro } from './pro.js';

// Capas de tinta: elementos «layer» cuyo fileID es su dibujo.
export const activeLayer = new Map(); // página → capa en la que se escribe
export function layersMenu(pageID, redraw) {
  const layers = M.layersOf(store.lib, pageID), active = activeLayer.get(pageID);
  const use = id => { if (id) activeLayer.set(pageID, id); else activeLayer.delete(pageID); redraw(); };
  return [
    { label: es('Capa 1 (la página)', 'Layer 1'), checked: !active, action: () => use(null) },
    ...layers.map((layer, i) => ({ label: es('Capa', 'Layer') + ' ' + (i + 2), checked: active === layer.id, action: () => { if (layer.isHidden) update('elements', layer.id, x => { delete x.isHidden; }); use(layer.id); } })),
    { label: t('New Layer'), action: () => { if (!requirePro()) return; const layer = M.newElement(device(), pageID, 'layer', 0, 0, 0, 0); layer.fontSize = 0; store.lib.elements[layer.id] = layer; changed(); use(layer.id); } },
    layers.length && { label: es('Mostrar capas', 'Show layers'), items: layers.map((layer, i) => ({ label: es('Capa', 'Layer') + ' ' + (i + 2), checked: !layer.isHidden, action: () => {
      update('elements', layer.id, x => { if (x.isHidden) delete x.isHidden; else x.isHidden = true; });
      if (active === layer.id && !layer.isHidden) activeLayer.delete(pageID);
      redraw();
    } })) },
    active && { label: t('Delete Current Layer'), danger: true, action: () => { update('elements', active, x => { x.stamp.isDeleted = true; }); use(null); } },
  ].filter(Boolean);
}

/** Recortar y girar, guardando el original para poder volver a él. */
export async function editImage(id) {
  const element = store.lib.elements[id];
  const data = element.fileID && await jn.readBlob('img', element.fileID);
  if (!data) return toast(t('This file is still downloading.'));
  const bitmap = await createImageBitmap(new Blob([data]));
  const state = { turn: 0, tilt: 0, left: 0, top: 0, right: 0, bottom: 0 };
  const preview = h('canvas', { class: 'image-preview' });
  const render = () => {
    const side = state.turn % 180;
    const turned = new OffscreenCanvas(side ? bitmap.height : bitmap.width, side ? bitmap.width : bitmap.height), ctx = turned.getContext('2d');
    // Al enderezar se amplía lo justo para que no queden esquinas vacías.
    const lean = Math.abs(state.tilt) * Math.PI / 180, ratio = Math.max(turned.width / turned.height, turned.height / turned.width);
    ctx.translate(turned.width / 2, turned.height / 2); ctx.rotate(state.tilt * Math.PI / 180);
    ctx.scale(Math.cos(lean) + ratio * Math.sin(lean), Math.cos(lean) + ratio * Math.sin(lean)); ctx.rotate(state.turn * Math.PI / 180); ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    const x = turned.width * state.left, y = turned.height * state.top;
    preview.width = Math.max(1, Math.round(turned.width * (1 - state.left - state.right)));
    preview.height = Math.max(1, Math.round(turned.height * (1 - state.top - state.bottom)));
    preview.getContext('2d').drawImage(turned, -x, -y);
  };
  render();
  const slider = (key, label) => h('label', { class: 'row' }, label, h('input', { type: 'range', min: 0, max: 0.45, step: 0.01, value: 0, oninput: e => { state[key] = +e.target.value; render(); } }));
  sheet(t('Edit'), [preview, h('button', { onclick: () => { state.turn = (state.turn + 90) % 360; render(); } }, t('Turn 90°')),
    h('label', { class: 'row' }, es('Enderezar', 'Straighten'), h('input', { type: 'range', min: -15, max: 15, step: 0.5, value: 0, oninput: e => { state.tilt = +e.target.value; render(); } })),
    slider('left', es('Recortar izquierda', 'Crop left')), slider('right', es('Recortar derecha', 'Crop right')), slider('top', es('Recortar arriba', 'Crop top')), slider('bottom', es('Recortar abajo', 'Crop bottom'))],
  { buttons: close => [
    element.originalFileID && h('button', { onclick: async () => {
      const original = await createImageBitmap(new Blob([await jn.readBlob('img', element.originalFileID)]));
      update('elements', id, r => { r.fileID = r.originalFileID; delete r.originalFileID; r.height = r.width * original.height / original.width; });
      close();
    } }, t('Undo Changes')),
    h('button', { class: 'primary', onclick: async () => {
      const blob = await new Promise(done => preview.toBlob(done, 'image/png'));
      const fileID = await jn.putBlob('img', new Uint8Array(await blob.arrayBuffer()));
      const points = element.width / (state.turn % 180 ? bitmap.height : bitmap.width);
      update('elements', id, r => {
        const width = preview.width * points, height = preview.height * points;
        r.originalFileID ??= r.fileID; r.fileID = fileID;
        r.x = Math.max(0, r.x + (r.width - width) / 2); r.y = Math.max(0, r.y + (r.height - height) / 2);
        r.width = width; r.height = height;
      });
      close();
    } }, t('Save'))] });
}

/** Cuenta atrás que sigue a la vista mientras se trabaja. */
export async function studyTimer() {
  const r = await ask(t('Study Timer'), [{ type: 'number', value: 25, label: es('Minutos', 'Minutes') }]);
  if (!r) return;
  document.querySelector('.timer')?.remove();
  const end = Date.now() + Math.max(1, +r[0] || 25) * 60000;
  const text = h('b');
  const box = h('div', { class: 'timer' }, '⏱ ', text, h('button', { title: t('Stop'), onclick: () => { clearInterval(tick); box.remove(); } }, '✕'));
  const update_ = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    text.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (!left) { clearInterval(tick); new Notification(t('Study Timer'), { body: es('Se acabó el tiempo.', 'Time is up.') }); }
  };
  const tick = setInterval(update_, 500);
  update_();
  document.body.append(box);
}

/** Solo la página: sin barra lateral ni barras. */
export function pageOnly() {
  document.body.classList.add('page-only');
  const button = h('button', { class: 'leave-page-only', onclick: () => { document.body.classList.remove('page-only'); button.remove(); } }, t('Show Toolbar'));
  document.body.append(button);
}

/** Planificador de un año en PDF: año → mes → semana, enlazados. */
export async function yearPlanner(year, locale) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = s => s.replace(/[^\x20-\xff]/g, '');
  const name = (date, options) => clean(new Intl.DateTimeFormat(locale, options).format(date)) || clean(new Intl.DateTimeFormat('en', options).format(date));
  const page = () => doc.addPage([612, 792]);
  const text = (p, value, x, y, size = 12, f = font) => p.drawText(value, { x, y, size, font: f, color: rgb(0.1, 0.1, 0.12) });
  const rule = (p, x1, y, x2) => p.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.5, color: rgb(0.75, 0.75, 0.78) });
  const links = [];
  const cover = page(), months = Array.from({ length: 12 }, page);
  const monday = d => { const m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };
  const weeks = new Map();
  for (let d = monday(new Date(year, 0, 1)); d.getFullYear() <= year; d.setDate(d.getDate() + 7)) weeks.set(d.toDateString(), { start: new Date(d), page: page() });

  text(cover, String(year), 40, 730, 36, bold);
  months.forEach((p, m) => {
    const x = 40 + (m % 3) * 180, y = 650 - Math.floor(m / 3) * 150, title = name(new Date(year, m, 1), { month: 'long' });
    text(cover, title, x, y, 18, bold);
    links.push([cover, [x, y - 4, x + 140, y + 18], p]);
    text(p, `${title} ${year}`, 40, 735, 26, bold);
    links.push([p, [40, 730, 300, 760], cover]);
    const first = new Date(year, m, 1), offset = (first.getDay() + 6) % 7;
    for (let day = 1; day <= new Date(year, m + 1, 0).getDate(); day++) {
      const cell = offset + day - 1, cx = 40 + (cell % 7) * 76, cy = 690 - Math.floor(cell / 7) * 105;
      text(p, String(day), cx + 4, cy, 12, bold);
      rule(p, cx, cy + 14, cx + 72);
      const week = weeks.get(monday(new Date(year, m, day)).toDateString());
      links.push([p, [cx, cy - 85, cx + 72, cy + 14], week.page]);
    }
  });
  for (const { start, page: p } of weeks.values()) {
    text(p, `${name(start, { day: 'numeric', month: 'long' })}`, 40, 735, 22, bold);
    links.push([p, [40, 730, 300, 760], months[start.getFullYear() < year ? 0 : start.getMonth()]]);
    for (let i = 0; i < 7; i++) {
      const d = new Date(start); d.setDate(d.getDate() + i);
      const y = 705 - i * 99;
      rule(p, 40, y + 14, 572);
      text(p, name(d, { weekday: 'long', day: 'numeric' }), 40, y, 12, bold);
    }
  }
  for (const [from, rect, to] of links) from.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], Dest: [to.ref, 'Fit'] })));
  return { data: await doc.save(), pageCount: doc.getPageCount() };
}

/** Marcadores de un PDF: el índice del propio archivo, así que viajan con él. */
export async function addBookmark(data, pageIndex, title) {
  const doc = await PDFDocument.load(data, { ignoreEncryption: true });
  const context = doc.context, root = doc.catalog.lookup(PDFName.of('Outlines'));
  const item = context.obj({ Title: PDFHexString.fromText(title), Dest: [doc.getPage(pageIndex).ref, PDFName.of('Fit')] });
  const ref = context.register(item);
  if (root?.get(PDFName.of('Last'))) {
    const last = root.get(PDFName.of('Last'));
    context.lookup(last).set(PDFName.of('Next'), ref);
    item.set(PDFName.of('Prev'), last);
    item.set(PDFName.of('Parent'), doc.catalog.get(PDFName.of('Outlines')));
    root.set(PDFName.of('Last'), ref);
    root.set(PDFName.of('Count'), context.obj((root.lookup(PDFName.of('Count'))?.asNumber() ?? 0) + 1));
  } else {
    const outlines = context.register(context.obj({ Type: 'Outlines', First: ref, Last: ref, Count: 1 }));
    item.set(PDFName.of('Parent'), outlines);
    doc.catalog.set(PDFName.of('Outlines'), outlines);
  }
  return doc.save();
}

// Fondos propios para páginas nuevas (imagen o PDF).
export async function addPaperTemplate() {
  const [file] = await jn.openFiles({ title: es('Plantilla de papel', 'Paper template'), extensions: ['png', 'jpg', 'jpeg', 'pdf'] });
  if (!file) return;
  const pdf = /\.pdf$/i.test(file.name);
  const fileID = await jn.putBlob(pdf ? 'pdf' : 'img', file.data);
  await saveSettings({ papers: [...(store.settings.papers ?? []), { name: file.name.replace(/\.[^.]+$/, ''), fileID, pdf }] });
  toast(es('Plantilla guardada.', 'Template saved.'));
}
export async function pageFromPaper(template, sectionID) {
  const data = await jn.readBlob(template.pdf ? 'pdf' : 'img', template.fileID);
  if (!data) return null;
  const page = M.newPage(device(), sectionID, `${template.name} · ${formatDate(new Date(), { day: 'numeric', month: 'long' })}`);
  if (template.pdf) page.pdf = { fileID: template.fileID, pageCount: (await PDFDocument.load(data, { ignoreEncryption: true })).getPageCount() };
  else {
    const image = await createImageBitmap(new Blob([data]));
    const width = Math.min(800, image.width);
    const background = M.newElement(device(), page.id, 'image', 0, 0, width, width * image.height / Math.max(image.width, 1));
    background.fileID = template.fileID;
    background.isLocked = true;
    store.lib.elements[background.id] = background;
  }
  store.lib.pages[page.id] = page;
  changed();
  return page;
}
