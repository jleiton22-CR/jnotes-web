// Lectura y escritura de PKDrawing (PencilKit): cabecera "wrd" + protobuf.
// Los trazos que Windows no toca se copian byte por byte.
import { now } from './model.js';

const HEADER = [0x77, 0x72, 0x64, 0xf0, 0x01, 0x00, 0x08, 0x00];
// Campos de cada punto, en orden: bit de la máscara y tamaño en bytes.
const POINT = [[0, 8], [1, 4], [2, 4], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [8, 2], [9, 4], [10, 2], [11, 4]];

function varint(b, at) {
  let value = 0n, shift = 0n, byte;
  do { byte = b[at++]; value |= BigInt(byte & 127) << shift; shift += 7n; } while (byte & 128);
  return [value, at];
}
export function parseMessage(b) {
  const fields = [];
  let at = 0;
  while (at < b.length) {
    const start = at;
    let key; [key, at] = varint(b, at);
    const field = Number(key >> 3n), wire = Number(key & 7n);
    let value;
    if (wire === 0) [value, at] = varint(b, at);
    else if (wire === 1) { value = b.subarray(at, at + 8); at += 8; }
    else if (wire === 5) { value = b.subarray(at, at + 4); at += 4; }
    else if (wire === 2) { let n; [n, at] = varint(b, at); value = b.subarray(at, at + Number(n)); at += Number(n); }
    else throw new Error('Dibujo no válido');
    if (at > b.length) throw new Error('Dibujo truncado');
    fields.push({ field, wire, value, raw: b.subarray(start, at) });
  }
  return fields;
}

class Writer {
  parts = [];
  bytes(u) { this.parts.push(u); return this; }
  varint(v) {
    let n = BigInt(v); const out = [];
    do { let byte = Number(n & 127n); n >>= 7n; if (n) byte |= 128; out.push(byte); } while (n);
    return this.bytes(Uint8Array.from(out));
  }
  key(field, wire) { return this.varint((field << 3) | wire); }
  int(field, v) { return this.key(field, 0).varint(v); }
  data(field, u) { return this.key(field, 2).varint(u.length).bytes(u); }
  float(field, v) { const u = new Uint8Array(4); new DataView(u.buffer).setFloat32(0, v, true); return this.key(field, 5).bytes(u); }
  double(field, v) { const u = new Uint8Array(8); new DataView(u.buffer).setFloat64(0, v, true); return this.key(field, 1).bytes(u); }
  done() {
    const out = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of this.parts) { out.set(p, at); at += p.length; }
    return out;
  }
}
const get = (fields, n) => fields.find(f => f.field === n)?.value;
const view = u => new DataView(u.buffer, u.byteOffset, u.byteLength);
const floats = (u) => parseMessage(u).map(f => view(f.value).getFloat32(0, true));
const int = v => Number(v ?? 0n);

function readPath(bytes) {
  const f = parseMessage(bytes);
  const count = int(get(f, 3)), variable = int(get(f, 4)), constant = int(get(f, 5));
  const fixed = get(f, 6) ?? new Uint8Array(), data = get(f, 7) ?? new Uint8Array();
  const fixedView = view(fixed), dataView = view(data);
  const defaults = {};
  const readInto = (p, v, bit, at) => {
    if (bit === 0) { p.x = v.getFloat32(at, true); p.y = v.getFloat32(at + 4, true); }
    else if (bit === 1) p.t = v.getFloat32(at, true);
    else if (bit === 2) p.width = v.getFloat32(at, true);
    else if (bit === 3) p.aspect = v.getUint16(at, true) / 1000;
    else if (bit === 5) p.force = v.getUint16(at, true) / 1000;
    else if (bit === 6) p.azimuth = (v.getUint16(at, true) / 65535) * 2 * Math.PI - Math.PI;
    else if (bit === 7) p.altitude = (1 - v.getUint16(at, true) / 65535) * Math.PI / 2;
    else if (bit === 8) p.opacity = v.getUint16(at, true) / 32767;
  };
  let at = 0;
  for (const [bit, size] of POINT) if (constant & (1 << bit)) { if (at + size <= fixed.length) readInto(defaults, fixedView, bit, at); at += size; }
  const stride = POINT.reduce((n, [bit, size]) => n + (variable & (1 << bit) ? size : 0), 0);
  const points = [];
  for (let i = 0, o = 0; i < count && o + stride <= data.length; i++) {
    const p = { x: 0, y: 0, t: 0, width: 4, aspect: 1, force: 0.5, azimuth: 0, altitude: Math.PI / 2, opacity: 1, ...defaults };
    for (const [bit, size] of POINT) if (variable & (1 << bit)) { readInto(p, dataView, bit, o); o += size; }
    points.push(p);
  }
  const created = get(f, 2);
  return { points, created: created ? view(created).getFloat64(0, true) : 0 };
}

