// Barra de lápices, como PenBar.swift: tres grosores y tres colores por herramienta. Se guarda en este equipo.
import { h, t, es, menu } from './ui.js';

const PALETTE = ['#000000', '#e5332a', '#1d5fd1', '#1f9d55', '#f08c00', '#8b3fc4', '#ffd60a', '#ffffff'];
/** id → [icono, nombre, tinta de PencilKit, grosores] */
export const PENS = {
  pen: ['🖊', 'Ballpoint Pen', 'monoline', [2, 4, 8]],
  fountain: ['✒️', 'Fountain Pen', 'fountainpen', [2, 4, 8]],
  brush: ['🖌', 'Brush', 'watercolor', [12, 24, 40]],
  pencil: ['✏️', 'Pencil', 'pencil', [3, 6, 12]],
  marker: ['🖍', 'Highlighter', 'marker', [12, 20, 32]],
};
const EXTRA = [['eraser', '⌫', 'Eraser'], ['lasso', '⭕', 'Select'], ['laser', '🔴', 'Laser Pointer'], ['type', '⌶', 'Text'], ['space', '↕', 'Insert Space']];
export const ERASERS = [6, 12, 24];

const saved = JSON.parse(localStorage.getItem('pens') ?? '{}');
export const tools = { tool: 'pen', choices: {}, hidden: [], eraserSize: 1, side: 'top', lassoMode: 'free', filter: { ink: true, marker: true, objects: true }, ...saved };
const choice = id => (tools.choices[id] ??= { widths: [...PENS[id][3]], colors: id === 'marker' ? ['#ffd60a', '#7cf07c', '#ff9ad5'] : ['#000000', '#1d5fd1', '#e5332a'], width: 1, color: 0, pressure: 0.5, sharpness: id === 'fountain' ? 0.5 : 0 });
/** La herramienta de tinta en uso (la última, si ahora se borra o selecciona). */
export const pen = () => choice(PENS[tools.tool] ? tools.tool : 'pen');
for (const [key, get] of Object.entries({ color: () => pen().colors[pen().color], width: () => pen().widths[pen().width] })) {
  Object.defineProperty(tools, key, { get, set: v => { pen()[key + 's'][pen()[key]] = v; }, enumerable: false });
}
export const inkType = () => (PENS[tools.tool] ?? PENS.pen)[2];
export const keepTools = () => { localStorage.setItem('pens', JSON.stringify(tools)); dispatchEvent(new Event('tools')); };
const set = change => { change(); keepTools(); };
const widest = () => tools.tool === 'brush' || tools.tool === 'marker' ? 48 : 20;

const visible = () => [...Object.entries(PENS).map(([id, [icon, label]]) => [id, icon, label]), ...EXTRA].filter(([id]) => !tools.hidden.includes(id) || tools.tool === id);

/** Deslizador dentro de un menú: cambia la herramienta sin cerrarlo. */
function slider(label, shown, input, change) {
  const value = h('small', null, shown(+input.value));
  const range = h('input', { type: 'range', ...input, title: label, 'aria-label': label, oninput: e => { value.textContent = shown(+e.target.value); set(() => change(+e.target.value)); } });
  return { node: h('label', { class: 'menu-slider' }, h('span', null, label), range, value) };
}

/** El menú que sale al mantener presionado (o con el botón derecho) sobre la página. */
export function quickMenu(event, undo, redo, extra = []) {
  const ink = PENS[tools.tool];
  menu(event, [
    ...extra,
    extra.length && '-',
    ...visible().map(([id, icon, label]) => ({ label: icon + ' ' + t(label), checked: tools.tool === id, action: () => set(() => { tools.tool = id; }) })),
    ink && '-',
    ink && { label: t('Color'), items: PALETTE.map(c => ({ label: '⬤ ' + c, color: c, checked: tools.color === c, action: () => set(() => { tools.color = c; }) })) },
    ink && slider(t('Thickness'), v => v.toFixed(1), { min: 1, max: widest(), step: 0.5, value: tools.width }, v => { tools.width = v; }),
    ink && tools.tool !== 'marker' && slider(t('Pressure'), v => Math.round(v * 100) + ' %', { min: 0, max: 1, step: 0.05, value: pen().pressure }, v => { pen().pressure = v; }),
    '-',
    { label: es('Deshacer', 'Undo'), action: undo },
    { label: es('Rehacer', 'Redo'), action: redo },
  ].filter(Boolean));
}

