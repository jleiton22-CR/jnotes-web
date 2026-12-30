// Importar PDF, imágenes, texto, Markdown, HTML, CSV, ENEX (Evernote), Google Keep y páginas web.
import * as M from '../core/model.js';
import { tableText } from '../core/richtext.js';
import { store, device, changed } from './store.js';
import { t, es, toast } from './ui.js';
import { addPicture } from './canvas.js';
import { zipEntries } from './office.js';
import { isDocument, documentPDF, FILE_LIMIT } from './documents.js';
import { askUse, addAsPage, editFirst } from './editing.js';
import { PDFDocument } from '../../vendor/pdf-lib/dist/pdf-lib.esm.js';

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = node => {
    if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (['script', 'style', 'noscript', 'nav', 'footer', 'svg', 'head', 'aside', 'form'].includes(tag)) return '';
    if (tag === 'br') return '\n';
    if (tag === 'en-todo') return (node.getAttribute('checked') === 'true' ? '☑ ' : '☐ ') + [...node.childNodes].map(walk).join('');
    if (tag === 'table') return '\n' + tableText([...node.querySelectorAll('tr')].map(tr => [...tr.cells].map(c => c.textContent.trim()))) + '\n';
    const inner = [...node.childNodes].map(walk).join('');
    if (/^h[1-6]$/.test(tag)) return `\n${'#'.repeat(Math.min(3, +tag[1]))} ${inner.trim()}\n`;
    if (tag === 'li') return `\n- ${inner.trim()}`;
    if ((tag === 'b' || tag === 'strong') && inner.trim()) return inner.replace(/^(\s*)(.*?)(\s*)$/s, '$1**$2**$3');
    if (['p', 'div', 'tr', 'ul', 'ol', 'section', 'article', 'blockquote', 'pre'].includes(tag)) return `\n${inner}\n`;
    return inner;
  };
  return { title: doc.querySelector('title')?.textContent.trim() ?? '', text: walk(doc.body).replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+(?=\S)/g, '\n').replace(/\n{3,}/g, '\n\n').trim() };
}

function add(section, title, body = '') {
  const page = M.newPage(device(), section, title.slice(0, 200));
  page.body = body;
  store.lib.pages[page.id] = page;
  return page;
}

export async function attachFile(pageID, file) {
  const element = M.newElement(device(), pageID, 'link', 0, 0, 220, 30);
  element.text = file.name;
  element.fileID = await jn.putBlob('img', file.data);
  store.lib.elements[element.id] = element;
  return element;
}

/** De un archivo .goodnotes salen sus documentos y fotos; la escritura va en un formato cerrado. */
async function goodnotesPDF(data) {
  const entries = [...zipEntries(data)].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  const result = await PDFDocument.create(), files = [];
  for (const [name, read] of entries) files.push([name, await read()]);
  for (const [, file] of files) {
    if (new TextDecoder().decode(file.subarray(0, 4)) !== '%PDF') continue;
    try {
      const source = await PDFDocument.load(file, { ignoreEncryption: true });
      for (const page of await result.copyPages(source, source.getPageIndices())) result.addPage(page);
    } catch { /* un documento dañado no impide los demás */ }
  }
  if (!result.getPageCount()) {
    for (const [name, file] of files) {
      const png = file[0] === 0x89 && file[1] === 0x50, jpeg = file[0] === 0xff && file[1] === 0xd8;
      if (name.toLowerCase().includes('thumbnail') || !(png || jpeg)) continue;
      try {
        const image = png ? await result.embedPng(file) : await result.embedJpg(file);
        if (image.width > 200) result.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
      } catch { /* imagen que no se entiende */ }
    }
  }
  if (!result.getPageCount()) throw new Error(t('No documents were found inside. In Goodnotes, export as PDF and import that instead.'));
  return { data: await result.save(), count: result.getPageCount() };
}

