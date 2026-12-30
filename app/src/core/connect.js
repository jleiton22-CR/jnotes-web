// Port de Connect.swift y ShapeHit (Toolbox.swift): conectores, guías, punta del lápiz y tamaños de hoja.
import { covered } from './selection.js';
const boxOf = e => ({ x: e.x, y: e.y, width: e.width, height: e.height });

function anchor(b, side) {
  return side === 'left' ? [b.x, b.y + b.height / 2] : side === 'right' ? [b.x + b.width, b.y + b.height / 2]
    : side === 'top' ? [b.x + b.width / 2, b.y] : [b.x + b.width / 2, b.y + b.height];
}
/** El lado de la caja más cercano a un punto dado en fracciones de ella. */
export function sideAt(u, v) {
  return [['left', u], ['right', 1 - u], ['top', v], ['bottom', 1 - v]].reduce((best, x) => (x[1] < best[1] ? x : best))[0];
}
/** Dónde cae un punto en el borde de una caja, en fracciones: cualquier punto, no solo el centro de un lado. */
export function anchorOn(box, x, y) {
  let u = Math.min(1, Math.max(0, (x - box.x) / Math.max(box.width, 1))), v = Math.min(1, Math.max(0, (y - box.y) / Math.max(box.height, 1)));
  const side = sideAt(u, v);
  if (side === 'left') u = 0; else if (side === 'right') u = 1; else if (side === 'top') v = 0; else v = 1;
  return [u, v];
}
const NORMAL = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
function cubic(s, c1, c2, e, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, r = 1 - t;
    return [0, 1].map(k => r * r * r * s[k] + 3 * r * r * t * c1[k] + 3 * r * t * t * c2[k] + t * t * t * e[k]);
  });
}
/**
 * Los puntos del camino de una caja a otra. Sin anclas sale y llega por los lados enfrentados;
 * `bend` tira de su mitad y `curved` lo hace una curva suave de 25 puntos.
 */