export function decodeDrawing(bytes) {
  if (!bytes?.length) return { fields: [], inks: [], strokes: [] };
  if (HEADER.slice(0, 3).some((v, i) => bytes[i] !== v)) throw new Error('No es un dibujo de PencilKit');
  const fields = parseMessage(bytes.subarray(8));
  const inks = fields.filter(f => f.field === 4).map(f => {
    const ink = parseMessage(f.value);
    const [r, g, b, a] = floats(get(ink, 1));
    return { color: [r, g, b], alpha: a, type: new TextDecoder().decode(get(ink, 2)).replace('com.apple.ink.', '') };
  });
  const strokes = [];
  for (const entry of fields) {
    if (entry.field !== 5) continue;
    const s = parseMessage(entry.value);
    const transform = get(s, 7) ? floats(get(s, 7)) : [1, 0, 0, 1, 0, 0];
    strokes.push({ entry, ink: inks[int(get(s, 4))] ?? inks[0], transform, box: get(s, 6) ? floats(get(s, 6)) : null, ...readPath(get(s, 5)) });
  }
  return { fields, inks, strokes };
}

export const apply = ([a, b, c, d, tx, ty], x, y) => [a * x + c * y + tx, b * x + d * y + ty];

/** Curva B-spline uniforme que PencilKit usa sobre sus puntos de control, ya en coordenadas de página. */
export function samples(stroke, step = 4) {
  const p = stroke.points, t = stroke.transform;
  if (!p.length) return [];
  const scale = Math.sqrt(Math.abs(t[0] * t[3] - t[1] * t[2])) || 1;
  const out = [];
  const push = (x, y, w, o) => { const [px, py] = apply(t, x, y); out.push({ x: px, y: py, width: w * scale, opacity: o }); };
  if (p.length < 3) { for (const q of p) push(q.x, q.y, q.width, q.opacity); return out; }
  const at = i => p[Math.min(p.length - 1, Math.max(0, i))];
  for (let i = -1; i < p.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(1, Math.min(8, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / step)));
    for (let k = 0; k < n; k++) {
      const u = k / n, u2 = u * u, u3 = u2 * u;
      const w = [(1 - u) ** 3 / 6, (3 * u3 - 6 * u2 + 4) / 6, (-3 * u3 + 3 * u2 + 3 * u + 1) / 6, u3 / 6];
      const mix = key => a[key] * w[0] + b[key] * w[1] + c[key] * w[2] + d[key] * w[3];
      push(mix('x'), mix('y'), mix('width'), mix('opacity'));
    }
  }
  const last = at(p.length);
  push(last.x, last.y, last.width, last.opacity);
  return out;
}

/** Lo que queda de un trazo al pasar el borrador por `path`: cada parte que no tocó es un trazo nuevo. */
export function cut(stroke, path, reach) {
  const near = (q, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(q.x - a.x - u * dx, q.y - a.y - u * dy) < reach + q.width / 2;
  };
  // Los trazos de dos puntos no traen intermedios: se rellenan para poder partirlos.
  const all = samples(stroke, 2).flatMap((b, i, list) => {
    if (!i) return [b];
    const a = list[i - 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    return Array.from({ length: n }, (_, k) => ({ ...b, x: a.x + (b.x - a.x) * (k + 1) / n, y: a.y + (b.y - a.y) * (k + 1) / n }));
  });
  const runs = [[]];
  for (const q of all) {
    if (path.some((a, i) => near(q, a, path[i + 1] ?? a))) runs.push([]);
    else runs.at(-1).push({ x: q.x, y: q.y, t: 0, width: q.width, force: 0.5, azimuth: 0, altitude: Math.PI / 2, opacity: q.opacity ?? 1 });
  }
  return runs.filter(run => run.length > 1).map(points => ({ ink: stroke.ink, points }));
}

const randomID = () => globalThis.crypto.getRandomValues(new Uint8Array(16));
const sub = build => { const w = new Writer(); build(w); return w.done(); };
const sameInk = (a, b) => a.type === b.type && [...a.color, a.alpha].every((v, i) => Math.abs(v - [...b.color, b.alpha][i]) < 0.002);

const inkEntry = ink => sub(w => w
  .data(1, sub(c => [...ink.color, ink.alpha].forEach((v, i) => c.float(i + 1, v))))
  .data(2, new TextEncoder().encode('com.apple.ink.' + ink.type)).int(3, 3).double(8, 0));

/** points: [{x, y, t, width, force, azimuth, altitude, opacity}] en coordenadas de página. */
function strokeEntry(points, inkIndex, sequence, replica) {
  const data = new Uint8Array(points.length * 22);
  const v = view(data);
  const u16 = n => Math.max(0, Math.min(65535, Math.round(n)));
  points.forEach((p, i) => {
    const o = i * 22;
    v.setFloat32(o, p.x, true); v.setFloat32(o + 4, p.y, true); v.setFloat32(o + 8, p.t, true);
    v.setFloat32(o + 12, p.width, true);
    v.setUint16(o + 16, u16(p.force * 1000), true);
    v.setUint16(o + 18, u16(((p.azimuth + Math.PI) / (2 * Math.PI)) * 65535), true);
    v.setUint16(o + 20, u16((1 - p.altitude / (Math.PI / 2)) * 65535), true);
  });
  // Constantes: proporción (bit 3), bit 4, opacidad (bit 8), ancho secundario, bits 10 y 11.
  const fixed = new Uint8Array(16);
  const fv = view(fixed);
  fv.setUint16(0, 1000, true); fv.setUint16(2, 0, true); fv.setUint16(4, 32767, true);
  fv.setFloat32(6, points[0].width, true);
  const path = sub(w => w.data(1, randomID()).double(2, now()).int(3, points.length)
    .int(4, 0b11100111).int(5, 0b111100011000).data(6, fixed).data(7, data));
  const xs = points.map(p => p.x), ys = points.map(p => p.y), m = Math.max(...points.map(p => p.width));
  const box = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 2 * m];
  return sub(w => w.data(1, randomID())
    .data(2, sub(x => x.int(1, sequence).int(2, replica).int(3, sequence + 1)))
    .data(3, sub(x => x.int(1, 0).int(2, replica).int(3, 0)))
    .int(4, inkIndex).data(5, path).data(6, sub(x => box.forEach((n, i) => x.float(i + 1, n)))));
}