function options(event) {
  const ink = PENS[tools.tool] && pen();
  const level = (label, key) => ({ label, items: [0, 0.25, 0.5, 0.75, 1].map(v => ({ label: v * 100 + ' %', checked: ink[key] === v, action: () => set(() => { ink[key] = v; }) })) });
  const toggle = (label, on, change) => ({ label, checked: on, action: () => set(change) });
  menu(event, [
    ink && tools.tool !== 'marker' && level(es('Presión', 'Pressure'), 'pressure'),
    ink && tools.tool !== 'marker' && level(es('Punta afilada', 'Tip Sharpness'), 'sharpness'),
    tools.tool === 'marker' && toggle(es('Resaltador recto', 'Straight Highlighter'), !!tools.straight, () => { tools.straight = !tools.straight; }),
    tools.tool === 'eraser' && toggle(es('Borrar solo la parte tocada', 'Erase Only What You Touch'), !!tools.pixelEraser, () => { tools.pixelEraser = !tools.pixelEraser; }),
    tools.tool === 'eraser' && toggle(t('Eraser Only Removes Highlighter'), !!tools.markerOnly, () => { tools.markerOnly = !tools.markerOnly; }),
    tools.tool === 'eraser' && toggle(t('Return to the Last Tool After Erasing'), !!tools.eraserReturns, () => { tools.eraserReturns = !tools.eraserReturns; }),
    tools.tool === 'lasso' && toggle(es('Rectángulo', 'Rectangle'), tools.lassoMode === 'rect', () => { tools.lassoMode = tools.lassoMode === 'rect' ? 'free' : 'rect'; }),
    ...(tools.tool === 'lasso' ? [['ink', es('Seleccionar escritura', 'Select Handwriting')], ['marker', es('Seleccionar resaltado', 'Select Highlighter')], ['objects', es('Seleccionar objetos', 'Select Objects')]]
      .map(([k, label]) => toggle(label, tools.filter[k], () => { tools.filter[k] = !tools.filter[k]; })) : []),
    { label: es('Posición de la barra', 'Bar Position'), items: [['top', es('Arriba', 'Top')], ['bottom', es('Abajo', 'Bottom')], ['left', es('Izquierda', 'Left')], ['right', es('Derecha', 'Right')]]
      .map(([v, label]) => ({ label, checked: tools.side === v, action: () => set(() => { tools.side = v; }) })) },
    { label: es('Herramientas visibles', 'Visible Tools'), items: [...Object.entries(PENS).map(([id, p]) => [id, p[1]]), ...EXTRA.map(([id, , label]) => [id, label])]
      .map(([id, label]) => toggle(t(label), !tools.hidden.includes(id), () => { tools.hidden = tools.hidden.includes(id) ? tools.hidden.filter(x => x !== id) : [...tools.hidden, id]; })) },
  ].filter(Boolean));
}

/** Arriba, donde no tapa lo que se escribe: cierra el campo abierto y vuelve a la herramienta de antes. */
export function doneTypingButton(onChange) {
  const button = h('button', { class: 'primary done-typing', onclick: () => {
    document.querySelector('textarea.typing')?.blur();
    tools.tool = tools.before && tools.before !== 'type' ? tools.before : 'pen';
    keepTools();
    onChange();
  } }, '✓ ' + t('Done Typing'));
  const sync = () => { button.hidden = tools.tool !== 'type'; };
  const listen = () => { if (button.isConnected) sync(); else removeEventListener('tools', listen); };
  sync();
  setTimeout(() => addEventListener('tools', listen));
  return button;
}

export function toolPalette(onChange, surfaces, insert) {
  const bar = h('div', { class: 'palette' });
  // Las herramientas van en su propio grupo: redibujarlas no quita lo que el editor añade a la barra.
  const own = h('span', { style: 'display:contents' });
  bar.append(own);
  const draw = () => {
    bar.dataset.side = tools.side;
    bar.parentElement?.setAttribute('data-bar', tools.side);
    const ink = PENS[tools.tool] && pen(), sizes = tools.tool === 'eraser';
    // Como en Goodnotes: deshacer y rehacer al principio; texto e insertar al final.
    const tool = ([id, icon, label]) => h('button', { class: tools.tool === id ? 'on' : '', title: t(label), onclick: () => { set(() => { if (id !== tools.tool) tools.before = tools.tool; tools.tool = id; }); onChange(); } }, icon, h('small', null, t(label)));
    own.replaceChildren(...[
      h('button', { title: es('Deshacer', 'Undo'), onclick: () => surfaces().forEach(s => s.undo()) }, '↶'),
      h('button', { title: es('Rehacer', 'Redo'), onclick: () => surfaces().forEach(s => s.redo()) }, '↷'),
      h('span', { class: 'sep' }),
      ...visible().filter(x => x[0] !== 'type').map(tool),
      h('span', { class: 'sep' }),
      ...(ink ? ink.widths.map((w, i) => h('button', { class: 'nib' + (ink.width === i ? ' on' : ''), title: es('Grosor ', 'Width ') + w, onclick: () => set(() => { ink.width = i; }) }, h('i', { style: `width:${6 + i * 5}px;height:${6 + i * 5}px` }))) : []),
      ink && h('input', { type: 'range', min: 1, max: widest(), step: 0.5, value: tools.width, title: es('Grosor', 'Width'), onchange: e => set(() => { tools.width = +e.target.value; }) }),
      ...(sizes ? ERASERS.map((r, i) => h('button', { class: 'nib' + (tools.eraserSize === i ? ' on' : ''), title: es('Tamaño del borrador', 'Eraser Size'), onclick: () => set(() => { tools.eraserSize = i; }) }, h('i', { style: `width:${6 + i * 6}px;height:${6 + i * 6}px` }))) : []),
      ink && h('span', { class: 'sep' }),
      ...(ink ? ink.colors.map((c, i) => h('button', { class: 'dot' + (ink.color === i ? ' on' : ''), style: `--c:${c}`, title: c, onclick: () => set(() => { ink.color = i; }) })) : []),
      ink && h('button', { title: t('Color'), onclick: e => menu(e, PALETTE.map(c => ({ label: '⬤ ' + c, color: c, checked: tools.color === c, action: () => set(() => { tools.color = c; }) }))) }, '＋'),
      ink && h('input', { type: 'color', value: tools.color, onchange: e => set(() => { tools.color = e.target.value; }) }),
      h('span', { class: 'sep' }),
      h('button', { class: tools.ruler ? 'on' : '', title: es('Regla', 'Ruler'), onclick: () => { set(() => { tools.ruler = !tools.ruler; }); onChange(); } }, '📏'),
      h('button', { title: es('Opciones', 'Options'), onclick: options }, '⚙'),
      h('span', { class: 'sep' }),
      ...visible().filter(x => x[0] === 'type').map(tool),
      insert,
    ].filter(Boolean));
  };
  draw();
  const sync = () => { if (bar.isConnected) draw(); else removeEventListener('tools', sync); };
  setTimeout(() => { addEventListener('tools', sync); draw(); });
  return bar;
}
