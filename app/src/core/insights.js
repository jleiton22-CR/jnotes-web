// Temas parecidos y citas del chat, como Insights.swift y PageTools.swift.
import { isEncrypted } from './vault.js';

const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Parejas de páginas abiertas que comparten palabras poco comunes (TF-IDF, coseno). */
export function similarPages(lib, limit = 12, atLeast = 0.2) {
  const open = Object.values(lib.pages).filter(page => {
    const section = lib.sections[page.sectionID], notebook = section && lib.notebooks[section.notebookID];
    return !page.stamp.isDeleted && !page.sealed && notebook && !notebook.stamp.isDeleted && !notebook.isLocked && !isEncrypted(notebook);
  }).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const counts = open.map(page => {
    const words = new Map();
    for (const word of fold(`${page.title} ${page.body} ${page.inkText ?? ''}`).split(/\P{L}+/u)) {
      if ([...word].length > 3) words.set(word, (words.get(word) ?? 0) + 1);
    }
    return words;
  });
  const spread = new Map();
  for (const page of counts) for (const word of page.keys()) spread.set(word, (spread.get(word) ?? 0) + 1);
  // Una palabra que está en todas las páginas no dice nada de ninguna.
  const weights = counts.map(page => new Map([...page].map(([word, n]) => [word, n * Math.log((counts.length + 1) / spread.get(word))]).filter(x => x[1] > 0)));
  const lengths = weights.map(page => Math.sqrt([...page.values()].reduce((n, w) => n + w * w, 0)));
  const holders = new Map();
  weights.forEach((page, i) => { if (page.size >= 5) for (const word of page.keys()) holders.set(word, [...(holders.get(word) ?? []), i]); });
  const found = [];
  weights.forEach((page, i) => {
    if (page.size < 5) return;
    const shared = new Map();
    for (const [word, weight] of page) for (const other of holders.get(word) ?? []) {
      if (other > i) shared.set(other, (shared.get(other) ?? 0) + weight * weights[other].get(word));
    }
    for (const [other, sum] of shared) {
      const score = sum / (lengths[i] * lengths[other]);
      if (score < atLeast) continue;
      const theirs = weights[other];
      const words = [...page.keys()].filter(w => theirs.has(w)).sort((a, b) => page.get(b) * theirs.get(b) - page.get(a) * theirs.get(a));
      if (words.length >= 3) found.push({ first: open[i], second: open[other], score, words: words.slice(0, 5) });
    }
  });
  const id = pair => pair.first.id + pair.second.id;
  return found.sort((a, b) => b.score - a.score || (id(a) < id(b) ? -1 : 1)).slice(0, limit);
}

/** Los renglones de la nota, numerados para que la respuesta diga de dónde sale cada cosa. */
export function passages(text) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 80);
}
export const numbered = list => list.map((line, i) => `[${i + 1}] ${line}`).join('\n');
/** Los renglones que la respuesta cita como [n], hasta cinco. */
export function cited(answer, list) {
  const found = [...answer.matchAll(/\[(\d+)\]/g)].map(m => Number(m[1])).filter(n => n >= 1 && n <= list.length);
  return [...new Set(found)].sort((a, b) => a - b).slice(0, 5).map(n => `[${n}] ${list[n - 1]}`);
}
