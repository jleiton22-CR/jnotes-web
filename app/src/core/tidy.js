// «Igualar mi letra» (Restyle en Strokes.swift): nivela cada renglón y acerca la inclinación y la altura
// de las palabras a las propias, sin cambiar las letras. Puntos [x, y]; cambios [a, b, c, d, tx, ty].

const apply = ([a, b, c, d, tx, ty], [x, y]) => [a * x + c * y + tx, b * x + d * y + ty];
const then = ([a, b, c, d, x, y], o) => [a * o[0] + b * o[2], a * o[1] + b * o[3], c * o[0] + d * o[2], c * o[1] + d * o[3], x * o[0] + y * o[2] + o[4], x * o[1] + y * o[3] + o[5]];
const median = values => {
  const s = [...values].sort((a, b) => a - b), n = s.length;
  return !n ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const box = strokes => {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const s of strokes) for (const [x, y] of s) { left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y); }
  return { x: left, y: top, width: right - left, height: bottom - top };
};
/** Cuánto se tumban a la derecha las partes casi verticales, por punto de altura. */
function slant(strokes) {
  const leans = [];
  for (const points of strokes) {
    let last = points[0];
    for (const p of points.slice(1)) {
      const dx = p[0] - last[0], dy = p[1] - last[1];
      if (Math.hypot(dx, dy) < 3) continue;
      if (Math.abs(dy) > Math.abs(dx) * 1.2) leans.push(-dx / dy);
      last = p;
    }
  }
  return leans.length < 3 ? null : median(leans);
}
/** Los trazos en renglones de arriba abajo, y cada renglón en palabras de izquierda a derecha. */
function layout(strokes) {
  const boxes = strokes.map(s => box([s]));
  const height = Math.max(8, median(boxes.map(b => b.height).filter(h => h > 4)));
  const middle = i => boxes[i].y + boxes[i].height / 2;
  const lines = [];
  for (const i of boxes.map((_, i) => i).sort((a, b) => middle(a) - middle(b))) {
    const last = lines.at(-1);
    if (last && Math.abs(middle(i) - last.middle) < height * 0.9) { last.members.push(i); last.middle += (middle(i) - last.middle) / last.members.length; }
    else lines.push({ middle: middle(i), members: [i] });
  }
  return lines.map(line => {
    const words = [];
    let right = -Infinity;
    for (const i of line.members.sort((a, b) => boxes[a].x - boxes[b].x)) {
      if (boxes[i].x - right > height * 0.5 || !words.length) words.push([i]); else words.at(-1).push(i);
      right = Math.max(right, boxes[i].x + boxes[i].width);
    }
    return words;
  });
}
/** Un cambio por trazo, en el orden dado. */
export function tidy(strokes) {
  const result = strokes.map(() => [1, 0, 0, 1, 0, 0]);
  if (!strokes.length || strokes.some(s => !s.length)) return result;
  const now = [...strokes];
  const change = (i, by) => { result[i] = then(result[i], by); now[i] = now[i].map(p => apply(by, p)); };
  /** Dónde apoya una palabra: la mediana de los bajos de sus trazos, que una sola cola no mueve. */
  const rest = word => median(word.map(i => { const b = box([now[i]]); return b.y + b.height; }));
  const own = slant(strokes);
  for (const line of layout(strokes)) {
    if (line.length > 1) {
      const marks = line.map(word => { const b = box(word.map(i => now[i])); return [b.x + b.width / 2, rest(word)]; });
      const mx = marks.reduce((n, m) => n + m[0], 0) / marks.length, my = marks.reduce((n, m) => n + m[1], 0) / marks.length;
      const spread = marks.reduce((n, m) => n + (m[0] - mx) ** 2, 0);
      const slope = spread > 0 ? marks.reduce((n, m) => n + (m[0] - mx) * (m[1] - my), 0) / spread : 0;
      if (Math.abs(slope) < 0.25) {
        const angle = -Math.atan(slope), c = Math.cos(angle), s = Math.sin(angle);
        const turn = [c, s, -s, c, mx - c * mx + s * my, my - s * mx - c * my];
        for (const i of line.flat()) change(i, turn);
      }
    }
    const baseline = median(line.map(rest));
    const usual = median(line.map(word => box(word.map(i => now[i])).height));
    for (const word of line) {
      const ofWord = word.map(i => now[i]), area = box(ofWord), lean = own === null ? null : slant(ofWord);
      if (lean !== null) {
        const by = Math.min(0.35, Math.max(-0.35, own - lean)), at = rest(word);
        for (const i of word) change(i, [1, 0, -by, 1, by * at, 0]);
      }
      // A medio camino de la altura usual: las mayúsculas y las letras altas siguen más altas.
      const factor = area.height > 4 && line.length > 1 ? Math.min(1.18, Math.max(0.85, 1 + (usual / area.height - 1) * 0.5)) : 1;
      const size = [factor, 0, 0, factor, area.x * (1 - factor), rest(word) * (1 - factor)];
      for (const i of word) change(i, size);
      const drop = baseline - rest(word);
      if (Math.abs(drop) < Math.max(usual, 8)) for (const i of word) change(i, [1, 0, 0, 1, 0, drop]);
    }
  }
  return result;
}

/** «Suavizar»: media móvil con más peso en el centro; los extremos no se mueven (Smoothing en el Mac). */
export function smoothed(points, radius = 8) {
  return points.length < 3 ? points : points.map((p, i) => {
    const reach = Math.min(radius, i, points.length - 1 - i);
    let x = 0, y = 0, total = 0;
    for (let j = i - reach; j <= i + reach; j++) { const w = reach + 1 - Math.abs(j - i); x += points[j].x * w; y += points[j].y * w; total += w; }
    return { ...p, x: x / total, y: y / total };
  });
}
/** «Enderezar el renglón»: cuánto subir o bajar cada caja para quitarle la pendiente. */
export function straightened(boxes) {
  if (boxes.length < 3) return boxes.map(() => 0);
  const xs = boxes.map(b => b.x + b.width / 2), ys = boxes.map(b => b.y + b.height / 2);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const spread = xs.reduce((n, x) => n + (x - mx) ** 2, 0);
  if (!spread) return boxes.map(() => 0);
  const slope = xs.reduce((n, x, i) => n + (x - mx) * (ys[i] - my), 0) / spread;
  return xs.map(x => -slope * (x - mx));
}
