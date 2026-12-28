// Gestos de escritura: formas, tachar para borrar y rodear. Igual que Shapes.swift, Strokes.swift y CardsAndMath.swift.
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const length = p => p.slice(1).reduce((n, q, i) => n + distance(p[i], q), 0);
const stray = (p, a, b) => {
  const chord = Math.max(distance(a, b), 0.001);
  return p.length ? Math.max(...p.map(q => Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / chord)) : 0;
};
const box = p => {
  const xs = p.map(q => q.x), ys = p.map(q => q.y);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

function corners(p, tolerance) {
  const simplified = q => {
    const a = q[0], b = q.at(-1);
    if (q.length <= 2) return q;
    let far = 0, most = 0;
    for (let i = 1; i < q.length - 1; i++) {
      const d = a.x === b.x && a.y === b.y ? distance(a, q[i]) : stray([q[i]], a, b);
      if (d > most) { most = d; far = i; }
    }
    if (most <= tolerance) return [a, b];
    return [...simplified(q.slice(0, far + 1)).slice(0, -1), ...simplified(q.slice(far))];
  };
  const points = simplified(p).slice(0, -1);
  if (points.length > 3 && stray([points[0]], points.at(-1), points[1]) <= tolerance) points.shift();
  return points.length;
}

/** null si es escritura; si no {kind, from?, to?}. */
export function guess(p) {
  if (p.length <= 5) return null;
  const first = p[0], last = p.at(-1), { width, height } = box(p);
  const side = Math.max(width, height), total = length(p);
  if (side < 60) return null;
  if (distance(first, last) < total * 0.15 && Math.min(width, height) >= 30) {
    let area = 0;
    p.forEach((a, i) => { const b = p[i + 1] ?? first; area += a.x * b.y - b.x * a.y; });
    const fill = Math.abs(area) / 2 / (width * height);
    if (!(total > (width + height) * 1.3 && total < (width + height) * 2.6)) return null;
    if (fill < 0.68 && corners([...p, first], side * 0.08) === 3) return { kind: 'triangle' };
    return fill > 0.87 ? { kind: 'rectangle' } : fill > 0.66 ? { kind: 'ellipse' } : null;
  }
  if (distance(first, last) >= 80 && stray(p, first, last) < distance(first, last) * 0.06 && total < distance(first, last) * 1.15) return { kind: 'line', from: first, to: last };
  let tip = 0;
  p.forEach((q, i) => { if (distance(q, first) > distance(p[tip], first)) tip = i; });
  const shaft = p.slice(0, tip + 1), chord = distance(first, p[tip]), head = p.slice(tip);
  if (chord >= 80 && stray(shaft, first, p[tip]) < chord * 0.08 && length(head) > chord * 0.08 && length(head) < chord
      && head.every(q => distance(q, p[tip]) < chord * 0.45)) return { kind: 'arrow', from: first, to: p[tip] };
  return null;
}

/** Una «V» dibujada aparte en un extremo convierte la línea en flecha. */
export function arrowHead(head, a, b) {
  const size = distance(a, b);
  if (!(head.length > 3 && length(head) < size * 1.2 && head.every(q => Math.min(distance(q, a), distance(q, b)) < size * 0.4))) return null;
  for (const [start, end] of [[a, b], [b, a]]) {
    if (Math.min(...head.map(q => distance(q, end))) >= 24) continue;
    if ([head[0], head.at(-1)].every(q => distance(q, start) < size - 4 && distance(q, end) > 8)) return { kind: 'arrow', from: start, to: end };
  }
  return null;
}

export function isScribble(points) {
  if (points.length <= 12) return false;
  const { width, height } = box(points);
  const values = points.map(p => (width >= height ? p.x : p.y)), span = Math.max(width, height);
  if (span <= 20) return false;
  let turns = 0, direction = 0, anchor = values[0];
  for (const value of values.slice(1)) {
    if (Math.abs(value - anchor) <= span * 0.15) continue;
    const next = value > anchor ? 1 : -1;
    if (direction && next !== direction) turns++;
    direction = next;
    anchor = value;
  }
  return turns >= 4 && length(points) > span * 4;
}

export function isClosedLoop(points) {
  if (points.length <= 8) return false;
  const { width, height } = box(points);
  return width > 30 && height > 30 && distance(points[0], points.at(-1)) < Math.max(width, height) * 0.25;
}

export function inside(polygon, p) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}

/** Puntos cada `step` puntos de página, como los que recibe la app de Mac. */
export function resample(points, step = 4) {
  if (points.length < 2) return points.map(({ x, y }) => ({ x, y }));
  const out = [{ x: points[0].x, y: points[0].y }];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], d = distance(a, b);
    let at = step - carry;
    for (; at <= d; at += step) out.push({ x: a.x + (b.x - a.x) * at / d, y: a.y + (b.y - a.y) * at / d });
    carry = d - (at - step);
  }
  const last = points.at(-1);
  if (distance(out.at(-1), last) > 0.01) out.push({ x: last.x, y: last.y });
  return out;
}

/** La forma como la guardan el iPhone y el Mac: marco y texto "line x1 y1 x2 y2". */
export function shapeElement(shape, bounds) {
  if (!shape.from) return { ...bounds, shape: shape.kind };
  const { from: a, to: b } = shape;
  const x = Math.min(a.x, b.x) - 12, y = Math.min(a.y, b.y) - 12, width = Math.abs(b.x - a.x) + 24, height = Math.abs(b.y - a.y) + 24;
  const ends = [(a.x - x) / width, (a.y - y) / height, (b.x - x) / width, (b.y - y) / height];
  return { x, y, width, height, shape: `${shape.kind} ${ends.map(n => n.toFixed(3)).join(' ')}` };
}

/** "RRGGBB", o nada para el negro y blanco del bolígrafo normal. */
export function shapeColor([r, g, b]) {
  if (Math.max(r, g, b) < 0.1 || Math.min(r, g, b) > 0.9) return undefined;
  return [r, g, b].map(v => Math.trunc(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
