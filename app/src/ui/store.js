// Estado de la app: biblioteca en memoria, guardado, sincronización por carpeta y libretas cifradas.
import * as M from '../core/model.js';
import { mergeLibrary } from '../core/merge.js';
import * as V from '../core/vault.js';
import { decodeDrawing, encodeDrawing, unionDrawings } from '../core/ink.js';

export const PREFIX = 'jnotes4-';
const LEGACY = ['jnotes3-', 'jnotes2-', 'jnotes-'];
const REMOTE = { drawing: 'ink', pdf: 'pdf', m4a: 'audio', img: 'images' };

export const store = {
  lib: M.emptyLibrary(),
  settings: {},
  keys: new Map(), // id de libreta o sección → claves abiertas
  unlocked: new Set(), // candados (no cifran)
  clipping: null, // lo cortado o copiado con el lazo, mientras la app esté abierta
  status: '', lastSync: null, syncing: false, readOnly: false,
  listeners: new Set(),
};
export const device = () => store.settings.deviceID;
export const subscribe = fn => { store.listeners.add(fn); return () => store.listeners.delete(fn); };
export const emit = (why = 'data') => store.listeners.forEach(fn => fn(why));

export async function load() {
  const info = await jn.init();
  store.info = info;
  store.settings = info.settings;
  const text = await jn.readData('library.json');
  if (text) {
    try { store.lib = M.decodeLibrary(text); }
    catch {
      // Nunca se sobrescribe algo que no se pudo leer.
      await jn.writeData(`library-unreadable-${Date.now()}.json`, text);
      store.status = 'library.json no se pudo leer; se guardó una copia.';
    }
  }
  await extractInk(store.lib);
}

/** La carpeta es el espejo de Google Drive: hay que traer y llevar. */
export const usingGoogle = () => !!store.info?.googleFolder && store.settings.syncFolder === store.info.googleFolder;

export function saveSettings(changes) {
  Object.assign(store.settings, changes);
  return jn.saveSettings(store.settings);
}

async function extractInk(lib) {
  for (const page of Object.values(lib.pages)) {
    if (!page.ink) continue;
    page.inkID = await jn.putBlob('drawing', V.unb64(page.ink));
    delete page.ink;
  }
}
const readInk = id => jn.readBlob('drawing', id);
const keepInk = bytes => jn.putBlob('drawing', bytes);
export const outgoing = (lib = store.lib) => V.sealing(lib, store.keys, readInk);

let saveTimer, syncTimer, saving = Promise.resolve();
/** Llamar después de cambiar store.lib. */
export function changed(why = 'data') {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 400);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 3000);
  emit(why);
}
export function flush() {
  clearTimeout(saveTimer);
  saving = saving.then(async () => jn.writeData('library.json', M.encodeLibrary(await outgoing())))
    .catch(e => { store.status = 'No se pudo guardar: ' + e.message; emit('status'); });
  return saving;
}

export function update(table, id, change, why) {
  const record = store.lib[table][id];
  if (!record) return;
  if (table === 'pages') remember(record);
  change(record);
  M.touch(record, device());
  if (table === 'elements' && !record.ends) M.reconnect(store.lib, id, device());
  changed(why);
}

// Historial de versiones: en este equipo, hasta 50 por página.
const remembered = new Map();
/** Guarda la página como está, antes de un cambio grande. */
export const keepVersion = id => { if (store.lib.pages[id]) remember(store.lib.pages[id], 0); };
function remember(page, spacing = 5 * 60e3) {
  if (V.vaultOf(store.lib, page) || Date.now() - (remembered.get(page.id) ?? 0) < spacing) return;
  remembered.set(page.id, Date.now());
  const version = { date: M.now(), title: page.title, body: page.body, checklist: structuredClone(page.checklist), inkID: page.inkID };
  if (!version.title && !version.body && !version.inkID && !version.checklist.length) return;
  history(page.id).then(list => jn.writeData(`history/${page.id}.json`, JSON.stringify([version, ...list].slice(0, 50))));
}
export const history = async id => JSON.parse((await jn.readData(`history/${id}.json`)) ?? '[]');

