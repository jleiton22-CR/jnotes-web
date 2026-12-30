// Biblioteca: barra lateral, cuadrícula de libretas y páginas, búsqueda y ajustes.
import * as M from '../core/model.js';
import * as R from '../core/richtext.js';
import { isEncrypted, vaultOf } from '../core/vault.js';
import { store, device, load, changed, update, subscribe, emit, sync, watchFolder, flush, saveSettings, PREFIX, outgoing, drawingFor } from './store.js';
import { h, t, es, menu, sheet, ask, confirmBox, toast, loadLanguage, formatDate, labelName, blobURL, COLOR_LABELS } from './ui.js';
import { requirePro, unlocked } from './pro.js';
import { pageEditor, labelMenu, PAPERS } from './editor.js';
import { pdfEditor, pdfText } from './pdfview.js';
import { importFiles, htmlToText } from './importing.js';
import { SHEETS } from '../core/connect.js';
import { watchEdits } from './editing.js';
import * as vaults from './vaults.js';
import { splitPicker, splitView, canOpenElsewhere } from './split.js';
import { yearPlanner, addPaperTemplate, pageFromPaper, studyTimer } from './extras.js';
import { combinePages, combineNotebooks } from './combine.js';
import { canCombine, canCombineNotebooks } from '../core/combine.js';
import { similarPages } from '../core/insights.js';
import { help, welcome } from './welcome.js';
import { es as es9 } from './helptext.js';
import { cloudButtons, folderName } from './cloud.js';
import { COVERS, coverImage } from './designs.js';
import { takePhoto } from './camera.js';
import { privacySection } from './privacy.js';
import { importAssistant } from './importassistant.js';
import { inkText, canRecognize } from './handwriting.js';
import { businessCard, isEmptyCard, vcard } from '../core/card.js';
import { attachFile } from './importing.js';
import { inkThumb, addPicture } from './canvas.js';
import { present, ollama, exportPDF, notePDF } from './tools.js';
import { loadFonts } from './fonts.js';
import { calendar } from './calendar.js';

const $sidebar = document.getElementById('sidebar'), $main = document.getElementById('main');
let place = { kind: 'documents' }, query = '', open = null, beside = null, trail = [];
const lib = () => store.lib;
const same = (a, b) => a.kind === b.kind && a.id === b.id;

// Qué se ve
const hidden = notebook => !!notebook && ((notebook.isLocked && !store.unlocked.has(notebook.id)));
const pageHidden = page => hidden(lib().notebooks[lib().sections[page.sectionID]?.notebookID]) || !!page.sealed;
const visible = () => M.livePages(lib()).filter(p => !pageHidden(p));
/** El filtro de la biblioteca, como en Apple; se recuerda en este equipo. */
const FILTERS = [['all', 'All', () => true], ['handwriting', 'Handwriting', p => !!p.inkID], ['pdf', 'PDF', p => !!p.pdf], ['boards', 'Whiteboards', p => !!p.isBoard],
  ['audio', 'With Audio', p => M.recordingsOf(lib(), p.id).length > 0], ['favorites', 'Favorites', p => !!p.isFavorite]];
const filterNow = () => FILTERS.find(f => f[0] === localStorage.getItem('pageFilter')) ?? FILTERS[0];
const passes = page => filterNow()[2](page);
const notebookPages = id => M.liveSections(lib(), id).flatMap(s => M.outline(lib(), s.id).map(x => x.page)).filter(p => !pageHidden(p));
const sortPages = list => {
  const by = store.settings.pageSort ?? 'modified';
  const kind = p => p.pdf ? 0 : p.isBoard ? 1 : 2;
  return [...list].sort((a, b) => by === 'type' ? kind(a) - kind(b) || b.stamp.updatedAt - a.stamp.updatedAt : by === 'title' ? a.title.localeCompare(b.title, undefined, { numeric: true }) : by === 'created' ? b.createdAt - a.createdAt : b.stamp.updatedAt - a.stamp.updatedAt);
};
function smartMatches(folder, page) {
  return (!folder.tag || M.tagsOf(page).includes(folder.tag)) && (!folder.label || page.colorLabel === folder.label)
    && (!folder.text || M.fold(page.title + ' ' + page.body + ' ' + page.inkText).includes(M.fold(folder.text))) && (!folder.favorite || page.isFavorite)
    && (!folder.days || page.stamp.updatedAt > M.now() - folder.days * 86400);
}
function placedPages() {
  if (query) return M.search(lib(), query, documentText).filter(p => !pageHidden(p));
  switch (place.kind) {
    case 'favorites': return sortPages(visible().filter(p => p.isFavorite));
    case 'recent': return sortPages(visible()).slice(0, 60);
    case 'label': return sortPages(visible().filter(p => p.colorLabel === place.id));
    case 'tag': return sortPages(visible().filter(p => M.tagsOf(p).includes(place.id)));
    case 'smart': return sortPages(visible().filter(p => smartMatches((store.settings.smartFolders ?? []).find(f => f.id === place.id) ?? {}, p)));
    case 'boards': return sortPages(visible().filter(p => p.isBoard));
    case 'folder': return sortPages(M.liveNotebooks(lib()).filter(n => (n.folder === place.id || n.folder?.startsWith(place.id + '/')) && !hidden(n)).flatMap(n => notebookPages(n.id)));
    case 'trash': return M.deletedPages(lib()).filter(p => !pageHidden(p));
    default: return [];
  }
}

// Crear
function defaultSection(notebookID) {
  let notebook = notebookID && lib().notebooks[notebookID];
  notebook ??= M.liveNotebooks(lib()).find(n => !hidden(n) && !isEncrypted(n));
  if (!notebook) { notebook = M.newNotebook(device(), t('Notebook'), document.documentElement.lang); lib().notebooks[notebook.id] = notebook; }
  let section = M.liveSections(lib(), notebook.id)[0];
  if (!section) { section = M.newSection(device(), notebook.id, t('Section')); lib().sections[section.id] = section; }
  return section.id;
}
function currentSection() {
  if (place.kind === 'section') return place.id;
  return place.kind === 'notebook' ? defaultSection(place.id) : inbox();
}
/** La sección «Entrada»; se crea la primera vez. */
function inbox() {
  const title = t('Inbox'), open_ = M.liveNotebooks(lib()).filter(n => !isEncrypted(n) && !hidden(n));
  const found = open_.flatMap(n => M.liveSections(lib(), n.id)).find(s => s.title === title && !isEncrypted(s));
  if (found) return found.id;
  let notebook = open_[0];
  if (!notebook) { notebook = M.newNotebook(device(), t('Notebook')); lib().notebooks[notebook.id] = notebook; }
  const section = M.newSection(device(), notebook.id, title);
  lib().sections[section.id] = section;
  changed();
  return section.id;
}
function addPageTo(sectionID, { title, body }) {
  const page = M.newPage(device(), sectionID, title);
  page.body = body;
  lib().pages[page.id] = page;
  changed();
}

function newPage(more = {}) {
  const sectionID = currentSection();
  const section = lib().sections[sectionID];
  if (section.sealed || lib().notebooks[section.notebookID]?.vault && isEncrypted(lib().notebooks[section.notebookID]) && !store.keys.has(section.notebookID)) return toast(es('Desbloquea la libreta primero.', 'Unlock it first.'));
  const page = { ...M.newPage(device(), sectionID), ...more };
  if (!page.paper && store.settings.defaultPaper) page.paper = store.settings.defaultPaper;
  if (!page.isBoard && !page.tint && store.settings.defaultTint) page.tint = store.settings.defaultTint;
  if (!page.isBoard && !page.sheet && store.settings.defaultSheet) page.sheet = store.settings.defaultSheet;
  if (place.kind === 'label') page.colorLabel = place.id;
  if (place.kind === 'favorites') page.isFavorite = true;
  lib().pages[page.id] = page;
  changed();
  openPage(page.id);
  requestAnimationFrame(() => $main.querySelector('input.title')?.focus());
  return page.id;
}
/** Lo que está esperando: tarjetas por repasar, comentarios abiertos y tareas sin marcar, como la campana de Apple. */
function notices() {
  const comments = Object.values(lib().elements).filter(e => e.kind === 'comment' && !e.stamp.isDeleted && !e.isResolved);
  const all = visible().sort((a, b) => a.title.localeCompare(b.title)).flatMap(page => [
    ['🗂', 'Cards to review: %@', (page.cards ?? []).filter(c => c.due <= M.now()).length],
    ['💬', 'Open comments: %@', comments.filter(e => e.pageID === page.id).length],
    ['☑', 'Pending tasks: %@', page.checklist.filter(c => !c.isDone).length],
  ].filter(x => x[2]).map(([icon, label, count]) => ({ page, icon, text: t(label, count) })));
  const panel = sheet(t('Notifications'), all.length ? h('div', { class: 'lines' }, all.map(n => h('button', { class: 'row-button', onclick: () => { panel.close(); openPage(n.page.id); } },
    h('span', null, `${n.icon} ${n.page.title || t('Untitled')}`), h('small', null, n.text)))) : h('p', { class: 'hint' }, t('Nothing is waiting')));
}