/** Mueve, escala o gira un trazo cambiando solo su transformación: puntos, máscara del borrador y demás quedan intactos. */
function transformed(raw, [a, b, c, d, dx, dy]) {
  const stroke = parseMessage(parseMessage(raw)[0].value);
  const [p, q, r, s, tx, ty] = get(stroke, 7) ? floats(get(stroke, 7)) : [1, 0, 0, 1, 0, 0];
  const transform = [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * tx + c * ty + dx, b * tx + d * ty + dy];
  const floatsAt = (field, values) => sub(w => w.data(field, sub(x => values.forEach((v, i) => x.float(i + 1, v)))));
  const parts = [];
  let placed = false;
  const place = () => { if (!placed) parts.push(floatsAt(7, transform)); placed = true; };
  for (const f of stroke) {
    if (f.field === 7) { place(); continue; }
    if (f.field > 7) place();
    if (f.field !== 6) { parts.push(f.raw); continue; }
    const [x, y, w, h] = floats(f.value);
    const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([u, v]) => apply([a, b, c, d, dx, dy], u, v));
    const xs = corners.map(k => k[0]), ys = corners.map(k => k[1]);
    parts.push(floatsAt(6, [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]));
  }
  place();
  return sub(w => w.data(5, sub(x => parts.forEach(part => x.bytes(part)))));
}

/**
 * Nuevo dibujo a partir de otro: conserva los trazos cuyo índice no está en `removed`
 * y añade `added` = [{ink: {type, color, alpha}, points}].
 */
export function encodeDrawing(drawing, { removed = new Set(), added = [], move = new Map(), change = new Map(), grafts = [], turn = 0 } = {}) {
  const fields = drawing.fields;
  const replicas = fields.filter(f => f.field === 2).map(f => f.value);
  if (!replicas.length) replicas.push(new Uint8Array(16), randomID());
  if (replicas.length < 2) replicas.push(randomID());
  const versions = fields.filter(f => f.field === 3).map(f => parseMessage(f.value)).map(v => [1, 2, 3].map(n => int(get(v, n))));
  while (versions.length < 2) versions.push([0, versions.length, 0]);
  const inks = [...drawing.inks];
  const inkFields = fields.filter(f => f.field === 4).map(f => f.raw);
  const kept = drawing.strokes.map((s, i) => (removed.has(i) ? null : turn ? turned(s.entry.raw, turn) : move.has(i) ? transformed(s.entry.raw, [1, 0, 0, 1, ...move.get(i)]) : change.has(i) ? transformed(s.entry.raw, change.get(i)) : s.entry.raw)).filter(Boolean);
  let sequence = Math.max(drawing.strokes.length, versions[1][0]);
  const fresh = added.map(stroke => {
    let index = inks.findIndex(i => sameInk(i, stroke.ink));
    if (index < 0) { index = inks.push(stroke.ink) - 1; inkFields.push(sub(w => w.data(4, inkEntry(stroke.ink)))); }
    return sub(w => w.data(5, strokeEntry(stroke.points, index, sequence++, 1)));
  });
  const copies = grafts.map(graft => {
    let index = inks.findIndex(i => sameInk(i, graft.ink));
    if (index < 0) { index = inks.push(graft.ink) - 1; inkFields.push(sub(w => w.data(4, inkEntry(graft.ink)))); }
    return grafted(graft, index, sequence++);
  });
  versions[1] = [sequence, 1, Math.max(sequence, versions[1][2])];
  const out = new Writer().bytes(Uint8Array.from(HEADER));
  for (const r of replicas) out.data(2, r);
  for (const [a, b, c] of versions) out.data(3, sub(w => w.int(1, a).int(2, b).int(3, c)));
  for (const raw of [...inkFields, ...kept, ...fresh, ...copies]) out.bytes(raw);
  const clock = fields.find(f => f.field === 7);
  out.bytes(clock ? clock.raw : sub(w => w.data(7, sub(x => x.int(1, 0).int(2, 1).int(3, 0)))));
  const id = fields.find(f => f.field === 8);
  out.bytes(id ? id.raw : sub(w => w.data(8, randomID())));
  return out.done();
}

