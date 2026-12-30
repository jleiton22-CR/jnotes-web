// Las cuentas para cambiar de tamaño, girar y pegar lo elegido con el lazo, como Selection.swift.

export const IDENTITY = [1, 0, 0, 1, 0, 0];
export const moveBy = (dx, dy) => [1, 0, 0, 1, dx, dy];
export const scaleAbout = (p, f) => [f, 0, 0, f, p.x * (1 - f), p.y * (1 - f)];
export const turnAbout = (p, radians) => {
  const c = Math.cos(radians), s = Math.sin(radians);
  return [c, s, -s, c, p.x - c * p.x + s * p.y, p.y - s * p.x - c * p.y];
};

/** Cuánto más grande o más chico, al arrastrar una esquina respecto a la opuesta. */
export function scaleFactor(anchor, from, to) {
  const before = Math.hypot(from.x - anchor.x, from.y - anchor.y);
  if (!(before > 0)) return 1;
  return Math.min(8, Math.max(0.2, Math.hypot(to.x - anchor.x, to.y - anchor.y) / before));
}

/** Radianes girados alrededor del centro; se ajusta a octavos de vuelta cuando queda cerca. */
export function turnAngle(center, from, to) {
  let angle = Math.atan2(to.y - center.y, to.x - center.x) - Math.atan2(from.y - center.y, from.x - center.x);
  if (angle > Math.PI) angle -= 2 * Math.PI;
  if (angle < -Math.PI) angle += 2 * Math.PI;
  const eighth = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  return Math.abs(angle - eighth) < 3 * Math.PI / 180 ? eighth : angle;
}

export function scaledElement(e, factor, anchor) {
  const next = { ...e, x: anchor.x + (e.x - anchor.x) * factor, y: anchor.y + (e.y - anchor.y) * factor, width: e.width * factor, height: e.height * factor, fontSize: e.fontSize * factor };
  if (e.lineHeight) next.lineHeight = e.lineHeight * factor;
  return next;
}

export function turnedElement(e, radians, center) {
  const dx = e.x + e.width / 2 - center.x, dy = e.y + e.height / 2 - center.y;
  const next = { ...e, x: center.x + dx * Math.cos(radians) - dy * Math.sin(radians) - e.width / 2, y: center.y + dx * Math.sin(radians) + dy * Math.cos(radians) - e.height / 2 };
  let degrees = ((e.angle ?? 0) + radians * 180 / Math.PI) % 360;
  if (degrees < 0) degrees += 360;
  next.angle = degrees < 0.01 || degrees > 359.99 ? undefined : degrees;
  return next;
}

/** La caja derecha que envuelve un objeto; crece si está girado. */
export function covered(e) {
  const a = (e.angle ?? 0) * Math.PI / 180;
  const width = Math.abs(e.width * Math.cos(a)) + Math.abs(e.height * Math.sin(a));
  const height = Math.abs(e.width * Math.sin(a)) + Math.abs(e.height * Math.cos(a));
  return { x: e.x + (e.width - width) / 2, y: e.y + (e.height - height) / 2, width, height };
}

export function union(boxes) {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y };
}

/** Cuánto mover una caja para que no salga por arriba ni por la izquierda; con `sheet`, dentro de la hoja. */
export function shift(box, sheet) {
  const axis = (start, length, limit) => Math.max(0, limit === undefined ? start : Math.min(start, limit - length)) - start;
  return { x: axis(box.x, box.width, sheet?.width), y: axis(box.y, box.height, sheet?.height) };
}

/** Los conectores que unen dos de los elegidos van con ellos; los que pierden un extremo, no. */
export function withConnectors(chosen, page) {
  const ids = new Set(chosen.map(e => e.id));
  const lines = page.filter(l => !ids.has(l.id) && l.ends?.length === 2 && l.ends.every(end => ids.has(end)));
  return [...chosen, ...lines].filter(e => e.ends?.every(end => ids.has(end)) ?? true);
}

/** Objetos nuevos como los copiados; los conectores (al final) siguen uniendo la pareja nueva. */
export function pasted(elements, page, by, { id, stamp, now }) {
  const names = new Map(elements.map(e => [e.id, id()]));
  return [...elements].sort((a, b) => !!a.ends - !!b.ends).map(e => {
    const copy = { ...structuredClone(e), id: names.get(e.id), pageID: page, stamp: stamp(), createdAt: e.ends ? now - 0.001 : now, isLocked: false, x: e.x + by.x, y: e.y + by.y };
    delete copy.pdfIndex;
    if (e.ends) copy.ends = e.ends.map(end => names.get(end));
    return copy;
  });
}

/** Los elegidos delante o detrás de todo lo demás de su página, en su orden: [id, {createdAt}] de lo que cambia. */
export function stacked(chosen, page, front) {
  const moving = chosen.filter(e => !e.ends).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  const ids = new Set(moving.map(e => e.id));
  const others = page.filter(e => !ids.has(e.id)).map(e => e.createdAt);
  if (!moving.length || !others.length) return [];
  const edge = front ? Math.max(...others) : Math.min(...others);
  if (moving.every(e => (front ? e.createdAt > edge : e.createdAt < edge))) return [];
  return moving.map((e, i) => [e.id, { createdAt: edge + (front ? i + 1 : i - moving.length) * 0.001 }]);
}
