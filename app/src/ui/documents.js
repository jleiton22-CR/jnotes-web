// Word, Excel, PowerPoint, PDF y otros documentos puestos en la propia página.
// Mismo formato que el Mac: la tarjeta es un objeto «image» con url «jnotes-file:<archivo>»
// y text = nombre; el archivo es además un adjunto.
import * as M from '../core/model.js';
import * as R from '../core/richtext.js';
import { documentNotes } from './office.js';
import { vaultOf } from '../core/vault.js';
import { samples, decodeDrawing } from '../core/ink.js';
import { store, device, changed } from './store.js';
import { t, es, toast } from './ui.js';
import { openPDF } from './pdfview.js';
import { officeText, hasText } from './office.js';

export const FILE_LINK = 'jnotes-file:';
export const extensionOf = name => String(name).split('.').pop().toLowerCase();
/** Los que preguntan cómo agregarlos y se pueden editar en su programa. */
export const isDocument = name => ['pdf', 'docx', 'xlsx', 'pptx', 'rtf'].includes(extensionOf(name));
export const FILE_LIMIT = 50e6;
export const SHEET_LIMIT = 30;
export const refusesDocuments = pageID => !!vaultOf(store.lib, store.lib.pages[pageID]);

const bytesOf = async canvas => new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());

async function renderPage(doc, index, width) {
  const page = await doc.getPage(index + 1);
  const base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: width / base.width });
  const canvas = new OffscreenCanvas(Math.round(viewport.width), Math.round(viewport.height)), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

/** La vista previa con el nombre debajo (440×560, como en el Mac). */
export async function card(data, name) {
  const canvas = new OffscreenCanvas(440, 560), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 440, 560);
  const area = { x: 16, y: 16, w: 408, h: 456 }, ext = extensionOf(name);
  try {
    if (ext === 'pdf') {
      const shot = await renderPage(await openPDF(data.slice()), 0, 816);
      const k = Math.min(area.w / shot.width, area.h / shot.height);
      ctx.drawImage(shot, area.x + (area.w - shot.width * k) / 2, area.y + (area.h - shot.height * k) / 2, shot.width * k, shot.height * k);
    } else {
      const text = hasText(ext) || ext === 'rtf' ? await officeText(ext, data) : ['txt', 'md', 'csv'].includes(ext) ? new TextDecoder().decode(data.subarray(0, 4000)) : '';
      ctx.fillStyle = '#333'; ctx.font = '15px "Segoe UI", sans-serif';
      if (text) text.split('\n').slice(0, 22).forEach((line, i) => ctx.fillText(line.slice(0, 60), area.x, area.y + 18 + i * 20, area.w));
      else { ctx.font = 'bold 64px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(ext.toUpperCase().slice(0, 6), 220, 260); }
    }
  } catch { /* sin vista previa: queda el nombre */ }
  ctx.fillStyle = '#000'; ctx.font = '600 26px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
  let label = name;
  while (ctx.measureText(label).width > 408 && label.length > 8) label = label.slice(0, Math.ceil(label.length / 2) - 2) + '…' + label.slice(Math.ceil(label.length / 2) + 1).replace('…', '');
  ctx.fillText(label, 220, 524);
  ctx.strokeStyle = '#bbb'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, 438, 558);
  return bytesOf(canvas);
}

/** Dónde terminan la escritura y los objetos de una nota. */
async function bottom(pageID) {
  let low = Math.max(0, ...M.elementsOf(store.lib, pageID).filter(e => e.pdfIndex === undefined && e.kind !== 'layer').map(e => e.y + e.height));
  const drawings = [['drawing', store.lib.pages[pageID].inkID], ...M.layersOf(store.lib, pageID).filter(l => !l.isHidden).map(l => ['img', l.fileID])];
  for (const [kind, id] of drawings) {
    const data = id && await jn.readBlob(kind, id);
    if (!data) continue;
    for (const stroke of decodeDrawing(data).strokes) for (const p of samples(stroke)) low = Math.max(low, p.y);
  }
  return low;
}

/** El documento en PDF, o null si no tiene texto. De Word, Excel y PowerPoint salen hojas con su texto; el diseño original no se conserva. */
export async function documentPDF(file) {
  if (extensionOf(file.name) === 'pdf') return file.data.slice();
  const notes = await documentNotes(extensionOf(file.name), file.data, file.name.replace(/\.[^.]+$/, ''));
  if (!notes.length) return null;
  const escape = text => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return jn.textToPDF(notes.map(n => ({ title: n.title, body: R.plain(n.body) })));
}

export async function insertDocument(pageID, file, { asPages, pdfIndex, place }) {
  if (refusesDocuments(pageID)) return toast(es('Las páginas cifradas no admiten archivos.', 'Encrypted pages take no files.'));
  if (file.data.length > FILE_LIMIT) return toast(t('%@ is larger than 50 MB and was not attached.', file.name));
  const add = element => { store.lib.elements[element.id] = element; };
  try {
    if (asPages) {
      const source = await documentPDF(file);
      if (!source) return toast(t('No text was found in those files.'));
      const doc = await openPDF(source);
      let top = await bottom(pageID) + 24;
      for (let index = 0; index < Math.min(doc.numPages, SHEET_LIMIT); index++) {
        const shot = await renderPage(doc, index, 1200);
        const element = M.newElement(device(), pageID, 'image', 24, top, 600, 600 * shot.height / shot.width);
        element.fileID = await jn.putBlob('img', await bytesOf(shot));
        element.text = file.name;
        add(element);
        top += element.height + 16;
      }
      if (doc.numPages > SHEET_LIMIT) toast(t('Only the first %lld sheets were placed on the page.', SHEET_LIMIT));
    } else {
      const attachment = M.newElement(device(), pageID, 'link', 0, 0, 220, 30);
      attachment.text = file.name;
      attachment.fileID = await jn.putBlob('img', file.data);
      const element = M.newElement(device(), pageID, 'image', place.x, place.y, 220, 280);
      element.fileID = await jn.putBlob('img', await card(file.data, file.name));
      element.text = file.name;
      element.url = FILE_LINK + attachment.fileID;
      if (pdfIndex !== undefined) element.pdfIndex = pdfIndex;
      add(attachment);
      add(element);
    }
    changed();
    return true;
  } catch {
    toast(t('Could not read: %@', file.name));
  }
}