let again = false;
export async function sync() {
  const folder = store.settings.syncFolder;
  if (!folder) return;
  if (store.syncing) { again = true; return; }
  store.syncing = true;
  emit('status');
  try {
    const own = `${PREFIX}${device()}.json`;
    if (usingGoogle()) await jn.googleSync();
    const files = await jn.listSync(folder);
    const unreadable = [], remotes = [];
    let published = null;
    const keys = [...store.keys.values()].flat();
    for (const { name } of files) {
      try {
        const text = await jn.readSync(folder, name);
        const remote = M.decodeLibrary(text);
        if (name === own) published = text;
        await extractInk(remote);
        await V.unsealing(remote, keys, keepInk);
        remotes.push(remote);
      } catch { unreadable.push(name); }
    }
    // La fusión es síncrona sobre la biblioteca actual: no se pierde lo editado mientras tanto.
    let merged = false;
    for (const remote of remotes) merged = mergeLibrary(store.lib, remote) || merged;
    if (merged) { await flush(); emit('sync'); }
    const snapshot = await outgoing();
    let pending = 0;
    for (const [kind, ids] of Object.entries(M.liveBlobs(snapshot))) pending += await jn.exchange(folder, kind, REMOTE[kind], ids);
    if (!unreadable.includes(own)) {
      const text = M.encodeLibrary(snapshot);
      const before = published && M.encodeLibrary(M.decodeLibrary(published));
      if (before !== text) await jn.writeSync(folder, own, text);
      for (const prefix of LEGACY) {
        const name = `${prefix}${device()}.json`;
        if (!unreadable.includes(name)) await jn.removeSync(folder, name);
      }
    }
    // Lo que baje en esta segunda pasada todavía no está fusionado: se repite.
    if (usingGoogle() && (await jn.googleSync()).down) again = true;
    store.lastSync = new Date();
    store.status = unreadable.length ? `${unreadable.join(', ')}: no se pudo leer` : pending ? `Faltan ${pending} archivos por descargar` : '';
    store.token = tokenOf(await jn.listSync(folder));
    if (pending) emit('sync');
  } catch (e) {
    store.status = 'Error al sincronizar: ' + e.message;
  } finally {
    store.syncing = false;
    emit('status');
    if (again) { again = false; sync(); }
  }
}
const tokenOf = files => files.filter(f => !f.name.includes(device())).map(f => f.name + f.modified).join('\n');
export function watchFolder() {
  let tick = 0;
  setInterval(async () => {
    if (!store.settings.syncFolder || store.syncing) return;
    try {
      // Drive se consulta cada medio minuto; la carpeta local, cada ocho segundos.
      if (usingGoogle() && ++tick % 4 === 0) await jn.googleSync();
      if (tokenOf(await jn.listSync(store.settings.syncFolder)) !== store.token) sync();
    } catch { /* carpeta o red no disponible */ }
  }, 8000);
}

// Libretas y secciones cifradas
export async function unlockVault(id, secret) {
  const record = store.lib.notebooks[id] ?? store.lib.sections[id];
  const keys = await V.openAll(record.vault, secret);
  if (!keys.length) return false;
  store.keys.set(id, keys);
  await V.unsealing(store.lib, keys, keepInk);
  emit();
  return true;
}
export async function lockVault(id) {
  await flush();
  // Lo guardado ya está cifrado: se vuelve a leer y lo abierto desaparece de la memoria.
  const stored = M.decodeLibrary(await jn.readData('library.json'));
  store.keys.delete(id);
  // Lo copiado de una libreta cerrada no debe sobrevivir al candado.
  store.clipping = null;
  await V.unsealing(stored, [...store.keys.values()].flat(), keepInk);
  store.lib = stored;
  emit();
}
export function holdsFiles(id) {
  const lib = store.lib;
  const sections = new Set(lib.sections[id] ? [id] : Object.values(lib.sections).filter(s => s.notebookID === id).map(s => s.id));
  const pages = Object.values(lib.pages).filter(p => sections.has(p.sectionID) && !p.isPurged);
  const ids = new Set(pages.map(p => p.id));
  return !!lib.notebooks[id]?.cover || pages.some(p => p.pdf || (p.cards ?? []).some(c => c.frontImage || c.backImage))
    || ['elements', 'recordings', 'marks'].some(t => Object.values(lib[t]).some(r => ids.has(r.pageID) && !r.stamp.isDeleted));
}

// Tinta
const drawings = new Map();
export async function drawingFor(id) {
  if (!id) return decodeDrawing(null);
  if (drawings.has(id)) return drawings.get(id);
  const bytes = await readInk(id);
  if (!bytes) return null; // todavía no ha llegado: no se dibuja encima
  const drawing = decodeDrawing(bytes);
  drawings.set(id, drawing);
  return drawing;
}
export async function pdfDrawing(page, index) {
  const marks = M.marksOf(store.lib, page, index);
  const list = await Promise.all(marks.map(m => drawingFor(m.inkID)));
  if (list.includes(null)) return null;
  return list.length ? unionDrawings(list) : decodeDrawing(null);
}
export async function storeDrawing(drawing, changes) {
  const bytes = encodeDrawing(drawing, changes);
  const next = decodeDrawing(bytes);
  if (!next.strokes.length) return { drawing: next, id: null };
  const id = await keepInk(bytes);
  drawings.set(id, next);
  return { drawing: next, id };
}
