// Lienzo de tinta y objetos sobre una página (o sobre una página de PDF), en puntos como en iPad y Mac.
import { TEMPLATES, templateFile, templateName } from './designs.js';
import * as M from '../core/model.js';
import { samples, apply, cut, decodeDrawing, encodeDrawing } from '../core/ink.js';
import { editImage } from './extras.js';
import * as S from '../core/shapes.js';
import * as G from '../core/selection.js';
import { webAddress, linkified, objectText, toggleBullets, toggleHighlight } from '../core/webtext.js';
import { tidy, smoothed, straightened } from '../core/tidy.js';
import { outlineOf, touches, snap, straight, nibFactors, nibPressure, neighbor, connectorShape, connectorPath, middleOf, anchorOn, sheetPoints } from '../core/connect.js';
import { tools, toolPalette, pen, inkType, quickMenu, ERASERS, keepTools } from './pens.js';
import { takePhoto } from './camera.js';
import { inkText, canRecognize, misspelledInk, inkMath } from './handwriting.js';
import { equationCanvas } from './equation.js';
export { tools, toolPalette };
import { vaultOf } from '../core/vault.js';
import { stickerCatalog, saveSticker, recentImage } from './stickers.js';
import { imported, importFont } from './fonts.js';
import { insertDocument, refusesDocuments, FILE_LINK } from './documents.js';
import { originalItems } from './editing.js';
import { store, device, changed, update, drawingFor } from './store.js';
import { h, t, es, menu, ask, sheet, blobURL, toast } from './ui.js';
import { PRO_TEMPLATES, requirePro, unlocked } from './pro.js';