/** Una página con lo que dice la tarjeta, su foto y una ficha de contacto. */
async function readCard(file) {
  if (!file || !requirePro()) return;
  const lines = await jn.readCardText(file.data);
  if (!lines) return toast(es('Windows no pudo leer texto de la imagen. Comprueba que tu idioma tenga reconocimiento de texto.', 'Windows could not read text from the picture.'));
  const card = businessCard(lines);
  if (isEmptyCard(card)) return toast(t('No contact details could be read from this card.'));
  const name = card.name || t('Business Card');
  const id = newPage({ title: name, body: [card.role, card.company, ...card.phones, ...card.emails, ...card.websites, card.address].filter(Boolean).join('\n') });
  if (!id) return;
  await addPicture(id, file, { x: 40, y: 260 }, 420);
  await attachFile(id, { name: `${name.replace(/[\\/:*?"<>|]/g, '-')}.vcf`, data: new TextEncoder().encode(vcard(card)) });
  changed();
  render();
}
const cardItems = () => (store.info.platform !== 'win32' ? [] : [
  { label: t('Scan Business Card'), action: async () => readCard(await takePhoto()) },
  { label: t('Read Business Card'), action: async () => readCard((await jn.openFiles({ title: t('Read Business Card'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }))[0]) },
]);

async function newNotebook() {
  const r = await ask(t('New Notebook'), [{ label: t('Name'), value: t('Notebook') }]);
  if (!r?.[0]) return;
  const notebook = M.newNotebook(device(), r[0], document.documentElement.lang);
  if (place.kind === 'folder') notebook.folder = place.id;
  lib().notebooks[notebook.id] = notebook;
  lib().sections[defaultSection(notebook.id)];
  go({ kind: 'notebook', id: notebook.id });
  changed();
  const cover = COVERS.find(c => c[0] === store.settings.defaultCover)?.[0];
  if (cover) {
    const id = await jn.putBlob('img', await coverImage(cover, notebook.color));
    update('notebooks', notebook.id, x => { x.cover = id; });
  }
}
const day = d => formatDate(d, { day: 'numeric', month: 'long' });
function templates() {
  const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const weekday = i => new Intl.DateTimeFormat(document.documentElement.lang, { weekday: 'long' }).format(new Date(2024, 0, i + 1));
  return [
    { name: t('Meeting Notes'), body: `## ${t('Agenda')}\n- \n\n## ${t('Attendees')}\n- \n\n## ${t('Next steps')}\n- [ ] ` },
    { name: t('To-Do List'), checklist: ['', '', ''], paper: 'checklist' },
    { name: t('Cornell Notes'), body: '', paper: 'cornell' },
    { name: t('Weekly Plan'), body: week.map((_, i) => `## ${weekday(i)}\n- `).join('\n\n') },
    { name: t('Habit Tracker'), body: R.tableText([[t('Habit'), ...week.map((_, i) => weekday(i).slice(0, 2))], ...[1, 2, 3, 4].map(() => ['', '', '', '', '', '', '', ''])]) },
    ...(store.settings.templates ?? []),
  ];
}
/** Una plantilla propia trae también su escritura y sus objetos; los conectores unen las copias. */
const fromTemplate = x => {
  const id = newPage({ title: `${x.name} · ${day(new Date())}`, body: x.body ?? '', paper: x.paper, isBoard: x.isBoard, ...(x.sheet && { sheet: x.sheet }), ...(x.tint && { tint: x.tint }), ...(x.inkID && { inkID: x.inkID }), checklist: (x.checklist ?? []).map(text => ({ id: M.uuid(), text, isDone: false })) });
  if (!id || !x.elements?.length) return;
  const names = new Map(x.elements.map(e => [e.id, M.uuid()]));
  for (const e of x.elements) {
    const copy = { ...structuredClone(e), id: names.get(e.id), pageID: id, stamp: M.newStamp(device()) };
    if (copy.ends) copy.ends = copy.ends.map(end => names.get(end) ?? end);
    lib().elements[copy.id] = copy;
  }
  changed();
  render();
};

async function importFile() {
  const files = await jn.openFiles({ title: t('Import File'), multiple: true });
  if (!files.length) return;
  const section = currentSection();
  const first = await importFiles(files, section);
  if (first && files.length === 1) openPage(first.id); else render();
}
/** La página web tal como se ve, sin su código, convertida en PDF. */
async function importWebPDF() {
  const r = await ask(t('Import Web Page'), [{ label: 'https://' }], { ok: t('Import') });
  if (!r?.[0]) return;
  const url = /^https?:/i.test(r[0]) ? r[0] : 'https://' + r[0];
  try {
    const html = await jn.fetchPage(url), title = htmlToText(html).title || new URL(url).hostname;
    const data = new Uint8Array(await jn.htmlToPDF(`<base href="${url.replace(/"/g, '%22')}">` + html));
    const first = await importFiles([{ name: `${title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 60)}.pdf`, data }], currentSection());
    if (first) openPage(first.id); else render();
  } catch { toast(es('No se pudo descargar la página.', 'Could not load the page.')); }
}

async function importWeb() {
  const r = await ask(t('Import Web Page'), [{ label: 'https://' }], { ok: t('Import') });
  if (!r?.[0]) return;
  try {
    const { title, text } = htmlToText(await jn.fetchPage(/^https?:/i.test(r[0]) ? r[0] : 'https://' + r[0]));
    newPage({ title: title || r[0], body: text + '\n\n' + r[0] });
  } catch { toast(es('No se pudo descargar la página.', 'Could not load the page.')); }
}

// Navegar
function go(next) { marked = null; place = next; query = ''; open = null; beside = null; trail = []; render(); }
/** Las últimas páginas abiertas, como las pestañas de Apple. */
const openTabs = () => JSON.parse(localStorage.getItem('openTabs') ?? '[]');
const keepTabs = ids => localStorage.setItem('openTabs', JSON.stringify(ids));
function tabStrip() {
  const pages = openTabs().map(id => lib().pages[id]).filter(p => p && !p.stamp.isDeleted && !pageHidden(p));
  if (pages.length < 2) return null;
  return h('div', { class: 'page-tabs' }, pages.map(p => h('span', { class: p.id === open ? 'on' : '' },
    h('button', { onclick: () => openPage(p.id) }, p.title || t('Untitled')),
    h('button', { title: t('Close'), onclick: () => {
      keepTabs(openTabs().filter(id => id !== p.id));
      if (p.id === open) open = pages.filter(x => x !== p).at(-1).id;
      render();
    } }, '✕'))));
}
async function openPage(id, { follow = false } = {}) {
  const page = lib().pages[id];
  if (!page || page.stamp.isDeleted || pageHidden(page)) return;
  if (follow && open && open !== id) trail.push(open); else if (!follow) trail = [];
  open = id;
  localStorage.setItem('lastPage', id);
  if (!openTabs().includes(id)) keepTabs([...openTabs(), id].slice(-8));
  render();
}
addEventListener('open-page', e => openPage(e.detail, { follow: true }));
// Pasar página no se apunta en «Volver», y no se hace con la pantalla partida.
addEventListener('turn-page', e => { if (e.detail.from === open && !beside) openPage(e.detail.to); });
const chooseBeside = () => splitPicker(open, id => { beside = id; render(); });
addEventListener('beside', chooseBeside);
/** Abre o cierra la segunda mitad. */
function toggleSplit() {
  if (!open) return;
  if (beside) { beside = null; render(); } else chooseBeside();
}
addEventListener('split', toggleSplit);

let shown = [], layout = '';
function renderEditor() {
  const ids = [open, beside].filter(Boolean), tabs = tabStrip();
  if (layout === ids.join()) { $main.querySelector('.page-tabs')?.remove(); if (tabs) $main.prepend(tabs); return; }
  layout = ids.join();
  // Las páginas que siguen abiertas no se vuelven a crear.
  shown.filter(s => !ids.includes(s.id)).forEach(s => s.editor.dispose());
  shown = ids.map(id => shown.find(s => s.id === id) ?? { id, editor: (lib().pages[id].pdf ? pdfEditor : pageEditor)(id, () => {
    if (id === beside) beside = null;
    else open = trail.pop() ?? null;
    render();
  }) });
  const [first, second] = shown.map(s => s.editor.el);
  first.style.flex = '';
  if (second) second.style.flex = '';
  $main.replaceChildren(...[tabs].filter(Boolean), second ? splitView(first, second, { choose: chooseBeside, close: () => { beside = null; render(); } }) : h('div', { class: 'editors' }, first));
}

function render() {
  drawSidebar();
  if (open && (!lib().pages[open] || pageHidden(lib().pages[open]))) open = null;
  if (beside && (!open || !lib().pages[beside] || beside === open || !canOpenElsewhere(lib().pages[beside]))) beside = null;
  if (open) return renderEditor();
  shown.forEach(s => s.editor.dispose());
  shown = [];
  layout = '';
  drawContent();
}

// Barra lateral
const row = (target, icon, label, color, menuItems, extra = '') => h('button', {
  class: 'nav' + (same(place, target) && !query ? ' on' : '') + extra, onclick: () => go(target),
  oncontextmenu: menuItems && (e => menu(e, menuItems())),
}, h('i', { style: color && 'color:' + color }, icon), h('span', null, label));

function group(key, title, ...children) {
  const closed = (store.settings.closedMenus ?? []).includes(key);
  return h('section', null, h('button', { class: 'group-title', onclick: () => {
    saveSettings({ closedMenus: closed ? store.settings.closedMenus.filter(x => x !== key) : [...(store.settings.closedMenus ?? []), key] });
    drawSidebar();
  } }, title, h('span', null, closed ? '›' : '⌄')), closed ? [] : children);
}

/** Las páginas publicadas de la app; el sitio las tiene en inglés y en español. */
const sitePage = page => `https://jnotes.jglapps.com/${document.documentElement.lang.startsWith('es') ? 'es/' : ''}${page}`;

/** Lo que ofrece «Nuevo», en la barra lateral y en la biblioteca. */
const newItems = () => [
    { label: t('New Notebook'), action: newNotebook },
    { label: t('Whiteboard'), action: () => newPage({ isBoard: true }) },
    { label: t('Import File'), action: importFile },
    { label: t('Quick Note'), hint: 'Ctrl+N', action: () => newPage() },
    { label: t('From a Template'), items: [...templates().map(x => ({ label: x.name, action: () => fromTemplate(x) })),
      ...(store.settings.papers ?? []).map(x => ({ label: x.name, action: async () => { const page = await pageFromPaper(x, currentSection()); if (page) openPage(page.id); } })),
      { label: es('Añadir plantilla de papel…', 'Add paper template…'), action: addPaperTemplate },
      ...((store.settings.templates ?? []).length ? [{ label: t('Delete Template'), items: store.settings.templates.map((x, i) => ({ label: x.name, danger: true, action: () => saveSettings({ templates: store.settings.templates.filter((_, k) => k !== i) }) })) }] : [])] },
    { label: t('Planner'), action: planner },
    { label: es('Planificador anual (PDF)', 'Year planner'), action: annual },
    { label: t('Study Timer'), action: studyTimer },
    { label: t('New Folder'), action: newFolder },
    '-',
    { label: t('Import Notes'), action: () => importAssistant({ chooseFiles: importFile, fromWeb: importWeb, done: page => { if (page) openPage(page.id); else render(); } }) },
    ...cardItems(),
];

/** Un clic ofrece todo; dos empiezan una nota rápida, como en Goodnotes. */
let pendingNew = null;
function newClick(event) {
  event.stopPropagation();
  if (pendingNew) { clearTimeout(pendingNew); pendingNew = null; newPage(); return; }
  const at = event.currentTarget.getBoundingClientRect();
  pendingNew = setTimeout(() => {
    pendingNew = null;
    menu({ preventDefault() {}, stopPropagation() {}, clientX: at.left, clientY: at.bottom + 4 }, newItems());
  }, 300);
}

// Las carpetas vacías son solo de este equipo; en cuanto entra un cuaderno se comportan como las demás.
function folderPaths() {
  const all = new Set();
  for (const path of [...M.liveNotebooks(lib()).map(n => n.folder), ...(store.settings.emptyFolders ?? [])]) {
    const parts = (path ?? '').split('/').filter(Boolean);
    while (parts.length) { all.add(parts.join('/')); parts.pop(); }
  }
  // Por tramos: una carpeta va justo antes de sus subcarpetas.
  return [...all].sort((a, b) => a.replaceAll('/', '\u0001') < b.replaceAll('/', '\u0001') ? -1 : 1);
}

const inFolder = (folder, path) => folder === path || !!folder?.startsWith(path + '/');
const emptyFolder = path => !M.liveNotebooks(lib()).some(n => inFolder(n.folder, path));

async function newFolder() {
  const r = await ask(t('New Folder'), [{ label: t('Folder, or Folder/Subfolder') }]);
  const path = (r?.[0] ?? '').split('/').map(x => x.trim()).filter(Boolean).join('/');
  if (!path || folderPaths().includes(path)) return;
  await saveSettings({ emptyFolders: [...(store.settings.emptyFolders ?? []), path] });
  go({ kind: 'folder', id: path });
}

async function removeFolder(path) {
  await saveSettings({ emptyFolders: (store.settings.emptyFolders ?? []).filter(x => !inFolder(x, path)) });
  if (place.kind === 'folder' && inFolder(place.id, path)) go({ kind: 'documents' });
  else drawSidebar();
}

function drawSidebar() {
  const notebooks = M.liveNotebooks(lib());
  const pages = visible();
  const labels = Object.keys(COLOR_LABELS).filter(k => pages.some(p => p.colorLabel === k));
  const tags = [...new Set(pages.flatMap(M.tagsOf))].sort();
  const folders = folderPaths();
  const scroll = $sidebar.querySelector('.scroll')?.scrollTop ?? 0;
  const list = h('div', { class: 'scroll' },
    h('section', null,
      h('button', { class: 'nav', onclick: () => go({ kind: 'section', id: inbox() }) }, h('i', null, '📥'), h('span', null, t('Inbox'))),
      row({ kind: 'documents' }, '▦', t('Documents'), '#3b82f6'), row({ kind: 'recent' }, '🕘', t('Recent')), row({ kind: 'favorites' }, '★', t('Favorites'), '#ffcc00'),
      row({ kind: 'marked' }, '☑', t('Marked Lines'), '#34c759'), row({ kind: 'boards' }, '〰', t('Whiteboards'), '#5856d6'), row({ kind: 'trash' }, '🗑', t('Recently Deleted'), '#8e8e93')),
    labels.length ? group('labels', t('Color Labels'), labels.map(k => row({ kind: 'label', id: k }, '●', labelName(k), COLOR_LABELS[k]))) : '',
    group('organize', t('Organize'), [['✨', t('Ask My Notes'), () => askNotes()], ['📅', t('Task Calendar'), () => calendar({ open: openPage, visible: p => !pageHidden(p), dated: datedTasks, inbox, newPage: addPageTo })], ['📄', t('Report'), report], ['⧉', t('Repeated'), repeated]]
      .map(([icon, label, action]) => h('button', { class: 'nav', onclick: action }, h('i', null, icon), h('span', null, label)))),
    group('smart', t('Smart Folders'), (store.settings.smartFolders ?? []).map(f => row({ kind: 'smart', id: f.id }, '⚙', f.name, '#af52de', () => [{ label: t('Delete'), danger: true, action: () => { saveSettings({ smartFolders: store.settings.smartFolders.filter(x => x.id !== f.id) }); go({ kind: 'recent' }); } }])),
      h('button', { class: 'nav', onclick: newSmartFolder }, h('i', null, '+'), h('span', null, t('New Smart Folder')))),
    tags.length ? group('tags', t('Tags'), tags.map(tag => row({ kind: 'tag', id: tag }, '#', tag, '#30b0c7'))) : '',
    group('notebooks', t('Notebooks'), notebooks.filter(n => !n.folder).map(notebookRows),
      folders.map(path => [row({ kind: 'folder', id: path }, '🗀', path.split('/').at(-1), null, emptyFolder(path) ? () => [{ label: t('Delete Folder'), danger: true, action: () => removeFolder(path) }] : null, ' depth' + Math.min(3, path.split('/').length - 1)), h('div', { class: 'nested' }, notebooks.filter(n => n.folder === path).map(notebookRows))])),
    h('button', { class: 'nav add', onclick: newClick }, h('i', null, '+'), h('span', null, t('New'))));
  $sidebar.replaceChildren(h('div', { class: 'top-bar' }, window.jnAccount.bar()), h('header', null, h('h1', null, 'J Notes'), h('button', { title: es('Ayuda', 'Help'), onclick: help }, '?'), h('button', { title: t('Settings'), onclick: settings }, '⚙')), list,
    h('footer', null, store.syncing ? '⟳ ' + t('Syncing…') : store.status || (store.settings.syncFolder ? '✓ ' + t('Last Sync') + ' ' + (store.lastSync?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) ?? '—') : h('button', { class: 'link', onclick: settings }, es9('Activar sincronización con iPhone', 'Set up sync')))));
  list.scrollTop = scroll;
}

