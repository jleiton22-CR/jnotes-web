// Predicción a partir de las propias notas: todo se calcula en el equipo.
const words = text => text.toLocaleLowerCase().match(/\p{L}[\p{L}'’]*/gu) ?? [];

export function buildModel(texts) {
  const count = new Map(), next = new Map();
  for (const text of texts) {
    // Una frase no sigue a través de un punto o un salto de línea.
    for (const sentence of text.split(/[.!?¡¿\n|]+/)) {
      const list = words(sentence);
      list.forEach((w, i) => {
        count.set(w, (count.get(w) ?? 0) + 1);
        for (const key of [list[i - 1], i > 1 ? list[i - 2] + ' ' + list[i - 1] : null]) {
          if (!i || !key) continue;
          const after = next.get(key) ?? new Map();
          after.set(w, (after.get(w) ?? 0) + 1);
          next.set(key, after);
        }
      });
    }
  }
  return { count, next };
}

const best = map => [...map ?? []].sort((a, b) => b[1] - a[1])[0];

/** before: el texto hasta el cursor. Devuelve lo que se puede añadir ahí. */
export function predict(model, before) {
  const sentence = before.split(/[.!?¡¿\n|]+/).at(-1);
  const partial = /[\p{L}'’]+$/u.exec(sentence)?.[0] ?? '';
  if (partial) {
    if (partial.length < 3) return [];
    const low = partial.toLocaleLowerCase(), previous = words(sentence.slice(0, -partial.length)).at(-1);
    const after = model.next.get(previous) ?? new Map();
    return [...model.count].filter(([w, n]) => n > 1 && w.length > low.length && w.startsWith(low))
      .sort((a, b) => (after.get(b[0]) ?? 0) - (after.get(a[0]) ?? 0) || b[1] - a[1])
      .slice(0, 3).map(([w]) => w.slice(low.length));
  }
  if (!/ $/.test(sentence)) return [];
  // Cómo terminar la frase: solo lo que ya se ha escrito así al menos dos veces.
  const list = words(sentence), out = [];
  while (out.length < 4 && list.length > 1) {
    const found = best(model.next.get(list.slice(-2).join(' ')));
    if (!found || found[1] < 2) break;
    out.push(found[0]);
    list.push(found[0]);
  }
  return out.length ? [out.join(' ') + ' '] : [];
}
