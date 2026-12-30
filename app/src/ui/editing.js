// Cómo agregar un documento, y editar el original en su programa (como DocumentEditing.swift).
// La copia de trabajo vive en la carpeta de datos, en Editing/, y la lista es de este equipo: no se sincroniza.
import * as M from '../core/model.js';
import { vaultOf } from '../core/vault.js';
import { editStep, copyName } from '../core/editcopy.js';
import { store, changed, update } from './store.js';
import { t, es, h, toast } from './ui.js';
import { documentNotes, zipIsWhole } from './office.js';
import { openPDF } from './pdfview.js';
import { card, insertDocument, refusesDocuments, extensionOf, isDocument, FILE_LINK, FILE_LIMIT } from './documents.js';
import { attachFile } from './importing.js';

const titleOf = name => name.replace(/\.[^.]+$/, '');
// El navegador no puede abrir un editor local ni vigilar archivos: se descarga y se sustituye.
const isWeb = () => store.info.platform === 'web';

/** «¿Cómo quieres agregarlo?»: 'text', 'pages', 'attach', 'edit' o null. */
export function askUse(files, { pageID, section }) {
  const page = pageID && store.lib.pages[pageID];
  const sealed = page ? refusesDocuments(pageID) : !!vaultOf(store.lib, { sectionID: section });
  const choices = [
    !page?.pdf && ['text', 'As Editable Text'],
    files.every(f => extensionOf(f.name) === 'pdf' || (jn.htmlToPDF && ['docx', 'xlsx', 'pptx', 'rtf'].includes(extensionOf(f.name)))) && !sealed && ['pages', 'As Pages to Write On'],
    ['attach', 'As an Attached File'],
    !sealed && !isWeb() && ['edit', 'Attach and Edit the Original'],
  ].filter(Boolean);
  return new Promise(resolve => {
    const finish = use => { dialog.close(); dialog.remove(); resolve(use); };
    const dialog = h('dialog', { class: 'ask choose' }, h('form', { onsubmit: e => e.preventDefault() },
      h('h2', null, t('How do you want to add it?')), h('p', null, files.map(f => f.name).join(', ')),
      choices.map(([use, label]) => h('button', { type: 'button', 'data-use': use, onclick: () => finish(use) }, t(label))),
      h('footer', null, h('button', { type: 'button', onclick: () => finish(null) }, t('Cancel')))));
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(null); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function editableNotes(file) {
  const ext = extensionOf(file.name), title = titleOf(file.name);
  try {
    if (ext !== 'pdf') {
      const notes = await documentNotes(ext, file.data, title);
      if (notes.length) return notes;
    } else {
      const doc = await openPDF(file.data.slice()), pages = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const { items } = await (await doc.getPage(n)).getTextContent();
        pages.push(items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('').trim());
      }
      const body = pages.filter(Boolean).join('\n\n');
      if (body) return [{ title, body }];
    }
  } catch (e) { console.error(e); }
  toast(t('No text was found in those files.'));
  return null;
}

/** Una página nueva (o varias, con las hojas de Excel) para un documento que no entra como páginas. */
export async function addAsPage(file, section, use, add, attach) {
  if (use === 'text') {
    const notes = await editableNotes(file);
    if (!notes) return null;
    const pages = notes.map(n => add(section, n.title, n.body));
    // El original queda con la primera, para no perder lo que el texto deja fuera.
    if (file.data.length <= FILE_LIMIT) await attach(pages[0].id, file);
    return pages[0];
  }
  if (file.data.length > FILE_LIMIT) { toast(t('%@ is larger than 50 MB and was not attached.', file.name)); return null; }
  const page = add(section, titleOf(file.name));
  await attach(page.id, file);
  return page;
}

/** Los documentos que van a una página abierta. */
export async function addToPage(files, pageID, use) {
  for (const file of files) {
    const page = () => store.lib.pages[pageID];
    if (use === 'pages') { await insertDocument(pageID, file, { asPages: true, place: { x: 24, y: 24 } }); continue; }
    if (use === 'text') {
      const notes = await editableNotes(file);
      if (!notes) continue;
      append(pageID, notes);
      if (refusesDocuments(pageID) || !page()) continue;
    }
    if (file.data.length > FILE_LIMIT) { toast(t('%@ is larger than 50 MB and was not attached.', file.name)); continue; }
    const element = await attachFile(pageID, file);
    changed();
    if (use === 'edit') await editOriginal(element);
  }
}

function append(pageID, notes) {
  const text = notes.map(n => (notes.length > 1 ? `## ${n.title}\n${n.body}` : n.body)).join('\n\n');
  update('pages', pageID, p => { p.body = p.body ? p.body + '\n\n' + text : text; });
}

/** El texto de un archivo adjunto, escrito al final de su página. */
export async function writeAsText(element) {
  const data = await jn.readBlob('img', fileBehind(element));
  if (!data) return toast(t('This file is still downloading.'));
  const notes = await editableNotes({ name: element.text, data });
  if (notes) append(element.pageID, notes);
}

// Editar el original

/** El archivo que hay detrás de un adjunto o de una tarjeta. */
export const fileBehind = e => (e.kind === 'link' && e.fileID ? e.fileID : e.url?.startsWith(FILE_LINK) ? e.url.slice(FILE_LINK.length) : null);
export const canEditOriginal = e => !!fileBehind(e) && isDocument(e.text) && !refusesDocuments(e.pageID);

const LIST = 'Editing/copies.json';
let copies = [];
const save = () => jn.writeData(LIST, JSON.stringify(copies));
export const editingCopy = element => {
  const file = fileBehind(element);
  return file && copies.find(c => c.element === element.id || (c.base === file && store.lib.elements[c.element]?.pageID === element.pageID));
};

// Una operación a la vez: el reloj, el foco y los menús no se pisan.
let chain = Promise.resolve();
const queued = work => {
  const result = chain.then(work);
  chain = result.catch(e => console.error(e));
  return result;
};

export const editOriginal = element => queued(async () => {
  if (!canEditOriginal(element)) return;
  await collect();
  const existing = editingCopy(element);
  if (existing && await jn.editStat(existing.path)) return open(existing.path);
  const file = fileBehind(element);
  // Se prefiere el adjunto a la tarjeta que lo muestra: es lo que actualizan los otros dispositivos.
  const target = M.filesOf(store.lib, element.pageID).find(f => f.fileID === file) ?? element;
  // Tras un conflicto, la carpeta de este adjunto puede ser ya la copia de la versión «Editado».
  const hex = target.id.replaceAll('-', ''), name = copyName(element.text);
  const taken = path => copies.some(c => c.element !== target.id && c.path.toLowerCase() === path.toLowerCase());
  let at = 0, path = `Editing/${hex.slice(0, 8)}/${name}`;
  while (taken(path) && at + 8 < hex.length) path = `Editing/${hex.slice(++at, at + 8)}/${name}`;
  const copy = { element: target.id, path, base: file };
  try { copy.modified = await jn.editWrite(copy.path, file); }
  catch { return toast(t('This file is still downloading.')); }
  copies = [...copies.filter(c => c.element !== target.id), copy];
  await save();
  await open(copy.path);
});

async function open(path) {
  const failed = await jn.editOpen(path);
  if (failed) toast(es('Ningún programa de este equipo puede abrir %@.', 'No app on this PC can open %@.', path.split('/').pop()));
}

export async function editFirst(pageID) {
  const attachment = M.filesOf(store.lib, pageID).find(f => isDocument(f.text));
  if (attachment) await editOriginal(attachment);
}

/** false mientras el otro programa aún lo está escribiendo. */
async function isWhole(data, name) {
  if (!data.length) return false;
  const ext = extensionOf(name);
  if (['docx', 'xlsx', 'pptx'].includes(ext)) return zipIsWhole(data);
  const ends = (from, mark) => new TextDecoder('latin1').decode(data.subarray(Math.max(0, data.length - from))).includes(mark);
  if (ext === 'pdf') { try { await openPDF(data.slice()); return ends(2048, '%%EOF'); } catch { return false; } }
  return ext !== 'rtf' || ends(16, '}');
}

/** Trae a las notas lo guardado en las copias desde la última vez. */
async function collect() {
  let dirty = false;
  for (const copy of copies) {
    try {
      const element = store.lib.elements[copy.element];
      if (!element || element.stamp.isDeleted) continue;
      const when = await jn.editStat(copy.path);
      // Lo que no se pudo guardar no se reintenta hasta que se vuelva a guardar.
      if (!when || when === copy.refused) continue;
      let read = null;
      if (when !== copy.modified) {
        read = await jn.editRead(copy.path);
        if (read && !(await isWhole(read.data, copy.path))) read = null;
      }
      const now = store.lib.elements[copy.element], current = now && fileBehind(now);
      if (!current) continue;
      const step = editStep({ base: copy.base, current, changed: when !== copy.modified, saved: read?.id ?? null });
      if (step === 'none' || step === 'wait') continue;
      if (step === 'seen') copy.modified = read.modified;
      else if (step === 'adopt') Object.assign(copy, { base: read.id, modified: read.modified });
      else if (step === 'replace') {
        if (!(await replace(now, read.data))) { copy.refused = when; dirty = true; continue; }
        Object.assign(copy, { base: read.id, modified: read.modified });
      } else if (step === 'keepBoth') {
        // Cambió aquí y en otro dispositivo: se quedan las dos versiones.
        const name = copy.path.split('/').pop();
        if (read.data.length > FILE_LIMIT) {
          toast(t('%@ is larger than 50 MB and was not attached.', name));
          copy.refused = when; dirty = true; continue;
        }
        const kept = await attachFile(now.pageID, { name: t('Edited %@', name), data: read.data });
        changed();
        Object.assign(copy, { element: kept.id, base: read.id, modified: read.modified });
      } else {
        // Cambió en otro dispositivo y la copia no se tocó.
        copy.modified = await jn.editWrite(copy.path, current);
        copy.base = current;
      }
      dirty = true;
    } catch (e) { console.error(e); }
  }
  if (dirty) await save();
}
export const collectEdits = () => queued(async () => { if (copies.length) await collect(); });

/** Pone la versión nueva dondequiera que la página muestre la anterior. */
async function replace(element, data) {
  const old = fileBehind(element), pageID = element.pageID;
  if (!old || refusesDocuments(pageID)) return false;
  if (data.length > FILE_LIMIT) { toast(t('%@ is larger than 50 MB and was not attached.', element.text)); return false; }
  const id = await jn.putBlob('img', data), cards = [];
  for (const other of Object.values(store.lib.elements)) {
    if (other.pageID !== pageID || other.stamp.isDeleted) continue;
    if (other.kind === 'link' && other.fileID === old) update('elements', other.id, x => { x.fileID = id; });
    else if (other.url === FILE_LINK + old) { update('elements', other.id, x => { x.url = FILE_LINK + id; }); cards.push(other.id); }
  }
  for (const cardID of cards) {
    const picture = await jn.putBlob('img', await card(data, store.lib.elements[cardID].text));
    if (store.lib.elements[cardID]?.url === FILE_LINK + id) update('elements', cardID, x => { x.fileID = picture; });
  }
  return true;
}

/** «Sustituir por el archivo editado…»: del mismo tipo. */
export async function replaceFromFile(element) {
  const wanted = extensionOf(element.text);
  const [file] = await jn.openFiles({ title: t('Replace with Edited File…'), extensions: [wanted] });
  if (!file) return;
  if (extensionOf(file.name) !== wanted) return toast(t('Choose a file of the same type as %@.', element.text));
  await queued(async () => {
    const current = store.lib.elements[element.id];
    if (current && !current.stamp.isDeleted) await replace(current, file.data);
  });
}

/** Retira la copia cuando sus últimos cambios ya están en la nota. */
export const finishEditing = element => queued(async () => {
  await collect();
  const copy = editingCopy(element);
  if (!copy) return;
  if (await jn.editStat(copy.path)) {
    const read = await jn.editRead(copy.path);
    if (!read || read.id !== copy.base) return toast(t('The last changes could not be read. Save the file and try again.'));
  }
  copies = copies.filter(c => c !== copy);
  await save();
  await jn.editRemove(copy.path);
});

async function download(element) {
  const data = await jn.readBlob('img', fileBehind(element));
  if (!data) return toast(t('This file is still downloading.'));
  await jn.saveFile(element.text, data);
}

/** Lo que cambia el original: en su programa, o por descarga en la web. */
export function originalItems(element) {
  if (!canEditOriginal(element)) return [];
  const substitute = { label: t('Replace with Edited File…'), action: () => replaceFromFile(element) };
  if (isWeb()) return [{ label: es('Descargar', 'Download'), action: () => download(element) }, substitute];
  return [
    { label: t('Edit the Original'), action: () => editOriginal(element) },
    editingCopy(element) && { label: t('Finish Editing'), action: () => finishEditing(element) },
    substitute,
  ].filter(Boolean);
}

/** Las opciones de un adjunto de documento. */
export function documentItems(element) {
  if (!canEditOriginal(element)) return [];
  return [
    ...originalItems(element),
    !store.lib.pages[element.pageID]?.pdf && { label: t('Write as Editable Text'), action: () => writeAsText(element) },
  ].filter(Boolean);
}

/** Vigila los archivos abiertos en otros programas. */
export async function watchEdits() {
  if (isWeb()) return;
  try { copies = JSON.parse(await jn.readData(LIST) ?? '[]'); } catch { copies = []; }
  setInterval(collectEdits, 3000);
  addEventListener('focus', collectEdits);
  collectEdits();
}
