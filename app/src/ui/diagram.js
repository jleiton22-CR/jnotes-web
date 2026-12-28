// La misma página dibujada como mapa mental, diagrama de flujo o esquema (como Diagrams.swift).
import * as M from '../core/model.js';
import { outlineTree } from '../core/outline.js';
import { vaultOf } from '../core/vault.js';
import { store, device, changed } from './store.js';
import { h, t, es, sheet, toast } from './ui.js';
import { requirePro } from './pro.js';
import { ollama } from './tools.js';

const BRANCH = ['#3b82f6', '#22c55e', '#f97316', '#a855f7', '#ec4899', '#14b8a6'], ROOT = '#5856d6';
const BOX = 190;

function sourceText(page) {
  const written = M.layersOf(store.lib, page.id).map(l => l.text);
  return [page.body, page.inkText, ...written, page.checklist.map(c => '- ' + c.text).join('\n')].filter(Boolean).join('\n')
    .replace(/\{\/?(red|orange|green|blue|purple|font|s|hl|fx|sub|sup|u)?(:[^{}]*)?\}/g, '').replace(/\*\*|~~|\+\+|==/g, '');
}

const measure = document.createElement('canvas').getContext('2d');
const font = filled => (filled ? '600 15px' : '13px') + ' "Segoe UI", system-ui, sans-serif';
function box(node, color, filled = false) {
  measure.font = font(filled);
  const lines = [''];
  for (const word of node.title.split(/(?<= )/)) {
    for (const piece of measure.measureText(word).width > BOX - 20 ? [...word] : [word]) {
      if (lines.at(-1) && measure.measureText(lines.at(-1) + piece).width > BOX - 20) lines.push('');
      lines[lines.length - 1] += piece;
    }
  }
  return { lines, color, filled, w: BOX, h: lines.length * 18 + 18, x: 0, y: 0 };
}

/** Coloca las cajas y las líneas; devuelve {boxes, lines, width, height}. */
function layout(tree, style) {
  const boxes = [], lines = [], line = (...points) => lines.push(points);
  const put = (b, x, y) => { b.x = x; b.y = y; boxes.push(b); return b; };
  /** Rama hacia un lado (+1 derecha, -1 izquierda). Devuelve su caja y la altura usada. */
  const branch = (node, color, side, x, y) => {
    const own = box(node, color);
    let height = 0;
    const kids = node.children.map(child => { const made = branch(child, color, side, x + side * (BOX + 32), y + height); height += made.height + 10; return made; });
    height = Math.max(own.h, height - 10);
    put(own, x, y + (height - own.h) / 2);
    for (const kid of kids) {
      const from = side > 0 ? x + BOX : x, to = side > 0 ? kid.box.x : kid.box.x + BOX, mid = from + side * 16;
      line(color, [from, own.y + own.h / 2], [mid, own.y + own.h / 2], [mid, kid.box.y + kid.box.h / 2], [to, kid.box.y + kid.box.h / 2]);
    }
    return { box: own, height };
  };
  if (style === 0) {
    const root = box(tree, ROOT, true), totals = [];
    for (const side of [1, -1]) {
      let y = 0;
      const themes = [];
      tree.children.forEach((theme, i) => {
        if (i % 2 !== (side > 0 ? 0 : 1)) return;
        const start = boxes.length, lineStart = lines.length;
        const made = branch(theme, BRANCH[i % 6], side, side * (BOX + 46), y);
        themes.push({ made, start, lineStart, color: BRANCH[i % 6] });
        y += made.height + 18;
      });
      totals.push({ side, height: Math.max(0, y - 18), themes, end: boxes.length, lineEnd: lines.length });
    }
    const tall = Math.max(root.h, ...totals.map(x => x.height));
    put(root, 0, (tall - root.h) / 2);
    for (const { side, height, themes, end, lineEnd } of totals) {
      const shift = (tall - height) / 2;
      if (themes.length) {
        for (const b of boxes.slice(themes[0].start, end)) b.y += shift;
        for (const l of lines.slice(themes[0].lineStart, lineEnd)) for (const p of l.slice(1)) p[1] += shift;
      }
      for (const { made, color } of themes) {
        const from = side > 0 ? BOX : 0, to = side > 0 ? made.box.x : made.box.x + BOX;
        line(color, [from, root.y + root.h / 2], [from + side * 20, root.y + root.h / 2], [from + side * 20, made.box.y + made.box.h / 2], [to, made.box.y + made.box.h / 2]);
      }
    }
  } else if (style === 1) {
    let previous = put(box(tree, ROOT, true), 0, 0), y = previous.h + 34;
    tree.children.forEach((step, i) => {
      const color = BRANCH[i % 6], own = box(step, color);
      let height = 0;
      const kids = step.children.map(child => { const made = branch(child, color, 1, BOX + 24, y + height); height += made.height + 6; return made; });
      put(own, 0, y);
      for (const kid of kids) line(color, [BOX, y + own.h / 2], [BOX + 12, y + own.h / 2], [BOX + 12, kid.box.y + kid.box.h / 2], [kid.box.x, kid.box.y + kid.box.h / 2]);
      const top = previous.y + previous.h, x = BOX / 2;
      line('#8e8e93', [x, top + 4], [x, y - 4]);
      line('#8e8e93', [x - 5, y - 10], [x, y - 4], [x + 5, y - 10]);
      previous = own;
      y += Math.max(own.h, height - 6) + 34;
    });
  } else {
    let y = 0;
    const text = (title, x, size) => { boxes.push({ plain: true, title, size, x, y, w: 520 - x, h: size + 10 }); y += size + 10; };
    text(tree.title, 0, 20);
    const walk = (node, number, depth) => node.children.forEach((child, i) => {
      const own = number ? `${number}.${i + 1}` : `${i + 1}`;
      text(`${own}  ${child.title}`, depth * 22, depth ? 13 : 15);
      walk(child, own, depth + 1);
    });
    walk(tree, '', 0);
  }
  const left = Math.min(...boxes.map(b => b.x)), right = Math.max(...boxes.map(b => b.x + b.w)), bottom = Math.max(...boxes.map(b => b.y + b.h));
  return { boxes, lines, left, width: right - left + 60, height: bottom + 60 };
}