function notebookRows(notebook) {
  const locked = hidden(notebook) || (isEncrypted(notebook) && !store.keys.has(notebook.id));
  const sections = hidden(notebook) ? [] : M.liveSections(lib(), notebook.id);
  const groups = [...new Set(sections.map(s => s.group).filter(Boolean))].sort();
  const expanded = (place.kind === 'notebook' && place.id === notebook.id) || (place.kind === 'section' && lib().sections[place.id]?.notebookID === notebook.id);
  const sectionRow = s => sortable(row({ kind: 'section', id: s.id }, s.vault?.isOff !== true && s.vault ? (store.keys.has(s.id) ? '🔓' : '🔒') : '▌', s.title || t('Section'), s.color ? '#' + s.color : null, () => sectionMenu(s), ' sub'), 'sections', s, sections);
  return [sortable(row({ kind: 'notebook', id: notebook.id }, locked ? '🔒' : isEncrypted(notebook) ? '🔓' : '📓', notebook.title, notebook.color ? '#' + notebook.color : null, () => notebookMenu(notebook)), 'notebooks', notebook, M.liveNotebooks(lib())),
    expanded ? [sections.filter(s => !s.group).map(sectionRow), groups.map(g => [h('small', { class: 'group-name', oncontextmenu: e => menu(e, [
      { label: t('Rename'), action: async () => { const r = await ask(t('Rename'), [{ label: t('Group Name'), value: g }]); if (r?.[0]?.trim()) { sections.filter(s => s.group === g).forEach(s => update('sections', s.id, x => { x.group = r[0].trim(); })); } } },
      { label: t('Ungroup'), action: () => sections.filter(s => s.group === g).forEach(s => update('sections', s.id, x => { delete x.group; })) }]) }, g), sections.filter(s => s.group === g).map(sectionRow)])] : []];
}

/** Sube o baja una libreta o sección cambiando su orden. */
function step(table, record, siblings, by) {
  const i = siblings.findIndex(x => x.id === record.id), j = i + by;
  if (j < 0 || j >= siblings.length) return;
  const keys = siblings.map(x => x.order ?? x.createdAt);
  const list = [...siblings];
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((x, n) => { if ((x.order ?? x.createdAt) !== keys[n]) update(table, x.id, r => { r.order = keys[n]; }); });
}
/** Arrastrar una libreta o sección sobre otra la deja en su lugar. */
function sortable(element, table, record, siblings) {
  const type = `text/${table}`;
  element.draggable = true;
  element.addEventListener('dragstart', e => e.dataTransfer.setData(type, record.id));
  element.addEventListener('dragover', e => { if (e.dataTransfer.types.includes(type)) e.preventDefault(); });
  element.addEventListener('drop', e => {
    const id = e.dataTransfer.getData(type), list = [...siblings];
    const from = list.findIndex(x => x.id === id), to = list.findIndex(x => x.id === record.id);
    if (from < 0 || to < 0 || from === to) return;
    e.preventDefault(); e.stopPropagation();
    const keys = list.map(x => x.order ?? x.createdAt);
    list.splice(to, 0, ...list.splice(from, 1));
    list.forEach((x, n) => { if ((x.order ?? x.createdAt) !== keys[n]) update(table, x.id, r => { r.order = keys[n]; }); });
  });
  return element;
}
const rename = async (table, record) => { const r = await ask(t('Rename'), [{ value: record.title }]); if (r?.[0]) update(table, record.id, x => { x.title = r[0]; }); };

