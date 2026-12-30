// La ventana de zoom: se escribe en grande abajo y la letra cae pequeña en el recuadro de la página.
import { h, t, es } from './ui.js';
import { drawStroke } from './canvas.js';

const FACTOR = 3, HEIGHT = 210;

export function zoomStrip(surface, scroll, sheetWidth, state, close) {
  const canvas = h('canvas', { class: 'zoom-ink' });
  const frame = h('div', { class: 'zoom-frame', title: t('Zoom Window') });
  state.origin ??= { x: 16, y: 16 };
  const origin = state.origin;
  const region = () => ({ w: canvas.clientWidth / FACTOR, h: HEIGHT / FACTOR });
  // Puntos de pantalla por cada punto de la hoja: el zoom de la página.
  const zoomOfPage = () => surface.zoom();
  let points = null, since = 0, queue = Promise.resolve();
  function draw() {
    const ratio = devicePixelRatio, w = canvas.clientWidth;
    if (!w) return;
    canvas.width = w * ratio; canvas.height = HEIGHT * ratio;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio * FACTOR, 0, 0, ratio * FACTOR, -origin.x * ratio * FACTOR, -origin.y * ratio * FACTOR);
    for (const stroke of surface.drawing.strokes) drawStroke(ctx, stroke);
    if (points?.length) drawStroke(ctx, surface.written.stroke(points));
    const z = zoomOfPage(), r = region();
    Object.assign(frame.style, { left: origin.x * z + 'px', top: origin.y * z + 'px', width: r.w * z + 'px', height: r.h * z + 'px' });
  }
  const show = () => { draw(); frame.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  const move = (dx, dy) => { origin.x = Math.max(0, origin.x + dx); origin.y = Math.max(0, origin.y + dy); show(); };
  const newLine = () => { origin.x = 16; move(0, region().h * 0.85); };
  const forward = () => { if (origin.x + region().w * 1.6 > sheetWidth) newLine(); else move(region().w * 0.6, 0); };
  const at = e => {
    const r = canvas.getBoundingClientRect();
    return surface.written.point(e, origin.x + (e.clientX - r.left) / FACTOR, origin.y + (e.clientY - r.top) / FACTOR, since);
  };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    canvas.setPointerCapture(e.pointerId);
    since = performance.now();
    points = [at(e)];
  });
  canvas.addEventListener('pointermove', e => {
    if (!points) return;
    for (const one of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) points.push(at(one));
    draw();
  });
  const end = () => {
    if (!points) return;
    const done = points; points = null;
    const past = Math.max(...done.map(p => p.x)) > origin.x + region().w * 0.82;
    // En orden: cada trazo se guarda sobre el anterior.
    queue = queue.then(() => surface.written.write(done)).then(() => { if (past) forward(); else draw(); });
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  frame.addEventListener('pointerdown', down => {
    down.stopPropagation();
    frame.setPointerCapture(down.pointerId);
    let last = down;
    const drag = e => { const z = zoomOfPage(); origin.x = Math.max(0, origin.x + (e.clientX - last.clientX) / z); origin.y = Math.max(0, origin.y + (e.clientY - last.clientY) / z); last = e; draw(); };
    frame.addEventListener('pointermove', drag);
    frame.addEventListener('pointerup', () => frame.removeEventListener('pointermove', drag), { once: true });
  });
  surface.root.append(frame);
  const button = (label, title, action) => h('button', { title, onclick: action }, label);
  const el = h('div', { class: 'zoom-strip' }, h('div', { class: 'row-buttons' },
    button('◀', es('Atrás', 'Back'), () => move(-region().w * 0.6, 0)), button('▶', es('Adelante', 'Forward'), forward),
    button('⏎', es('Renglón nuevo', 'New Line'), newLine), button('✕', t('Close'), () => { frame.remove(); close(); })), canvas);
  requestAnimationFrame(show);
  addEventListener('resize', () => el.isConnected && draw());
  return el;
}
