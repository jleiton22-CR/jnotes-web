// «Guardar en la nube o en Archivos»: PDF y Markdown en la carpeta que se elija, que puede
// estar en OneDrive, Dropbox, Google Drive o iCloud Drive.
import { es as es9 } from './helptext.js';
import * as M from '../core/model.js';
import { vaultOf } from '../core/vault.js';
import { decodeDrawing } from '../core/ink.js';
import { store, flush, usingGoogle } from './store.js';
import { h, t, es, toast } from './ui.js';
import { drawStroke } from './canvas.js';
import { pageHTML, documentHTML, exportPDF } from './tools.js';

export function canSaveCopies(page) {
  const notebook = store.lib.notebooks[store.lib.sections[page.sectionID]?.notebookID];
  return !!notebook && notebook.isLocked !== true && !vaultOf(store.lib, page);
}

/** La escritura y los objetos de una nota, como imagen; null si no hay ninguno. */
async function picture(page) {
  const drawings = [];
  for (const [kind, id] of [['drawing', page.inkID], ...M.layersOf(store.lib, page.id).filter(l => !l.isHidden).map(l => ['img', l.fileID])]) {
    if (!id) continue;
    const data = await jn.readBlob(kind, id);
    if (!data) throw new Error('falta');
    drawings.push(decodeDrawing(data));
  }
  const objects = M.elementsOf(store.lib, page.id).filter(e => e.pdfIndex === undefined && ['image', 'text', 'sticky'].includes(e.kind));
  const strokes = drawings.flatMap(d => d.strokes);
  if (!strokes.length && !objects.length) return null;
  let w = 700, ht = 100;
  for (const e of objects) { w = Math.max(w, e.x + e.width); ht = Math.max(ht, e.y + e.height); }
  for (const s of strokes) for (const p of s.samples ?? []) { w = Math.max(w, p.x); ht = Math.max(ht, p.y); }
  w = Math.ceil(w + 24); ht = Math.ceil(Math.min(ht + 24, 14000));
  const canvas = new OffscreenCanvas(w, ht), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, ht);
  for (const e of objects) {
    if (e.kind === 'image') {
      const data = e.fileID && await jn.readBlob('img', e.fileID);
      if (data) ctx.drawImage(await createImageBitmap(new Blob([data])), e.x, e.y, e.width, e.height);
      continue;
    }
    if (e.kind === 'sticky') { ctx.fillStyle = '#' + (e.color ?? 'FFE27A'); ctx.fillRect(e.x, e.y, e.width, e.height); }
    ctx.fillStyle = '#000'; ctx.font = `${e.fontSize}px sans-serif`;
    e.text.split('\n').forEach((line, i) => ctx.fillText(line, e.x + 6, e.y + (i + 1) * e.fontSize * 1.25, e.width));
  }
  for (const s of strokes) drawStroke(ctx, s);
  const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(text)}`;
}

export async function saveToCloud(pageID) {
  const page = store.lib.pages[pageID];
  if (!canSaveCopies(page)) return toast(es('Las libretas bloqueadas o cifradas no se exportan.', 'Locked or encrypted notebooks are not exported.'));
  await flush();
  const folder = await jn.chooseFolder(t('Save to Cloud or Files…'));
  if (!folder) return;
  const name = (page.title || t('Untitled')).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 80).replace(/^[. ]+|[. ]+$/g, '') || 'J Notes';
  try {
    let pdf = null;
    if (page.pdf) await exportPDF(pageID, (_, data) => { pdf = data; });
    else {
      const image = await picture(page);
      pdf = await jn.htmlToPDF(documentHTML(pageHTML(page) + (image ? `<img src="${image}">` : '')));
    }
    if (!pdf) return;
    // No se pisa un archivo que ya esté en la carpeta.
    const free = await jn.freeName(folder, name, ['.pdf', '.md']);
    await jn.writeExport(folder, free + '.pdf', pdf);
    await jn.writeExport(folder, free + '.md', new TextEncoder().encode(M.markdownFor(page)));
    toast(es(`Guardado: ${free}.pdf y ${free}.md`, `Saved: ${free}.pdf and ${free}.md`));
  } catch {
    toast(es('No se pudo guardar. Puede que algún archivo aún se esté descargando.', 'Could not save.'));
  }
}

/** Lo que se muestra como carpeta de sincronización. */
export const folderName = () => usingGoogle() ? 'Google Drive › JNotes-Sync' : store.settings.syncFolder;

/** Iniciar sesión con Google y un botón por cada nube instalada en el equipo. */
export function cloudButtons(connect) {
  const box = h('div', { class: 'cloud-buttons' });
  Promise.all([jn.cloudFolders?.(), jn.googleStatus?.()]).then(([list, google]) => {
    if (!list) return;
    const signIn = google && h('button', { class: 'primary', onclick: async e => {
      const button = e.currentTarget;
      button.disabled = true;
      try { const folder = await jn.googleConnect(); if (folder) await connect(folder); }
      catch (error) { toast(es9('No se pudo conectar con Google', 'Could not connect to Google') + ': ' + error.message.replace(/^.*Error: /, '')); }
      button.disabled = false;
    } }, es9('Iniciar sesión con Google', 'Sign in with Google'));
    box.replaceChildren(...[
      (signIn || list.length) && h('div', { class: 'row-buttons' }, signIn, list.map(({ name }) => h('button', { onclick: async () => { const folder = await jn.useCloud(name); if (folder) await connect(folder); } }, es9('Sincronizar con', 'Sync with') + ' ' + name))),
      signIn && h('p', { class: 'hint' }, es9('Se abre el navegador para entrar. Las notas se guardan en la carpeta JNotes-Sync de tu Drive.', 'Your browser opens to sign in. Notes are kept in the JNotes-Sync folder of your Drive.')),
      signIn && !google.available && h('p', { class: 'hint' }, es9('La primera vez te pide el archivo client_secret….json que descargaste de Google Cloud.', 'The first time it asks for the client_secret….json file you downloaded from Google Cloud.')),
      list.length > 0 && h('p', { class: 'hint' }, es9('Se crea ahí la carpeta JNotes-Sync. En el iPhone, elígela en Ajustes › Sincronización › Otra carpeta.', 'A JNotes-Sync folder is created there. On iPhone, choose it in Settings › Sync › Another Folder.')),
      !signIn && !list.length && h('p', { class: 'hint' }, es9('No se encontró ninguna app de nube en este PC. Instala Google Drive o iCloud para Windows, inicia sesión y vuelve a abrir esta ventana.', 'No cloud app found on this PC. Install Google Drive or iCloud for Windows, sign in, and open this window again.')),
    ].filter(Boolean));
  });
  return box;
}