export function connectorPath(a, b, { anchors, bend, curved } = {}) {
  const across = (b.x + b.width / 2) - (a.x + a.width / 2), down = (b.y + b.height / 2) - (a.y + a.height / 2);
  const flat = Math.abs(across) >= Math.abs(down);
  const end = (box, i, fallback) => {
    if (anchors?.length === 4 && anchors[i] >= 0 && anchors[i + 1] >= 0) {
      const u = anchors[i], v = anchors[i + 1];
      return [[box.x + box.width * u, box.y + box.height * v], sideAt(u, v)];
    }
    return [anchor(box, fallback), fallback];
  };
  const [start, out] = end(a, 0, flat ? (across >= 0 ? 'right' : 'left') : (down >= 0 ? 'bottom' : 'top'));
  const [finish, into] = end(b, 2, flat ? (across >= 0 ? 'left' : 'right') : (down >= 0 ? 'top' : 'bottom'));
  const dx = bend?.length === 2 ? bend[0] : 0, dy = bend?.length === 2 ? bend[1] : 0;
  if (curved) {
    const reach = (p, q) => Math.max(30, Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);
    const off = (p, side, by) => [p[0] + NORMAL[side][0] * by, p[1] + NORMAL[side][1] * by];
    const whole = reach(start, finish);
    const plain = cubic(start, off(start, out, whole), off(finish, into, whole), finish, 24);
    if (!dx && !dy) return plain;
    // Dos mitades por el punto del que se tiró: los extremos siguen saliendo de frente.
    const middle = [plain[12][0] + dx, plain[12][1] + dy];
    const length = Math.max(Math.hypot(finish[0] - start[0], finish[1] - start[1]), 1);
    const along = [(finish[0] - start[0]) / length, (finish[1] - start[1]) / length];
    const first = reach(start, middle), second = reach(middle, finish);
    return [...cubic(start, off(start, out, first), [middle[0] - along[0] * first / 2, middle[1] - along[1] * first / 2], middle, 12),
      ...cubic(middle, [middle[0] + along[0] * second / 2, middle[1] + along[1] * second / 2], off(finish, into, second), finish, 12).slice(1)];
  }
  const outFlat = out === 'left' || out === 'right', intoFlat = into === 'left' || into === 'right';
  if (outFlat && intoFlat) {
    // Dos extremos en el mismo lado lo rodean.
    const middle = (out === into ? (out === 'right' ? Math.max(start[0], finish[0]) + 40 : Math.min(start[0], finish[0]) - 40) : (start[0] + finish[0]) / 2) + dx;
    return [start, [middle, start[1]], [middle, finish[1]], finish];
  }
  if (!outFlat && !intoFlat) {
    const middle = (out === into ? (out === 'bottom' ? Math.max(start[1], finish[1]) + 40 : Math.min(start[1], finish[1]) - 40) : (start[1] + finish[1]) / 2) + dy;
    return [start, [start[0], middle], [finish[0], middle], finish];
  }
  const corner = outFlat ? [finish[0], start[1]] : [start[0], finish[1]];
  if (!dx && !dy) return [start, corner, finish];
  const pulled = [corner[0] + dx, corner[1] + dy];
  return outFlat ? [start, [pulled[0], start[1]], pulled, [finish[0], pulled[1]], finish] : [start, [start[0], pulled[1]], pulled, [pulled[0], finish[1]], finish];
}
/** La mitad del camino, donde va el punto que lo dobla. */
export function middleOf(points) {
  if (points.length === 25) return points[12];
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = lengths.reduce((n, l) => n + l, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) return [0, 1].map(k => points[i][k] + (points[i + 1][k] - points[i][k]) * left / lengths[i]);
    left -= lengths[i];
  }
  return points[0] ?? [0, 0];
}
/** Marco y texto "elbow x1 y1 x2 y2…" (fracciones del marco), como los guarda el Mac. `how`: el propio conector. */
export function connectorShape(a, b, how) {
  // Una caja girada se une por el borde de la caja recta que la envuelve.
  const points = connectorPath(covered(a), covered(b), how), xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(Math.max(...xs) - left, 1), height = Math.max(Math.max(...ys) - top, 1);
  return { x: left, y: top, width, height, shape: 'elbow ' + points.map(([x, y]) => ((x - left) / width).toFixed(4) + ' ' + ((y - top) / height).toFixed(4)).join(' ') };
}
export function neighbor(b, side, gap = 80) {
  const n = boxOf(b);
  if (side === 'left') n.x = Math.max(0, b.x - b.width - gap);
  else if (side === 'right') n.x = b.x + b.width + gap;
  else if (side === 'top') n.y = Math.max(0, b.y - b.height - gap);
  else n.y = b.y + b.height + gap;
  return n;
}

/** Dónde queda una caja al arrastrarla: en el borde o centro de otra cercana, o en la cuadrícula. */
export function snap(box, others, guides, grid = null, reach = 6) {
  const best = (start, length, marks) => {
    let found = null;
    for (const own of [start, start + length / 2, start + length]) {
      for (const mark of marks) if (Math.abs(mark - own) <= reach && Math.abs(mark - own) < Math.abs(found?.shift ?? Infinity)) found = { shift: mark - own, line: mark };
    }
    return found;
  };
  const result = { x: box.x, y: box.y, vertical: [], horizontal: [] };
  const xs = guides ? others.flatMap(o => [o.x, o.x + o.width / 2, o.x + o.width]) : [];
  const ys = guides ? others.flatMap(o => [o.y, o.y + o.height / 2, o.y + o.height]) : [];
  const h = best(box.x, box.width, xs), v = best(box.y, box.height, ys);
  if (h) { result.x += h.shift; result.vertical = [h.line]; } else if (grid) result.x = Math.round(box.x / grid) * grid;
  if (v) { result.y += v.shift; result.horizontal = [v.line]; } else if (grid) result.y = Math.round(box.y / grid) * grid;
  return result;
}

