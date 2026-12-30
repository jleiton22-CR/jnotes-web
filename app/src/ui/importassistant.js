// Asistente de importación: cómo sacar las notas de cada app, y elegir archivos, una carpeta o una web.
import * as M from '../core/model.js';
import { store, device, changed } from './store.js';
import { h, t, es, sheet, toast } from './ui.js';
import { importFiles } from './importing.js';

const SOURCES = [
  ['OneNote', 'Export pages or sections as PDF or Word, then choose those files.'],
  ['GoodNotes', 'Export as PDF to keep the handwriting as it looks. It does not stay editable ink.'],
  ['Evernote', 'Export notebooks as ENEX. Text, tasks, tags and attachments come in.'],
  ['Notion', 'Export as Markdown and CSV, unzip it, and choose the folder.'],
  ['Apple Notes', 'Export each note as PDF or Markdown, then choose those files.'],
  ['Google Keep', 'Download your data with Google Takeout, unzip it, and choose the Keep folder.'],
  ['Obsidian', 'Choose your vault folder.'],
];

/** Una carpeta entra como una libreta nueva, y cada subcarpeta como una sección. */
async function importFolder() {
  const folder = await jn.chooseFolder(t('Import Notes'));
  if (!folder) return null;
  const files = await jn.readFolder(folder);
  if (!files.length) { toast(t('No text was found in those files.')); return null; }
  const notebook = M.newNotebook(device(), folder.split(/[\\/]/).filter(Boolean).pop(), document.documentElement.lang);
  store.lib.notebooks[notebook.id] = notebook;
  const groups = new Map();
  for (const file of files) groups.set(file.folder, [...(groups.get(file.folder) ?? []), file]);
  let first = null;
  for (const [name, inside] of groups) {
    const section = M.newSection(device(), notebook.id, name || t('Imported'));
    store.lib.sections[section.id] = section;
    first = (await importFiles(inside, section.id)) ?? first;
  }
  changed();
  return first;
}

export function importAssistant({ chooseFiles, fromWeb, done }) {
  const s = sheet(t('Import Notes'), [
    h('div', { class: 'row-buttons' },
      h('button', { class: 'primary', onclick: () => { s.close(); chooseFiles(); } }, es('Elegir archivos…', 'Choose Files…')),
      h('button', { onclick: async () => { s.close(); done(await importFolder()); } }, es('Elegir carpeta…', 'Choose Folder…')),
      ),
    h('p', { class: 'hint' }, t('PDF, Word, PowerPoint, Excel, Markdown, HTML, text, Evernote, Google Keep and pictures.')),
    h('h3', null, t('From Another App')),
    SOURCES.map(([name, help]) => h('p', null, h('b', null, name), h('br'), h('small', null, t(help)))),
  ]);
}