export const SHAPES = ['rectangle', 'rounded', 'ellipse', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star', 'line', 'arrow'];
export const ELEMENT_COLORS = ['FFE27A', 'FFB3B3', 'B5E8B0', '7BB6F0', 'D9B8FF', '1C1C1E', 'D7263D', '1D5FD1'];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const dark = () => {
  const theme = document.documentElement.dataset.theme;
  return (theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) && !store.settings.whitePaper;
};

/** El color de papel manda sobre el tema. */
const darkPaper = tint => (tint ? tint === 'dark' : dark());

/** En modo oscuro PencilKit aclara la tinta oscura y oscurece la clara. */
function css([r, g, b], alpha, invert) {
  if (invert && Math.max(r, g, b) - Math.min(r, g, b) < 0.15) [r, g, b] = [1 - r, 1 - g, 1 - b];
  return `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},${alpha})`;
}

/** `invert` solo al pintar en pantalla sobre papel oscuro; lo exportado y los PDF van sobre blanco. */
export function drawStroke(ctx, stroke, invert = false) {
  const pts = stroke.samples ?? (stroke.samples = samples(stroke));
  if (!pts.length) return;
  const type = stroke.ink.type;
  const marker = type === 'marker';
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = css(stroke.ink.color, 1, invert);
  ctx.globalAlpha = stroke.ink.alpha * (marker ? 0.45 : type === 'pencil' ? 0.75 : type === 'watercolor' ? 0.4 : pts[0].opacity);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (marker || type === 'watercolor' || pts.every(p => Math.abs(p.width - pts[0].width) < 0.2)) {
    ctx.lineWidth = pts[0].width;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  } else {
    for (let i = 1; i < pts.length; i++) {
      ctx.lineWidth = (pts[i - 1].width + pts[i].width) / 2;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function paperPattern(paper, lineScale = 1) {
  if (!paper) return null;
  const side = 32;
  const wide = ['cornell', 'legal', 'singleColumn', 'columnMix', 'twoColumns', 'leftColumn', 'rightColumn', 'threeColumns', 'accounting'];
  const [w, ht] = wide.includes(paper) ? [2048, side] : ({ music: [side, 96], isometric: [side, 56], narrow: [side, 24], squared: [64, 64],
    monthly: [800, 1120], weekly: [800, 1120], monthlyNotes: [800, 1120], weeklyColumns: [800, 1120], guitarScore: [side, 168], guitarTab: [side, 100] }[paper] ?? [side, side]);
  const line = `rgba(128,128,140,${[0.16, 0.28, 0.55][store.settings.lineStrength ?? 1]})`;
  const r = (x, y, a, b, fill = line) => `<rect x="${x}" y="${y}" width="${a}" height="${b}" fill="${fill}"/>`;
  const up = (x, y, b) => r(x, y, 1, b), flat = (x, y, a) => r(x, y, a, 1);
  const count = (n, of) => Array.from({ length: n }, (_, i) => of(i)).join('');
  let body = r(0, ht - 1, w, 1);
  if (paper === 'grid') body += r(side - 1, 0, 1, side);
  if (paper === 'squared') body += r(w - 1, 0, 1, ht);
  if (paper === 'checklist') body += `<rect x="9" y="9" width="14" height="14" fill="none" stroke="${line}"/>`;
  if (paper === 'dotted') body = `<circle cx="30.5" cy="30.5" r="1.6" fill="${line}"/>`;
  if (paper === 'cornell') body += r(160, 0, 2, side);
  const rules = { legal: [96, 100], singleColumn: [96], columnMix: [200, 600], twoColumns: [400], leftColumn: [260], rightColumn: [540], threeColumns: [266, 533], accounting: [420, 520, 620, 720] }[paper];
  if (rules) body += rules.map(x => r(x, 0, 1, side, paper === 'legal' ? 'rgba(220,50,50,0.45)' : line)).join('');
  if (paper === 'music') body = count(5, i => r(0, 16 + i * 10, side, 1));
  if (paper === 'guitarScore') body = count(5, i => flat(0, 16 + i * 9, side)) + count(6, i => flat(0, 80 + i * 13, side));
  if (paper === 'guitarTab') body = count(6, i => flat(0, 16 + i * 13, side));
  if (paper === 'monthly') body = count(8, x => up(16 + x * 110, 80, 960)) + [80, 110, ...[1, 2, 3, 4, 5, 6].map(i => 110 + i * 155)].map(y => flat(16, y, 771)).join('');
  if (paper === 'weekly') body = count(8, y => flat(16, 80 + y * 145, 768)) + [16, 176, 783].map(x => up(x, 80, 1016)).join('');
  if (paper === 'monthlyNotes') body = count(8, x => up(16 + x * 110, 80, 630)) + [80, 110, ...[1, 2, 3, 4, 5, 6].map(i => 110 + i * 100)].map(y => flat(16, y, 771)).join('') + count(12, i => flat(16, 760 + i * 30, 771));
  if (paper === 'weeklyColumns') body = count(8, x => up(16 + x * 110, 80, 1016)) + [80, 120, 1096].map(y => flat(16, y, 771)).join('');
  if (paper === 'isometric') body = [[0, 0], [32, 0], [16, 28], [0, 56], [32, 56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="${line}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${ht}">${body}</svg>`;
  return { image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, size: `${w * lineScale}px ${ht * lineScale}px` };
}

/**
 * surface: { drawing, save(changes) -> drawing, elements(), pdfIndex, width, height, background }
 */
export function inkSurface(pageID, surface, mode) {
  const canvas = h('canvas', { class: 'ink' });
  const live = h('canvas', { class: 'ink live' });
  const layer = h('div', { class: 'elements' });
  const root = h('div', { class: 'surface' }, canvas, layer, live);
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', es('Escritura a mano de la página', 'Handwriting on the page'));
  let drawing = surface.drawing, width = 0, height = 0;
  const undoStack = [], redoStack = [];
  const scale = () => surface.scale ?? 1;

  function size() {
    let w = surface.width, ht = surface.height;
    if (!surface.fixed) {
      // Una hoja con bordes conserva su ancho; solo crece si algo se salió.
      if (!surface.sheet) w = Math.max(w, root.parentElement?.clientWidth ?? 0);
      for (const s of [...drawing.strokes, ...above]) for (const p of (s.samples ??= samples(s))) { w = Math.max(w, p.x + (surface.sheet ? 8 : 200)); ht = Math.max(ht, p.y + (surface.sheet ? 24 : 700)); }
      for (const e of surface.elements()) { w = Math.max(w, e.x + e.width + (surface.sheet ? 0 : 100)); ht = Math.max(ht, e.y + e.height + (surface.sheet ? 24 : 500)); }
    }
    width = w; height = ht;
    const zoom = scale(), ratio = Math.min(devicePixelRatio * zoom, 16000 / Math.max(w, ht));
    for (const c of [canvas, live]) {
      c.width = Math.round(w * ratio); c.height = Math.round(ht * ratio);
      c.style.width = w * zoom + 'px'; c.style.height = ht * zoom + 'px';
      c.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    root.style.width = w * zoom + 'px'; root.style.height = ht * zoom + 'px';
    layer.style.transform = `scale(${zoom})`;
  }
  let playing = null, playedKey = '';
  /** ¿Se escribió después del momento que suena? */
  const later = s => { const at = s.created - playing.startedAt; return at >= 0 && at <= playing.duration && at > playing.time; };
  /** El trazo como se ve mientras suena la grabación: entero, apenas marcado o todavía sin escribir. */
  const heard = s => {
    if (!playing || playing.mode === 'everything' || !later(s)) return s;
    if (playing.mode === 'asWritten') return null;
    s.samples ??= samples(s);
    return { ...s, ink: { ...s.ink, alpha: s.ink.alpha * 0.15 } };
  };
  function redraw() {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    drawing.strokes.forEach((stroke, i) => { ctx.globalAlpha = 1; if (lifted && selected.has(i)) return; const s = heard(stroke); if (!s) return; if (!selected.has(i)) drawStroke(ctx, s, shade()); else { ctx.save(); ctx.shadowColor = '#007aff'; ctx.shadowBlur = 8; drawStroke(ctx, s, shade()); ctx.restore(); } });
    for (const stroke of above) { ctx.globalAlpha = 1; const s = heard(stroke); if (s) drawStroke(ctx, s, shade()); }
  }
  /** `state`: {startedAt, duration, time, mode} mientras hay una grabación abierta, o null. */
  function replay(state) {
    playing = state;
    const key = state ? state.mode + ' ' + [...drawing.strokes, ...above].filter(later).length : '';
    if (key === playedKey) return;
    playedKey = key;
    redraw();
  }
  // Capas creadas en el iPad o el Mac: aquí se ven; se escribe en la página.
  let above = [], layersKey = '';
  async function loadLayers() {
    if (surface.fixed) return;
    const others = M.layersOf(store.lib, pageID).filter(e => !e.isHidden && e.fileID && e.id !== surface.layer).map(e => ['img', e.fileID]);
    const base = surface.layer && store.lib.pages[pageID].inkID;
    const list = base ? [['drawing', base], ...others] : others;
    const ids = list.map(x => x[1]);
    if (ids.join() === layersKey) return;
    const strokes = [];
    let missing = false;
    for (const [kind, id] of list) {
      const data = await jn.readBlob(kind, id);
      if (data) strokes.push(...decodeDrawing(data).strokes); else missing = true;
    }
    above = strokes;
    layersKey = missing ? '' : ids.join();
    size(); redraw();
  }
  /** Cada paso guarda el dibujo anterior y los objetos que se pusieron o quitaron con él. */
  const flip = ids => {
    // Primero cambian todos: rehacer un conector con un extremo aún sin volver lo borraría.
    for (const id of ids) { const stamp = store.lib.elements[id].stamp; stamp.isDeleted = !stamp.isDeleted; }
    for (const id of ids) update('elements', id, () => {}, 'ink');
  };
  /** Pone los objetos en otro sitio y devuelve dónde estaban. */
  const put = places => places.map(([id, next]) => {
    const old = store.lib.elements[id], before = Object.fromEntries(Object.keys(next).map(k => [k, old[k]]));
    // Lo que antes no estaba se quita, no se deja vacío.
    update('elements', id, r => { for (const [k, v] of Object.entries(next)) if (v === undefined) delete r[k]; else r[k] = v; }, 'ink');
    return [id, before];
  });
  async function commit(changes, elements = [], places = []) {
    // Al quitar una caja, sus conectores se van en el mismo paso (y van delante, para volver con ella).
    const leaving = elements.filter(id => !store.lib.elements[id].stamp.isDeleted);
    const lines = Object.values(store.lib.elements).filter(l => !l.stamp.isDeleted && l.ends?.some(end => leaving.includes(end)) && !elements.includes(l.id)).map(l => l.id);
    elements = [...lines, ...elements];
    const step = { drawing: changes && drawing, elements, places: [] };
    undoStack.push(step); redoStack.length = 0;
    closeSelection();
    if (changes) drawing = await surface.save(drawing, changes);
    flip(elements);
    step.places = put(places);
    size(); redraw();
    if (elements.length || places.length) showElements();
  }
  async function step(from, to) {
    const target = from.pop();
    if (!target) return;
    const back = { drawing: target.drawing && drawing, elements: target.elements };
    to.push(back);
    // Se guarda el dibujo anterior completo.
    if (target.drawing) drawing = await surface.save(target.drawing, {});
    flip(target.elements);
    back.places = put(target.places ?? []);
    closeSelection();
    size(); redraw();
    if (target.elements.length || target.places?.length) showElements();
  }

  // Entrada: ratón, dedo o lápiz con presión.
  const selected = new Set(), picked = new Set();
  let wiped = null, lastAt = null, edge = null;
  const items = () => surface.elements().filter(e => picked.has(e.id));

  // Regla: se arrastra para moverla y la rueda la gira; lo que se traza junto a un borde sale recto.
  const ruler = { x: 360, y: 260, angle: 0 };
  const rulerNode = h('div', { class: 'ruler' }, h('span', null, '0°'));
  function showRuler() {
    if (!tools.ruler || !mode.draw) return rulerNode.remove();
    const z = scale();
    Object.assign(rulerNode.style, { left: ruler.x * z + 'px', top: ruler.y * z + 'px', width: 520 * z + 'px', height: 60 * z + 'px', transform: `translate(-50%,-50%) rotate(${ruler.angle}deg)` });
    rulerNode.firstChild.textContent = ((ruler.angle % 180) + 180) % 180 + '°';
    root.append(rulerNode);
  }
  rulerNode.addEventListener('wheel', e => { e.preventDefault(); ruler.angle += e.deltaY > 0 ? 5 : -5; showRuler(); });
  rulerNode.addEventListener('pointerdown', e => {
    e.preventDefault();
    rulerNode.setPointerCapture(e.pointerId);
    const from = { x: e.clientX - ruler.x * scale(), y: e.clientY - ruler.y * scale() };
    const move = m => { ruler.x = (m.clientX - from.x) / scale(); ruler.y = (m.clientY - from.y) / scale(); showRuler(); };
    rulerNode.addEventListener('pointermove', move);
    rulerNode.addEventListener('pointerup', () => rulerNode.removeEventListener('pointermove', move), { once: true });
  });
  /** El borde de la regla junto al que empieza un trazo, o null. */
  function edgeAt(p) {
    if (!tools.ruler) return null;
    const a = ruler.angle * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]];
    const d = n[0] * (p.x - ruler.x) + n[1] * (p.y - ruler.y), along = u[0] * (p.x - ruler.x) + u[1] * (p.y - ruler.y);
    return Math.abs(along) < 280 && Math.abs(Math.abs(d) - 30) < 22 ? { u, n, d: Math.sign(d) * 31 } : null;
  }
  const ruled = p => {
    if (!edge) return p;
    const t = edge.u[0] * (p.x - ruler.x) + edge.u[1] * (p.y - ruler.y);
    return { ...p, x: ruler.x + t * edge.u[0] + edge.n[0] * edge.d, y: ruler.y + t * edge.u[1] + edge.n[1] * edge.d };
  };
  let points = null, start = 0, loop = null, space = null;
  let trail = null;
  let lifted = false, dragging = null, madeWith = null;
  const shade = () => surface.pdfIndex === undefined && darkPaper(surface.tint);
  // Reposo antes de levantar: al menos 0,45 s sin moverse más de 6 px.
  let rest = null;
  const at = e => {
    const r = live.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale(), y: (e.clientY - r.top) / scale() };
  };
  const pointFor = e => {
    const pen = e.pointerType === 'pen', force = pen ? Math.max(0.05, e.pressure) : 0.5;
    const tiltX = (e.tiltX || 0) * Math.PI / 180, tiltY = (e.tiltY || 0) * Math.PI / 180;
    const tilt = Math.min(1.4, Math.hypot(tiltX, tiltY));
    return { ...at(e), t: (performance.now() - start) / 1000, force, azimuth: tilt ? Math.atan2(tiltY, tiltX) : 0, altitude: Math.PI / 2 - tilt, opacity: 1, width: tools.width };
  };
  const ink = () => ({ type: inkType(), color: rgb(tools.color), alpha: 1 });
  /** Grosor según presión y punta, como Nib en el Mac. */
  const nib = stroke => {
    if (tools.tool === 'marker') return stroke;
    // La fuerza se guarda como llegó; la sensibilidad cambia cuánto pesa en el grosor.
    const felt = nibPressure(pen().pressure, store.settings.penSensitivity ?? 1);
    const k = nibFactors(stroke.map(p => (p.force === 0.5 ? 0 : p.force)), felt, pen().sharpness);
    return stroke.map((p, i) => ({ ...p, width: p.width * k[i] }));
  };
  const hit = (p, radius) => drawing.strokes.map((s, i) => ((s.samples ??= samples(s)).some(q => Math.hypot(q.x - p.x, q.y - p.y) < radius + q.width / 2) ? i : -1)).filter(i => i >= 0);
  let erasing = null, erasePath = [];

  const erasable = point => hit(point, ERASERS[tools.eraserSize]).filter(i => !tools.markerOnly || drawing.strokes[i].ink.type === 'marker');
  /** El borrador también quita figuras y cinta que cruce. */
  function wipe(from, to) {
    if (tools.markerOnly) return;
    const reach = ERASERS[tools.eraserSize];
    for (const e of surface.elements()) {
      if (e.isLocked || wiped.has(e.id) || !(e.shape || e.kind === 'tape')) continue;
      // El giro se deshace sobre el borrador, que es lo mismo que girar la figura.
      const a = -(e.angle ?? 0) * Math.PI / 180, cx = e.x + e.width / 2, cy = e.y + e.height / 2;
      const turn = p => [cx + (p.x - cx) * Math.cos(a) - (p.y - cy) * Math.sin(a), cy + (p.x - cx) * Math.sin(a) + (p.y - cy) * Math.cos(a)];
      const p = turn(from), q = turn(to);
      const inTape = e.kind === 'tape' && q[0] >= e.x && q[0] <= e.x + e.width && q[1] >= e.y && q[1] <= e.y + e.height;
      if (!inTape && !touches(outlineOf(e.shape ?? 'rectangle', e.x, e.y, e.width, e.height, corners), p, q, reach)) continue;
      wiped.add(e.id);
      layer.querySelector(`[data-id="${e.id}"]`)?.classList.add('erasing');
    }
  }

  live.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Un segundo dedo es un gesto (pasar página), no otro trazo: se descarta lo empezado.
    if (e.pointerType === 'touch' && !e.isPrimary) {
      points = loop = space = null;
      live.getContext('2d').clearRect(0, 0, width, height);
      return;
    }
    live.setPointerCapture(e.pointerId);
    start = performance.now();
    // El láser señala sin dejar nada escrito.
    if (tools.tool === 'laser') { trail = [at(e)]; return; }
    const eraser = tools.tool === 'eraser' || e.buttons === 32;
    if (eraser) { erasing = new Set(erasable(at(e))); wiped = new Set(); lastAt = at(e); erasePath = [lastAt]; wipe(lastAt, lastAt); preview(); }
    else if (tools.tool === 'space') space = { y: at(e).y, by: 0 };
    else if (tools.tool === 'type') { e.preventDefault(); typeAt(at(e)); }
    else {
      if (selected.size || picked.size) { closeSelection(); redraw(); mark(); }
      if (tools.tool === 'lasso') loop = [at(e)];
      else { edge = edgeAt(at(e)); points = [ruled(pointFor(e))]; rest = { x: e.clientX, y: e.clientY, since: performance.now() }; }
    }
  });
  live.addEventListener('pointermove', e => {
    if (trail) {
      trail.push(at(e));
      if (trail.length > 24) trail.shift();
      const ctx = live.getContext('2d');
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = '#ff2d55'; ctx.lineCap = 'round'; ctx.shadowColor = '#ff2d55'; ctx.shadowBlur = 8;
      for (let i = 1; i < trail.length; i++) {
        ctx.globalAlpha = i / trail.length; ctx.lineWidth = 2 + 4 * i / trail.length;
        ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      return;
    }
    if (erasing) { const p = at(e); for (const i of erasable(p)) erasing.add(i); wipe(lastAt, p); lastAt = p; erasePath.push(p); preview(); return; }
    const ctx = live.getContext('2d');
    if (space) {
      space.by = at(e).y - space.y;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#007aff33'; ctx.fillRect(0, Math.min(space.y, space.y + space.by), width, Math.abs(space.by));
      ctx.fillStyle = '#007aff'; ctx.fillRect(0, space.y, width, 1.5);
      return;
    }
    if (loop) {
      // En modo rectángulo el lazo son las cuatro esquinas entre el primer punto y el puntero.
      const p = at(e), o = loop[0];
      if (tools.lassoMode === 'rect') loop = [o, { x: p.x, y: o.y }, p, { x: o.x, y: p.y }, o];
      else loop.push(p);
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = '#007aff'; ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(loop[0].x, loop[0].y); for (const p of loop) ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    if (!points) return;
    if (Math.hypot(e.clientX - rest.x, e.clientY - rest.y) > 6) rest = { x: e.clientX, y: e.clientY, since: performance.now() };
    const coalesced = e.getCoalescedEvents?.();
    for (const c of coalesced?.length ? coalesced : [e]) {
      const p = ruled(pointFor(c)), last = points.at(-1);
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 1.2) points.push(p);
    }
    ctx.clearRect(0, 0, width, height);
    drawStroke(ctx, { ink: ink(), points, transform: [1, 0, 0, 1, 0, 0], samples: points }, shade());
  });
  const end = async () => {
    live.getContext('2d').clearRect(0, 0, width, height);
    if (trail) { trail = null; return; }
    if (space) { const { y, by } = space; space = null; if (Math.abs(by) > 4) await insertSpace(y, by); }
    else if (erasing) {
      const removed = erasing, gone = [...wiped]; erasing = wiped = null;
      const added = tools.pixelEraser ? [...removed].flatMap(i => cut(drawing.strokes[i], erasePath, ERASERS[tools.eraserSize])) : [];
      if (removed.size || gone.length) await commit(removed.size ? { removed, added } : null, gone);
      if (tools.eraserReturns && tools.tool === 'eraser' && tools.before && tools.before !== 'eraser') { tools.tool = tools.before; keepTools(); }
    }
    else if (loop) {
      const poly = loop; loop = null;
      const filter = tools.filter;
      drawing.strokes.forEach((s, i) => { if (filter[s.ink.type === 'marker' ? 'marker' : 'ink'] && (s.samples ??= samples(s)).filter(p => inside(poly, p)).length > s.samples.length * 0.6) selected.add(i); });
      if (filter.objects) for (const e of surface.elements()) if (!e.isLocked && inside(poly, { x: e.x + e.width / 2, y: e.y + e.height / 2 })) picked.add(e.id);
      redraw(); mark(); selectionBar();
    } else if (points) {
      let done = points; points = null;
      if (done.length === 1) done = [done[0], { ...done[0], x: done[0].x + 0.5 }];
      if (!edge && await gesture(done, performance.now() - rest.since >= 450)) return;
      if (tools.tool === 'marker' && tools.straight && !edge) {
        const a = done[0], b = straight(a, done.at(-1)), n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
        done = Array.from({ length: n + 1 }, (_, i) => ({ ...a, x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }));
      } else if (store.settings.steadyStrokes) done = store.settings.steadyStrokes === 'high' ? smooth(smooth(smooth(done))) : smooth(done);
      done = nib(done);
      drawStroke(canvas.getContext('2d'), { ink: ink(), points: done, transform: [1, 0, 0, 1, 0, 0] }, shade());
      // La curva de PencilKit no pasa por las puntas: se repiten para que el trazo llegue hasta ellas.
      await commit({ added: [{ ink: ink(), points: [done[0], done[0], ...done, done.at(-1), done.at(-1)] }] });
      laterMath();
    }
  };
  /** Gestos que PencilKit no tiene, en el mismo orden que la app de Mac. */
  async function gesture(done, held) {
    if (surface.fixed && surface.pdfIndex !== undefined) return false;
    const settings = store.settings, path = S.resample(done), marker = tools.tool === 'marker';
    const all = s => (s.samples ??= samples(s));
    // Rodear algo y esperar lo selecciona.
    if ((settings.circleSelects ?? true) && held && (S.isClosedLoop(path) || S.guess(path)?.kind === 'ellipse')) {
      // También vale un círculo que quedó un poco abierto, si se lee como tal.
      const found = drawing.strokes.map((s, i) => (all(s).filter(p => S.inside(path, p)).length * 5 >= all(s).length * 3 ? i : -1)).filter(i => i >= 0);
      if (found.length) { for (const i of found) selected.add(i); redraw(); selectionBar(); return true; }
    }
    if (marker) return false;
    // Garabatear encima borra, también las formas y la cinta que queden debajo.
    if (settings.scribbleErases && S.isScribble(path)) {
      const xs = path.map(p => p.x), ys = path.map(p => p.y), reach = tools.width;
      const area = { x0: Math.min(...xs) - reach, y0: Math.min(...ys) - reach, x1: Math.max(...xs) + reach, y1: Math.max(...ys) + reach };
      const within = (x, y) => x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1;
      const removed = new Set(drawing.strokes.map((s, i) => (all(s).some(p => within(p.x, p.y)) ? i : -1)).filter(i => i >= 0));
      const crossed = surface.elements().filter(e => (e.shape || e.kind === 'tape') && !e.isLocked && within(e.x + e.width / 2, e.y + e.height / 2)).map(e => e.id);
      if (removed.size || crossed.length) { await commit(removed.size ? { removed } : null, crossed); return true; }
    }
    // Dibujar y esperar deja la forma perfecta.
    if ((settings.holdShapes ?? true) && held && !vaultOf(store.lib, store.lib.pages[pageID])) {
      const shape = S.guess(path);
      if (shape) {
        const xs = path.map(p => p.x), ys = path.map(p => p.y);
        const made = S.shapeElement(shape, { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
        const element = M.newElement(device(), pageID, 'text', made.x, made.y, made.width, made.height);
        element.shape = made.shape;
        const color = S.shapeColor(rgb(tools.color));
        if (color) element.color = color;
        store.lib.elements[element.id] = element;
        changed('ink');
        undoStack.push({ elements: [element.id] }); redoStack.length = 0;
        showElements();
        return true;
      }
    }
    return false;
  }
  /** Mueve todo lo que empieza por debajo de `y`: trazos, capas y objetos. */
  async function insertSpace(y, dy) {
    const below = d => new Map(d.strokes.flatMap((s, i) => { const p = (s.samples ??= samples(s)).map(q => q.y); return (Math.min(...p) + Math.max(...p)) / 2 >= y ? [[i, [0, dy]]] : []; }));
    const layers = surface.fixed ? [] : M.layersOf(store.lib, pageID).filter(e => e.fileID);
    const files = await Promise.all(layers.map(e => jn.readBlob('img', e.fileID)));
    if (files.some(f => !f)) return toast(t('Handwriting is still downloading'));
    for (const [i, layer] of layers.entries()) {
      const d = decodeDrawing(files[i]), move = below(d);
      if (!move.size) continue;
      const fileID = await jn.putBlob('img', encodeDrawing(d, { move }));
      update('elements', layer.id, r => { r.fileID = fileID; });
    }
    for (const e of surface.elements()) if (e.y >= y && !e.isLocked) update('elements', e.id, r => { r.y = Math.max(0, r.y + dy); });
    const move = below(drawing);
    if (move.size) await commit({ move });
    else refresh();
  }
  /** Caja de texto donde se toque; si queda vacía, no se guarda. */
  function typeAt(point) {
    const zoom = scale();
    const field = h('textarea', { class: 'typing', style: `left:${point.x * zoom}px;top:${(point.y - 12) * zoom}px;font-size:${17 * zoom}px` });
    root.append(field);
    setTimeout(() => field.focus());
    field.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') field.blur(); });
    field.addEventListener('input', () => { field.style.height = 'auto'; field.style.height = field.scrollHeight + 'px'; });
    field.addEventListener('blur', () => {
      const text = field.value.trimEnd(), rect = { w: field.offsetWidth / zoom, h: field.offsetHeight / zoom };
      field.remove();
      if (!text) return;
      const element = M.newElement(device(), pageID, 'text', point.x, Math.max(0, point.y - 12), rect.w, rect.h);
      element.text = text;
      if (surface.pdfIndex !== undefined) element.pdfIndex = surface.pdfIndex;
      store.lib.elements[element.id] = linkified(element);
      changed();
      undoStack.push({ elements: [element.id] }); redoStack.length = 0;
      showElements();
    });
  }
  live.addEventListener('pointerup', end);
  live.addEventListener('pointercancel', end);
  const preview = () => { const s = new Set(selected); for (const i of erasing) selected.add(i); redraw(); selected.clear(); for (const i of s) selected.add(i); };
  const moved = (s, dx, dy) => ({ ink: s.ink, points: s.points.map(p => { const [x, y] = apply(s.transform, p.x, p.y); return { ...p, x: x + dx, y: y + dy }; }) });
  const mark = () => { for (const n of layer.children) n.classList.toggle('picked', picked.has(n.dataset.id)); };
  function align(how) {
    const list = items().filter(e => !e.ends), min = k => Math.min(...list.map(e => e[k])), end = (k, s) => Math.max(...list.map(e => e[k] + e[s]));
    const places = [];
    if (how.startsWith('spread')) {
      const [k, s] = how === 'spreadX' ? ['x', 'width'] : ['y', 'height'];
      const sorted = [...list].sort((p, q) => p[k] - q[k]);
      const gap = (end(k, s) - min(k) - sorted.reduce((n, e) => n + e[s], 0)) / (sorted.length - 1);
      let at = min(k);
      for (const e of sorted) { places.push([e.id, { [k]: at }]); at += e[s] + gap; }
    } else {
      const [k, s] = ['left', 'center', 'right'].includes(how) ? ['x', 'width'] : ['y', 'height'];
      const low = min(k), high = end(k, s);
      for (const e of list) places.push([e.id, { [k]: how === 'left' || how === 'top' ? low : how === 'right' || how === 'bottom' ? high - e[s] : (low + high - e[s]) / 2 }]);
    }
    commit(null, [], places);
  }
  // Lo elegido con el lazo: marco que se arrastra, esquinas que escalan, tirador que gira y barra de acciones.
  // En las hojas de un PDF solo se mueve, como en el iPad.
  const full = surface.pdfIndex === undefined;
  const strokeBox = (stroke, matrix = G.IDENTITY) => {
    const grow = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
    return G.union((stroke.samples ??= samples(stroke)).map(p => {
      const [x, y] = apply(matrix, p.x, p.y), w = p.width * grow;
      return { x: x - w / 2, y: y - w / 2, width: w, height: w };
    }));
  };
  const chosenBox = () => G.union([...[...selected].map(i => strokeBox(drawing.strokes[i])), ...items().map(G.covered)].filter(Boolean));
  const dropFrame = () => { removeEventListener('keydown', keys, true); root.querySelectorAll('.selection-bar, .selection-frame').forEach(n => n.remove()); };
  /** El teclado actúa sobre lo elegido con el lazo. */
  function keys(e) {
    if (!root.isConnected) return removeEventListener('keydown', keys, true);
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open], .menu')) return;
    const command = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), loose = selected.size || items().some(x => !x.ends);
    if (!command && (key === 'delete' || key === 'backspace')) remove();
    else if (command && key === 'c' && full && loose) { copy(); selectionBar(madeWith); }
    else if (command && key === 'x' && full && loose) { copy(); remove(); }
    else if (command && key === 'v' && full && store.clipping) paste();
    else if (command && key === 'd' && loose) duplicate();
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  function closeSelection() { dragging = null; lifted = false; selected.clear(); picked.clear(); dropFrame(); live.getContext('2d').clearRect(0, 0, width, height); }

  /** Mueve, escala o gira todo lo elegido en un solo paso que se puede deshacer; la selección sigue. */
  async function transform(matrix, change) {
    const strokes = [...selected], ids = [...picked];
    const after = items().filter(e => !e.isLocked && !e.ends).map(change);
    const box = G.union([...strokes.map(i => strokeBox(drawing.strokes[i], matrix)), ...after.map(G.covered)].filter(Boolean));
    if (!box) return selectionBar(madeWith);
    const back = G.shift(box);
    const moved = [...matrix.slice(0, 4), matrix[4] + back.x, matrix[5] + back.y];
    const places = after.map(e => [e.id, Object.fromEntries(['x', 'y', 'width', 'height', 'fontSize', 'lineHeight', 'angle'].filter(k => k in e).map(k => [k, k === 'x' ? e.x + back.x : k === 'y' ? e.y + back.y : e[k]]))]);
    const tool = madeWith;
    await commit(strokes.length ? { change: new Map(strokes.map(i => [i, moved])) } : null, [], places);
    select(strokes, ids, tool);
  }
  function select(strokes, ids, tool = tools.tool) {
    selected.clear(); picked.clear();
    for (const i of strokes) selected.add(i);
    for (const id of ids) picked.add(id);
    redraw(); mark(); selectionBar(tool);
  }

  function copy() {
    const chosen = G.withConnectors(items(), surface.elements());
    // Un conector solo no se puede pegar: no se pisa lo que ya había copiado.
    if (!selected.size && !chosen.length) return;
    // Lo último copiado es esto: que una imagen vieja del portapapeles no gane al pegar.
    navigator.clipboard.writeText('').catch(() => {});
    store.clipping = { strokes: [...selected].sort((a, b) => a - b).map(i => ({ raw: drawing.strokes[i].entry.raw, ink: drawing.strokes[i].ink, samples: drawing.strokes[i].samples ??= samples(drawing.strokes[i]) })), elements: structuredClone(chosen) };
  }
  const remove = () => commit(selected.size ? { removed: new Set(selected) } : null, [...picked]);
  /** Pone una copia de `clip` movida `by`, en un paso, y la deja elegida. */
  async function place(clip, by) {
    // Una libreta cifrada acepta la escritura, no objetos.
    const elements = vaultOf(store.lib, store.lib.pages[pageID]) ? [] : clip.elements;
    const copies = G.pasted(elements, pageID, by, { id: M.uuid, stamp: () => M.newStamp(device()), now: M.now() });
    for (const e of copies) { e.stamp.isDeleted = true; store.lib.elements[e.id] = e; }
    const before = drawing.strokes.length;
    if (!copies.length && !clip.strokes.length) return;
    await commit(clip.strokes.length ? { grafts: clip.strokes.map(s => ({ raw: s.raw, ink: s.ink, matrix: G.moveBy(by.x, by.y), copy: true })) } : null, copies.map(e => e.id));
    select(Array.from({ length: drawing.strokes.length - before }, (_, i) => before + i), copies.filter(e => !e.ends).map(e => e.id));
  }
  /** Lo copiado, centrado donde se diga o en medio de lo que se ve. */
  async function paste(spot) {
    const clip = store.clipping;
    if (!clip) return;
    const area = G.union([...clip.strokes.map(s => strokeBox(s)), ...(vaultOf(store.lib, store.lib.pages[pageID]) ? [] : clip.elements.map(G.covered))].filter(Boolean));
    if (!area) return;
    if (!spot) {
      const r = live.getBoundingClientRect(), v = root.parentElement.getBoundingClientRect();
      spot = at({ clientX: (Math.max(r.left, v.left) + Math.min(r.right, v.right)) / 2, clientY: (Math.max(r.top, v.top) + Math.min(r.bottom, v.bottom)) / 2 });
    }
    const wanted = { x: spot.x - area.width / 2, y: spot.y - area.height / 2, width: area.width, height: area.height };
    const back = G.shift(wanted, surface.sheet ? { width: surface.width, height: surface.height } : undefined);
    await place(clip, { x: wanted.x + back.x - area.x, y: wanted.y + back.y - area.y });
  }
  function duplicate() {
    const clip = { strokes: [...selected].sort((a, b) => a - b).map(i => ({ raw: drawing.strokes[i].entry.raw, ink: drawing.strokes[i].ink })), elements: structuredClone(G.withConnectors(items(), surface.elements())) };
    return place(clip, { x: 24, y: 24 });
  }

  /** Delante o detrás de todo lo demás. */
  const stack = (chosen, front) => commit(null, [], G.stacked(chosen, surface.elements(), front));
  /** «Igualar mi letra»: nivela los renglones y empareja inclinación y altura, sin cambiar las letras. */
  function evenOut() {
    const order = [...selected].sort((a, b) => a - b);
    const changes = tidy(order.map(i => { const s = drawing.strokes[i]; return s.points.map(p => apply(s.transform, p.x, p.y)); }));
    const ids = [...picked], tool = madeWith;
    commit({ change: new Map(order.map((i, k) => [i, changes[k]])) }).then(() => select(order, ids, tool));
  }
  /** Cambia los trazos elegidos y los deja elegidos. */
  function redrawn(changes) {
    const order = [...selected].sort((a, b) => a - b), ids = [...picked], tool = madeWith, before = drawing.strokes.length;
    const replaced = !!changes.added;
    commit(changes).then(() => select(replaced ? order.map((_, i) => before - order.length + i) : order, ids, tool));
  }
  const smooth = () => redrawn({ removed: new Set(selected), added: [...selected].sort((a, b) => a - b).map(i => { const s = moved(drawing.strokes[i], 0, 0); return { ...s, points: smoothed(s.points) }; }) });
  function straighten() {
    const order = [...selected].sort((a, b) => a - b), by = straightened(order.map(i => strokeBox(drawing.strokes[i])));
    redrawn({ change: new Map(order.map((i, k) => [i, G.moveBy(0, by[k])])) });
  }
  /** Toda la escritura, elegida con el lazo. */
  /** «Limpiar página»: la escritura, el resaltado o los objetos; lo bloqueado se queda. */
  async function clearKinds(kinds) {
    const removed = new Set(drawing.strokes.map((s, i) => (kinds.includes(s.ink.type === 'marker' ? 'marker' : 'ink') ? i : -1)).filter(i => i >= 0));
    const gone = kinds.includes('objects') ? surface.elements().filter(e => !e.isLocked).map(e => e.id) : [];
    closeSelection();
    if (removed.size || gone.length) await commit(removed.size ? { removed } : null, gone);
  }
  function selectAll() {
    if (!drawing.strokes.length) return toast(es('No hay escritura en esta página.', 'There is no handwriting on this page.'));
    tools.tool = 'lasso';
    select(drawing.strokes.map((_, i) => i), [], 'lasso');
  }
  /** Lo elegido como imagen PNG, sobre blanco o sin fondo. */
  async function picture(background) {
    const strokes = [...selected].sort((a, b) => a - b).map(i => drawing.strokes[i]);
    const objects = G.withConnectors(items(), surface.elements()).sort((a, b) => a.createdAt - b.createdAt);
    const area = G.union([...strokes.map(x => strokeBox(x)), ...objects.map(G.covered)]);
    if (!area) return null;
    const out = document.createElement('canvas'), w = area.width + 16, ht = area.height + 16;
    out.width = Math.ceil(w * 2); out.height = Math.ceil(ht * 2);
    const ctx = out.getContext('2d');
    ctx.scale(2, 2);
    // La tinta se dibuja como se ve en papel blanco, también en modo oscuro.
    if (background) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, ht); }
    ctx.translate(8 - area.x, 8 - area.y);
    for (const e of objects) if (e.kind === 'image') await drawElement(ctx, e);
    for (const x of strokes) { ctx.save(); drawStroke(ctx, x); ctx.restore(); }
    for (const e of objects) if (e.kind !== 'image') await drawElement(ctx, e);
    return new Promise(done => out.toBlob(done, 'image/png'));
  }
  /** La escritura elegida se vuelve un cuadro de texto en su sitio (o solo se copia). */
  async function toText(copyOnly) {
    const indexes = [...selected], strokes = indexes.map(i => drawing.strokes[i]);
    const text = await inkText(strokes);
    if (!text) return;
    if (copyOnly) { await navigator.clipboard.writeText(text); return toast(t('Copy') + ' ✓'); }
    const area = G.union(strokes.map(x => strokeBox(x))), lines = text.split('\n').length;
    const element = { ...M.newElement(device(), pageID, 'text', area.x, area.y, Math.max(160, area.width + 24), Math.max(area.height, lines * 24 + 12)), text };
    if (surface.pdfIndex !== undefined) element.pdfIndex = surface.pdfIndex;
    // Entra borrado y el propio paso lo muestra: así «Deshacer» devuelve la escritura y quita el texto.
    element.stamp.isDeleted = true;
    store.lib.elements[element.id] = element;
    await commit({ removed: new Set(indexes) }, [element.id]);
  }
  /** Subraya las palabras escritas a mano que parecen mal; tocar el subrayado las corrige. */
  async function checkSpelling() {
    root.querySelectorAll('.misspelled').forEach(n => n.remove());
    const found = await misspelledInk(drawing.strokes);
    if (!found) return toast(es('Windows no tiene reconocimiento de escritura para tu idioma.', 'Windows has no handwriting recognition for your language.'));
    if (!found.length) return toast(es('No se encontraron faltas.', 'No spelling mistakes found.'));
    const zoom = scale(), checked = drawing;
    for (const word of found) {
      const mark = h('button', { class: 'misspelled', title: word.text, style: `left:${word.x * zoom}px;top:${(word.y + word.height) * zoom}px;width:${word.width * zoom}px`,
        onclick: e => menu(e, [...word.suggestions.slice(0, 5).map(s => ({ label: s, action: () => correct(word, s, mark, checked) })),
          { label: es('Ignorar', 'Ignore'), action: () => mark.remove() }]) });
      root.append(mark);
    }
  }
  /** La palabra escrita se cambia por la buena, como texto en su sitio. «Deshacer» devuelve la escritura. */
  async function correct(word, text, mark, checked) {
    if (!requirePro()) return;
    // Los índices solo valen para el dibujo que se leyó.
    if (drawing !== checked) { root.querySelectorAll('.misspelled').forEach(n => n.remove()); return checkSpelling(); }
    const inside = drawing.strokes.flatMap((s, i) => {
      const box = strokeBox(s), x = box.x + box.width / 2, y = box.y + box.height / 2;
      return x >= word.x && x <= word.x + word.width && y >= word.y && y <= word.y + word.height ? [i] : [];
    });
    if (!inside.length) return;
    const element = { ...M.newElement(device(), pageID, 'text', word.x, word.y, Math.max(word.width + 24, text.length * 11 + 16), Math.max(word.height, 30)), text };
    if (surface.pdfIndex !== undefined) element.pdfIndex = surface.pdfIndex;
    element.stamp.isDeleted = true;
    store.lib.elements[element.id] = element;
    mark.remove();
    await commit({ removed: new Set(inside) }, [element.id]);
    await checkSpelling();
  }
  /** La respuesta junto a cada cuenta escrita; tocarla la deja en la página como texto. */
  let mathTurn = 0;
  async function showMath(quiet) {
    const turn = ++mathTurn, read = drawing;
    const found = await inkMath(read.strokes);
    if (turn !== mathTurn || read !== drawing || !root.isConnected) return;
    root.querySelectorAll('.ink-answer').forEach(n => n.remove());
    if (!found) return quiet || toast(es('Windows no tiene reconocimiento de escritura para tu idioma.', 'Windows has no handwriting recognition for your language.'));
    if (!found.length) return quiet || toast(es('No se encontraron cuentas acabadas en «=» ni ecuaciones.', 'No sums ending in “=” or equations were found.'));
    const zoom = scale();
    for (const row of found) {
      const x = row.x + row.width + 12, shown = row.text.trim().endsWith('=') ? row.answer : '→ ' + row.answer;
      // Si la respuesta ya está puesta en ese sitio, no se vuelve a ofrecer.
      if (surface.elements().some(e => e.text === shown && Math.abs(e.x - x) < 30 && Math.abs(e.y - row.y) < 30)) continue;
      const button = h('button', { class: 'ink-answer', title: row.text, style: `left:${x * zoom}px;top:${row.y * zoom}px;font-size:${Math.max(16, Math.min(36, row.height * 0.7)) * zoom}px`,
        onclick: async () => {
          const element = { ...M.newElement(device(), pageID, 'text', x, row.y, Math.max(60, shown.length * 12 + 16), Math.max(30, row.height)), text: shown };
          if (surface.pdfIndex !== undefined) element.pdfIndex = surface.pdfIndex;
          element.stamp.isDeleted = true;
          store.lib.elements[element.id] = element;
          button.remove();
          await commit(null, [element.id]);
        } }, shown);
      root.append(button);
    }
  }
  let mathTimer = 0;
  /** Tras una pausa al escribir, con «Mostrar resultados de cuentas» encendido. */
  const laterMath = () => {
    root.querySelectorAll('.ink-answer').forEach(n => n.remove());
    clearTimeout(mathTimer); mathTurn++;
    if (store.settings.mathResults && canRecognize() && !vaultOf(store.lib, store.lib.pages[pageID])) mathTimer = setTimeout(() => showMath(true), 1200);
  };
  async function more(action) {
    const blob = await picture(action !== 'sticker');
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (action === 'sticker') { await saveSticker(bytes); toast(t('Create Sticker') + ' ✓'); closeSelection(); redraw(); mark(); }
    else if (action === 'copy') {
      const done = await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => true, () => false);
      toast(done ? t('Copy as Picture') + ' ✓' : es('No se pudo copiar.', 'Could not copy.'));
    }
    else await jn.saveFile('J Notes.png', bytes);
  }

  /** El contorno de lo elegido mientras se arrastra, ya transformado. */
  function ghost(matrix) {
    const ctx = live.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.transform(...matrix);
    for (const i of selected) drawStroke(ctx, drawing.strokes[i], shade());
    ctx.strokeStyle = '#007aff'; ctx.setLineDash([5, 4]);
    for (const e of items()) {
      ctx.save();
      ctx.translate(e.x + e.width / 2, e.y + e.height / 2);
      ctx.rotate((e.angle ?? 0) * Math.PI / 180);
      ctx.strokeRect(-e.width / 2, -e.height / 2, e.width, e.height);
      ctx.restore();
    }
    ctx.restore();
  }
  /** `kind`: 'move', 'turn' o el número de la esquina que se arrastra. */
  function grab(event, kind, box, frame) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault(); event.stopPropagation();
    const node = event.currentTarget;
    node.setPointerCapture(event.pointerId);
    const from = at(event), center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => ({ x: box.x + u * box.width, y: box.y + v * box.height }));
    let result = null;
    dragging = () => { result = null; lifted = false; redraw(); live.getContext('2d').clearRect(0, 0, width, height); };
    const move = m => {
      if (!dragging) return;
      const p = at(m), dx = p.x - from.x, dy = p.y - from.y;
      if (!result && Math.hypot(dx, dy) * scale() <= 3) return;
      if (kind === 'move') result = { matrix: G.moveBy(dx, dy), change: e => ({ ...e, x: e.x + dx, y: e.y + dy }) };
      else if (kind === 'turn') {
        const angle = G.turnAngle(center, from, p);
        result = { matrix: G.turnAbout(center, angle), change: e => G.turnedElement(e, angle, center) };
      } else {
        // El dedo cuenta desde la esquina, aunque se haya agarrado un poco fuera.
        const anchor = corners[(kind + 2) % 4], corner = corners[kind];
        const factor = G.scaleFactor(anchor, corner, { x: corner.x + dx, y: corner.y + dy });
        result = { matrix: G.scaleAbout(anchor, factor), change: e => G.scaledElement(e, factor, anchor) };
      }
      if (!lifted) { lifted = true; redraw(); }
      ghost(result.matrix);
      // El marco acompaña: los mismos cambios, en píxeles de pantalla.
      const [a, b, c, d, tx, ty] = result.matrix, z = scale(), left = parseFloat(frame.style.left), top = parseFloat(frame.style.top);
      Object.assign(frame.style, { transformOrigin: `${-left}px ${-top}px`, transform: `matrix(${a},${b},${c},${d},${tx * z},${ty * z})` });
    };
    const done = async m => {
      for (const type of ['pointermove', 'pointerup', 'pointercancel']) node.removeEventListener(type, type === 'pointermove' ? move : done);
      if (!dragging) return;
      const applied = m.type === 'pointerup' ? result : null;
      dragging = null; lifted = false;
      live.getContext('2d').clearRect(0, 0, width, height);
      if (applied) await transform(applied.matrix, applied.change);
      else { frame.style.transform = ''; redraw(); }
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', done);
    node.addEventListener('pointercancel', done);
  }

  function selectionBar(tool = tools.tool) {
    dropFrame();
    const box = selected.size || picked.size ? chosenBox() : null;
    if (!box) return;
    addEventListener('keydown', keys, true);
    madeWith = tool;
    // Un conector sigue a sus cajas: solo se puede borrar.
    const loose = selected.size || items().some(e => !e.ends);
    const z = scale(), margin = 8;
    const frame = h('div', { class: 'selection-frame', style: `left:${box.x * z - margin}px;top:${box.y * z - margin}px;width:${box.width * z + 2 * margin}px;height:${box.height * z + 2 * margin}px` });
    frame.addEventListener('pointerdown', e => loose ? grab(e, 'move', box, frame) : e.stopPropagation());
    frame.addEventListener('contextmenu', e => { dragging?.(); dragging = null; canvasMenu(e); });
    const handle = (kind, name, title) => { const n = h('i', { class: 'handle ' + name, title }); n.addEventListener('pointerdown', e => grab(e, kind, box, frame)); return n; };
    const above = box.y * z - margin >= 44;
    if (full && loose) frame.append(...['nw', 'ne', 'se', 'sw'].map((name, i) => handle(i, name, t('Resize'))), handle('turn', 'turn' + (above ? '' : ' far'), t('Rotate')));
    const button = (label, action, more) => h('button', { ...more, onclick: action }, label);
    const bar = h('div', { class: 'selection-bar', role: 'toolbar' },
      full && loose ? [button(t('Cut'), () => { copy(); remove(); }), button(t('Copy'), () => { copy(); toast(t('Copy') + ' ✓'); selectionBar(madeWith); }), store.clipping ? button(t('Paste'), () => paste()) : ''] : '',
      loose ? button(t('Duplicate'), duplicate) : '',
      selected.size ? button(es('Color actual', 'Current color'), () => commit({ removed: new Set(selected), added: [...selected].map(i => ({ ...moved(drawing.strokes[i], 0, 0), ink: ink() })) })) : '',
      items().filter(e => !e.ends).length > 1 ? button(es('Alinear', 'Align'), e => menu(e, [
        ['left', es('Izquierda', 'Left')], ['center', es('Centro', 'Center')], ['right', es('Derecha', 'Right')], ['top', es('Arriba', 'Top')], ['middle', es('Medio', 'Middle')], ['bottom', es('Abajo', 'Bottom')],
        ...(items().filter(e => !e.ends).length > 2 ? [['spreadX', es('Distribuir a lo ancho', 'Distribute Horizontally')], ['spreadY', es('Distribuir a lo alto', 'Distribute Vertically')]] : []),
      ].map(([v, label]) => ({ label, action: () => align(v) })))) : '',
      button(t('More'), e => menu(e, [
        full && selected.size && canRecognize() && { label: t('Convert to Text'), action: () => { if (requirePro()) toText(); } },
        selected.size && canRecognize() && { label: es('Copiar como texto', 'Copy as Text'), action: () => { if (requirePro()) toText(true); } },
        { label: t('Create Sticker'), action: () => more('sticker') },
        { label: t('Copy as Picture'), action: () => more('copy') },
        { label: t('Save Picture'), action: () => more('save') },
        full && items().some(x => !x.ends) && { label: t('Bring to Front'), action: () => stack(items(), true) },
        full && items().some(x => !x.ends) && { label: t('Send to Back'), action: () => stack(items(), false) },
        full && selected.size && { label: t('Smoother'), action: smooth },
        full && selected.size && { label: t('Straighten the Line'), action: straighten },
        full && selected.size && { label: t('Even Out My Writing'), action: evenOut },
      ])),
      button(t('Delete'), remove, { class: 'danger' }));
    root.append(frame, bar);
    // Encima del marco; si no cabe, debajo del tirador de giro.
    const bottom = (box.y + box.height) * z + margin;
    Object.assign(bar.style, { left: Math.max(0, Math.min(box.x * z - margin, width * z - bar.offsetWidth)) + 'px', top: (above ? box.y * z - margin - 40 : bottom + (full && loose ? 46 : 8)) + 'px' });
    const seen = root.parentElement?.getBoundingClientRect().top ?? 0, at = bar.getBoundingClientRect().top;
    if (at < seen) bar.style.top = parseFloat(bar.style.top) + seen - at + 4 + 'px';
  }

  let joining = null;
  function join(from, to, spot) {
    let anchors;
    // Si se soltó cerca de un borde, la línea queda anclada en ese mismo punto.
    if (spot) {
      const box = G.covered(to), u = (spot.x - box.x) / Math.max(box.width, 1), v = (spot.y - box.y) / Math.max(box.height, 1);
      if (Math.min(u, 1 - u, v, 1 - v) < 0.2) anchors = [-1, -1, ...anchorOn(box, spot.x, spot.y)];
    }
    const made = connectorShape(from, to, { anchors });
    const line = M.newElement(device(), pageID, 'text', made.x, made.y, made.width, made.height);
    Object.assign(line, { shape: made.shape, ends: [from.id, to.id], color: from.color, pdfIndex: from.pdfIndex }, anchors && { anchors });
    // Detrás de las cajas que une.
    line.createdAt = Math.min(from.createdAt, to.createdAt) - 0.001;
    line.stamp.isDeleted = true;
    store.lib.elements[line.id] = line;
    return line.id;
  }
  const connect = {
    start: e => { joining = e; toast(es('Toca el objeto con el que unirlo', 'Tap the object to join it to')); },
    finish: (e, event) => { if (!joining || e.id === joining.id || e.ends) return false; const from = joining; joining = null; commit(null, [join(from, e, event && at(event))]); return true; },
    stack: (e, front) => stack([e], front),
    add: (e, side) => {
      const copy = { ...structuredClone(e), id: M.uuid(), stamp: M.newStamp(device()), createdAt: M.now(), text: '', isLocked: false };
      Object.assign(copy, neighbor(e, side));
      copy.stamp.isDeleted = true;
      store.lib.elements[copy.id] = copy;
      commit(null, [join(e, copy), copy.id]);
    },
    moved: (id, before, next) => commit(null, [], [[id, next]]),
  };
  const others = id => surface.elements().filter(e => e.id !== id && !e.ends);
  /** Un cambio hecho en la ficha de un objeto, para poder deshacerlo. */
  const record = step => { undoStack.push({ elements: [], ...step }); redoStack.length = 0; };
  /** Vuelve a trazar un conector tras curvarlo, anclarlo o doblarlo. */
  function reshape(line, next) {
    const [a, b] = line.ends.map(id => store.lib.elements[id]);
    if (!a || !b) return;
    const made = connectorShape(a, b, { ...line, ...next });
    commit(null, [], [[line.id, { ...next, ...made }]]);
  }
  /** Al ordenar, cada conector tiene un punto en cada extremo y otro en medio para doblarlo. */
  function handles() {
    const all = surface.elements(), byID = new Map(all.map(e => [e.id, e]));
    const nodes = [];
    for (const line of all) {
      if (line.ends?.length !== 2 || line.isLocked || !line.ends.every(id => byID.has(id))) continue;
      const points = outlineOf(line.shape, line.x, line.y, line.width, line.height);
      [points[0], middleOf(points), points.at(-1)].forEach(([x, y], part) => {
        const handle = h('button', { class: 'connector-handle' + (part === 1 ? ' middle' : ''), style: `left:${x}px;top:${y}px`, title: t(part === 1 ? 'Bend Connector' : 'Move Connector End') });
        handle.addEventListener('pointerdown', down => {
          if (down.button !== 0) return;
          down.preventDefault(); down.stopPropagation();
          handle.setPointerCapture(down.pointerId);
          const from = at(down);
          let spot = null;
          const move = m => {
            const p = at(m);
            if (!spot && Math.hypot(p.x - from.x, p.y - from.y) * scale() <= 3) return;
            spot = p;
            Object.assign(handle.style, { left: p.x + 'px', top: p.y + 'px' });
          };
          handle.addEventListener('pointermove', move);
          handle.addEventListener('pointerup', up => {
            handle.removeEventListener('pointermove', move);
            const [a, b] = line.ends.map(id => byID.get(id));
            if (!spot) return part === 1 && menu(up, [
              { label: t(line.curved ? 'Right Angles' : 'Curved'), action: () => reshape(line, { curved: line.curved ? undefined : true }) },
              { label: t('Reset Connector'), action: () => reshape(line, { bend: undefined, anchors: undefined }) },
              { label: t('Delete'), danger: true, action: () => commit(null, [line.id]) },
            ]);
            if (part === 1) {
              // El tirón se mide desde donde estaría la mitad por sí sola.
              const plain = middleOf(connectorPath(G.covered(a), G.covered(b), { anchors: line.anchors, curved: line.curved }));
              reshape(line, { bend: [spot.x - plain[0], spot.y - plain[1]] });
            } else {
              const end = part === 0 ? 0 : 2, anchors = line.anchors?.length === 4 ? [...line.anchors] : [-1, -1, -1, -1];
              anchors.splice(end, 2, ...anchorOn(G.covered(part === 0 ? a : b), spot.x, spot.y));
              reshape(line, { anchors });
            }
          }, { once: true });
        });
        nodes.push(handle);
      });
    }
    return nodes;
  }
  // Objetos
  async function showElements() {
    const nodes = [];
    for (const element of surface.elements()) nodes.push(await elementNode(pageID, element, mode, () => scale(), { ...connect, others, layer }, record));
    layer.replaceChildren(...nodes, ...(mode.arrange ? handles() : []));
    mark();
    // Botón para abrir el archivo: queda por encima de la capa de escritura.
    root.querySelectorAll('.open-document').forEach(b => b.remove());
    for (const e of surface.elements()) {
      if (!e.url?.startsWith(FILE_LINK)) continue;
      // Con la capa de escritura encima, el video se pone en marcha desde este botón.
      const video = layer.querySelector(`[data-id="${e.id}"] video`);
      if (video) root.append(h('button', { class: 'open-document', title: es('Reproducir o pausar', 'Play or pause'), style: `left:${e.x * scale() + 6}px;top:${e.y * scale() + 6}px`, onclick: () => (video.paused ? video.play() : video.pause()) }, '⏯'));
      root.append(h('button', { class: 'open-document', title: e.text, style: `left:${(e.x + e.width) * scale() - 30}px;top:${e.y * scale() + 4}px`, onclick: () => openCard(e) }, '↗'));
    }
  }
  function refresh(next) {
    // Con otro dibujo, otra herramienta u otro modo, lo elegido ya no vale.
    if (next || !mode.draw || mode.arrange || (madeWith && madeWith !== tools.tool)) { closeSelection(); madeWith = null; }
    if (next) drawing = next;
    root.classList.toggle('drawing', mode.draw && !mode.arrange);
    root.classList.toggle('arranging', !!mode.arrange);
    size(); redraw(); showElements(); showRuler();
    if (selected.size || picked.size) selectionBar(madeWith);
    loadLayers().catch(e => console.error(e));
  }
  // Mantener presionado (o botón derecho) abre las herramientas.
  function canvasMenu(e) {
    points = loop = null; live.getContext('2d').clearRect(0, 0, width, height);
    const spot = at(e);
    quickMenu(e, () => step(undoStack, redoStack), () => step(redoStack, undoStack), full && store.clipping ? [{ label: t('Paste'), action: () => paste(spot) }] : []);
  }
  live.addEventListener('contextmenu', canvasMenu);
  requestAnimationFrame(() => refresh());
  /** Escribir desde fuera del lienzo (la franja de zoom): puntos ya en coordenadas de la hoja. */
  const written = {
    point: (e, x, y, since) => ({ ...pointFor(e), x, y, t: (performance.now() - since) / 1000 }),
    stroke: points => ({ ink: ink(), points: nib(points), transform: [1, 0, 0, 1, 0, 0] }),
    async write(points) {
      if (tools.tool === 'eraser') {
        const hits = new Set(points.flatMap(p => erasable(p)));
        if (hits.size) await commit({ removed: hits });
      } else await commit({ added: [written.stroke(points)] });
    },
  };
  return { showMath, checkSpelling, written, zoom: scale, root, refresh, replay, selectAll, clearKinds, paste: full ? paste : null, undo: () => step(undoStack, redoStack), redo: () => step(redoStack, undoStack), get drawing() { return drawing; },
    async exportPNG(background = '#fff') {
      const out = document.createElement('canvas');
      out.width = width * 2; out.height = height * 2;
      const ctx = out.getContext('2d');
      ctx.fillStyle = background; ctx.fillRect(0, 0, out.width, out.height); ctx.scale(2, 2);
      for (const s of [...drawing.strokes, ...above]) drawStroke(ctx, s);
      return out.toDataURL('image/png');
    } };
}

function inside(poly, p) {
  let result = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}
const smooth = points => points.map((p, i) => {
  const reach = Math.min(3, i, points.length - 1 - i);
  let x = 0, y = 0, total = 0;
  for (let j = i - reach; j <= i + reach; j++) { const w = reach + 1 - Math.abs(j - i); x += points[j].x * w; y += points[j].y * w; total += w; }
  return { ...p, x: x / total, y: y / total };
});

/** El texto de un objeto con sus viñetas y resaltados. */
const marked = text => objectText(text).map(p => (p.mark ? h('mark', null, p.text) : p.text));

/** Dibuja un objeto en un lienzo, para las imágenes de lo elegido. */
export async function drawElement(ctx, e) {
  ctx.save();
  ctx.translate(e.x + e.width / 2, e.y + e.height / 2);
  ctx.rotate((e.angle ?? 0) * Math.PI / 180);
  ctx.translate(-e.width / 2, -e.height / 2);
  const write = (text, color, x, y, width, center) => {
    const size = e.fontSize, step = e.lineHeight ?? size * 1.3;
    ctx.font = `${size}px ${e.fontName ? `"${e.fontName}", ` : ''}-apple-system, "Segoe UI", sans-serif`;
    ctx.textBaseline = 'top';
    let line = [], wide = 0;
    const flush = () => {
      let at = x + (center ? (width - wide) / 2 : 0);
      for (const word of line) {
        const w = ctx.measureText(word.text).width;
        if (word.mark) { ctx.fillStyle = '#ffd60a73'; ctx.fillRect(at, y, w, step); }
        ctx.fillStyle = color; ctx.fillText(word.text, at, y + (step - size) / 2);
        at += w;
      }
      line = []; wide = 0; y += step;
    };
    for (const part of objectText(text)) for (const piece of part.text.split(/(\n|\s+)/).filter(Boolean)) {
      if (piece === '\n') { flush(); continue; }
      const w = ctx.measureText(piece).width;
      if (wide + w > width && line.length && piece.trim()) flush();
      line.push({ text: piece, mark: part.mark }); wide += w;
    }
    if (line.length) flush();
  };
  if (e.shape) {
    const image = new Image();
    const svg = shapeSVG(e, '#' + (e.color ?? '1C1C1E')).replace('<svg width="100%" height="100%" overflow="visible">', `<svg xmlns="http://www.w3.org/2000/svg" width="${e.width + 6}" height="${e.height + 6}" viewBox="-3 -3 ${e.width + 6} ${e.height + 6}">`);
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await image.decode().catch(() => {});
    if (image.naturalWidth) ctx.drawImage(image, -3, -3, e.width + 6, e.height + 6);
    if (e.text) write(e.text, '#1c1c1e', 6, Math.max(0, (e.height - e.fontSize * 1.3 * e.text.split('\n').length) / 2), e.width - 12, true);
  } else if (e.kind === 'image') {
    const data = e.fileID && await jn.readBlob('img', e.fileID);
    if (data) {
      const bitmap = await createImageBitmap(new Blob([data])), f = Math.min(e.width / bitmap.width, e.height / bitmap.height);
      ctx.drawImage(bitmap, (e.width - bitmap.width * f) / 2, (e.height - bitmap.height * f) / 2, bitmap.width * f, bitmap.height * f);
    }
  } else if (e.kind === 'sticky' || e.kind === 'tape') {
    ctx.fillStyle = '#' + (e.color ?? 'FFE27A'); ctx.fillRect(0, 0, e.width, e.height);
    if (e.kind === 'sticky') write(e.text, '#1c1c1e', 10, 10, e.width - 20);
  } else if (e.kind === 'link') write(e.text || e.url || '', '#007aff', 0, 0, e.width);
  else write(e.text, e.color ? '#' + e.color : '#1c1c1e', 0, 0, e.width);
  ctx.restore();
}

const openCard = async e => {
  const id = e.url.slice(FILE_LINK.length);
  try { await jn.openAttachment(id, e.text || 'archivo'); } catch { toast(t('This file is still downloading.')); }
};

const connected = e => Object.values(store.lib.elements).some(x => !x.stamp.isDeleted && x.ends?.includes(e.id));
const otherPages = pageID => M.outline(store.lib, store.lib.pages[pageID].sectionID).map(x => x.page).filter(x => x.id !== pageID && !x.pdf);

async function elementNode(pageID, e, mode, scale, board, record) {
  const node = h('div', { class: `element ${e.kind} ${e.shape ? 'shape' : ''} ${e.ends ? 'connector' : ''}`, style: `left:${e.x}px;top:${e.y}px;width:${e.width}px;height:${e.height}px;font-size:${e.fontSize}px` });
  node.dataset.id = e.id;
  if (e.angle) node.style.transform = `rotate(${e.angle}deg)`;
  if (e.fontName) node.style.fontFamily = `"${e.fontName}", "${e.fontName.replace(/-.*/, '')}"`;
  if (e.lineHeight) node.style.lineHeight = e.lineHeight + 'px';
  if (e.shape) {
    // Como la tinta: en modo oscuro lo negro se ve claro.
    node.innerHTML = shapeSVG(e, css(rgb('#' + (e.color ?? '1C1C1E')), 1, e.pdfIndex === undefined && darkPaper(store.lib.pages[pageID].tint)));
    // El rótulo de la figura, centrado.
    if (e.text) node.append(h('span', { class: 'label' }, h('span', null, marked(e.text))));
  } else if (e.kind === 'image' && e.url?.startsWith(FILE_LINK) && /\.(mp4|mov|m4v)$/i.test(e.text)) {
    // El video se ve dentro de la página.
    const url = await blobURL('img', e.url.slice(FILE_LINK.length), 'video/mp4');
    node.append(url ? h('video', { src: url, controls: true, preload: 'metadata' }) : h('span', { class: 'missing' }, '…'));
  } else if (e.kind === 'image') {
    const url = e.fileID && await blobURL('img', e.fileID);
    node.append(url ? h('img', { src: url, draggable: false }) : h('span', { class: 'missing' }, '…'));
    if (e.url?.startsWith(FILE_LINK)) {
      node.classList.add('document');
      node.title = e.text;
      node.addEventListener('click', () => { if (!mode.arrange) openCard(e); });
    }
  } else if (e.kind === 'sticky') {
    node.style.backgroundColor = '#' + (e.color ?? 'FFE27A');
    if (e.pattern) node.classList.add('pattern-' + (e.pattern === 'grid' ? 'grid' : 'lined'));
    node.append(...marked(e.text));
    if (e.author) node.append(h('small', { class: 'author' }, e.author));
  }
  else if (e.kind === 'tape') {
    node.style.backgroundColor = '#' + (e.color ?? 'FFE27A');
    node.classList.add('tape-' + (e.text || 'stripes'));
    node.addEventListener('click', () => { if (!mode.arrange) node.classList.toggle('peel'); });
  } else if (e.kind === 'comment') { node.textContent = '💬'; node.title = e.text; node.addEventListener('click', () => { if (!mode.arrange) toast(e.text || '—'); }); }
  else if (e.kind === 'link') {
    node.textContent = e.text || e.url || store.lib.pages[e.targetPageID]?.title || t('Link');
    node.addEventListener('click', () => {
      if (mode.arrange) return;
      if (e.targetPageID) dispatchEvent(new CustomEvent('open-page', { detail: e.targetPageID }));
      else if (e.url) jn.openExternal(/^[a-z]+:/i.test(e.url) ? e.url : 'https://' + e.url);
    });
  } else { node.append(...marked(e.text)); if (e.color) node.style.color = '#' + e.color; }

  const handle = h('i', { class: 'resize' });
  node.append(handle);
  node.addEventListener('pointerdown', event => {
    if (!mode.arrange || e.isLocked || e.ends || event.button !== 0) return;
    event.preventDefault();
    node.setPointerCapture(event.pointerId);
    if (board.finish(e, event)) return;
    const resizing = event.target === handle, from = { x: event.clientX, y: event.clientY, ...e };
    let next = null;
    const move = m => {
      const dx = (m.clientX - from.x) / scale(), dy = (m.clientY - from.y) / scale();
      next = resizing ? { width: Math.max(24, from.width + dx), height: Math.max(16, from.height + dy) } : { x: Math.max(0, from.x_ + dx), y: Math.max(0, from.y_ + dy) };
      board.layer.querySelectorAll('.guide').forEach(g => g.remove());
      if (!resizing && !m.altKey) {
        const place = snap({ ...next, width: e.width, height: e.height }, board.others(e.id), store.settings.snapGuides ?? true, store.settings.gridSnap ? 16 : null);
        next = { x: place.x, y: place.y };
        for (const x of place.vertical) board.layer.append(h('i', { class: 'guide', style: `left:${x}px;top:0;width:1px;height:6000px` }));
        for (const y of place.horizontal) board.layer.append(h('i', { class: 'guide', style: `top:${y}px;left:0;height:1px;width:6000px` }));
      }
      if (resizing) Object.assign(node.style, { width: next.width + 'px', height: next.height + 'px' });
      else Object.assign(node.style, { left: next.x + 'px', top: next.y + 'px' });
    };
    from.x_ = e.x; from.y_ = e.y; from.x = event.clientX; from.y = event.clientY;
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', () => {
      node.removeEventListener('pointermove', move);
      board.layer.querySelectorAll('.guide').forEach(g => g.remove());
      if (!next) return;
      if (resizing) update('elements', e.id, r => Object.assign(r, next)); else board.moved(e.id, e, next);
    }, { once: true });
  });
  node.addEventListener('dblclick', () => { if (!mode.locked) editElement(e.id, record); });
  node.addEventListener('contextmenu', event => mode.locked ? event.preventDefault() : menu(event, [
    { label: t('Edit'), action: () => editElement(e.id, record) },
    e.url?.startsWith(FILE_LINK) && { label: es('Abrir', 'Open'), action: () => openCard(e) },
    ...(e.url?.startsWith(FILE_LINK) ? originalItems(e) : []),
    e.kind === 'image' && !e.url?.startsWith(FILE_LINK) && { label: t('Turn and Crop'), action: () => editImage(e.id) },
    e.kind === 'image' && !e.url?.startsWith(FILE_LINK) && { label: t('Save as Sticker'), action: async () => {
      const data = e.fileID && await jn.readBlob('img', e.fileID);
      if (!data) return toast(t('This file is still downloading.'));
      const bitmap = await createImageBitmap(new Blob([data])), canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      await saveSticker(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()));
      toast(t('Save as Sticker') + ' ✓');
    } },
    !e.ends && { label: es('Añadir conectada', 'Add Connected'), items: [['right', es('A la derecha', 'Right')], ['bottom', es('Abajo', 'Below')], ['left', es('A la izquierda', 'Left')], ['top', es('Arriba', 'Above')]]
      .map(([side, label]) => ({ label, action: () => board.add(e, side) })) },
    !e.ends && { label: es('Conectar con…', 'Connect to…'), action: () => board.start(e) },
    !e.ends && { label: t('Bring to Front'), action: () => board.stack(e, true) },
    !e.ends && { label: t('Send to Back'), action: () => board.stack(e, false) },
    !e.ends && !connected(e) && otherPages(pageID).length && { label: t('Move to Page'), items: otherPages(pageID).map(x => ({ label: x.title || t('Untitled'), action: () => update('elements', e.id, r => { r.pageID = x.id; delete r.pdfIndex; }) })) },
    !e.ends && { label: t('Duplicate'), action: () => { const copy = { ...structuredClone(e), id: M.uuid(), stamp: M.newStamp(device()), createdAt: M.now(), x: e.x + 24, y: e.y + 24 }; store.lib.elements[copy.id] = copy; changed(); } },
    { label: t(e.isLocked ? 'Unlock' : 'Lock Position'), action: () => update('elements', e.id, r => { r.isLocked = !r.isLocked; }) },
    { label: t('Delete'), danger: true, action: () => update('elements', e.id, r => { r.stamp.isDeleted = true; }) },
  ].filter(Boolean)));
  return node;
}

/** Vértices dentro de un cuadrado unidad, como ShapeForm.corners. */
function corners(kind) {
  const around = (sides, inner = 1) => {
    const count = inner === 1 ? sides : sides * 2;
    const raw = Array.from({ length: count }, (_, i) => {
      const angle = -Math.PI / 2 + (i / count) * 2 * Math.PI, radius = i % 2 ? inner : 1;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius];
    });
    const xs = raw.map(p => p[0]), ys = raw.map(p => p[1]), left = Math.min(...xs), top = Math.min(...ys);
    return raw.map(([x, y]) => [(x - left) / (Math.max(...xs) - left), (y - top) / (Math.max(...ys) - top)]);
  };
  return { triangle: [[0.5, 0], [1, 1], [0, 1]], diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], pentagon: around(5), hexagon: around(6), star: around(5, 0.42) }[kind];
}
export function shapeSVG(e, color = '#' + (e.color ?? '1C1C1E')) {
  const [kind, ...n] = e.shape.split(/[ ,:]+/), W = e.width, H = e.height;
  const [x1, y1, x2, y2] = n.length >= 4 ? n.map(Number) : [0, 0, 1, 1];
  const paint = e.fill && !e.ends ? `fill="#${e.fill}" fill-opacity="0.45"` : 'fill="none"';
  const stroke = `${paint} stroke="${color}" stroke-width="3"`, polygon = corners(kind);
  const elbow = kind === 'elbow' && outlineOf(e.shape, 0, 0, W, H).map(p => p.join()).join(' ');
  const body = kind === 'rectangle' ? `<rect width="${W}" height="${H}" ${stroke}/>`
    : kind === 'rounded' ? `<rect width="${W}" height="${H}" rx="${Math.min(W, H) * 0.25}" ${stroke}/>`
    : elbow ? `<polyline points="${elbow}" ${stroke} stroke-linejoin="round"/>`
    : kind === 'ellipse' ? `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2}" ry="${H / 2}" ${stroke}/>`
      : polygon ? `<polygon points="${polygon.map(([x, y]) => x * W + ',' + y * H).join(' ')}" ${stroke} stroke-linejoin="round"/>`
        : `<defs><marker id="a${e.id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${color}"/></marker></defs><line x1="${x1 * W}" y1="${y1 * H}" x2="${x2 * W}" y2="${y2 * H}" stroke="${color}" stroke-width="3" ${kind === 'arrow' ? `marker-end="url(#a${e.id})"` : ''}/>`;
  return `<svg width="100%" height="100%" overflow="visible">${body}</svg>`;
}

/** «Dibujo a formas»: convierte en objetos las cajas, óvalos, líneas y flechas; la letra queda como tinta. */
export function shapesFromDrawing(drawing) {
  const points = drawing.strokes.map(s => S.resample(s.samples ??= samples(s)));
  const found = new Map(), used = new Set();
  drawing.strokes.forEach((s, i) => { const shape = s.ink.type !== 'marker' && S.guess(points[i]); if (shape) found.set(i, shape); });
  for (const [i, shape] of [...found]) {
    if (shape.kind !== 'line' || !found.has(i)) continue;
    for (let j = 0; j < drawing.strokes.length; j++) {
      if (j === i || used.has(j)) continue;
      const arrow = S.arrowHead(points[j], shape.from, shape.to);
      if (arrow) { found.set(i, arrow); found.delete(j); used.add(j); break; }
    }
  }
  const elements = [...found].sort((a, b) => a[0] - b[0]).map(([i, shape]) => {
    const xs = points[i].map(p => p.x), ys = points[i].map(p => p.y);
    return { ...S.shapeElement(shape, { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }), color: S.shapeColor(drawing.strokes[i].ink.color) };
  });
  return { elements, removed: new Set([...found.keys(), ...used]) };
}

/** Fuentes del sistema e importadas; se guarda el nombre PostScript, como en el iPad. */
function fontSelect(e, draft) {
  const select = h('select', { onchange: async v => {
    if (v.target.value !== '+') { draft.fontName = v.target.value || undefined; return; }
    const added = await importFont();
    draft.fontName = added?.postScript ?? e.fontName;
    fill();
  } });
  const fill = () => {
    const list = [['', t('System')], ['ArialMT', 'Arial'], ['Georgia', 'Georgia'], ['Calibri', 'Calibri'], ['SegoePrint', 'Segoe Print'], ...imported.map(f => [f.postScript, f.family])];
    if (draft.fontName && !list.some(([v]) => v === draft.fontName)) list.push([draft.fontName, draft.fontName]);
    select.replaceChildren(...list.map(([v, l]) => h('option', { value: v, selected: (draft.fontName ?? '') === v }, l)), h('option', { value: '+' }, t('Import Font') + '…'));
  };
  fill();
  return select;
}

export function editElement(id, record) {
  const e = store.lib.elements[id];
  if (!e) return;
  const draft = structuredClone(e);
  const field = (label, control) => h('label', { class: 'row' }, label, control);
  const words = h('textarea', { oninput: v => { draft.text = v.target.value; } }, e.text);
  const rewrite = text => { words.value = draft.text = text; };
  const content = h('div', { class: 'form' },
    ['text', 'sticky'].includes(e.kind) && !e.shape && field(t('Font'), h('span', null, fontSelect(e, draft))),
    e.shape && !e.ends && field(t('Shape'), h('select', { onchange: v => { const k = v.target.value, ends = e.shape.split(' ').slice(1).join(' '); draft.shape = k === 'line' || k === 'arrow' ? k + ' ' + (ends || '0.050 0.500 0.950 0.500') : k; } },
      SHAPES.map(k => h('option', { value: k, selected: e.shape.split(' ')[0] === k }, t(k[0].toUpperCase() + k.slice(1)))))),
    !['image', 'tape'].includes(e.kind) && !e.shape && words,
    ['text', 'sticky'].includes(e.kind) && !e.shape && h('div', { class: 'row-buttons' },
      h('button', { onclick: () => rewrite(toggleBullets(words.value)) }, t('Bulleted List')),
      h('button', { onclick: () => rewrite(toggleHighlight(words.value, words.selectionStart, words.selectionEnd)) }, t('Highlight Words'))),
    e.kind === 'link' && field(t('Web Address'), h('input', { value: e.url ?? '', oninput: v => { draft.url = v.target.value || undefined; } })),
    e.kind === 'link' && field(t('Or Page'), h('select', { onchange: v => { draft.targetPageID = v.target.value || undefined; } },
      h('option', { value: '' }, t('None')), M.livePages(store.lib).filter(p => p.id !== e.pageID).map(p => h('option', { value: p.id, selected: p.id === e.targetPageID }, p.title || t('Untitled'))))),
    ['text', 'sticky', 'link'].includes(e.kind) && field(es('Tamaño', 'Size'), h('input', { type: 'number', min: 10, max: 96, value: e.fontSize, oninput: v => { draft.fontSize = Math.min(96, Math.max(10, +v.target.value || 17)); } })),
    ['text', 'sticky', 'tape', 'comment'].includes(e.kind) && h('div', { class: 'swatches' }, ELEMENT_COLORS.map(c => h('button', { style: 'background:#' + c, onclick: v => { draft.color = c; v.target.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('on')); v.target.classList.add('on'); } }))),
    e.kind === 'tape' && field(t('Pattern'), h('select', { onchange: v => { draft.text = v.target.value; } }, [['', 'Stripes'], ['dots', 'Dots'], ['checks', 'Checks'], ['solid', 'Solid']].map(([v, l]) => h('option', { value: v, selected: e.text === v }, t(l))))),
    (e.shape || e.kind === 'sticky') && !e.ends && field(es('Giro (grados)', 'Rotation (degrees)'), h('input', { type: 'number', min: -360, max: 360, step: 15, value: e.angle ?? 0, oninput: v => { draft.angle = +v.target.value % 360 || undefined; } })),
    e.kind === 'sticky' && field(t('Paper'), h('select', { onchange: v => { draft.pattern = v.target.value || undefined; } }, [['', 'Plain'], ['lined', 'Lined'], ['grid', 'Grid']].map(([v, l]) => h('option', { value: v, selected: (e.pattern ?? '') === v }, t(l))))),
    e.kind === 'sticky' && field(t('Author'), h('input', { value: e.author ?? '', oninput: v => { draft.author = v.target.value || undefined; } })),
    e.shape && !e.ends && !/^(line|arrow)/.test(e.shape) && field(t('Fill'), h('select', { onchange: v => { draft.fill = v.target.value || undefined; } },
      h('option', { value: '' }, t('None')), ELEMENT_COLORS.map(c => h('option', { value: c, selected: e.fill === c, style: 'background:#' + c }, '⬤ #' + c)))),
    e.kind === 'comment' && field(t('Resolved'), h('input', { type: 'checkbox', checked: !!e.isResolved, onchange: v => { draft.isResolved = v.target.checked || undefined; } })),
    field(t('Lock Position'), h('input', { type: 'checkbox', checked: e.isLocked, onchange: v => { draft.isLocked = v.target.checked; } })));
  sheet(t('Edit'), content, { buttons: close => [
    h('button', { class: 'danger', onclick: () => { close(); update('elements', id, r => { r.stamp.isDeleted = true; }); record?.({ elements: [id] }); } }, t('Delete')),
    h('button', { class: 'primary', onclick: () => {
      close();
      // Una dirección escrita sola en el cuadro lo vuelve un enlace.
      const made = linkified(draft);
      const now = store.lib.elements[id], keys = ['kind', 'fontName', 'shape', 'text', 'url', 'targetPageID', 'fontSize', 'color', 'isLocked', 'angle', 'pattern', 'author', 'fill', 'isResolved'].filter(k => made[k] !== now[k]);
      if (!keys.length) return;
      const before = Object.fromEntries(keys.map(k => [k, now[k]]));
      update('elements', id, r => { for (const k of keys) if (made[k] !== undefined) r[k] = made[k]; else delete r[k]; });
      record?.({ places: [[id, before]] });
    } }, t('Save')),
  ] });
}

function pictureBox(pageID, picture, place, width) {
  const margin = 24, page = store.lib.pages[pageID];
  // Sobre un PDF las coordenadas son las de su hoja: se deja el tamaño de siempre.
  if (width || place.pdfIndex !== undefined) {
    const shown = Math.min(width ?? 360, picture.width);
    return { x: place.x, y: place.y, width: shown, height: (shown * picture.height) / picture.width };
  }
  const sheet = !page.pdf && !page.isBoard && sheetPoints(page.sheet), view = place.view;
  const room = sheet || view || { width: 800, height: 1100 };
  const scale = Math.min((room.width - margin * 2) / picture.width, (room.height - margin * 2) / picture.height);
  const w = picture.width * scale, ht = picture.height * scale;
  // Centrada en lo que se ve.
  const middle = view ? view.y + view.height / 2 - ht / 2 : place.y;
  if (!sheet) return { x: Math.max(0, view ? view.x + (view.width - w) / 2 : margin), y: Math.max(0, middle), width: w, height: ht };
  return { x: (room.width - w) / 2, y: Math.min(Math.max(margin, middle), room.height - ht - margin), width: w, height: ht };
}

/** Sin `width`, una foto entra al ancho de la hoja (o de lo que se ve) sin pasar su alto; los stickers y plantillas dan el suyo. */
export async function addPicture(pageID, file, place, width) {
  const bitmap = await createImageBitmap(new Blob([file.data]));
  const max = 1600, k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = new OffscreenCanvas(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  const png = /\.png$/i.test(file.name);
  // Un GIF se guarda tal cual para que siga moviéndose, si no es enorme.
  const gif = /\.gif$/i.test(file.name) && file.data.byteLength < 8e6;
  const data = gif ? new Uint8Array(file.data) : new Uint8Array(await (await c.convertToBlob({ type: png ? 'image/png' : 'image/jpeg', quality: 0.85 })).arrayBuffer());
  const box = pictureBox(pageID, c, place, width);
  const element = M.newElement(device(), pageID, 'image', box.x, box.y, box.width, box.height);
  element.fileID = await jn.putBlob('img', data);
  if (place.pdfIndex !== undefined) element.pdfIndex = place.pdfIndex;
  store.lib.elements[element.id] = element;
  if (width !== 660) recentImage(element.fileID);
  changed();
}

/** Menú «Añadir a la página». place() da dónde ponerlo; added() activa mover objetos. */
export function addMenu(pageID, place, added, typed = added) {
  const add = (kind, width, height, more = {}) => {
    const p = place();
    const element = { ...M.newElement(device(), pageID, kind, p.x, p.y, width, height), ...more };
    if (p.pdfIndex !== undefined) element.pdfIndex = p.pdfIndex;
    store.lib.elements[element.id] = element;
    changed();
    added();
    if (['text', 'sticky', 'link', 'comment'].includes(kind) && !more.text && !more.shape) editElement(element.id);
  };
  return [
    { label: t('Text Box'), action: () => add('text', 220, 80) },
    { label: t('Sticky Note'), action: () => add('sticky', 180, 140) },
    { label: t('Equation'), action: async () => {
      const [source] = await ask('LaTeX', [{ value: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' }]) ?? [];
      const drawn = source && equationCanvas(source);
      if (!drawn) return;
      const png = await new Promise(done => drawn.toBlob(done, 'image/png'));
      await addPicture(pageID, { name: 'ecuacion.png', data: new Uint8Array(await png.arrayBuffer()) }, place(), Math.min(700, drawn.width / 3));
      added();
    } },
    { label: t('Tape'), action: () => add('tape', 200, 32) },
    { label: t('Take Photo'), action: async () => { const f = await takePhoto(); if (f) { await addPicture(pageID, f, place()); added(); } } },
    { label: t('Photo'), action: async () => { const [f] = await jn.openFiles({ title: t('Photo'), extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }); if (f) { await addPicture(pageID, f, place()); added(); } } },
    { label: t('Sticker Library'), action: () => stickerCatalog(async file => { await addPicture(pageID, file, place(), file.picture ? undefined : 360); added(); }) },
    { label: t('Stickers'), items: ['⭐️', '✅', '❗️', '❓', '💡', '📌', '🔥', '❤️', '👍', '🎯', '📅', '🏆'].map(s => ({ label: s, action: () => add('text', 72, 72, { text: s, fontSize: 56 }) })) },
    !vaultOf(store.lib, store.lib.pages[pageID]) && { label: t('Shapes'), items: SHAPES.map(kind => ({ label: t(kind[0].toUpperCase() + kind.slice(1)), action: () => {
      const line = kind === 'line' || kind === 'arrow';
      add('text', line ? 200 : 160, line ? 60 : 140, { shape: line ? kind + ' 0.050 0.500 0.950 0.500' : kind, text: '' });
    } })) },
    !refusesDocuments(pageID) && { label: t('Document (Word, Excel, PowerPoint, PDF)'), items: (() => {
      const pick = async asPages => {
        const extensions = asPages ? (jn.htmlToPDF ? ['pdf', 'docx', 'xlsx', 'pptx', 'rtf'] : ['pdf']) : ['docx', 'xlsx', 'pptx', 'pdf', 'rtf', 'txt', 'md', 'csv', 'mp4', 'mov', 'm4v'];
        const [file] = await jn.openFiles({ title: t('Document (Word, Excel, PowerPoint, PDF)'), extensions });
        if (!file) return;
        const p = place();
        if (await insertDocument(pageID, file, { asPages, pdfIndex: p.pdfIndex, place: p })) added();
      };
      const bring = async use => {
        const [file] = await jn.openFiles({ title: t('Document (Word, Excel, PowerPoint, PDF)'), extensions: ['docx', 'xlsx', 'pptx', 'pdf', 'rtf'] });
        if (!file) return;
        await (await import('./editing.js')).addToPage([file], pageID, use);
        typed();
      };
      return [{ label: t('As a Preview That Opens'), action: () => pick(false) },
        store.lib.pages[pageID]?.pdf ? null : { label: t('All Its Sheets, to Write On'), action: () => pick(true) },
        store.lib.pages[pageID]?.pdf ? null : { label: t('As Editable Text'), action: () => bring('text') },
        store.info.platform === 'web' ? null : { label: t('Attach and Edit the Original'), action: () => bring('edit') }].filter(Boolean);
    })() },
    { label: t('Templates'), items: TEMPLATES.map(([id]) => ({ label: (PRO_TEMPLATES.has(id) && !unlocked() ? '🔒 ' : '') + templateName(id), action: async () => {
      if (PRO_TEMPLATES.has(id) && !requirePro()) return;
      await addPicture(pageID, await templateFile(id), place(), 660);
      added();
    } })) },
    { label: t('Link'), action: () => add('link', 220, 30) },
    { label: t('Paste Link'), action: async () => {
      const address = webAddress(await navigator.clipboard.readText().catch(() => ''));
      if (!address) return toast(es('No hay una dirección web copiada.', 'There is no web address to paste.'));
      add('link', 320, 30, { url: address, text: address });
    } },
    { label: t('Comment'), action: () => add('comment', 34, 30) },
    { label: t('Table of Contents'), action: () => {
      const page = store.lib.pages[pageID], from = place();
      // Cada renglón es un enlace que abre su página.
      M.outline(store.lib, page.sectionID).filter(x => x.page.id !== pageID).forEach((x, i) => {
        const element = { ...M.newElement(device(), pageID, 'link', from.x + x.depth * 18, from.y + i * 26, 300, 24), text: '• ' + (x.page.title || t('Untitled')), targetPageID: x.page.id };
        if (from.pdfIndex !== undefined) element.pdfIndex = from.pdfIndex;
        store.lib.elements[element.id] = element;
      });
      changed();
      added();
    } },
  ];
}

/** La miniatura de lo escrito a mano, para las tarjetas y el panel de páginas. */
export function inkThumb(page) {
  const c = h('canvas', { class: 'ink-thumb', width: 320, height: 360 });
  drawingFor(page.inkID).then(drawing => {
    if (!drawing?.strokes.length) return;
    let right = 700, top = Infinity;
    for (const stroke of drawing.strokes) for (const p of samples(stroke)) { right = Math.max(right, p.x + 20); top = Math.min(top, p.y); }
    const ctx = c.getContext('2d'), k = c.width / right;
    ctx.scale(k, k);
    ctx.translate(0, -Math.max(0, top - 20));
    for (const stroke of drawing.strokes) drawStroke(ctx, stroke);
  }, () => {});
  return c;
}