export async function importFiles(files, section) {
  // Los documentos preguntan cómo agregarlos, una vez para todos.
  const documents = files.filter(f => isDocument(f.name));
  const use = documents.length ? await askUse(documents, { section }) : null;
  if (!use) files = files.filter(f => !isDocument(f.name));
  let first = null;
  const decode = data => new TextDecoder().decode(data);
  const editAfter = [];
  for (const file of files) {
    const name = file.name.replace(/\.[^.]+$/, ''), ext = file.name.split('.').pop().toLowerCase();
    try {
      let page;
      if (isDocument(file.name) && use !== 'pages') {
        page = await addAsPage(file, section, use, add, attachFile);
      } else if (ext === 'goodnotes') {
        const made = await goodnotesPDF(file.data);
        page = add(section, name);
        page.pdf = { fileID: await jn.putBlob('pdf', made.data), pageCount: made.count };
        toast(t('From Goodnotes files only the documents and pictures are imported, not the handwriting. To keep it, export as PDF in Goodnotes.'));
      } else if (ext === 'pdf' || isDocument(file.name)) {
        // Word, Excel, PowerPoint y RTF «como páginas» también quedan como un documento para escribir encima.
        if (ext !== 'pdf' && file.data.length > FILE_LIMIT) { toast(t('%@ is larger than 50 MB and was not attached.', file.name)); continue; }
        const data = await documentPDF(file);
        if (!data) { toast(t('No text was found in those files.')); continue; }
        const { openPDF } = await import('./pdfview.js');
        const count = (await openPDF(data.slice())).numPages;
        page = add(section, name);
        page.pdf = { fileID: await jn.putBlob('pdf', data), pageCount: count };
      } else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
        await createImageBitmap(new Blob([file.data])); // falla antes de crear una página vacía
        page = add(section, name);
        await addPicture(page.id, file, { x: 0, y: 0 }, 800);
      } else if (['txt', 'md', 'markdown'].includes(ext)) page = add(section, name, decode(file.data).replace(/\r\n?/g, '\n'));
      else if (['html', 'htm'].includes(ext)) { const r = htmlToText(decode(file.data)); page = add(section, r.title || name, r.text); }
      else if (ext === 'csv') {
        const source = decode(file.data).replace(/\r\n?/g, '\n').trim(), sep = source.split('\n')[0].includes('\t') ? '\t' : source.split('\n')[0].includes(';') ? ';' : ',';
        const rows = source.split('\n').map(line => [...line.matchAll(new RegExp(`(?:^|${sep})("(?:[^"]|"")*"|[^${sep}]*)`, 'g'))].map(m => m[1].replace(/^"(.*)"$/, '$1').replaceAll('""', '"')));
        page = add(section, name, tableText(rows));
      } else if (ext === 'enex') {
        const xml = new DOMParser().parseFromString(decode(file.data), 'text/xml');
        for (const note of xml.querySelectorAll('note')) {
          const r = htmlToText((note.querySelector('content')?.textContent ?? '').replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, '').replace(/<en-todo([^>]*?)\/>/g, '<en-todo$1></en-todo>'));
          const tags = [...note.querySelectorAll(':scope > tag')].map(x => '#' + x.textContent.replace(/\s+/g, '-')).join(' ');
          const imported = add(section, note.querySelector('title')?.textContent ?? name, r.text + (tags ? '\n\n' + tags : ''));
          for (const [n, resource] of [...note.querySelectorAll('resource')].entries()) {
            const data = Uint8Array.from(atob(resource.querySelector('data').textContent.replace(/\s/g, '')), c => c.charCodeAt(0));
            await attachFile(imported.id, { name: resource.querySelector('file-name')?.textContent ?? `adjunto-${n + 1}.${(resource.querySelector('mime')?.textContent ?? '/bin').split('/')[1]}`, data });
          }
          page ??= imported;
        }
      } else if (ext === 'json') {
        const note = JSON.parse(decode(file.data));
        if (note.textContent === undefined && !note.listContent) throw new Error('formato');
        page = add(section, note.title || name, note.textContent ?? '');
        page.checklist = (note.listContent ?? []).map(x => ({ id: M.uuid(), text: x.text, isDone: !!x.isChecked }));
      } else { page = add(section, name); await attachFile(page.id, file); }
      first ??= page;
      if (use === 'edit' && isDocument(file.name) && page) editAfter.push(page.id);
    } catch (e) { toast(`${file.name}: ${ext === 'goodnotes' ? e.message : es('no se pudo importar', 'could not be imported')}`); }
  }
  changed();
  for (const id of editAfter) await editFirst(id);
  return first;
}
