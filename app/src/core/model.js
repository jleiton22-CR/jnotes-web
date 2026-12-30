// El mismo modelo que Core/ en Swift. Los registros son los objetos JSON tal cual, así que
// cualquier campo que Windows no conozca se conserva al guardar.
import { sha256, uuidFromHash } from './sha256.js';
import { connectorShape } from './connect.js';

export const TABLES = ['notebooks', 'sections', 'pages', 'marks', 'recordings', 'elements'];

/**
 * Tras mover, cambiar o borrar un objeto, rehace los conectores que lo unen.
 * Si el otro extremo aún no ha llegado por sincronización, el conector se deja como está.
 */
export function reconnect(lib, id, device) {
  for (const line of Object.values(lib.elements)) {
    if (line.stamp.isDeleted || line.ends?.length !== 2 || !line.ends.includes(id)) continue;
    const [a, b] = line.ends.map(end => lib.elements[end]);
    if (!a || !b) continue;
    if (a.stamp.isDeleted || b.stamp.isDeleted) line.stamp.isDeleted = true;
    else {
      const made = connectorShape(a, b, line);
      if (['x', 'y', 'width', 'height', 'shape'].every(k => line[k] === made[k])) continue;
      Object.assign(line, made);
    }
    touch(line, device);
  }
}

/** Fecha de Swift: segundos desde el 1-1-2001. */
export const now = () => Date.now() / 1000 - 978307200;
export const toDate = t => new Date((t + 978307200) * 1000);
export const fromDate = d => d.getTime() / 1000 - 978307200;
export const uuid = () => globalThis.crypto.randomUUID().toUpperCase();

export function emptyLibrary() {
  return Object.fromEntries(TABLES.map(t => [t, {}]));
}

