// Combinar páginas y cuadernos, como Combine.swift. La tinta se une en ink.js; aquí van los registros.
import { livePages, liveSections, layersOf, recordingsOf, deletePage, deleteNotebook, movePage, newStamp, touch, uuid } from './model.js';
import { isEncrypted, vaultOf } from './vault.js';

const gone = r => !r || r.stamp.isDeleted;

/** Las dos se pueden leer aquí y ninguna es un PDF ni está cifrada. */
export function canCombine(lib, source, target) {
  return source !== target && [lib.pages[source], lib.pages[target]].every(p => !gone(p) && !p.pdf && !p.sealed && !vaultOf(lib, p));
}

/**
 * Pone todo lo de `source` debajo de lo de `target`; la original va a Eliminadas tal como estaba.
 * `drop` es cuánto baja lo copiado y `layerFiles` la tinta ya desplazada de cada capa (id → archivo).
 */
export function combinePage(lib, source, target, device, { drop = 0, layerFiles = new Map() } = {}) {
  if (!canCombine(lib, source, target)) return false;
  const from = lib.pages[source], to = lib.pages[target];
  const copied = Object.values(lib.elements).filter(e => e.pageID === source && !e.stamp.isDeleted);
  const names = new Map(copied.map(e => [e.id, uuid()]));
  for (const original of copied) {
    const element = { ...structuredClone(original), id: names.get(original.id), pageID: target, stamp: newStamp(device) };
    if (element.kind !== 'layer') element.y += drop;
    if (element.ends) element.ends = element.ends.map(end => names.get(end) ?? end);
    if (layerFiles.has(original.id)) element.fileID = layerFiles.get(original.id);
    lib.elements[element.id] = element;
  }
  for (const original of recordingsOf(lib, source)) {
    const id = uuid();
    lib.recordings[id] = { ...structuredClone(original), id, pageID: target, stamp: newStamp(device) };
  }
  const text = [from.title, from.body].filter(Boolean).join('\n');
  if (text) to.body += (to.body ? '\n\n' : '') + text;
  if (from.checklist?.length) to.checklist = [...(to.checklist ?? []), ...structuredClone(from.checklist)];
  if (from.cards?.length) to.cards = [...(to.cards ?? []), ...structuredClone(from.cards)];
  to.inkText = [to.inkText, from.inkText].filter(Boolean).join('\n');
  touch(to, device);
  // Los enlaces a la página vieja llevan a la nueva y sus subpáginas la siguen.
  for (const element of Object.values(lib.elements)) {
    if (element.targetPageID === source && !element.stamp.isDeleted) { element.targetPageID = target; touch(element, device); }
  }
  for (const child of livePages(lib).filter(p => p.parentPageID === source)) {
    if (child.sectionID !== to.sectionID) movePage(lib, child.id, to.sectionID, device);
    if (child.id === target) delete child.parentPageID; else child.parentPageID = target;
    touch(child, device);
  }
  deletePage(lib, source, device);
  return true;
}

export function canCombineNotebooks(lib, source, target) {
  return source !== target && [source, target].every(id => {
    const n = lib.notebooks[id];
    return !gone(n) && !isEncrypted(n) && !n.isLocked && !liveSections(lib, id).some(s => s.vault || s.sealed || isEncrypted(s));
  });
}

/** Todas las secciones de `source` pasan a `target` y la libreta vacía se quita. */
export function combineNotebook(lib, source, target, device) {
  if (!canCombineNotebooks(lib, source, target)) return false;
  for (const section of liveSections(lib, source)) { section.notebookID = target; touch(section, device); }
  deleteNotebook(lib, source, device);
  return true;
}
