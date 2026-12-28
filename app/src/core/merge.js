// Port de Merge.swift: determinista y conmutativo.
import { canonical, TABLES, touch } from './model.js';
import { sha256, uuidFromHash } from './sha256.js';

export function compareVersions(a, b) {
  let smaller = false, bigger = false;
  for (const key of new Set([...Object.keys(a.counters), ...Object.keys(b.counters)])) {
    const x = a.counters[key] ?? 0, y = b.counters[key] ?? 0;
    if (x < y) smaller = true;
    if (x > y) bigger = true;
  }
  return smaller && bigger ? 'concurrent' : smaller ? 'before' : bigger ? 'after' : 'equal';
}

const same = (a, b) => canonical(a ?? null) === canonical(b ?? null);
const FIELDS = {
  notebooks: ['title', 'primaryLocale', 'color', 'icon', 'isLocked', 'folder', 'cover', 'vault', 'order'],
  sections: ['title', 'notebookID', 'primaryLocale', 'color', 'sealed', 'order', 'group', 'vault'],
  marks: ['pageID', 'pageIndex', 'inkID'],
  pages: ['title', 'body', 'checklist', 'inkID', 'ink', 'pdf', 'isFavorite', 'colorLabel', 'isBoard', 'paper', 'tint', 'lineScale', 'sheet', 'sectionID', 'parentPageID', 'primaryLocale', 'sealed', 'order'],
  recordings: ['pageID', 'fileID', 'transcript', 'title'],
};

export function sameContent(table, a, b) {
  if (a.stamp.isDeleted !== b.stamp.isDeleted) return false;
  if (table === 'elements') return same({ ...a, stamp: null }, { ...b, stamp: null });
  if (table === 'pages') {
    const cards = p => (p.cards ?? []).map(c => [c.front, c.back, c.frontImage ?? '', c.backImage ?? '']);
    if (!same(cards(a), cards(b))) return false;
  }
  return FIELDS[table].every(f => same(a[f], b[f]));
}

function keepVault(winner, loser) {
  if (!loser) return winner;
  if (!winner) return loser;
  const earlier = {};
  for (const keys of [...(winner.earlier ?? []), ...(loser.earlier ?? []), loser]) {
    if (keys.keyID !== winner.keyID) { const copy = { ...keys }; delete copy.earlier; earlier[copy.keyID] = copy; }
  }
  const result = { ...winner };
  const list = Object.keys(earlier).sort().map(k => earlier[k]);
  if (list.length) result.earlier = list; else delete result.earlier;
  return result;
}

function keeping(table, winner, loser) {
  if (table !== 'notebooks' && table !== 'sections') return winner;
  const result = { ...winner };
  const vault = keepVault(winner.vault, loser.vault);
  if (vault) result.vault = vault;
  if (table === 'notebooks' && !winner.vault && loser.vault) {
    if (loser.isLocked === undefined) delete result.isLocked; else result.isLocked = loser.isLocked;
  }
  return result;
}

function prefers(a, b) {
  if (a.stamp.isDeleted !== b.stamp.isDeleted) return !a.stamp.isDeleted;
  if (a.stamp.updatedAt !== b.stamp.updatedAt) return a.stamp.updatedAt > b.stamp.updatedAt;
  if (a.stamp.deviceID !== b.stamp.deviceID) return a.stamp.deviceID > b.stamp.deviceID;
  return sha256(canonical(a)) > sha256(canonical(b));
}

function conflictCopy(table, loser, id) {
  if (table === 'pages' && !loser.stamp.isDeleted && !loser.pdf) return { ...structuredClone(loser), id, title: loser.title + ' ⚠︎' };
  if (table === 'marks' && !loser.stamp.isDeleted && loser.inkID) return { ...structuredClone(loser), id };
  return null;
}

export function mergeRecords(table, a, b) {
  const order = compareVersions(a.stamp.version, b.stamp.version);
  if (order === 'after') return { winner: keeping(table, a, b) };
  if (order === 'before') return { winner: keeping(table, b, a) };
  const counters = { ...a.stamp.version.counters };
  for (const [k, v] of Object.entries(b.stamp.version.counters)) counters[k] = Math.max(counters[k] ?? 0, v);
  const [win, lose] = prefers(a, b) ? [a, b] : [b, a];
  const winner = structuredClone(keeping(table, win, lose));
  winner.stamp.version = { counters };
  if (sameContent(table, a, b)) return { winner };
  return { winner, conflict: conflictCopy(table, lose, uuidFromHash(lose.id + sha256(canonical(lose)))) };
}

/** Fusiona `remote` dentro de `local`. Devuelve true si `local` cambió. */
export function mergeLibrary(local, remote) {
  let changed = false;
  for (const table of TABLES) {
    for (const [id, theirs] of Object.entries(remote[table])) {
      const mine = local[table][id];
      if (!mine) { local[table][id] = theirs; changed = true; continue; }
      const { winner, conflict } = mergeRecords(table, mine, theirs);
      if (canonical(winner) !== canonical(mine)) { local[table][id] = winner; changed = true; }
      if (conflict && !local[table][conflict.id]) { local[table][conflict.id] = conflict; changed = true; }
    }
  }
  // Una página viva reactiva su sección y su libreta borradas.
  for (const page of Object.values(local.pages)) {
    const section = local.sections[page.sectionID];
    if (!page.stamp.isDeleted && section?.stamp.isDeleted) { section.stamp.isDeleted = false; changed = true; }
  }
  for (const section of Object.values(local.sections)) {
    const notebook = local.notebooks[section.notebookID];
    if (!section.stamp.isDeleted && notebook?.stamp.isDeleted) { notebook.stamp.isDeleted = false; changed = true; }
  }
  return changed;
}
export { touch };