/** JSON como lo escribe Swift con .sortedKeys (claves ordenadas y "/" escapada). */
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).filter(k => value[k] !== undefined && value[k] !== null).sort()
      .map(k => canonical(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  if (typeof value === 'string') return JSON.stringify(value).replace(/\//g, '\\/');
  return JSON.stringify(value);
}

/** Swift escribe [UUID: Registro] como una lista [id, registro, id, registro…]. */
export function decodeLibrary(text) {
  const raw = JSON.parse(text);
  for (const t of ['notebooks', 'sections', 'pages']) if (!Array.isArray(raw[t])) throw new Error('Biblioteca no válida');
  const library = emptyLibrary();
  for (const t of TABLES) {
    const list = raw[t] ?? [];
    for (let i = 0; i + 1 < list.length; i += 2) library[t][list[i]] = list[i + 1];
  }
  return library;
}

export function encodeLibrary(library) {
  const raw = {};
  for (const t of TABLES) raw[t] = Object.keys(library[t]).sort().flatMap(id => [id, library[t][id]]);
  return canonical(raw);
}

export function newStamp(device, time = now()) {
  return { updatedAt: time, deviceID: device, version: { counters: { [device]: 1 } }, isDeleted: false };
}

export function touch(record, device) {
  const s = record.stamp;
  s.updatedAt = now();
  s.deviceID = device;
  s.version.counters[device] = (s.version.counters[device] ?? 0) + 1;
}

export function newNotebook(device, title, locale = 'es-ES') {
  return { id: uuid(), stamp: newStamp(device), title, primaryLocale: locale, createdAt: now() };
}
export function newSection(device, notebookID, title) {
  return { id: uuid(), stamp: newStamp(device), notebookID, title, createdAt: now() };
}
export function newPage(device, sectionID, title = '') {
  return { id: uuid(), stamp: newStamp(device), sectionID, title, body: '', checklist: [], inkText: '', detectedLocales: [], createdAt: now() };
}
export function newElement(device, pageID, kind, x, y, width, height) {
  return { id: uuid(), stamp: newStamp(device), pageID, kind, x, y, width, height, text: '', fontSize: 17, isLocked: false, createdAt: now() };
}

const alive = r => !r.stamp.isDeleted;
const sortKey = r => r.order ?? r.createdAt;
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const bySortKey = (a, b) => compare(sortKey(a), sortKey(b)) || compare(a.id, b.id);
const byCreation = (a, b) => compare(a.createdAt, b.createdAt) || compare(a.id, b.id);
const all = table => Object.values(table);

export const liveNotebooks = lib => all(lib.notebooks).filter(alive).sort(bySortKey);
export const liveSections = (lib, notebook) => all(lib.sections).filter(s => s.notebookID === notebook && alive(s)).sort(bySortKey);
export const livePages = lib => all(lib.pages).filter(alive);

/** Páginas de una sección en orden de esquema, con su profundidad. */
export function outline(lib, section) {
  const live = livePages(lib).filter(p => p.sectionID === section).sort(bySortKey);
  const ids = new Set(live.map(p => p.id));
  const children = new Map();
  for (const p of live) {
    const parent = ids.has(p.parentPageID) ? p.parentPageID : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(p);
  }
  const result = [], seen = new Set();
  const walk = (parent, depth) => {
    for (const page of children.get(parent) ?? []) {
      if (seen.has(page.id)) continue;
      seen.add(page.id);
      result.push({ page, depth });
      walk(page.id, depth + 1);
    }
  };
  walk(null, 0);
  for (const page of live) if (!seen.has(page.id)) result.push({ page, depth: 0 });
  return result;
}

export const localeOf = (lib, page) => {
  const section = lib.sections[page.sectionID];
  return page.primaryLocale ?? section?.primaryLocale ?? lib.notebooks[section?.notebookID]?.primaryLocale ?? 'es-ES';
};

function remove(record, device) {
  record.stamp.isDeleted = true;
  touch(record, device);
}
export function deletePage(lib, id, device) {
  const page = lib.pages[id];
  if (!page || page.stamp.isDeleted) return;
  remove(page, device);
  for (const child of all(lib.pages)) if (child.parentPageID === id) deletePage(lib, child.id, device);
}
export function deleteSection(lib, id, device) {
  if (!lib.sections[id]) return;
  for (const p of all(lib.pages)) if (p.sectionID === id) deletePage(lib, p.id, device);
  remove(lib.sections[id], device);
}
export function deleteNotebook(lib, id, device) {
  if (!lib.notebooks[id]) return;
  for (const s of all(lib.sections)) if (s.notebookID === id) deleteSection(lib, s.id, device);
  remove(lib.notebooks[id], device);
}
export function restorePage(lib, id, device) {
  const page = lib.pages[id];
  if (!page?.stamp.isDeleted) return;
  page.stamp.isDeleted = false;
  touch(page, device);
  const section = lib.sections[page.sectionID];
  for (const parent of [section, lib.notebooks[section?.notebookID]]) {
    if (parent?.stamp.isDeleted) { parent.stamp.isDeleted = false; touch(parent, device); }
  }
}
export const deletedPages = lib => all(lib.pages).filter(p => p.stamp.isDeleted && !p.isPurged)
  .sort((a, b) => compare(b.stamp.updatedAt, a.stamp.updatedAt));

export const markID = (page, index) => uuidFromHash(`mark ${page} ${index}`);
export function marksOf(lib, page, index) {
  const primary = markID(page, index);
  return all(lib.marks).filter(m => m.pageID === page && m.pageIndex === index && alive(m) && m.inkID)
    .sort((a, b) => compare(a.id !== primary, b.id !== primary) || compare(a.id, b.id));
}
export function setMark(lib, page, index, inkID, device) {
  const primary = markID(page, index);
  for (const extra of marksOf(lib, page, index)) if (extra.id !== primary) remove(extra, device);
  const mark = lib.marks[primary];
  if (mark) {
    if (inkID) mark.inkID = inkID; else delete mark.inkID;
    mark.stamp.isDeleted = false;
    touch(mark, device);
  } else if (inkID) {
    lib.marks[primary] = { id: primary, stamp: newStamp(device), pageID: page, pageIndex: index, inkID, inkText: '' };
  }
}

export const elementsOf = (lib, page, pdfIndex) => all(lib.elements)
  .filter(e => e.pageID === page && e.pdfIndex === pdfIndex && e.kind !== 'layer' && !(e.kind === 'link' && e.fileID) && alive(e)).sort(byCreation);
export const filesOf = (lib, page) => all(lib.elements).filter(e => e.pageID === page && e.kind === 'link' && e.fileID && alive(e)).sort(byCreation);
export const layersOf = (lib, page) => all(lib.elements).filter(e => e.pageID === page && e.kind === 'layer' && alive(e)).sort(byCreation);
export const recordingsOf = (lib, page) => all(lib.recordings).filter(r => r.pageID === page && alive(r))
  .sort((a, b) => compare(a.startedAt, b.startedAt));

export function duplicatePage(lib, id, device) {
  const original = lib.pages[id];
  if (!original || original.stamp.isDeleted) return null;
  const copy = { ...structuredClone(original), id: uuid(), stamp: newStamp(device), createdAt: now(), title: original.title + ' (2)' };
  delete copy.isFavorite;
  lib.pages[copy.id] = copy;
  for (let index = 0; index < (original.pdf?.pageCount ?? 0); index++) {
    marksOf(lib, id, index).forEach((mark, position) => {
      const newID = position === 0 ? markID(copy.id, index) : uuid();
      lib.marks[newID] = { ...structuredClone(mark), id: newID, pageID: copy.id, stamp: newStamp(device) };
    });
  }
  for (const table of ['recordings', 'elements']) {
    const items = all(lib[table]).filter(r => r.pageID === id && alive(r));
    const names = new Map(items.map(r => [r.id, uuid()]));
    for (const item of items) {
      const clone = { ...structuredClone(item), id: names.get(item.id), pageID: copy.id, stamp: newStamp(device) };
      // Los conectores de la copia unen las cajas de la copia.
      if (clone.ends) clone.ends = clone.ends.map(end => names.get(end) ?? end);
      lib[table][clone.id] = clone;
    }
  }
  return copy.id;
}

export function movePage(lib, id, section, device) {
  const page = lib.pages[id];
  if (!page || lib.sections[section]?.stamp.isDeleted !== false || page.sectionID === section) return;
  const children = all(lib.pages).filter(p => p.parentPageID === id).map(p => p.id);
  page.sectionID = section;
  if (page.parentPageID && lib.pages[page.parentPageID]?.sectionID !== section) delete page.parentPageID;
  touch(page, device);
  for (const child of children) movePage(lib, child, section, device);
}

export function emptyTrash(lib, device) {
  for (const page of deletedPages(lib)) {
    for (const table of ['marks', 'elements', 'recordings']) {
      for (const r of all(lib[table]).filter(r => r.pageID === page.id && alive(r))) {
        if (table === 'marks') r.inkText = '';
        if (table === 'elements') r.text = '';
        if (table === 'recordings') r.transcript = [];
        remove(r, device);
      }
    }
    Object.assign(page, { title: '', body: '', inkText: '', checklist: [], isPurged: true });
    delete page.cards; delete page.inkID; delete page.pdf;
    touch(page, device);
  }
}

/** Archivos que los demás dispositivos necesitan, por tipo. */
export function liveBlobs(lib) {
  const live = p => lib.pages[p] && !lib.pages[p].stamp.isDeleted;
  const set = list => [...new Set(list.filter(Boolean))].sort();
  const images = all(lib.elements).filter(e => alive(e) && live(e.pageID)).flatMap(e => [e.fileID, e.originalFileID]);
  for (const n of all(lib.notebooks).filter(alive)) images.push(n.cover);
  for (const p of all(lib.pages).filter(p => !p.stamp.isDeleted)) for (const c of p.cards ?? []) images.push(c.frontImage, c.backImage);
  return {
    drawing: set([...all(lib.pages).map(p => p.inkID), ...all(lib.marks).filter(alive).map(m => m.inkID)]),
    pdf: set(livePages(lib).map(p => p.pdf?.fileID)),
    m4a: set(all(lib.recordings).filter(r => alive(r) && live(r.pageID)).map(r => r.fileID)),
    img: set(images),
  };
}

export const fold = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** Todo lo que se puede leer de una página: texto, documentos, objetos, transcripciones y lista. */
export function pageText(lib, page, documentText = () => '') {
  const rest = ['marks', 'elements', 'recordings'].flatMap(t => all(lib[t]).filter(r => r.pageID === page.id && alive(r))
    .map(r => r.inkText ?? r.text ?? (r.transcript ?? []).map(l => l.text).join(' ')));
  return [page.title, page.body, page.inkText, documentText(page), ...rest, ...page.checklist.map(c => c.text)].filter(Boolean).join('\n');
}

export function search(lib, query, documentText = () => '') {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return livePages(lib).filter(page => {
    const text = fold(pageText(lib, page, documentText));
    return words.every(w => text.includes(w));
  }).sort((a, b) => compare(b.stamp.updatedAt, a.stamp.updatedAt));
}

export const tagsOf = page => [...new Set([...(page.title + '\n' + page.body).matchAll(/(?<![\p{L}\p{N}_&/])#(\p{L}[\p{L}\p{N}_-]*)/gu)].map(m => m[1].toLowerCase()))];

/** Líneas marcadas al inicio: ☐ ☑ ❗ ❓ */
export const markedLines = lib => livePages(lib).flatMap(page => page.body.split('\n')
  .map((line, index) => ({ page, index, line })).filter(x => /^\s*[☐☑❗❓★?]/u.test(x.line)));

export function markdownFor(page) {
  const parts = [`# ${page.title}`];
  if (page.body) parts.push(page.body);
  if (page.checklist.length) parts.push(page.checklist.map(c => `- [${c.isDone ? 'x' : ' '}] ${c.text}`).join('\n'));
  if (page.inkText) parts.push('---\n' + page.inkText);
  return parts.join('\n\n') + '\n';
}

export function expandSnippet(text, spanish = true, date = new Date()) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const bodies = spanish ? {
    '/meeting': `## Reunión ${day}\nAsistentes: \nTemas: \nAcuerdos: \n`, '/action': '- [ ] Acción — responsable: , fecha: \n',
    '/summary': '## Resumen\n', '/decision': `**Decisión (${day}):** `,
  } : {
    '/meeting': `## Meeting ${day}\nAttendees: \nTopics: \nAgreements: \n`, '/action': '- [ ] Action — owner: , due: \n',
    '/summary': '## Summary\n', '/decision': `**Decision (${day}):** `,
  };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length - 1; i++) {
    const body = bodies[lines[i].trim().toLowerCase()];
    if (body) { lines.splice(i, 2, body + lines[i + 1]); return lines.join('\n'); }
  }
  return null;
}

/** Repaso espaciado, igual que StudyCard.review. grade: 'again' | 'good' | 'easy' */
export function review(card, grade) {
  if (grade === 'again') { card.interval = 0; card.ease = Math.max(1.3, card.ease - 0.2); }
  else if (grade === 'good') card.interval = card.interval === 0 ? 1 : Math.round(card.interval * card.ease);
  else { card.ease += 0.15; card.interval = card.interval === 0 ? 3 : Math.round(card.interval * card.ease * 1.3); }
  card.due = now() + (card.interval === 0 ? 600 : card.interval * 86400);
}
export const hashBytes = sha256;
