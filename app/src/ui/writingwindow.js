// Una segunda ventana para escribir en la página: sirve para la otra pantalla mientras aquí se lee o se teclea otra cosa.
import * as M from '../core/model.js';
import { samples } from '../core/ink.js';
import { vaultOf } from '../core/vault.js';
import { store, update, subscribe, drawingFor, storeDrawing } from './store.js';
import { sheetPoints } from '../core/connect.js';
import { PENS } from './pens.js';
import { drawStroke, paperPattern } from './canvas.js';
import { elementPNG } from './tools.js';
import { t, es, toast } from './ui.js';

const COLORS = ['#000000', '#0a63d8', '#d83a2e', '#1f9d4d', '#e8820c'];
const opened = new Map();

export function writingWindow(pageID) {
  const page = store.lib.pages[pageID];
  const notebook = store.lib.notebooks[store.lib.sections[page.sectionID]?.notebookID];
  if (vaultOf(store.lib, page) || notebook?.isLocked) return toast(t('Encrypted notebooks hold only text and handwriting.'));
  if (opened.get(pageID) && !opened.get(pageID).closed) return opened.get(pageID).focus();
  const view = window.open('about:blank', 'jnpad-' + pageID, 'width=760,height=900');
  if (!view) return;
  opened.set(pageID, view);
  const doc = view.document;
  doc.title = page.title || t('Untitled');
  doc.body.style.cssText = 'margin:0;display:flex;flex-direction:column;height:100vh;font:13px "Segoe UI",sans-serif;background:#ddd';
  const make = (tag, style, props) => Object.assign(doc.createElement(tag), { ...props, style });
  const bar = make('div', 'display:flex;gap:8px;padding:8px;background:#f4f4f4;align-items:center');
  const scroll = make('div', 'flex:1;overflow:auto;padding:12px');
  const canvas = make('canvas', 'background:#fff;touch-action:none;display:block;margin:auto');
  scroll.append(canvas); doc.body.append(bar, scroll);
  // Los ajustes de accesibilidad de la ventana principal valen también aquí.
  const access = document.documentElement.dataset;
  doc.documentElement.lang = document.documentElement.lang;
  if (access.text !== undefined) bar.style.zoom = getComputedStyle(document.documentElement).getPropertyValue('--zoom');
  if (access.bold !== undefined) doc.body.style.fontWeight = '600';
  if (access.contrast !== undefined) { bar.style.background = '#fff'; bar.style.borderBottom = '2px solid #000'; }
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', es('Escritura a mano de la página', 'Handwriting on the page'));
  let color = COLORS[0], erasing = false, width = 2, points = null, since = 0, drawing = null, shown, under = [], queue = Promise.resolve();
  const swatches = COLORS.map(c => make('button', `width:22px;height:22px;border-radius:50%;background:${c};border:2px solid #fff`, { onclick: () => { color = c; erasing = false; mark(); } }));
  const eraser = make('button', '', { textContent: t('Eraser'), onclick: () => { erasing = !erasing; mark(); } });
  const mark = () => { swatches.forEach((b, i) => { b.setAttribute('aria-pressed', !erasing && COLORS[i] === color); b.style.outline = !erasing && COLORS[i] === color ? '2px solid #0a63d8' : 'none'; }); eraser.style.fontWeight = erasing ? 'bold' : 'normal'; };
  const thickness = make('input', 'width:90px', { type: 'range', min: 1, max: 8, step: 0.5, value: width, oninput: e => { width = +e.target.value; } });
  const past = [];
  const undo = make('button', '', { textContent: es('Deshacer', 'Undo'), onclick: () => { queue = queue.then(async () => { const before = past.pop(); if (before) await keep(before, {}); }); } });
  const names = [es('Negro', 'Black'), es('Azul', 'Blue'), es('Rojo', 'Red'), es('Verde', 'Green'), es('Naranja', 'Orange')];
  swatches.forEach((b, i) => { b.title = names[i]; b.setAttribute('aria-label', names[i]); });
  thickness.setAttribute('aria-label', t('Thickness'));
  if (access.big !== undefined) for (const n of [...swatches, eraser, undo]) Object.assign(n.style, { minWidth: '38px', minHeight: '38px' });
  bar.append(...swatches, thickness, eraser, undo);
  mark();
  const size = () => {
    const sheet = sheetPoints(page.sheet);
    let w = page.isBoard ? 2000 : sheet?.width ?? 700, ht = page.isBoard ? 2000 : sheet?.height ?? 1400;
    for (const s of drawing?.strokes ?? []) for (const p of (s.samples ??= samples(s))) { w = Math.max(w, p.x + 24); ht = Math.max(ht, p.y + 200); }
    return [w, ht];
  };
  function draw() {
    const [w, ht] = size(), ratio = Math.min(view.devicePixelRatio, 16000 / Math.max(w, ht));
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(ht * ratio)) {
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(ht * ratio);
      canvas.style.width = w + 'px'; canvas.style.height = ht + 'px';
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, ht);
    for (const [picture, e] of under) ctx.drawImage(picture, e.x, e.y, e.width, e.height);
    for (const s of drawing?.strokes ?? []) drawStroke(ctx, s);
    if (points?.length) drawStroke(ctx, stroke(points));
  }
  const stroke = list => ({ ink: { type: PENS.pen[2], color: [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255), alpha: 1 }, points: list, transform: [1, 0, 0, 1, 0, 0] });
  async function load() {
    const current = store.lib.pages[pageID];
    if (!current || current.stamp.isDeleted) return view.close();
    if (current.inkID !== shown || !drawing) {
      const next = await drawingFor(current.inkID);
      if (!next) return toast(t('Handwriting is still downloading'));
      drawing = next; shown = current.inkID;
    }
    // Las imágenes y figuras de la página se ven debajo, sin poder moverlas desde aquí.
    under = [];
    for (const e of M.elementsOf(store.lib, pageID)) {
      const png = await elementPNG(e);
      if (png) under.push([await createImageBitmap(new Blob([png])), e]);
    }
    draw();
  }
  async function keep(base, changes) {
    const result = await storeDrawing(base, changes);
    drawing = result.drawing; shown = result.id ?? undefined;
    // Sin motivo 'ink': así la ventana principal vuelve a leer la escritura.
    update('pages', pageID, x => { if (result.id) x.inkID = result.id; else delete x.inkID; }, 'window');
    draw();
  }
  const at = e => {
    const r = canvas.getBoundingClientRect(), pen = e.pointerType === 'pen', force = pen ? Math.max(0.05, e.pressure) : 0.5;
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: (performance.now() - since) / 1000, force, azimuth: 0, altitude: Math.PI / 2, opacity: 1, width: pen ? width * (0.5 + force) : width };
  };
  canvas.addEventListener('pointerdown', e => {
    if (!drawing || (e.button !== 0 && e.pointerType === 'mouse')) return;
    canvas.setPointerCapture(e.pointerId); since = performance.now(); points = [at(e)];
  });
  canvas.addEventListener('pointermove', e => { if (!points) return; points.push(at(e)); if (!erasing) draw(); });
  const end = () => {
    if (!points) return;
    const done = points, rub = erasing; points = null;
    queue = queue.then(async () => {
      // Lo último guardado, que también puede venir de la ventana principal.
      const base = await drawingFor(store.lib.pages[pageID].inkID);
      if (!base) return;
      const changes = rub
        ? { removed: new Set(base.strokes.flatMap((s, i) => ((s.samples ??= samples(s)).some(q => done.some(p => Math.hypot(q.x - p.x, q.y - p.y) < 8 + q.width / 2)) ? [i] : []))) }
        : { added: [stroke(done)] };
      if (rub && !changes.removed.size) return;
      past.push(base);
      await keep(base, changes);
    }).catch(e => console.error(e));
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  const paper = paperPattern(page.paper, page.lineScale);
  if (paper) Object.assign(canvas.style, { backgroundImage: paper.image, backgroundSize: paper.size });
  const dispose = subscribe(why => {
    if (view.closed) return dispose();
    if (why !== 'window' && why !== 'status' && why !== 'typing' && store.lib.pages[pageID]?.inkID !== shown) load();
  });
  view.addEventListener('pagehide', () => { dispose(); opened.delete(pageID); });
  load();
}
