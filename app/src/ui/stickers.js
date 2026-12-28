// Stickers propios (en colecciones), rótulos y marcas, como Catalog.swift y Bundled.swift.
import { store, saveSettings } from './store.js';
import { h, t, es, sheet, ask, menu, toast, blobURL } from './ui.js';

const LABELS = [['Today', '#007aff'], ['Urgent', '#ff3b30'], ['Review', '#af52de'], ['Idea', '#ff9500'], ['Goal', '#34c759'], ['Note', '#30b0c7'], ['Remember', '#ff2d55'], ['Finished', '#5856d6']];
const MARKS = [['Done', '#34c759', '✓'], ['Wrong', '#ff3b30', '✕'], ['Important', '#ff9500', '!'], ['Question', '#af52de', '?'], ['Idea', '#ffcc00', '★'], ['Next', '#007aff', '➜'], ['1', '#30b0c7', '1'], ['2', '#30b0c7', '2'], ['3', '#30b0c7', '3'], ['Flag', '#ff2d55', '⚑']];

const png = async canvas => new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
function banner(word, color) {
  const text = word.toLocaleUpperCase(), font = '800 40px "Segoe UI", system-ui, sans-serif';
  const probe = new OffscreenCanvas(1, 1).getContext('2d');
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width) + 80, ht = 76;
  const canvas = new OffscreenCanvas(w * 2, ht * 2), ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.beginPath(); ctx.moveTo(4, 6); ctx.lineTo(w - 4, 6); ctx.lineTo(w - 24, ht / 2); ctx.lineTo(w - 4, ht - 6); ctx.lineTo(4, ht - 6); ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = font; ctx.textBaseline = 'middle'; ctx.fillText(text, 26, ht / 2);
  return canvas;
}
function seal(color, mark) {
  const canvas = new OffscreenCanvas(320, 320), ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.beginPath(); ctx.arc(80, 80, 72, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '800 82px "Segoe UI", "Segoe UI Symbol", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(mark, 80, 83);
  return canvas;
}

export function recentImage(id) {
  saveSettings({ recentImages: [id, ...(store.settings.recentImages ?? []).filter(x => x !== id)].slice(0, 12) });
}
const stamp = () => Date.now() + '.png';
export async function saveSticker(data, collection) {
  await jn.writeBytes(`stickers/${collection ? collection + '/' : ''}${stamp()}`, data);
}

/** place({name, data}) pone la imagen en la página. */
export function stickerCatalog(place) {
  let category = 'all', query = '', byName = false;
  const list = h('div');
  const tile = (name, url, data, remove) => h('button', { class: 'sticker', title: name, onclick: async () => { s.close(); await place({ name: 'sticker.png', data: await data(), picture: category === 'recent' }); },
    oncontextmenu: remove && (e => menu(e, [{ label: t('Delete'), danger: true, action: async () => { await remove(); draw(); } }])) }, h('img', { src: url }), h('small', null, name));
  const drawn = async (name, canvas) => ({ name, url: URL.createObjectURL(await canvas.convertToBlob()), data: () => png(canvas) });
  const stored = async (path, name) => {
    const data = await jn.readBytes(path);
    return { name, url: URL.createObjectURL(new Blob([data], { type: 'image/png' })), data: async () => data, remove: () => jn.removeFile(path) };
  };
  async function items() {
    const all = [];
    if (category === 'all' || category === 'labels') for (const [word, color] of LABELS) all.push(await drawn(t(word), banner(t(word), color)));
    if (category === 'all' || category === 'marks') for (const [word, color, mark] of MARKS) all.push(await drawn(t(word), seal(color, mark)));
    if (category === 'all' || category === 'mine') {
      let i = 0;
      for (const f of await jn.listFiles('stickers')) if (!f.folder && f.name.endsWith('.png')) all.push(await stored('stickers/' + f.name, t('My Sticker %lld', ++i)));
    }
    if (category === 'recent') {
      let i = 0;
      for (const id of store.settings.recentImages ?? []) {
        const data = await jn.readBlob('img', id);
        if (data) all.push({ name: t('Picture %lld', ++i), url: await blobURL('img', id), data: async () => data });
      }
    }
    return all;
  }
  let turn = 0;
  async function draw() {
    const mine = ++turn;
    const match = name => !query || name.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    let shown = (await items()).filter(x => match(x.name));
    if (byName) shown.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const sections = [h('div', { class: 'sticker-grid' }, shown.map(x => tile(x.name, x.url, x.data, x.remove)))];
    if (category === 'all' || category === 'mine') {
      for (const folder of (await jn.listFiles('stickers')).filter(f => f.folder && match(f.name))) {
        const pictures = [];
        for (const f of await jn.listFiles('stickers/' + folder.name)) if (f.name.endsWith('.png')) pictures.push(await stored(`stickers/${folder.name}/${f.name}`, folder.name));
        sections.push(h('div', { class: 'row-buttons' }, h('b', null, folder.name), h('button', { onclick: async () => {
          const files = await jn.openFiles({ title: t('Add'), extensions: ['png', 'jpg', 'jpeg', 'webp'], multiple: true });
          for (const [n, file] of files.entries()) {
            const bitmap = await createImageBitmap(new Blob([file.data])), k = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
            const canvas = new OffscreenCanvas(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
            canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            await jn.writeBytes(`stickers/${folder.name}/${Date.now()}-${n}.png`, await png(canvas));
          }
          draw();
        } }, '＋')), h('div', { class: 'sticker-grid' }, pictures.map(x => tile(x.name, x.url, x.data, x.remove))));
      }
    }
    if (mine === turn) list.replaceChildren(...sections);
  }
  const tabs = h('div', { class: 'segmented' }, [['all', 'All'], ['recent', 'Recent'], ['labels', 'Labels'], ['marks', 'Marks'], ['mine', 'Mine']].map(([id, label]) => h('button', { class: id === category ? 'on' : '', onclick: e => {
    category = id;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.target));
    draw();
  } }, t(label))));
  draw();
  const s = sheet(t('Stickers'), [h('div', { class: 'row-buttons' }, tabs,
    h('button', { onclick: e => { byName = !byName; e.target.classList.toggle('on', byName); draw(); } }, t('Sort by Name')),
    h('button', { onclick: async () => {
      const r = await ask(t('New Collection'), [{ label: t('Name') }], { ok: t('Create') });
      // Windows no admite estos caracteres ni puntos o espacios al final.
      const name = r?.[0].replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').trim().replace(/[. ]+$/, '');
      if (!name || name.startsWith('.')) return;
      try { await jn.makeFolder('stickers/' + name); draw(); } catch { toast(es('No se pudo crear la colección.', 'Could not create the collection.')); }
    } }, t('New Collection'))), h('input', { type: 'search', placeholder: t('Search Stickers'), oninput: e => { query = e.target.value; draw(); } }), list], { wide: true });
}
