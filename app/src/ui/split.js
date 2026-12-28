// Vista dividida: dos páginas a la vez, al lado o una sobre otra, como en el Mac.
import * as M from '../core/model.js';
import { vaultOf } from '../core/vault.js';
import { store, device, changed } from './store.js';
import { h, t, sheet, formatDate } from './ui.js';

/** Lo que puede ir en la segunda mitad: ni libretas con candado ni páginas cifradas. */
export function canOpenElsewhere(page) {
  const lib = store.lib, notebook = lib.notebooks[lib.sections[page.sectionID]?.notebookID];
  return !!page && !page.stamp.isDeleted && !!notebook && notebook.isLocked !== true && !vaultOf(lib, page);
}

export function splitPicker(current, open) {
  const list = h('div');
  const sectionID = store.lib.pages[current]?.sectionID;
  const s = sheet(t('Open in Split View'), [], {});
  const choose = id => { s.close(); open(id); };
  const make = more => {
    const page = { ...M.newPage(device(), sectionID), ...more };
    store.lib.pages[page.id] = page;
    changed();
    choose(page.id);
  };
  const draw = query => {
    const q = M.fold(query);
    const pages = M.livePages(store.lib).filter(p => p.id !== current && canOpenElsewhere(p) && (!q || M.fold(p.title + ' ' + p.body).includes(q)))
      .sort((a, b) => b.stamp.updatedAt - a.stamp.updatedAt).slice(0, 200);
    list.replaceChildren(...pages.map(p => h('button', { class: 'row-button', onclick: () => choose(p.id) },
      h('span', null, (p.pdf ? '📄 ' : p.isBoard ? '〰 ' : '') + (p.title || t('Untitled'))),
      h('small', null, `${store.lib.sections[p.sectionID]?.title ?? ''} · ${formatDate(M.toDate(p.stamp.updatedAt), { day: 'numeric', month: 'short' })}`))));
  };
  s.dialog.querySelector('.sheet-body').append(
    h('input', { type: 'search', placeholder: t('Search'), oninput: e => draw(e.target.value) }),
    canOpenElsewhere(store.lib.pages[current]) ? h('div', { class: 'row-buttons' },
      h('button', { onclick: () => make({}) }, t('New Note')),
      h('button', { onclick: () => make({ isBoard: true }) }, t('New Whiteboard'))) : '',
    list);
  draw('');
}

const clamp = v => Math.min(0.75, Math.max(0.25, v || 0.5));

/** Coloca las dos mitades con un separador que se arrastra. */
export function splitView(first, second, { choose, close }) {
  const divider = h('div', { class: 'divider', role: 'separator', tabindex: 0, title: t('Resize Split View') });
  const pane = h('div', { class: 'pane' },
    h('header', { class: 'pane-bar' }, h('button', { onclick: choose }, '▤ ' + t('Choose Another Page')), h('button', { onclick: close, title: t('Close') }, '✕')),
    second);
  const box = h('div', { class: 'editors split' }, first, divider, pane);
  let ratio = clamp(+localStorage.getItem('splitRatio'));
  const apply = () => { first.style.flex = `0 0 calc((100% - 14px) * ${ratio})`; };
  const set = value => { ratio = clamp(value); localStorage.setItem('splitRatio', ratio); apply(); };
  apply();
  divider.addEventListener('pointerdown', down => {
    divider.setPointerCapture(down.pointerId);
    const move = e => {
      const r = box.getBoundingClientRect();
      set(box.classList.contains('stacked') ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width);
    };
    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', () => divider.removeEventListener('pointermove', move), { once: true });
  });
  divider.addEventListener('keydown', e => {
    const step = { ArrowLeft: -0.05, ArrowUp: -0.05, ArrowRight: 0.05, ArrowDown: 0.05 }[e.key];
    if (step) { e.preventDefault(); set(ratio + step); }
  });
  new ResizeObserver(() => box.classList.toggle('stacked', !(box.clientWidth >= 700 && box.clientWidth > box.clientHeight * 0.9))).observe(box);
  return box;
}