function notebookMenu(n) {
  const sealed = isEncrypted(n), open_ = store.keys.has(n.id);
  return [
    { label: t('New Section'), disabled: sealed && !open_ || hidden(n), action: async () => { const r = await ask(t('New Section'), [{ label: t('Name') }]); if (!r?.[0]) return; const s = M.newSection(device(), n.id, r[0]); lib().sections[s.id] = s; go({ kind: 'section', id: s.id }); changed(); } },
    { label: t('Rename'), action: () => rename('notebooks', n) },
    { label: t('Color'), items: [null, '3B82F6', '8B5CF6', 'EC4899', 'EF4444', 'F97316', '10B981', '0EA5A4', '64748B'].map(c => ({ label: c ? '#' + c : t('None'), checked: (n.color ?? null) === c, action: () => update('notebooks', n.id, x => { if (c) x.color = c; else delete x.color; }) })) },
    { label: t('Cover'), disabled: sealed, action: async () => { const [f] = await jn.openFiles({ title: t('Cover'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }); if (!f) return; const id = await jn.putBlob('img', f.data); update('notebooks', n.id, x => { x.cover = id; }); } },
    { label: es('Portadas incluidas', 'Included Covers'), disabled: sealed, items: [...COVERS.map(([cover, spanish, english]) => ({ label: es(spanish, english), action: async () => { const id = await jn.putBlob('img', await coverImage(cover, n.color)); update('notebooks', n.id, x => { x.cover = id; }); } })),
      { label: es('Sin portada', 'No Cover'), disabled: !n.cover, action: () => update('notebooks', n.id, x => { delete x.cover; }) }] },
    { label: t('Move to Folder…'), action: async () => { const r = await ask(t('Move to Folder'), [{ label: t('Folder, or Folder/Subfolder'), value: n.folder }]); if (r) update('notebooks', n.id, x => { if (r[0].trim()) x.folder = r[0].trim(); else delete x.folder; }); } },
    { label: es('Combinar en', 'Combine Into'), disabled: !M.liveNotebooks(lib()).some(o => canCombineNotebooks(lib(), n.id, o.id)), items: M.liveNotebooks(lib()).filter(o => canCombineNotebooks(lib(), n.id, o.id)).map(o => ({ label: o.title || t('Untitled'), action: async () => { if (await combineNotebooks(n, o)) go({ kind: 'notebook', id: o.id }); } })) },
    { label: t('Move Up'), action: () => step('notebooks', n, M.liveNotebooks(lib()), -1) },
    { label: t('Move Down'), action: () => step('notebooks', n, M.liveNotebooks(lib()), 1) },
    '-',
    sealed ? (open_ ? { label: t('Lock Now'), action: () => vaults.lockNow(n.id) } : { label: t('Unlock'), action: () => vaults.unlock(n.id) }) : { label: t('Encrypt with Password'), action: () => vaults.encrypt(n.id) },
    sealed && open_ && { label: t('Change Password'), action: () => vaults.newPassword(n.id) },
    sealed && open_ && { label: t('Remove Encryption'), action: () => vaults.removeEncryption(n.id) },
    n.isLocked ? { label: t('Remove Lock'), action: async () => { if (await vaults.askPIN()) update('notebooks', n.id, x => { delete x.isLocked; }); } } : { label: t('Lock'), action: async () => { if (!store.settings.pin && !(await vaults.askPIN())) return; store.unlocked.delete(n.id); update('notebooks', n.id, x => { x.isLocked = true; }); } },
    '-',
    { label: t('Delete'), danger: true, action: async () => { if (await confirmBox(t('Delete it and all of its pages?'), n.title, t('Delete'))) { M.deleteNotebook(lib(), n.id, device()); go({ kind: 'documents' }); changed(); } } },
  ];
}

function sectionMenu(s) {
  const sealed = isEncrypted(s), open_ = store.keys.has(s.id);
  return [
    { label: t('Rename'), action: () => rename('sections', s) },
    { label: t('Color'), items: [null, '3B82F6', '8B5CF6', 'EC4899', 'EF4444', 'F97316', '10B981'].map(c => ({ label: c ? '#' + c : t('None'), action: () => update('sections', s.id, x => { if (c) x.color = c; else delete x.color; }) })) },
    { label: t('Move to Group…'), action: async () => { const r = await ask(t('Move to Group'), [{ label: t('Group Name'), value: s.group }]); if (r) update('sections', s.id, x => { if (r[0].trim()) x.group = r[0].trim(); else delete x.group; }); } },
    { label: t('Move to Notebook'), disabled: sealed, items: M.liveNotebooks(lib()).filter(n => n.id !== s.notebookID && !isEncrypted(n) && !isEncrypted(lib().notebooks[s.notebookID])).map(n => ({ label: n.title, action: () => update('sections', s.id, x => { x.notebookID = n.id; }) })) },
    { label: t('Move Up'), action: () => step('sections', s, M.liveSections(lib(), s.notebookID), -1) },
    { label: t('Move Down'), action: () => step('sections', s, M.liveSections(lib(), s.notebookID), 1) },
    '-',
    sealed ? (open_ ? { label: t('Lock Now'), action: () => vaults.lockNow(s.id) } : { label: t('Unlock'), action: () => vaults.unlock(s.id) }) : { label: t('Encrypt with Password'), disabled: isEncrypted(lib().notebooks[s.notebookID]), action: () => vaults.encrypt(s.id) },
    sealed && open_ && { label: t('Change Password'), action: () => vaults.newPassword(s.id) },
    sealed && open_ && { label: t('Remove Encryption'), action: () => vaults.removeEncryption(s.id) },
    '-',
    { label: t('Delete'), danger: true, action: async () => { if (await confirmBox(t('Delete it and all of its pages?'), s.title, t('Delete'))) { M.deleteSection(lib(), s.id, device()); go({ kind: 'notebook', id: s.notebookID }); changed(); } } },
  ];
}

function pageMenu(p) {
  if (p.stamp.isDeleted) return [{ label: t('Restore'), action: () => { M.restorePage(lib(), p.id, device()); changed(); } }];
  const siblings = M.outline(lib(), p.sectionID).map(x => x.page).filter(x => x.parentPageID === p.parentPageID);
  return [
    { label: t(p.isFavorite ? 'Remove Favorite' : 'Favorite'), action: () => update('pages', p.id, x => { if (x.isFavorite) delete x.isFavorite; else x.isFavorite = true; }) },
    labelMenu(p),
    { label: t('Duplicate'), disabled: !!vaultOf(lib(), p), action: () => { M.duplicatePage(lib(), p.id, device()); changed(); } },
    { label: t('New Subpage'), action: () => { const page = M.newPage(device(), p.sectionID); page.parentPageID = p.id; lib().pages[page.id] = page; changed(); openPage(page.id); } },
    { label: t('Move to Section'), disabled: !!vaultOf(lib(), p), items: M.liveNotebooks(lib()).filter(n => !isEncrypted(n) && !hidden(n)).flatMap(n => M.liveSections(lib(), n.id).filter(s => s.id !== p.sectionID && !isEncrypted(s)).map(s => ({ label: `${n.title} › ${s.title}`, action: () => { M.movePage(lib(), p.id, s.id, device()); changed(); } }))) },
    { label: es('Combinar en', 'Combine Into'), disabled: !M.outline(lib(), p.sectionID).some(x => canCombine(lib(), p.id, x.page.id)), items: M.outline(lib(), p.sectionID).map(x => x.page).filter(o => canCombine(lib(), p.id, o.id)).map(o => ({ label: o.title || t('Untitled'), action: () => combinePages(p.id, o.id) })) },
    { label: t('Move Up'), action: () => step('pages', p, siblings, -1) },
    { label: t('Move Down'), action: () => step('pages', p, siblings, 1) },
    { label: t('Present'), action: () => present([p.id]) },
    '-',
    { label: t('Delete'), danger: true, action: () => { M.deletePage(lib(), p.id, device()); changed(); } },
  ];
}

// Contenido
const lockBadge = () => h('span', { class: 'lock-badge', title: es('Protegida', 'Locked') }, '🔒');

/** Las notas marcadas para hacerles algo a la vez; null fuera del modo de selección. */
let marked = null;
function markedBar() {
  if (!marked) return '';
  const pages = [...marked].map(id => lib().pages[id]).filter(p => p && !p.stamp.isDeleted);
  const each = change => { for (const p of pages) change(p); changed(); marked = null; refreshContent(); };
  const sections = M.liveNotebooks(lib()).filter(n => !isEncrypted(n) && !hidden(n)).flatMap(n => M.liveSections(lib(), n.id).filter(s => !isEncrypted(s)).map(s => [n, s]));
  return h('div', { class: 'marked-bar' },
    h('b', null, String(pages.length)),
    h('button', { disabled: !pages.length, onclick: () => each(p => update('pages', p.id, x => { x.isFavorite = true; })) }, '★ ' + t('Favorite')),
    h('button', { disabled: !pages.length, onclick: e => menu(e, [...Object.keys(COLOR_LABELS).map(k => ({ label: labelName(k), action: () => each(p => update('pages', p.id, x => { x.colorLabel = k; })) })), { label: t('No Label'), action: () => each(p => update('pages', p.id, x => { delete x.colorLabel; })) }]) }, t('Color Label')),
    h('button', { disabled: !pages.length || pages.some(p => vaultOf(lib(), p)), onclick: e => menu(e, sections.map(([n, s]) => ({ label: `${n.title} › ${s.title}`, action: () => each(p => { if (p.sectionID !== s.id) M.movePage(lib(), p.id, s.id, device()); }) }))) }, t('Move to Section')),
    h('button', { class: 'danger', disabled: !pages.length, onclick: () => each(p => M.deletePage(lib(), p.id, device())) }, t('Delete')),
    h('button', { onclick: () => { marked = null; refreshContent(); } }, t('Done')));
}

function card(page, depth = 0) {
  const preview = store.settings.showPreview !== false ? R.plain(page.body || page.inkText).slice(0, 220) : '';
  const size = store.settings.cardSize ?? 170;
  return h('div', { class: 'card' + (marked?.has(page.id) ? ' marked' : ''), tabindex: 0, draggable: true, style: depth ? `margin-left:${depth * 14}px` : '',
    // En modo selección, o con Ctrl, se marca en vez de abrir.
    onclick: e => (!page.stamp.isDeleted && (marked || e.ctrlKey || e.metaKey) ? ((marked ??= new Set()), marked.has(page.id) ? marked.delete(page.id) : marked.add(page.id), refreshContent()) : page.stamp.isDeleted ? menu({ preventDefault() {}, stopPropagation() {}, clientX: innerWidth / 2, clientY: innerHeight / 2 }, pageMenu(page)) : openPage(page.id)),
    onkeydown: e => { if (e.key === 'Enter') openPage(page.id); },
    oncontextmenu: e => menu(e, pageMenu(page)),
    ondragstart: e => e.dataTransfer.setData('text/page', page.id),
    ondragover: e => e.preventDefault(),
    ondrop: e => {
      const id = e.dataTransfer.getData('text/page'), moved = lib().pages[id];
      if (!moved || id === page.id || moved.sectionID !== page.sectionID) return;
      const list = M.outline(lib(), page.sectionID).map(x => x.page);
      const i = list.findIndex(x => x.id === page.id), before = list[i - 1];
      update('pages', id, x => { x.order = ((before ? before.order ?? before.createdAt : (page.order ?? page.createdAt) - 2) + (page.order ?? page.createdAt)) / 2; if (page.parentPageID) x.parentPageID = page.parentPageID; else delete x.parentPageID; });
    },
  },
  h('div', { class: 'sheet-preview', style: `height:${size * 1.1}px` }, page.sealed || isEncrypted(lib().sections[page.sectionID]) ? lockBadge() : '', page.pdf ? h('b', { class: 'badge' }, 'PDF') : page.isBoard ? h('b', { class: 'badge' }, '〰') : '', preview || (page.inkID ? (store.settings.showPreview !== false ? inkThumb(page) : '✎') : page.checklist.map(c => (c.isDone ? '☑ ' : '☐ ') + c.text).join('\n'))),
  h('strong', null, page.colorLabel ? h('i', { class: 'label-dot', style: 'background:' + COLOR_LABELS[page.colorLabel] }) : '', page.title || t('Untitled'), page.isFavorite ? h('em', null, ' ★') : ''),
  h('small', null, formatDate(M.toDate(page.stamp.updatedAt))));
}

function notebookCard(n) {
  const art = h('div', { class: 'notebook-cover ' + (n.cover && !hidden(n) ? 'book' : store.settings.coverStyle ?? 'folder'), style: `--c:#${n.color ?? '3B82F6'}` });
  if (n.cover && !hidden(n)) blobURL('img', n.cover).then(url => { if (url) art.style.backgroundImage = `url(${url})`; });
  // Candado abajo a la derecha: bloqueada, cifrada o con una sección cifrada.
  if (n.isLocked || isEncrypted(n) || M.liveSections(lib(), n.id).some(isEncrypted)) art.append(lockBadge());
  return h('button', { class: 'card notebook', onclick: () => go({ kind: 'notebook', id: n.id }), oncontextmenu: e => menu(e, notebookMenu(n)) }, art, h('strong', null, n.title), h('small', null, t('%lld pages', M.liveSections(lib(), n.id).reduce((a, s) => a + M.outline(lib(), s.id).length, 0))));
}

function lockedView(title, action) {
  return h('div', { class: 'empty-state' }, h('h3', null, '🔒 ' + title), h('button', { class: 'primary', onclick: action }, t('Unlock')));
}

function body() {
  if (!query && (place.kind === 'notebook' || place.kind === 'section')) {
    const notebook = lib().notebooks[place.kind === 'notebook' ? place.id : lib().sections[place.id]?.notebookID];
    if (!notebook) return '';
    if (hidden(notebook)) return lockedView(notebook.title, async () => { if (await vaults.askPIN()) { store.unlocked.add(notebook.id); render(); } });
    if (isEncrypted(notebook) && !store.keys.has(notebook.id)) return lockedView(notebook.title, () => vaults.unlock(notebook.id));
    const sections = place.kind === 'section' ? [lib().sections[place.id]] : M.liveSections(lib(), notebook.id);
    return sections.map(s => {
      if (isEncrypted(s) && !store.keys.has(s.id)) return lockedView(s.title, () => vaults.unlock(s.id));
      const rows = M.outline(lib(), s.id).filter(x => !x.page.sealed && passes(x.page));
      return [place.kind === 'notebook' && h('h3', null, s.title), h('div', { class: 'grid' }, rows.map(x => card(x.page, x.depth)), h('button', { class: 'card add-card', onclick: () => { place = { kind: 'section', id: s.id }; newPage(); } }, '+ ' + t('Add Page')))];
    });
  }
  if (!query && place.kind === 'documents') {
    const recent = sortPages(visible().filter(passes)).slice(0, 24);
    if (!M.liveNotebooks(lib()).length) return h('div', { class: 'empty-state' }, h('h3', null, t('No pages yet')), h('div', { class: 'row-buttons' }, h('button', { class: 'primary', onclick: () => newPage() }, t('Start Writing')), h('button', { onclick: importFile }, t('Import a File')), h('button', { onclick: settings }, es('Sincronizar con mi iPhone', 'Sync with my iPhone'))));
    const bar = h('input', { class: 'ask-bar', placeholder: '✨ ' + t('Ask My Notes'), onkeydown: e => { if (e.key === 'Enter' && e.target.value.trim()) { askNotes(e.target.value.trim()); e.target.value = ''; } } });
    return [bar, h('h3', null, t('Notebooks')), h('div', { class: 'grid' }, M.liveNotebooks(lib()).map(notebookCard)), h('h3', null, t('Recent')), h('div', { class: 'grid' }, recent.map(p => card(p)))];
  }
  if (!query && place.kind === 'marked') {
    const lines = M.markedLines(lib()).filter(x => !pageHidden(x.page));
    return lines.length ? h('div', { class: 'lines' }, lines.map(x => h('button', { class: 'row-button', onclick: () => openPage(x.page.id) }, h('span', null, x.line), h('small', null, x.page.title || t('Untitled'))))) : h('div', { class: 'empty-state' }, t('Nothing here yet'));
  }
  const pages = placedPages().filter(p => place.kind === 'trash' || passes(p));
  return pages.length ? h('div', { class: 'grid' }, pages.map(p => card(p))) : h('div', { class: 'empty-state' }, t('Nothing here yet'));
}

function placeTitle() {
  if (query) return t('Search');
  const names = { documents: t('Documents'), recent: t('Recent'), favorites: t('Favorites'), marked: t('Marked Lines'), boards: t('Whiteboards'), trash: t('Recently Deleted') };
  if (place.kind === 'notebook') return lib().notebooks[place.id]?.title ?? '';
  if (place.kind === 'section') return lib().sections[place.id]?.title ?? '';
  if (place.kind === 'label') return labelName(place.id);
  if (place.kind === 'tag') return '#' + place.id;
  if (place.kind === 'smart') return store.settings.smartFolders.find(f => f.id === place.id)?.name ?? '';
  return names[place.kind] ?? place.id;
}

let search_, holder, heading;
function drawContent() {
  if (!holder || !$main.contains(holder)) {
    search_ = h('input', { type: 'search', class: 'search', placeholder: t('Search'), value: query, oninput: e => { query = e.target.value; readImages().then(readHandwriting).then(refreshContent); refreshContent(); } });
    holder = h('div', { class: 'content' });
    heading = h('h2');
    $main.replaceChildren(h('header', { class: 'toolbar' }, heading, h('span', { class: 'grow' }),
      h('button', { onclick: () => newPage() }, h('span', { class: 'ico quick' }), t('Quick Note')),
      h('button', { onclick: importFile }, h('span', { class: 'ico import' }), t('Import File')),
      h('button', { class: 'primary new', onclick: newClick }, '+ ' + t('New')),
      h('button', { onclick: () => { marked = marked ? null : new Set(); refreshContent(); } }, '☑ ' + t('Select')),
      h('button', { title: t('Notifications'), onclick: notices }, '🔔'),
      h('button', { class: 'filter-button', onclick: e => menu(e, FILTERS.map(([id, label]) => ({ label: t(label), checked: filterNow()[0] === id, action: () => { localStorage.setItem('pageFilter', id); e.target.classList.toggle('on', id !== 'all'); refreshContent(); } }))) }, '⧩ ' + t('Filter')),
      h('button', { onclick: e => menu(e, [['Modified', 'modified'], ['Created', 'created'], ['Title', 'title'], ['Type', 'type']].map(([l, v]) => ({ label: t(l), checked: (store.settings.pageSort ?? 'modified') === v, action: () => { saveSettings({ pageSort: v }); refreshContent(); } }))) }, h('span', { class: 'ico sort' }), t('Sort')),
      search_, themeSwitch()), holder);
  }
  refreshContent();
}
function refreshContent() {
  if (open || !holder) return;
  if (query) indexPDFs();
  heading.textContent = placeTitle();
  if (document.activeElement !== search_) search_.value = query;
  const scroll = holder.scrollTop;
  holder.replaceChildren(h('div', null, place.kind === 'trash' && !query && M.deletedPages(lib()).length ? h('button', { class: 'danger', onclick: async () => { if (await confirmBox(t('Empty Trash'), es('Las páginas se borrarán para siempre en todos tus dispositivos.', 'Pages will be erased on all your devices.'), t('Empty Trash'))) { M.emptyTrash(lib(), device()); changed(); } } }, t('Empty Trash')) : ''), markedBar(), ...[body()].flat(2).filter(Boolean));
  holder.scrollTop = scroll;
}

// Texto de los PDF, para buscar dentro
store.pdfTexts = new Map();
// Windows lee el texto de las fotos para que la búsqueda las encuentre; lo leído se queda en este equipo.
const imageTexts = new Map(Object.entries(JSON.parse(localStorage.getItem('imageTexts') ?? '{}')));
const documentText = p => [store.pdfTexts.get(p.pdf?.fileID), inkTexts.get(p.inkID), ...M.elementsOf(lib(), p.id).filter(e => e.kind === 'image').map(e => imageTexts.get(e.fileID))].filter(Boolean).join('\n');
const inkTexts = new Map(Object.entries(JSON.parse(localStorage.getItem('inkTexts') ?? '{}')));
let readingInk = false;
async function readHandwriting() {
  if (readingInk || !canRecognize()) return;
  readingInk = true;
  try {
    // Solo se conserva lo de páginas que hoy se pueden leer.
    const shown = new Set(M.livePages(lib()).filter(p => !pageHidden(p) && !vaultOf(store.lib, p)).map(p => p.inkID));
    for (const id of inkTexts.keys()) if (!shown.has(id)) inkTexts.delete(id);
    for (const page of M.livePages(lib()).filter(p => p.inkID && !inkTexts.has(p.inkID) && !pageHidden(p) && !vaultOf(store.lib, p))) {
      const drawing = await drawingFor(page.inkID);
      if (!drawing) continue;
      const text = await inkText(drawing.strokes, true);
      if (text === null) break;
      inkTexts.set(page.inkID, text);
      localStorage.setItem('inkTexts', JSON.stringify(Object.fromEntries(inkTexts)));
    }
  } finally { readingInk = false; }
}
let readingImages = false;
async function readImages() {
  if (readingImages || store.info.platform !== 'win32' || !jn.readCardText) return;
  readingImages = true;
  try {
    const pending = [...new Set(M.livePages(lib()).filter(p => !pageHidden(p) && !vaultOf(store.lib, p))
      .flatMap(p => M.elementsOf(lib(), p.id).filter(e => e.kind === 'image' && e.fileID && !e.url).map(e => e.fileID)))].filter(id => !imageTexts.has(id));
    for (const id of pending) {
      const data = await jn.readBlob('img', id);
      if (!data) continue;
      const lines = await jn.readCardText(data);
      // Sin idioma de reconocimiento no se sigue intentando.
      if (!lines) break;
      imageTexts.set(id, lines.join(' '));
      localStorage.setItem('imageTexts', JSON.stringify(Object.fromEntries(imageTexts)));
    }
  } finally { readingImages = false; }
}
let indexing = null;
const indexPDFs = () => (indexing ??= index().finally(() => { indexing = null; }));
async function index() {
  for (const page of M.livePages(lib())) {
    const id = page.pdf?.fileID;
    if (!id || store.pdfTexts.has(id)) continue;
    try { const data = await jn.readBlob('pdf', id); if (data) { store.pdfTexts.set(id, await pdfText(data)); if (query) refreshContent(); } } catch { store.pdfTexts.set(id, ''); }
  }
}

// Organizar
async function newSmartFolder() {
  const r = await ask(t('New Smart Folder'), [{ label: t('Name') }, { label: es('Texto que contiene', 'Containing text') }, { label: es('Tema sin #', 'Tag without #') }, { label: es('Modificadas en los últimos … días', 'Changed in the last … days'), type: 'number' },
    { label: t('Color Label'), options: [['', t('Any color')], ...Object.keys(COLOR_LABELS).map(k => [k, labelName(k)])] },
    { label: t('Favorites Only'), options: [['', t('All notes')], ['1', t('Favorites Only')]] }]);
  if (!r?.[0]) return;
  const folder = { id: M.uuid(), name: r[0], text: r[1], tag: r[2].replace('#', '').toLowerCase(), days: +r[3] || 0, label: r[4], favorite: !!r[5] };
  saveSettings({ smartFolders: [...(store.settings.smartFolders ?? []), folder] });
  go({ kind: 'smart', id: folder.id });
}
export const datedTasks = () => visible().flatMap(page => [...page.body.split('\n'), ...page.checklist.filter(c => !c.isDone).map(c => c.text)].flatMap(line => {
  const m = /@(\d{4})-(\d{2})-(\d{2})(?: (\d{1,2}):(\d{2}))?/.exec(line);
  return m && !/^\s*(- \[[xX]\]|☑)/.test(line) ? [{ page, line, date: new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 9), +(m[5] ?? 0)) }] : [];
})).sort((a, b) => a.date - b.date);
function report() {
  if (!requirePro()) return;
  const notebooks = M.liveNotebooks(lib()).filter(n => !isEncrypted(n) && !hidden(n));
  let days = 7, only = '';
  const body = h('pre'), summary = h('div', { class: 'answer-box' });
  let changedPages = [], text = '';
  const draw = () => {
    const pages = visible().filter(p => !only || lib().sections[p.sectionID]?.notebookID === only);
    changedPages = sortPages(pages.filter(p => p.stamp.updatedAt > M.now() - days * 86400));
    const tasks = pages.flatMap(p => p.checklist);
    text = [`${t('Report')} · ${formatDate(new Date(), { dateStyle: 'long' })}`, '', `${es('Páginas', 'Pages')}: ${pages.length}`, `${es('Cambiadas en el periodo', 'Changed in the period')}: ${changedPages.length}`,
      `${t('Tasks')}: ${tasks.filter(c => c.isDone).length}/${tasks.length}`, '', ...changedPages.map(p => '- ' + (p.title || t('Untitled')))].join('\n');
    body.textContent = text;
    summary.textContent = '';
  };
  const choice = (options, set) => h('select', { onchange: e => { set(e.target.value); draw(); } }, options.map(([value, label]) => h('option', { value }, label)));
  draw();
  sheet(t('Report'), [h('div', { class: 'row-buttons' },
    choice([['7', t('Last 7 Days')], ['30', t('Last 30 Days')], ['365', t('Last Year')]], v => { days = +v; }),
    choice([['', t('Any')], ...notebooks.map(n => [n.id, n.title])], v => { only = v; })), body, summary], { wide: true, buttons: close => [h('button', { onclick: async () => {
    summary.textContent = '…';
    try { summary.textContent = await ollama('Resume en pocas líneas, en el idioma de las notas:\n\n' + changedPages.slice(0, 20).map(p => `## ${p.title}\n${R.plain(p.body).slice(0, 800)}`).join('\n\n')); }
    catch { summary.textContent = es('Hace falta Ollama para resumir.', 'Ollama is needed.'); }
  } }, t('Summarize with AI')), h('button', { onclick: () => { close(); newPage({ title: t('Report'), body: text }); } }, es('Guardar como nota', 'Save as note'))] });
}
function repeated() {
  const groups = new Map();
  for (const p of visible()) {
    for (const key of [p.title.trim() && 'T' + M.fold(p.title.trim()), p.body.trim() && 'B' + p.body.trim()].filter(Boolean)) groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const list = [...groups.values()].filter(g => g.length > 1);
  // Temas parecidos: páginas que comparten palabras poco comunes.
  const similar = !unlocked() ? [] : similarPages({ ...lib(), pages: Object.fromEntries(visible().map(p => [p.id, p])) });
  const name = p => p.title || t('Untitled');
  const topics = similar.map(pair => {
    const out = h('div', { class: 'answer-box' }), keep = h('button', { hidden: true, onclick: () => {
      s.close();
      addPageTo(pair.first.sectionID, { title: pair.words.slice(0, 3).join(', '), body: out.textContent });
    } }, t('Save as a Page'));
    return h('section', null, h('b', null, t('Similar Topics')),
      [pair.first, pair.second].map(p => h('button', { class: 'row-button', onclick: () => { s.close(); openPage(p.id); } }, h('span', null, name(p)))),
      h('small', null, pair.words.join(' · ')), out,
      h('div', { class: 'row-buttons' },
        h('button', { onclick: async () => {
          out.textContent = '…';
          const both = [pair.first, pair.second].map(p => `# ${p.title}\n${R.plain(p.body || p.inkText).slice(0, 3000)}`).join('\n\n');
          try { out.textContent = await ollama(`Compara dos notas. Di en pocas líneas qué tienen en común, qué aporta cada una y si conviene unirlas. Responde en el idioma de las notas.\n\n${both}`); keep.hidden = false; }
          catch { out.textContent = es('Hace falta Ollama para compararlas.', 'Ollama is needed.'); }
        } }, t('What Do They Share?')),
        keep,
        canCombine(lib(), pair.second.id, pair.first.id) ? h('button', { onclick: async () => {
          if (!await confirmBox(t('Merge these pages?'), t('The newer page is added under the older one and moves to Recently Deleted.'), t('Merge'))) return;
          await combinePages(pair.second.id, pair.first.id);
          s.close(); repeated();
        } }, t('Merge')) : null));
  });
  // Sin Pro los temas parecidos no se calculan: queda el botón que lo cuenta.
  if (!unlocked()) topics.push(h('button', { class: 'row-button', onclick: () => requirePro() }, h('span', null, '🔒 ' + t('Similar Topics'))));
  const s = sheet(t('Repeated'), list.length || topics.length ? [...topics, ...list.map(g => h('section', null, h('button', { onclick: () => {
    const [, ...rest] = [...g].sort((a, b) => b.stamp.updatedAt - a.stamp.updatedAt);
    for (const p of rest) if (lib().pages[p.id] && !lib().pages[p.id].stamp.isDeleted) M.deletePage(lib(), p.id, device());
    changed(); s.close();
  } }, es('Conservar solo la más reciente', 'Keep only the newest')), g.slice(1).every(p => canCombine(lib(), p.id, g[0].id)) ? h('button', { onclick: async () => {
    const [first, ...rest] = [...g].sort((a, b) => a.createdAt - b.createdAt);
    if (!await confirmBox(t('Merge these pages?'), t('The newer page is added under the older one and moves to Recently Deleted.'), t('Merge'))) return;
    for (const p of rest) if (lib().pages[p.id] && !lib().pages[p.id].stamp.isDeleted) await combinePages(p.id, first.id);
    s.close(); repeated();
  } }, t('Merge')) : null, g.map(p => h('button', { class: 'row-button', onclick: () => { s.close(); openPage(p.id); } }, h('span', null, p.title || t('Untitled')), h('small', null, formatDate(M.toDate(p.stamp.updatedAt)))))))] : h('p', null, t('Nothing here yet')), { wide: true });
}
/** El trozo alrededor de la primera palabra buscada. */
const excerpt = (text, words, size) => {
  const plain = R.plain(text), folded = M.fold(plain), found = words.map(w => folded.indexOf(w)).filter(i => i >= 0);
  const from = found.length ? Math.max(0, Math.min(...found) - size / 4) : 0;
  return plain.slice(from, from + size);
};
function askNotes(question = '') {
  if (!requirePro()) return;
  const out = h('div', { class: 'answer-box' }), found = h('div');
  const input = h('input', { placeholder: t('Ask'), value: question, onkeydown: async e => {
    if (e.key !== 'Enter') return;
    const words = M.fold(e.target.value).split(/\W+/).filter(w => w.length > 3);
    await indexPDFs();
    await readImages();
    await readHandwriting();
    const ranked = visible().map(p => { const text = M.pageText(lib(), p, documentText); return { p, text, score: words.reduce((n, w) => n + M.fold(text).split(w).length - 1, 0) }; }).filter(x => x.score).sort((a, b) => b.score - a.score).slice(0, 5);
    found.replaceChildren(...ranked.map(x => h('button', { class: 'row-button', onclick: () => { s.close(); openPage(x.p.id); } }, h('span', null, x.p.title || t('Untitled')), h('small', null, excerpt(x.text, words, 100)))));
    out.textContent = ranked.length ? '…' : t('Nothing here yet');
    if (!ranked.length) return;
    try { out.textContent = await ollama(`Contesta usando solo estas notas y cita sus títulos.\nPregunta: ${e.target.value}\n\n${ranked.map(x => `## ${x.p.title}\n${excerpt(x.text, words, 3000)}`).join('\n\n')}`); }
    catch { out.textContent = es('Sin Ollama instalado se muestran solo los pasajes.', 'Without Ollama only passages are shown.'); }
  } });
  const s = sheet(t('Ask My Notes'), [input, out, found], { wide: true });
  if (question) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
}
async function planner() {
  const r = await ask(t('Planner'), [{ type: 'date', value: new Date().toISOString().slice(0, 10) }, { type: 'number', value: 7, label: es('Días', 'Days') }]);
  if (!r?.[0]) return;
  const section = currentSection(), start = new Date(r[0] + 'T12:00');
  for (let i = 0; i < Math.min(62, Math.max(1, +r[1])); i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const page = M.newPage(device(), section, formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' }));
    page.body = `## ${t('Agenda')}\n- \n\n## ${t('Tasks')}\n- [ ] `;
    page.order = M.now() + i / 1000;
    lib().pages[page.id] = page;
  }
  go({ kind: 'section', id: section });
  changed();
}

async function annual() {
  const r = await ask(es('Planificador anual', 'Year planner'), [{ type: 'number', value: new Date().getFullYear() + (new Date().getMonth() > 9 ? 1 : 0), label: es('Año', 'Year') }]);
  if (!r) return;
  const year = Math.min(2100, Math.max(2000, +r[0] || new Date().getFullYear()));
  const { data, pageCount } = await yearPlanner(year, document.documentElement.lang);
  newPage({ title: `${t('Planner')} ${year}`, pdf: { fileID: await jn.putBlob('pdf', data), pageCount } });
}

// Ajustes
const applySpelling = () => jn.spellcheck(store.settings.writingPrediction ?? true, [document.documentElement.lang, navigator.language], es('Añadir al diccionario', 'Add to dictionary'));
const isDark = () => {
  const theme = document.documentElement.dataset.theme;
  return theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
};
function paintSwitch(button) {
  button.setAttribute('aria-checked', String(isDark()));
  button.firstChild.textContent = isDark() ? '☾' : '☀︎';
}
function themeSwitch() {
  const label = es('Modo oscuro', 'Dark mode');
  const button = h('button', { class: 'theme-switch', role: 'switch', 'aria-label': label, title: label,
    onclick: async () => { await saveSettings({ theme: isDark() ? 'light' : 'dark' }); applyAppearance(); render(); } }, h('span'));
  paintSwitch(button);
  return button;
}
function applyAppearance() {
  queueMicrotask(() => document.querySelectorAll('.theme-switch').forEach(paintSwitch));
  document.documentElement.dataset.theme = store.settings.theme ?? 'system';
  document.documentElement.style.setProperty('--accent', '#' + (store.settings.accent ?? '3B82F6'));
  // Accesibilidad: solo cambia la aplicación, no la hoja ni lo que se guarda.
  const data = document.documentElement.dataset, s = store.settings;
  for (const [key, on] of [['text', s.textSize], ['bold', s.boldText], ['contrast', s.moreContrast], ['big', s.largerControls], ['still', s.lessMotion]]) {
    if (on) data[key] = on === true ? '' : on; else delete data[key];
  }
}
function settings() {
  const content = h('div', { class: 'form' });
  const field = (label, control) => h('label', { class: 'row' }, label, control);
  const select = (key, options, fallback, after) => h('select', { onchange: async e => { await saveSettings({ [key]: e.target.value }); after?.(); } }, options.map(([v, l]) => h('option', { value: v, selected: (store.settings[key] ?? fallback) === v }, l)));
  const toggle = (key, fallback) => h('input', { type: 'checkbox', checked: store.settings[key] ?? fallback, onchange: e => { saveSettings({ [key]: e.target.checked }); render(); } });
  // h() aplana listas y omite los huecos; replaceChildren no.
  const draw = () => content.replaceChildren(...h('div', null,
    h('h3', null, t('Sync')),
    h('p', { class: 'hint' }, t('The folder can be in OneDrive, Dropbox, Google Drive or iCloud Drive. Choose the same one on every device.')),
    h('p', { class: 'hint' }, es('Para sincronizar con el iPhone y el iPad: elige aquí una carpeta de iCloud Drive, OneDrive o Google Drive. En el iPhone: Ajustes › Sincronización › Otra carpeta, y elige la misma carpeta.', 'Pick a folder in iCloud Drive, OneDrive or Google Drive; on iPhone choose Settings › Sync › Another Folder and pick the same one.')),
    field(es('Carpeta', 'Folder'), h('span', { class: 'path' }, folderName() ?? '—')),
    !store.settings.syncFolder && cloudButtons(async folder => { await saveSettings({ syncFolder: folder }); draw(); await sync(); draw(); render(); }),
    h('div', { class: 'row-buttons' },
      h('button', { class: 'primary', onclick: async () => { const folder = await jn.chooseFolder(t('Sync')); if (!folder) return; await saveSettings({ syncFolder: folder }); draw(); await sync(); draw(); render(); } }, es9('Elegir carpeta…', 'Choose folder…')),
      store.settings.syncFolder && h('button', { onclick: () => sync().then(draw) }, t('Sync Now')),
      store.settings.syncFolder && h('button', { onclick: async () => { await saveSettings({ syncFolder: null }); await jn.googleDisconnect?.(); store.status = ''; draw(); render(); } }, t("Don't Sync"))),
    store.settings.syncFolder && h('p', { class: 'hint' }, (store.status || (store.lastSync ? t('Last Sync') + ': ' + store.lastSync.toLocaleString() : '')) + ' · ' + t('The files are not end-to-end encrypted.')),
    h('h3', null, t('Appearance')),
    field(t('Theme'), select('theme', [['system', t('System')], ['light', t('Light')], ['dark', t('Dark')]], 'system', applyAppearance)),
    field(t('Accent Color'), h('div', { class: 'swatches' }, ['3B82F6', '8B5CF6', 'EC4899', 'EF4444', 'F97316', '10B981', '0EA5A4', '64748B'].map(c => h('button', { style: 'background:#' + c, onclick: async () => { await saveSettings({ accent: c }); applyAppearance(); } })))),
    field(t('Card Size'), h('select', { onchange: e => { saveSettings({ cardSize: +e.target.value }); document.documentElement.style.setProperty('--card', e.target.value + 'px'); refreshContent(); } }, [[130, 'Small'], [170, 'Medium'], [230, 'Large']].map(([v, l]) => h('option', { value: v, selected: (store.settings.cardSize ?? 170) === v }, t(l))))),
    field(t('Notebook Style'), select('coverStyle', [['folder', t('Folder')], ['book', t('Notebook')]], 'folder', render)),
    field(es('Vista previa en las tarjetas', 'Previews'), toggle('showPreview', true)),
    field(t('Writing Prediction'), h('input', { type: 'checkbox', checked: store.settings.writingPrediction ?? true, onchange: async e => { await saveSettings({ writingPrediction: e.target.checked }); applySpelling(); } })),
    h('p', { class: 'hint' }, t('Suggests words and how to finish the sentence while you type, and corrects spelling. The suggestions come from the device, in the languages it supports.'), ' ',
      es('El corrector es el de tu navegador y sigue sus ajustes.', 'Spell checking is your browser\'s and follows its settings.')),
    field(t('Cover of New Notebooks'), select('defaultCover', [['', t('None')], ...COVERS.map(([id, spanish, english]) => [id, es(spanish, english)])], '')),
    field(es('Papel de las notas nuevas', 'Default paper'), select('defaultPaper', PAPERS.map(([v, l]) => [v, t(l)]), '')),
    field(t('Paper Color'), select('defaultTint', [['', t('System')], ['white', t('White')], ['yellow', t('Yellow')], ['dark', t('Dark')]], '')),
    field(t('Page Size'), select('defaultSheet', [['', es('Sin bordes', 'Endless')], ...Object.keys(SHEETS).flatMap(k => { const name = k.length < 3 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1); return [[k, name], [k + '-wide', name + es(' horizontal', ' landscape')]]; })], '')),
    field(t('White Paper in Dark Mode'), toggle('whitePaper', false)),
    field(es('Abrir la última página al iniciar', 'Open last page at start'), toggle('openLastPage', false)),
    field(t('Pencil Sensitivity'), h('select', { onchange: e => saveSettings({ penSensitivity: +e.target.value }) }, [[1.7, 'Light Touch'], [1, 'Standard'], [0.6, 'Firm Touch']].map(([v, l]) => h('option', { value: v, selected: (store.settings.penSensitivity ?? 1) === v }, t(l))))),
    field(t('Turn Pages with Two Fingers'), toggle('swipeTurnsPages', true)),
    field(t('Turn Up and Down'), toggle('turnVertically', false)),
    h('h3', null, t('Accessibility')),
    field(t('Text Size'), select('textSize', [['', t('As the System')], ['large', t('Large')], ['larger', t('Larger')], ['largest', t('Largest')]], '', applyAppearance)),
    ...[['boldText', 'Bold Text'], ['moreContrast', 'Increase Contrast'], ['largerControls', 'Larger Buttons'], ['lessMotion', 'Reduce Motion']].map(([key, label]) =>
      field(t(label), h('input', { type: 'checkbox', checked: !!store.settings[key], onchange: async e => { await saveSettings({ [key]: e.target.checked }); applyAppearance(); } }))),
    field(es('Suavizar trazos', 'Steady strokes'), h('select', { onchange: e => saveSettings({ steadyStrokes: e.target.value === 'high' ? 'high' : e.target.value === 'on' }) },
      [['off', t('Off'), !store.settings.steadyStrokes], ['on', t('Normal'), store.settings.steadyStrokes === true], ['high', t('Strong'), store.settings.steadyStrokes === 'high']]
        .map(([value, label, selected]) => h('option', { value, selected }, label)))),
    field(es('Guías al mover objetos', 'Alignment guides'), toggle('snapGuides', true)),
    field(es('Ajustar objetos a la cuadrícula', 'Snap objects to grid'), toggle('gridSnap', false)),
    field(es('Respuestas de matemáticas al teclear', 'Math Suggestions'), toggle('mathSuggestions', true)),
    h('h3', null, t('Personal Dictionary')),
    h('p', { class: 'hint' }, es('Nombres y términos tuyos: el corrector no los marca y la predicción los sugiere.', 'Your names and terms: spelling leaves them alone and prediction suggests them.')),
    h('form', { class: 'row-buttons', onsubmit: async e => {
      e.preventDefault();
      const word = e.target.querySelector('input').value.trim(), words = store.settings.dictionaryWords ?? [];
      if (word && !words.includes(word)) { await saveSettings({ dictionaryWords: [...words, word] }); jn.dictionary([word], []); }
      draw();
    } }, h('input', { placeholder: t('New word') }), h('button', { type: 'submit' }, t('Add'))),
    (store.settings.dictionaryWords ?? []).map(word => h('div', { class: 'card-row' }, h('span', null, word), h('button', { type: 'button', onclick: async () => { await saveSettings({ dictionaryWords: store.settings.dictionaryWords.filter(x => x !== word) }); jn.dictionary([], [word]); draw(); } }, '✕'))),
    h('h3', null, t('Language')),
    field(t('Language'), select('language', [['', t('System Language')], ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt-BR', 'Português (Brasil)'], ['ja', '日本語'], ['zh-Hans', '简体中文'], ['ko', '한국어']], '', () => location.reload())),
    h('h3', null, t('Color Labels')),
    Object.entries(COLOR_LABELS).map(([key, color]) => field(h('i', { class: 'label-dot', style: 'background:' + color }), h('input', { placeholder: labelName(key), value: store.settings.labelNames?.[key] ?? '', onchange: e => { saveSettings({ labelNames: { ...store.settings.labelNames, [key]: e.target.value } }); drawSidebar(); } }))),
    h('h3', null, t('Assistant')),
    field(es('Modelo de Ollama', 'Ollama model'), h('input', { value: store.settings.model ?? '', placeholder: es('el primero instalado', 'first installed'), onchange: e => saveSettings({ model: e.target.value.trim() }) })),
    accountSection(),
    h('h3', null, t('Backup')),
    h('div', { class: 'row-buttons' }, h('button', { onclick: backup }, es('Crear copia…', 'Back up…')), h('button', { onclick: restore }, es('Restaurar copia…', 'Restore…')), h('button', { onclick: exportAll }, t('Export All Notes…'))),
    h('div', { class: 'row-buttons' }, store.settings.dailyBackup
      ? [h('span', { class: 'path' }, store.settings.dailyBackup), h('button', { onclick: async () => { await saveSettings({ dailyBackup: null }); draw(); } }, t('Stop Daily Backup'))]
      : h('button', { onclick: async () => { const folder = await jn.chooseFolder(t('Back Up Daily to…')); if (!folder) return; await saveSettings({ dailyBackup: folder, backedUp: null }); await daily(); draw(); } }, t('Back Up Daily to…'))),
    store.settings.lastBackup && h('p', { class: 'hint' }, `${t('Last Backup')}: ${formatDate(new Date(store.settings.lastBackup), { dateStyle: 'medium', timeStyle: 'short' })}`),
    h('div', { class: 'row-buttons' }, h('button', { onclick: () => welcome(render, true) }, t('Show Welcome Again'))),
    privacySection(),
    h('p', { class: 'row-buttons' }, [[t('Privacy Policy'), 'privacy'], [t('Support'), 'support']].map(([label, page]) => h('button', { class: 'link', onclick: () => jn.openExternal(sitePage(page)) }, label))),
    h('p', { class: 'hint' }, `J Notes ${store.info.version} · ${store.info.dataDir}`)).childNodes);
  draw();
  sheet(t('Settings'), content, { wide: true });
}

/** La cuenta es opcional: solo reconoce la compra. La web trae la suya, arriba a la izquierda. */
function accountSection() {
  if (!jn.accountStatus) return '';
  const box = h('div', { class: 'account-section' });
  let offered = [];
  const run = async work => {
    box.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try { show(await work()); } catch (e) { toast(e.message.replace(/^Error invoking remote method '\w+': (\w*Error: )?/, '')); run(jn.accountStatus); }
  };
  const show = who => box.replaceChildren(...(!who && !offered.length ? [] : [
    h('h3', null, t('Account')),
    h('p', { class: 'hint' }, t('Optional. It only recognizes your purchase: you never need it to write, and your notes are not uploaded.')),
    who ? h('div', { class: 'row-buttons' }, h('span', { class: 'path' }, who.email, who.pro ? ' · J Notes Pro ✓' : ''),
      h('button', { type: 'button', onclick: () => run(jn.accountSignOut) }, t('Sign Out')),
      h('button', { type: 'button', class: 'danger', onclick: async () => {
        if (await confirmBox(t('Delete Account'), t('Your account is deleted from the server and cannot be recovered. Your notes stay on this computer.'), t('Delete Account'))) run(jn.accountDelete);
      } }, t('Delete Account')))
      : h('div', { class: 'row-buttons' }, [['apple', 'Apple'], ['google', 'Google'], ['azure', 'Microsoft']].filter(([id]) => offered.includes(id)).map(([id, name]) =>
        h('button', { type: 'button', onclick: () => run(() => jn.accountSignIn(id)) }, `${t('Sign in with')} ${name}`)))]));
  Promise.all([jn.accountProviders(), jn.accountStatus()]).then(([ids, who]) => { offered = ids; show(who); }, () => {});
  return box;
}
async function backup(into) {
  const folder = typeof into === 'string' ? into : await jn.chooseFolder(es('Carpeta para la copia', 'Backup folder'));
  if (!folder) return;
  const snapshot = await outgoing();
  let pending = 0;
  for (const [kind, remote] of [['drawing', 'ink'], ['pdf', 'pdf'], ['m4a', 'audio'], ['img', 'images']]) pending += await jn.exchange(folder, kind, remote, M.liveBlobs(snapshot)[kind]);
  await jn.writeSync(folder, `${PREFIX}copia-${new Date().toISOString().slice(0, 10)}.json`, M.encodeLibrary(snapshot));
  await saveSettings({ lastBackup: Date.now() });
  toast(pending ? es('Copia creada; faltan %lld archivos.', 'Saved; %lld files missing.', pending) : es('Copia creada.', 'Backup saved.'));
}
async function restore() {
  const folder = await jn.chooseFolder(es('Carpeta de la copia', 'Backup folder'));
  if (!folder) return;
  try {
    const { mergeLibrary } = await import('../core/merge.js');
    let count = 0;
    for (const { name } of await jn.listSync(folder)) {
      const remote = M.decodeLibrary(await jn.readSync(folder, name));
      for (const [kind, sub] of [['drawing', 'ink'], ['pdf', 'pdf'], ['m4a', 'audio'], ['img', 'images']]) await jn.exchange(folder, kind, sub, M.liveBlobs(remote)[kind]);
      mergeLibrary(lib(), remote);
      count++;
    }
    changed();
    toast(count ? es('Copia restaurada (se combinó con tus notas).', 'Restored and merged.') : es('No hay copias en esa carpeta.', 'No backups there.'));
  } catch { toast(es('No se pudo leer la copia.', 'Could not read the backup.')); }
}
async function exportAll() {
  const folder = await jn.chooseFolder(t('Export All Notes…'));
  if (!folder) return;
  let done = 0;
  for (const page of visible()) {
    if (vaultOf(lib(), page)) continue;
    const section = lib().sections[page.sectionID], notebook = lib().notebooks[section.notebookID];
    // Nombres que Windows acepta: sin separadores ni puntos o espacios al final.
    const safe = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 60).replace(/[. ]+$/, '') || '-';
    const base = `${safe(notebook.title)}/${safe(section.title)}/${safe(page.title || t('Untitled'))} ${page.id.slice(0, 4)}`;
    await jn.writeExport(folder, base + '.md', new TextEncoder().encode(M.markdownFor(page)));
    // Cada nota sale también en PDF, como se ve; el PDF original de un documento va aparte.
    if (page.pdf) await exportPDF(page.id, (_, data) => jn.writeExport(folder, base + '.pdf', data));
    else if (jn.htmlToPDF) { const data = await notePDF(page.id); if (data) await jn.writeExport(folder, base + '.pdf', data); }
    if (page.pdf) { const data = await jn.readBlob('pdf', page.pdf.fileID); if (data) await jn.writeExport(folder, base + ' original.pdf', data); }
    done++;
  }
  toast(es('Páginas exportadas: %lld', 'Pages exported: %lld', done));
}

// Avisos de tareas con fecha. En Windows quedan programados en el sistema y suenan con la app cerrada.
/** Una copia al día, mientras la app esté abierta. */
async function daily() {
  const { dailyBackup, backedUp } = store.settings, today = new Date().toDateString();
  if (!dailyBackup || backedUp === today) return;
  await saveSettings({ backedUp: today });
  try { await backup(dailyBackup); } catch { toast(es('La copia automática falló.', 'The automatic backup failed.')); }
}
const notified = new Set();
let scheduled = false, plan = '';
async function scheduleTasks() {
  const list = datedTasks().filter(task => task.date > Date.now()).sort((a, b) => a.date - b.date).slice(0, 200)
    .map(task => ({ at: +task.date, title: pageHidden(task.page) || vaultOf(store.lib, task.page) ? 'J Notes' : task.page.title || 'J Notes', body: pageHidden(task.page) || vaultOf(store.lib, task.page) ? t('Notifications') : task.line }));
  const next = JSON.stringify(list);
  if (next === plan) return;
  plan = next;
  scheduled = await jn.setReminders?.(list) ?? false;
}
function remind() {
  scheduleTasks();
  const now = new Date(), today = now.toDateString() + store.settings.reviewAt;
  if (store.settings.reviewAt === now.toTimeString().slice(0, 5) && !notified.has(today)) {
    notified.add(today);
    const due = visible().flatMap(p => p.cards ?? []).filter(c => c.due <= M.now()).length;
    if (due) new Notification(t('Study Cards'), { body: `${t('Study')}: ${due}` });
  }
  for (const task of datedTasks()) {
    const key = task.page.id + task.line, late = Date.now() - task.date;
    if (scheduled || late < 0 || late > 60e3 || notified.has(key)) continue;
    notified.add(key);
    new Notification(task.page.title || 'J Notes', { body: task.line }).onclick = () => openPage(task.page.id);
  }
}

addEventListener('keydown', e => {
  if (document.querySelector('dialog:modal')) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); e.shiftKey ? newNotebook() : newPage(); }
  if (mod && e.key === 'f' && !open) { e.preventDefault(); search_?.focus(); }
  if (mod && e.key === ',') { e.preventDefault(); settings(); }
  if (mod && e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); newPage({ isBoard: true }); }
  if (mod && e.shiftKey && e.key.toLowerCase() === 'i') { e.preventDefault(); importFile(); }
  if (mod && e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); toggleSplit(); }
  if (e.key === 'Escape' && open) { open = trail.pop() ?? null; beside = null; render(); }
});
// Soltar archivos los importa.
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault();
  if (!e.dataTransfer.files.length || open) return;
  const files = await Promise.all([...e.dataTransfer.files].map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
  await importFiles(files, currentSection());
  render();
});