/** Un factor de grosor por punto, según la presión y lo afilada que sea la punta (0 a 1). */
/** Cuánto pesa la presión con la sensibilidad elegida (Nib.pressure en el Mac). Actúa aquí: escalar las fuerzas se cancela con su media. */
export const nibPressure = (set, sensitivity) => Math.min(Math.max(set + (sensitivity - 1) * 0.5, -0.4), 1);

export function nibFactors(forces, pressure, sharpness) {
  const count = forces.length, pressed = forces.filter(f => f > 0);
  const usual = pressed.length ? pressed.reduce((a, b) => a + b, 0) / pressed.length : 0;
  return forces.map((force, i) => {
    let factor = 1;
    if (usual > 0 && force > 0) factor += pressure * (Math.min(Math.max(force / usual, 0.4), 1.8) - 1);
    const span = count * 0.2;
    if (span > 1) factor *= 1 - sharpness * 0.85 * (1 - Math.min(Math.min(i, count - 1 - i) / span, 1));
    return factor;
  });
}
/** El final de un resaltado recto: horizontal o vertical cuando casi lo era. */
export function straight(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, level = Math.tan(6 * Math.PI / 180);
  if (Math.abs(dy) <= Math.abs(dx) * level) return { x: b.x, y: a.y };
  if (Math.abs(dx) <= Math.abs(dy) * level) return { x: a.x, y: b.y };
  return { x: b.x, y: b.y };
}

export const SHEETS = { a3: [1131, 1600], a4: [800, 1131], a5: [566, 800], a6: [400, 566], a7: [283, 400], letter: [823, 1065], legal: [823, 1356], tabloid: [1065, 1646] };
/** "a4" o "a4-wide" → { width, height }; null si la página no tiene bordes. */
export function sheetPoints(stored) {
  const parts = stored?.split('-').filter(Boolean) ?? [], size = SHEETS[parts[0]];
  return size ? { width: size[parts.length > 1 ? 1 : 0], height: size[parts.length > 1 ? 0 : 1] } : null;
}

/** El contorno de una figura dentro de su marco, como puntos [x, y]. */
export function outlineOf(shape, x, y, width, height, corners) {
  const place = ([px, py]) => [x + px * width, y + py * height];
  const [kind, ...rest] = shape.split(' ');
  if (kind === 'elbow') {
    const v = rest.map(Number);
    return Array.from({ length: Math.floor(v.length / 2) }, (_, i) => place([v[i * 2], v[i * 2 + 1]]));
  }
  if (kind === 'line' || kind === 'arrow') {
    const e = rest.length === 4 ? rest.map(Number) : [0.05, 0.5, 0.95, 0.5];
    return [place([e[0], e[1]]), place([e[2], e[3]])];
  }
  if (kind === 'ellipse') return Array.from({ length: 49 }, (_, i) => place([0.5 + Math.cos(i / 48 * 2 * Math.PI) / 2, 0.5 + Math.sin(i / 48 * 2 * Math.PI) / 2]));
  const own = corners?.(kind);
  return (own ? [...own, own[0]] : [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]).map(place);
}
/** Si el tramo a→b del borrador pasa a menos de `reach` del contorno. */
export function touches(outline, a, b, reach) {
  const distance = (p, u, v) => {
    const dx = v[0] - u[0], dy = v[1] - u[1], length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dy) / length)) : 0;
    return Math.hypot(p[0] - u[0] - t * dx, p[1] - u[1] - t * dy);
  };
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return outline.slice(1).some((v, i) => {
    const u = outline[i];
    if (side(a, b, u) * side(a, b, v) < 0 && side(u, v, a) * side(u, v, b) < 0) return true;
    return Math.min(distance(a, u, v), distance(b, u, v), distance(u, a, b), distance(v, a, b)) <= reach;
  });
}