/** Gira un trazo un cuarto a la derecha en una hoja de alto `height`: (x, y) → (height − y, x). */
function turned(raw, height) {
  const stroke = parseMessage(parseMessage(raw)[0].value);
  const [a, b, c, d, tx, ty] = get(stroke, 7) ? floats(get(stroke, 7)) : [1, 0, 0, 1, 0, 0];
  const floatsAt = (field, values) => sub(w => w.data(field, sub(x => values.forEach((v, i) => x.float(i + 1, v)))));
  const transform = floatsAt(7, [-b, a, -d, c, height - ty, tx]);
  const parts = [];
  let placed = false;
  const place = () => { if (!placed) parts.push(transform); placed = true; };
  for (const f of stroke) {
    if (f.field === 7) { place(); continue; }
    if (f.field > 7) place();
    if (f.field === 6) { const [x, y, w, h] = floats(f.value); parts.push(floatsAt(6, [height - y - h, x, h, w])); } else parts.push(f.raw);
  }
  place();
  return sub(w => w.data(5, sub(x => parts.forEach(part => x.bytes(part)))));
}

/**
 * El trazo de otro dibujo (`dy` más abajo, o según `matrix`), con la tinta y el orden que le tocan aquí.
 * Conserva la máscara del borrador. Con `copy` es un trazo nuevo, con su identidad y su fecha.
 */
function grafted({ raw, dy = 0, matrix = [1, 0, 0, 1, 0, dy], copy }, inkIndex, sequence) {
  const parts = [];
  for (const f of parseMessage(parseMessage(transformed(raw, matrix))[0].value)) {
    if (f.field === 1 && copy) parts.push(sub(w => w.data(1, randomID())));
    else if (f.field === 2) parts.push(sub(w => w.data(2, sub(x => x.int(1, sequence).int(2, 1).int(3, sequence + 1)))));
    else if (f.field === 3) parts.push(sub(w => w.data(3, sub(x => x.int(1, 0).int(2, 1).int(3, 0)))));
    else if (f.field === 4) parts.push(sub(w => w.int(4, inkIndex)));
    else if (f.field === 5 && copy) parts.push(sub(w => w.data(5, sub(x => parseMessage(f.value).forEach(g => {
      if (g.field === 1) x.data(1, randomID());
      else if (g.field === 2) x.double(2, now() + sequence / 1000);
      else x.bytes(g.raw);
    })))));
    else parts.push(f.raw);
  }
  return sub(w => w.data(5, sub(x => parts.forEach(part => x.bytes(part)))));
}

/** Los bytes de `target` con los trazos de `source` debajo (para combinar páginas). */
export function appendDrawing(target, source, dy) {
  return encodeDrawing(target, { grafts: source.strokes.map(s => ({ raw: s.entry.raw, ink: s.ink, dy })) });
}

/** Une los dibujos de dos dispositivos sin repetir trazos (como PKDrawing.union). */
export function unionDrawings(drawings) {
  if (drawings.length === 1) return drawings[0];
  const key = s => `${s.created}-${s.points.length}`;
  const seen = new Set(drawings[0].strokes.map(key));
  const added = drawings.slice(1).flatMap(d => d.strokes).filter(s => !seen.has(key(s)) && seen.add(key(s))).map(s => ({
    ink: s.ink, points: s.points.map(p => { const [x, y] = apply(s.transform, p.x, p.y); return { ...p, x, y }; }),
  }));
  return decodeDrawing(encodeDrawing(drawings[0], { added }));
}