await load();
await loadLanguage(store.settings.language, store.info.locale);
applyAppearance();
applySpelling();
jn.dictionary(store.settings.dictionaryWords ?? [], []);
await loadFonts();
document.documentElement.style.setProperty('--card', (store.settings.cardSize ?? 170) + 'px');
let queued = false;
subscribe(why => {
  if (why === 'status') return drawSidebar();
  // Mientras se escribe no hace falta redibujar la lista.
  if (why === 'typing' || why === 'ink') return;
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; drawSidebar(); if (!open) refreshContent(); else if (!lib().pages[open]) render(); });
});
render();
welcome(render);
if (store.settings.openLastPage) openPage(localStorage.getItem('lastPage'));
/** Los archivos que Windows abre con J Notes se importan como los que se eligen. */
async function takeOpened() {
  const files = await jn.openedFiles?.();
  if (!files?.length) return;
  const first = await importFiles(files, currentSection());
  if (first) openPage(first.id); else render();
}
jn.onOpenFiles?.(takeOpened);
setTimeout(takeOpened, 1500);
jn.onFlush(async () => { await flush(); if (store.settings.syncFolder) await sync(); });
sync();
watchFolder();
watchEdits();
setInterval(() => { remind(); daily(); }, 20000);
daily();
window.jnotes = { store, openPage, go };
