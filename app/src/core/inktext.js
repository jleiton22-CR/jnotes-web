/** Las palabras reconocidas, en renglones con su caja, de arriba abajo y de izquierda a derecha. */
export function inkRows(words) {
  const lines = [];
  for (const word of [...words].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const center = word.y + word.height / 2, line = lines.at(-1);
    if (line && center < line.bottom) { line.words.push(word); line.bottom = Math.max(line.bottom, word.y + word.height * 0.8); }
    else lines.push({ words: [word], bottom: word.y + word.height * 0.8 });
  }
  return lines.map(({ words }) => {
    words.sort((a, b) => a.x - b.x);
    const x = words[0].x, y = Math.min(...words.map(w => w.y));
    return { text: words.map(w => w.text).join(' '), x, y, width: Math.max(...words.map(w => w.x + w.width)) - x, height: Math.max(...words.map(w => w.y + w.height)) - y };
  });
}
export const inkLines = words => inkRows(words).map(line => line.text).join('\n');

/**
 * El reconocedor de Windows se salta el «=»: se busca por su forma, dos rayas horizontales parecidas una sobre otra.
 * Cada trazo es una lista de [x, y]. Devuelve cada signo como una palabra, con los trazos que lo forman.
 */
export function equalsSigns(strokes) {
  const flat = strokes.flatMap((points, index) => {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys), width = Math.max(...xs) - x, height = Math.max(...ys) - y;
    return width >= 8 && height <= width * 0.3 ? [{ index, x, y: y + height / 2, width }] : [];
  }).sort((a, b) => a.y - b.y);
  const used = new Set();
  return flat.flatMap(top => {
    if (used.has(top.index)) return [];
    const under = flat.find(b => {
      if (b === top || used.has(b.index)) return false;
      const wide = Math.max(top.width, b.width), narrow = Math.min(top.width, b.width), gap = b.y - top.y;
      return gap > 0 && gap <= wide * 0.9 && wide <= narrow * 1.8 && Math.min(top.x + top.width, b.x + b.width) - Math.max(top.x, b.x) >= narrow * 0.6;
    });
    if (!under) return [];
    used.add(top.index).add(under.index);
    const x = Math.min(top.x, under.x), width = Math.max(top.x + top.width, under.x + under.width) - x;
    // Cuadrada y centrada, para que caiga en el renglón de las cifras que la rodean.
    return [{ text: '=', x, y: (top.y + under.y) / 2 - width / 2, width, height: width, strokes: [top.index, under.index] }];
  });
}

/** El reconocedor confunde cifras con letras; en un renglón con «=» y algún número se devuelven a cifras. */
export function mathText(line) {
  if (!/[=﹦]/.test(line) || !/\d/.test(line)) return line;
  return line.replace(/﹦/g, '=').replace(/[—–_]/g, '-').replace(/[Oo]/g, '0').replace(/[lI|]/g, '1');
}
