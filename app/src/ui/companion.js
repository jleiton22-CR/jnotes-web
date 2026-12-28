// «Abrir en ventana nueva»: una copia de solo lectura que se pone al día sola. Solo la ventana
// principal guarda y sincroniza: dos editando a la vez se pisarían los cambios.
import * as M from '../core/model.js';
import { vaultOf } from '../core/vault.js';
import { store, drawingFor } from './store.js';
import { t, toast } from './ui.js';
import { drawStroke } from './canvas.js';
import { samples } from '../core/ink.js';
import { pageHTML, documentHTML, exportPDF, elementPNG } from './tools.js';

const open_ = new Map();
// La página y todo lo que cuelga de ella (objetos, capas, escritura sobre PDF).
const key = page => JSON.stringify([page, Object.values(store.lib).map(table => Object.values(table ?? {}).filter(r => r?.pageID === page.id))]);

/** Escritura y objetos de una página de notas, recortados a lo que ocupan. */
async function canvasImage(page) {
  const drawing = (await drawingFor(page.inkID)) ?? { strokes: [] };
  const elements = M.elementsOf(store.lib, page.id);
  const points = drawing.strokes.flatMap(s => (s.samples ??= samples(s)));
  if (!points.length && !elements.length) return '';
  let width = 700, height = 100;
  for (const p of points) { width = Math.max(width, p.x + 20); height = Math.max(height, p.y + 20); }
  for (const e of elements) { width = Math.max(width, e.x + e.width + 20); height = Math.max(height, e.y + e.height + 20); }
  const scale = Math.min(1.5, 8000 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = width * scale; canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  for (const e of elements) {
    const png = await elementPNG(e);
    if (png) ctx.drawImage(await createImageBitmap(new Blob([png])), e.x, e.y, e.width, e.height);
  }
  drawing.strokes.forEach(s => drawStroke(ctx, s));
  return `<img src="${canvas.toDataURL()}" style="width:${width}px">`;
}

async function send(id, create) {
  const page = store.lib.pages[id];
  if (!page || page.stamp.isDeleted || vaultOf(store.lib, page)) return false;
  const title = page.title || t('Untitled');
  if (page.pdf) {
    let data = null;
    await exportPDF(id, (_, bytes) => { data = bytes; });
    return data ? jn.companion(id, title, data, 'pdf', create) : true;
  }
  return jn.companion(id, title, new TextEncoder().encode(documentHTML(pageHTML(page) + await canvasImage(page))), 'html', create);
}

let timer = null;
export async function openCompanion(id) {
  const page = store.lib.pages[id];
  const notebook = store.lib.notebooks[store.lib.sections[page.sectionID]?.notebookID];
  if (vaultOf(store.lib, page) || notebook?.isLocked) return toast(t('Encrypted notebooks hold only text and handwriting.'));
  open_.set(id, key(page));
  await send(id, true);
  timer ??= setInterval(async () => {
    for (const [each, seen] of open_) {
      const current = store.lib.pages[each], now = current && key(current);
      // Sin cambios solo se pregunta si la ventana sigue abierta.
      if (now === seen) { if (!(await jn.companion(each, null, null, null, false))) open_.delete(each); continue; }
      open_.set(each, now);
      if (!(await send(each, false))) { open_.delete(each); await jn.closeCompanion(each); }
    }
    if (!open_.size) { clearInterval(timer); timer = null; }
  }, 1500);
}