function paint(canvas, tree, style, zoom) {
  const { boxes, lines, left, width, height } = layout(tree, style);
  const ratio = Math.min(2, 8000 / Math.max(width, height));
  canvas.width = width * ratio; canvas.height = height * ratio;
  canvas.style.width = width * zoom + 'px'; canvas.style.height = height * zoom + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  ctx.translate(30 - left, 30);
  ctx.lineWidth = 2;
  for (const [color, ...points] of lines) {
    ctx.strokeStyle = color; ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.textBaseline = 'middle';
  for (const b of boxes) {
    if (b.plain) { ctx.textAlign = 'left'; ctx.fillStyle = '#000'; ctx.font = `${b.size > 13 ? '600 ' : ''}${b.size}px "Segoe UI", system-ui, sans-serif`; ctx.fillText(b.title, b.x, b.y + b.h / 2); continue; }
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.filled ? b.color : '#fff'; ctx.fill();
    ctx.strokeStyle = b.color; ctx.stroke();
    ctx.fillStyle = b.filled ? '#fff' : '#000'; ctx.font = font(b.filled); ctx.textAlign = 'center';
    b.lines.forEach((text, i) => ctx.fillText(text.trim(), b.x + b.w / 2, b.y + 18 + i * 18));
  }
}

export function diagram(page) {
  if (!requirePro()) return;
  let style = 0, zoom = 1, organized = null;
  const tree = () => outlineTree(page.title || t('Untitled'), organized ?? sourceText(page));
  const holder = h('div', { class: 'diagram-scroll' });
  const canvas = h('canvas');
  /** Al abrir y al cambiar de vista, que quepa entero a lo ancho. */
  const fit = () => { zoom = Math.max(0.3, Math.min(1, holder.clientWidth / layout(tree(), style).width || 1)); draw(); };
  const draw = () => {
    const root = tree();
    if (!root.children.length) return holder.replaceChildren(h('p', null, t('Nothing to draw yet')), h('p', { class: 'hint' }, t('Write headings with # and points with - on this page.')));
    paint(canvas, root, style, zoom);
    holder.replaceChildren(canvas);
  };
  const tabs = h('div', { class: 'segmented' }, ['Mind Map', 'Flowchart', 'Outline'].map((label, i) => h('button', { class: i === style ? 'on' : '', onclick: e => {
    style = i;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.target));
    fit();
  } }, t(label))));
  sheet(t('Diagram'), [h('div', { class: 'row-buttons' }, tabs,
    h('button', { title: t('Zoom Out'), onclick: () => { zoom = Math.max(0.3, zoom - 0.2); draw(); } }, '−'),
    h('button', { title: t('Zoom In'), onclick: () => { zoom = Math.min(2, zoom + 0.2); draw(); } }, '+'),
    h('button', { onclick: async e => {
      e.target.disabled = true;
      try { organized = await ollama('Turn the notes into an outline. Use "# " for main themes and "- " for points, indented by two spaces. Keep the language of the notes. Nothing else.\n\n' + sourceText(page).slice(0, 6000)); draw(); }
      catch { toast(es('Hace falta Ollama para organizar con IA.', 'Ollama is needed.')); }
      e.target.disabled = false;
    } }, '✨ ' + t('Organize with AI')),
    !page.pdf && !vaultOf(store.lib, page) && h('button', { onclick: async () => {
      const root = tree();
      if (!root.children.length) return;
      paint(canvas, root, style, zoom);
      const blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
      const w = parseFloat(canvas.style.width) / zoom, ht = parseFloat(canvas.style.height) / zoom, width = Math.min(600, w);
      const element = M.newElement(device(), page.id, 'image', 20, 40, width, width * ht / w);
      element.fileID = await jn.putBlob('img', new Uint8Array(await blob.arrayBuffer()));
      store.lib.elements[element.id] = element;
      changed();
      draw();
      toast(t('Add to Page') + ' ✓');
    } }, t('Add to Page'))), holder], { wide: true });
  if (tree().children.length) fit(); else draw();
}
