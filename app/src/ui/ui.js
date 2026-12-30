// Utilidades: traducción, creación de elementos, menús y diálogos.
import { store } from './store.js';

let table = {};
const SPANISH = {
  'Sync Folder': 'Carpeta de sincronización', 'Choose Folder…': 'Elegir carpeta…', 'Stop Syncing': 'Dejar de sincronizar',
  'Ask My Notes': 'Preguntar a mis notas', 'Ask': 'Preguntar',
  'Bullets': 'Viñetas', 'Checklist': 'Lista de control', 'Created': 'Creación', 'Modified': 'Modificación', 'Numbering': 'Numeración',
  'Password': 'Contraseña', 'Record': 'Grabar', 'Notebook Style': 'Estilo de libreta', 'Folder': 'Carpeta', 'Search': 'Buscar', 'Section': 'Sección',
};
export async function loadLanguage(choice, system) {
  const want = choice || system || 'es';
  const code = want.startsWith('zh') ? 'zh-Hans' : want.startsWith('pt') ? 'pt-BR' : want.slice(0, 2);
  table = {};
  if (code !== 'en') {
    // fetch() no abre archivos locales; la importación de JSON sí.
    try { table = (await import(`./i18n/${code}.json`, { with: { type: 'json' } })).default; } catch (e) { console.error(e); }
    if (code === 'es') table = { ...SPANISH, ...table };
  }
  document.documentElement.lang = code;
}
export function t(key, ...args) {
  let i = 0;
  return (table[key] ?? key).replace(/%(\d\$)?(lld|@)/g, () => args[i++] ?? '');
}
/** Para textos propios de Windows que no existen en la app de Mac. */
export const es = (spanish, english, ...args) => {
  if (document.documentElement.lang !== 'es') return t(english, ...args);
  let i = 0;
  return spanish.replace(/%(\d\$)?(lld|@)/g, () => args[i++] ?? '');
};

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter(c => c !== undefined && c !== null && c !== false));
  return el;
}

export function menu(event, items) {
  event.preventDefault();
  event.stopPropagation();
  document.querySelector('.menu')?.remove();
  const box = h('div', { class: 'menu' });
  const build = (list, into) => {
    for (const item of list.filter(Boolean)) {
      if (item === '-') into.append(h('hr', null));
      else if (item.node) into.append(item.node);
      else if (item.items) {
        const sub = h('div', { class: 'submenu' });
        build(item.items, sub);
        into.append(h('div', { class: 'item has-sub' }, item.label, h('span', null, '›'), sub));
      } else into.append(h('button', { class: 'item' + (item.danger ? ' danger' : ''), disabled: item.disabled, onclick: () => { box.remove(); item.action(); } },
        h('span', null, item.checked ? '✓ ' : '', item.label), item.hint && h('small', null, item.hint)));
    }
  };
  build(items, box);
  document.body.append(box);
  // Un menú más alto que la ventana se desplaza; sus submenús se abren dentro.
  box.classList.toggle('scroll', box.offsetHeight > innerHeight - 16);
  const anchor = event.currentTarget instanceof Element && event.type === 'click' ? event.currentTarget.getBoundingClientRect() : null;
  const x = anchor ? anchor.left : event.clientX, y = anchor ? anchor.bottom + 4 : event.clientY;
  box.style.left = Math.min(x, innerWidth - box.offsetWidth - 8) + 'px';
  box.style.top = Math.max(8, Math.min(y, innerHeight - box.offsetHeight - 8)) + 'px';
  box.classList.toggle('flip', x + box.offsetWidth * 2 > innerWidth);
  setTimeout(() => addEventListener('pointerdown', function close(e) {
    if (box.contains(e.target)) return;
    box.remove();
    removeEventListener('pointerdown', close);
  }));
}

export function sheet(title, content, { wide = false, side = false, buttons } = {}) {
  // El panel lateral no tapa la página: se puede leer y escribir mientras está abierto.
  if (side) document.querySelectorAll('dialog.side').forEach(d => d.close());
  const dialog = h('dialog', { class: side ? 'side' : wide ? 'wide' : '' });
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.append(h('header', null, h('h2', null, title), h('button', { onclick: close }, t('Done'))),
    h('div', { class: 'sheet-body' }, content), buttons ? h('footer', null, buttons(close)) : '');
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('close', () => { dialog.remove(); if (side) document.body.classList.toggle('has-side', !!document.querySelector('dialog.side')); });
  document.body.append(dialog);
  if (side) { dialog.show(); document.body.classList.add('has-side'); }
  else dialog.showModal();
  return { close, dialog };
}

/** Pide uno o varios valores; devuelve null si se cancela. */
export function ask(title, fields, { ok = t('Save'), message, danger } = {}) {
  return new Promise(resolve => {
    // Con `options` es una lista para elegir: [[valor, texto]].
    const inputs = fields.map(f => f.options ? h('select', { title: f.label }, f.options.map(([value, text]) => h('option', { value }, text)))
      : h('input', { type: f.type ?? 'text', value: f.value ?? '', placeholder: f.label ?? '' }));
    let done = false;
    const finish = value => { if (done) return; done = true; dialog.close(); dialog.remove(); resolve(value); };
    const dialog = h('dialog', { class: 'ask' },
      h('form', { onsubmit: e => { e.preventDefault(); finish(inputs.map(i => i.value)); } },
        h('h2', null, title), message && h('p', null, message), inputs,
        h('footer', null, h('button', { type: 'button', onclick: () => finish(null) }, t('Cancel')),
          h('button', { class: danger ? 'danger primary' : 'primary', type: 'submit' }, ok))));
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(null); });
    document.body.append(dialog);
    dialog.showModal();
    inputs[0]?.select?.();
  });
}
export const confirmBox = async (title, message, ok) => (await ask(title, [], { ok, message, danger: true })) !== null;
export function toast(text) {
  const el = h('div', { class: 'toast' }, text);
  document.body.append(el);
  setTimeout(() => el.remove(), 4000);
}

export const COLOR_LABELS = { red: '#ff3b30', orange: '#ff9500', yellow: '#ffcc00', green: '#34c759', blue: '#007aff', purple: '#af52de', gray: '#8e8e93' };
export const labelName = key => store.settings.labelNames?.[key] || t(key[0].toUpperCase() + key.slice(1));
export const formatDate = (date, options = { day: 'numeric', month: 'short' }) => date[options.timeStyle ? 'toLocaleString' : 'toLocaleDateString'](document.documentElement.lang, options);

const urls = new Map();
/** URL temporal de un archivo guardado. */
export async function blobURL(kind, id, type) {
  const key = kind + id;
  if (!urls.has(key)) {
    const data = await jn.readBlob(kind, id);
    if (!data) return null;
    urls.set(key, URL.createObjectURL(new Blob([data], type ? { type } : undefined)));
  }
  return urls.get(key);
}
