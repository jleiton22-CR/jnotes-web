// Bienvenida la primera vez y ayuda por función (como Welcome.swift, con lo que hay en Windows).
import { store, saveSettings, sync } from './store.js';
import { h, t, sheet } from './ui.js';
import { es } from './helptext.js';
import { cloudButtons, folderName } from './cloud.js';
import { helpTopics } from './helptopics.js';

const topics = () => [...helpTopics(), ...(window.jnHelpTopics?.() ?? [])];

const steps = text => (Array.isArray(text) ? h('ul', null, text.map(step => h('li', null, step))) : h('p', null, text));
/** Un tema desplegable: los pasos y, debajo, la captura. */
const topic = ([icon, title, text, image], open) => h('details', { class: 'topic', open },
  h('summary', null, h('span', null, icon), h('b', null, title)),
  steps(text),
  image ? h('img', { src: image, alt: title, loading: 'lazy' }) : null);

/** Las mismas tareas que en Goodnotes, y dónde está cada una aquí (como `coming` en Welcome.swift). */
const coming = () => [
  [es('Cuaderno, pizarra o importar', 'New notebook, whiteboard or import'), es('El botón «+ Nuevo» de la biblioteca.', 'The “+ New” button of the library.')],
  [es('Nota rápida', 'Quick note'), es('«Nota rápida», arriba en la biblioteca, o doble clic en «Nuevo».', '“Quick Note” at the top of the library, or double-click “New”.')],
  [es('Carpetas', 'Folders'), es('«Nuevo» y «Nueva carpeta». Para guardar un cuaderno, botón derecho y «Mover a carpeta…».', '“New”, then “New Folder”. To file a notebook, right-click it and choose “Move to Folder…”.')],
  [es('Lápices, borrador y lazo', 'Pens, eraser and lasso'), es('Pulsa «Escribir». En la barra sobre la hoja, deshacer y rehacer van al principio; texto e insertar, al final. No hay puntero láser.', 'Click “Write”. In the bar over the page, undo and redo are at its start; text and insert at its end. There is no laser pointer.')],
  [es('Grosor y color', 'Thickness and color'), es('En la barra. Con el botón derecho, o dejando el lápiz quieto sobre la hoja, salen los deslizadores de grosor y presión.', 'In the bar. Right-click, or rest the pen on the page, for the thickness and pressure sliders.')],
  [es('Agregar una página', 'Add a page'), es('Botón ▦ sobre la nota y «Añadir o copiar…». En «Escribir», deslizar con dos dedos pasa a la página de al lado.', 'The ▦ button over the note, then “Add or copy…”. In “Write”, a two-finger swipe goes to the next page.')],
  [es('Todas las páginas, esquema y marcadores', 'All pages, outline and bookmarks'), es('El botón ▦. Para verlas seguidas: ⋯ y «Todas las páginas».', 'The ▦ button. To read them in a row: ⋯, then “All Pages”.')],
  [es('Exportar y compartir', 'Export and share'), es('«⇪ Exportar», sobre la página. Para enviarla a otra persona, guarda el archivo y adjúntalo.', '“⇪ Export” over the page. To send it to someone, save the file and attach it.')],
  [es('Papelera', 'Trash'), es('«Eliminadas recientemente», en la barra lateral.', '“Recently Deleted” in the sidebar.')],
  [es('Traer tus notas de Goodnotes', 'Bring your Goodnotes notes'), es('En Goodnotes expórtalas como PDF y usa «Importar archivo». La escritura se ve igual, pero ya no se puede editar.', 'Export them as PDF in Goodnotes, then “Import File”. Handwriting keeps its look but is no longer editable.')],
];

export function help() {
  const list = h('div', { class: 'help' });
  const draw = query => {
    const found = text => text.toLowerCase().includes(query.toLowerCase());
    const rows = coming().filter(([task, here]) => found(task + ' ' + here));
    list.replaceChildren(...[
      rows.length && h('div', { class: 'coming' }, h('h3', null, t('Coming from Goodnotes')), rows.map(([task, here]) => h('div', null, h('b', null, task), h('p', null, here)))),
      ...topics().filter(x => found(x[1] + ' ' + [x[2]].flat().join(' '))).map(x => topic(x, !!query)),
    ].filter(Boolean));
  };
  draw('');
  sheet(es('Ayuda', 'Help'), [h('input', { type: 'search', placeholder: t('Search'), oninput: e => draw(e.target.value) }), list], { wide: true });
}

/** Solo en una instalación sin nada todavía. */
export function welcome(redraw, again = false) {
  if (!again && (store.settings.welcomed || store.settings.syncFolder || Object.keys(store.lib.notebooks).length)) return;
  const place = h('span', { class: 'path' });
  const show = () => { place.textContent = folderName() ?? es('Solo en este equipo', 'Only on this computer'); };
  show();
  const window_ = sheet(es('Te damos la bienvenida a J Notes', 'Welcome to J Notes'), [h('div', { class: 'help' },
    ...helpTopics().filter(x => x[4]).map(x => topic([x[0], x[1], x[2]], true))),
    h('h3', null, es('Dónde guardar tus notas', 'Where to Keep Your Notes')),
    h('p', { class: 'hint' }, es('Para Google Drive, OneDrive, Dropbox o iCloud Drive, entra antes en su aplicación y elige una carpeta. Usa la misma en todos tus dispositivos.', 'For Google Drive, OneDrive, Dropbox or iCloud Drive, sign in to their app first, then choose a folder. Use the same one on every device.')),
    cloudButtons(async folder => { await saveSettings({ syncFolder: folder }); show(); await sync(); redraw(); }),
    h('div', { class: 'row-buttons' },
      h('button', { onclick: async () => { const folder = await jn.chooseFolder(t('Sync')); if (!folder) return; await saveSettings({ syncFolder: folder }); show(); await sync(); redraw(); } }, es('Carpeta de mi nube…', 'A folder in my cloud drive…')),
      h('button', { onclick: async () => { await saveSettings({ syncFolder: null }); show(); redraw(); } }, es('Solo en este equipo', 'Only on this computer'))),
    place],
  { wide: true, buttons: close => [h('button', { onclick: help }, es('Qué hace cada función', 'What each feature does')), h('button', { class: 'primary', onclick: close }, es('Empezar', 'Start'))] });
  window_.dialog.addEventListener('close', () => saveSettings({ welcomed: true }));
}
