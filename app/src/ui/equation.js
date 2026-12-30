// Port de Equation.swift: un compositor pequeño para lo común de LaTeX (fracciones, raíces, potencias, índices y símbolos).
import { SYMBOLS } from '../core/latex.js';

const font = size => `${size}px "Cambria Math", Cambria, "Times New Roman", serif`;

/** La ecuación dibujada en un lienzo, o null si no hay nada que dibujar. */
export function equationCanvas(source, size = 34, color = '#000') {
  const chars = [...source], measure = document.createElement('canvas').getContext('2d');
  let at = 0;
  const text = (string, s) => {
    measure.font = font(s);
    return { width: measure.measureText(string).width, up: s * 0.93, down: s * 0.25, draw: (c, x, y) => { c.font = font(s); c.fillText(string, x, y); } };
  };
  const atom = s => {
    if (at >= chars.length) return text('', s);
    const next = chars[at++];
    if (next === '{') { const box = row(s); if (chars[at] === '}') at++; return box; }
    if (next !== '\\') return text('+-=<>'.includes(next) ? ` ${next} ` : next, s);
    let name = '';
    while (at < chars.length && /\p{L}/u.test(chars[at])) name += chars[at++];
    if (name === 'frac') {
      const top = atom(s * 0.85), bottom = atom(s * 0.85), width = Math.max(top.width, bottom.width) + 8, axis = s * 0.3;
      return { width, up: axis + top.down + top.up + 3, down: Math.max(0, bottom.up + bottom.down + 3 - axis), draw: (c, x, y) => {
        top.draw(c, x + (width - top.width) / 2, y - axis - 3 - top.down);
        c.fillRect(x + 1, y - axis, width - 2, 1.5);
        bottom.draw(c, x + (width - bottom.width) / 2, y - axis + 3 + bottom.up);
      } };
    }
    if (name === 'sqrt') {
      const inside = atom(s), hook = s * 0.55;
      return { width: inside.width + hook + 4, up: inside.up + 4, down: inside.down, draw: (c, x, y) => {
        c.beginPath();
        c.moveTo(x, y - s * 0.25); c.lineTo(x + hook * 0.45, y + inside.down - 3); c.lineTo(x + hook, y - inside.up - 2); c.lineTo(x + hook + inside.width + 3, y - inside.up - 2);
        c.lineWidth = 1.5; c.stroke();
        inside.draw(c, x + hook + 2, y);
      } };
    }
    if (!name) return text(chars[at++] ?? '', s);
    return text(SYMBOLS[name] ?? name, s);
  };
  const row = s => {
    const boxes = [];
    while (at < chars.length && chars[at] !== '}') {
      const next = chars[at];
      if (next !== '^' && next !== '_') { boxes.push(atom(s)); continue; }
      at++;
      const small = atom(Math.max(s * 0.68, 9)), base = boxes.pop() ?? text('', s), rise = next === '^' ? s * 0.42 : -s * 0.2;
      boxes.push({ width: base.width + small.width, up: Math.max(base.up, small.up + rise), down: Math.max(base.down, small.down - rise),
        draw: (c, x, y) => { base.draw(c, x, y); small.draw(c, x + base.width, y - rise); } });
    }
    return { width: boxes.reduce((n, b) => n + b.width, 0), up: Math.max(0, ...boxes.map(b => b.up)), down: Math.max(0, ...boxes.map(b => b.down)),
      draw: (c, x, y) => { for (const b of boxes) { b.draw(c, x, y); x += b.width; } } };
  };
  const box = row(size);
  if (!(box.width > 0)) return null;
  const canvas = document.createElement('canvas'), w = Math.ceil(box.width) + 12, ht = Math.ceil(box.up + box.down) + 12;
  canvas.width = w * 3; canvas.height = ht * 3;
  const c = canvas.getContext('2d');
  c.scale(3, 3); c.fillStyle = '#fff'; c.fillRect(0, 0, w, ht); c.fillStyle = c.strokeStyle = color;
  box.draw(c, 6, 6 + box.up);
  return canvas;
}
