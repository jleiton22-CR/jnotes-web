// J Notes en el navegador: implementa window.jn (lo que en Windows hace Electron) con IndexedDB
// y las API web. La interfaz y la lógica son las mismas de ../Windows/src.
(() => {
'use strict';
const VERSION = '0.25.0 web';
const KINDS = ['drawing', 'pdf', 'm4a', 'img'];
const isID = id => /^[0-9a-f]{8,64}$/.test(id);
const snapshotName = name => /^jnotes[0-9]?-[\w-]+\.json$/.test(name);
const clean = part => part.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+$/, '-');
const english = !(navigator.language || 'es').startsWith('es');
const say = (es, en) => english ? en : es;

// Los archivos con los que se abre la app esperan hasta que la interfaz los pida.
const launched = [];
let takeLaunched;
window.launchQueue?.setConsumer(({ files }) => { if (files?.length) { launched.push(...files); takeLaunched?.(); } });

// ───── Almacén local ─────
let opening;
const database = () => opening ??= new Promise((done, fail) => {
  const request = indexedDB.open('jnotes', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('files'); request.result.createObjectStore('folders'); };
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
});
// Se resuelve al terminar la transacción: lo guardado ya está en disco.
async function run(table, mode, action) {
  const db = await database();
  return new Promise((done, fail) => {
    const tx = db.transaction(table, mode), request = action(tx.objectStore(table));
    tx.oncomplete = () => done(request.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}
const get = (key, table = 'files') => run(table, 'readonly', s => s.get(key)).then(v => v ?? null);
const put = (key, value, table = 'files') => run(table, 'readwrite', s => s.put(value, key));
// Para saber si está, sin leer el archivo entero.
const has = key => run('files', 'readonly', s => s.count(key)).then(n => n > 0);
const remove = key => run('files', 'readwrite', s => s.delete(key));
const keys = prefix => run('files', 'readonly', s => s.getAllKeys(IDBKeyRange.bound(prefix, prefix + '\uffff')));

const bytesOf = data => new Uint8Array(data instanceof ArrayBuffer ? data.slice(0) : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
const hash = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
const blobKey = (kind, id) => {
  if (!KINDS.includes(kind) || !isID(id)) throw new Error('Archivo no válido');
  return `ink/${id}.${kind}`;
};

// ───── Carpetas del equipo (Chrome y Edge) ─────
// La interfaz guarda rutas como texto: aquí la «ruta» es el nombre con el que se anotó la carpeta.
const canUseFolders = () => 'showDirectoryPicker' in window;
const READWRITE = { mode: 'readwrite' };
async function folder(name) {
  const handle = await get(name, 'folders');
  if (!handle) throw new Error(say('Vuelve a elegir la carpeta', 'Choose the folder again'));
  if (await handle.queryPermission(READWRITE) !== 'granted') {
    askAccess();
    throw new Error(say('Pulsa «Reconectar carpeta» arriba', 'Press “Reconnect folder” above'));
  }
  return handle;
}
const missing = e => e.name === 'NotFoundError';
const fileIn = async (dir, name) => {
  try { return await (await dir.getFileHandle(name)).getFile(); }
  catch (e) { if (missing(e)) return null; throw e; }
};
// createWritable sustituye el archivo al cerrar: no queda a medias.
async function writeIn(dir, name, data) {
  const stream = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await stream.write(data);
  await stream.close();
}

// Tras cerrar el navegador pide permiso otra vez y solo lo concede con un clic. Chrome y Edge ofrecen
// recordarlo («Permitir en cada visita»): el aviso lo dice, porque así no vuelve a salir.
let banner, askingToNotify = false;
function askAccess() {
  if (banner || !document.body) return;
  banner = document.createElement('div');
  banner.className = 'web-banner folder-access';
  const button = document.createElement('button');
  button.textContent = say('Reconectar carpeta', 'Reconnect folder');
  button.onclick = async () => {
    const { store, saveSettings, sync } = await import('./src/ui/store.js');
    for (const name of [store.settings.syncFolder, store.settings.dailyBackup].filter(Boolean)) {
      const handle = await get(name, 'folders');
      if (handle && await handle.requestPermission(READWRITE) !== 'granted') return;
    }
    banner.remove(); banner = null;
    if (store.settings.dailyBackup) await saveSettings({ backedUp: null });
    store.status = '';
    sync();
  };
  const text = document.createElement('div');
  text.append(Object.assign(document.createElement('strong'), { textContent: say('Tu carpeta está desconectada', 'Your folder is disconnected') }),
    Object.assign(document.createElement('span'), { textContent: say('Pulsa el botón y, cuando el navegador pregunte, elige «Permitir en cada visita» para que no vuelva a pasar.',
      'Press the button and, when the browser asks, choose “Allow on every visit” so this does not happen again.') }));
  banner.append(text, button);
  document.body.append(banner);
}

// ───── Archivos sueltos ─────
function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: clean(name) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return name;
}
function print(html) {
  return new Promise(done => {
    const frame = document.createElement('iframe');
    // Sin scripts: el contenido sale de las notas.
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
    frame.onload = () => {
      frame.contentWindow.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500));
      frame.contentWindow.focus();
      frame.contentWindow.print();
      done();
    };
    frame.srcdoc = html;
    document.body.append(frame);
  });
}

// ───── Una sola pestaña ─────
// Dos pestañas guardando la misma biblioteca se pisarían: la segunda espera a que se cierre la primera.
function onlyOne() {
  return new Promise(ready => {
    if (!navigator.locks) return ready();
    const hold = () => new Promise(() => {});
    navigator.locks.request('jnotes', { ifAvailable: true }, lock => {
      if (lock) { ready(); return hold(); }
      const notice = document.createElement('div');
      notice.className = 'web-block';
      notice.textContent = say('J Notes ya está abierto en otra pestaña. Ciérrala para seguir aquí.', 'J Notes is open in another tab. Close it to continue here.');
      document.body.append(notice);
      navigator.locks.request('jnotes', () => { notice.remove(); ready(); return hold(); });
    });
  });
}

window.jn = {
  async init() {
    await onlyOne();
    await window.jnAccount.ready;
    setTimeout(() => window.jnAccount.fromLink(), 500);
    navigator.storage?.persist?.();
    let settings = JSON.parse((await get('settings.json')) ?? '{}');
    if (!settings.deviceID) {
      settings.deviceID = crypto.randomUUID().toUpperCase();
      await put('settings.json', JSON.stringify(settings));
    }
    // Sin permiso todavía, la copia diaria espera en vez de fallar una y otra vez.
    for (const name of [settings.syncFolder, settings.dailyBackup].filter(Boolean)) {
      const handle = await get(name, 'folders');
      if (handle && await handle.queryPermission(READWRITE) !== 'granted') {
        askAccess();
        if (name === settings.dailyBackup) settings.backedUp = new Date().toDateString();
      }
    }
    return { settings, locale: navigator.language, dataDir: say('guardado en este navegador', 'stored in this browser'), platform: 'web', version: VERSION };
  },
  saveSettings: settings => put('settings.json', JSON.stringify(settings)),
  readData: name => get(name),
  writeData: (name, text) => put(name, text),
  async listFiles(path) {
    const found = new Map(), prefix = path + '/';
    for (const key of await keys(prefix)) {
      const [name, ...rest] = key.slice(prefix.length).split('/');
      if (name) found.set(name, found.get(name) || rest.length > 0);
    }
    return [...found].map(([name, isFolder]) => ({ name, folder: isFolder })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  },
  async readBytes(name) {
    const data = await get(name);
    if (!data) throw new Error('falta ' + name);
    return data;
  },
  writeBytes: (name, data) => put(name, bytesOf(data)),
  makeFolder: name => put(name + '/', true),
  removeFile: remove,
  async putBlob(kind, data) {
    const bytes = bytesOf(data), id = await hash(bytes), key = blobKey(kind, id);
    if (!(await has(key))) await put(key, bytes);
    return id;
  },
  readBlob: (kind, id) => get(blobKey(kind, id)),

  async chooseFolder() {
    if (!canUseFolders()) {
      alert(say('Este navegador no puede usar carpetas del equipo. Para sincronizar, copiar o exportar todo, usa Chrome o Edge.',
        'This browser cannot use folders. Use Chrome or Edge to sync, back up or export everything.'));
      return null;
    }
    let handle;
    try { handle = await showDirectoryPicker(READWRITE); }
    catch (e) { if (e.name === 'AbortError') return null; throw e; }
    let name = handle.name;
    for (let i = 2; ; i++) {
      const known = await get(name, 'folders');
      if (!known || await known.isSameEntry(handle)) break;
      name = `${handle.name} (${i})`;
    }
    await put(name, handle, 'folders');
    return name;
  },
  async listSync(path) {
    const found = [];
    for await (const handle of (await folder(path)).values()) {
      if (handle.kind === 'file' && snapshotName(handle.name)) found.push({ name: handle.name, modified: (await handle.getFile()).lastModified });
    }
    return found.sort((a, b) => a.name.localeCompare(b.name));
  },
  async readSync(path, name) {
    if (!snapshotName(name)) throw new Error('Nombre no válido');
    const file = await fileIn(await folder(path), name);
    if (!file) throw new Error('falta ' + name);
    return file.text();
  },
  async writeSync(path, name, text) {
    if (!snapshotName(name)) throw new Error('Nombre no válido');
    await writeIn(await folder(path), name, text);
  },
  async removeSync(path, name) {
    if (!snapshotName(name)) return;
    try { await (await folder(path)).removeEntry(name); } catch (e) { if (!missing(e)) throw e; }
  },
  /** Copia lo que falte en ambos sentidos. Devuelve cuántos archivos siguen sin llegar. */
  async exchange(path, kind, remote, ids) {
    const valid = ids.filter(isID);
    if (!valid.length) return 0;
    const shared = await (await folder(path)).getDirectoryHandle(remote, { create: true });
    let pending = 0;
    for (const id of valid) {
      const key = blobKey(kind, id), name = `${id}.${kind}`;
      const local = await has(key), there = await fileIn(shared, name);
      if (local && !there) await writeIn(shared, name, await get(key));
      else if (!local) {
        const data = there && new Uint8Array(await there.arrayBuffer());
        if (data && await hash(data) === id) await put(key, data); else pending++;
      }
    }
    return pending;
  },
  async writeExport(path, name, data) {
    let dir = await folder(path);
    const parts = name.split('/').map(clean), file = parts.pop();
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
    await writeIn(dir, file, data);
  },
  async freeName(path, name, extensions) {
    const dir = await folder(path);
    const taken = async n => (await Promise.all(extensions.map(e => fileIn(dir, n + e)))).some(Boolean);
    let free = name;
    for (let i = 2; await taken(free); i++) free = `${name} ${i}`;
    return free;
  },

  /** Lo que se puede importar de una carpeta elegida, con la subcarpeta de la que viene cada archivo. */
  async readFolder(path) {
    const wanted = /\.(pdf|docx?|pptx?|xlsx?|rtf|md|markdown|txt|html?|csv|enex|json|goodnotes|png|jpe?g|gif|webp|bmp)$/i;
    const files = [];
    let size = 0;
    const walk = async (dir, inside) => {
      const entries = [];
      for await (const entry of dir.values()) entries.push(entry);
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
        if (entry.name.startsWith('.') || files.length >= 2000 || size > 500e6) continue;
        if (entry.kind === 'directory') { if (inside.length < 5) await walk(entry, [...inside, entry.name]); }
        else if (wanted.test(entry.name)) {
          const data = new Uint8Array(await (await entry.getFile()).arrayBuffer());
          size += data.length;
          files.push({ name: entry.name, folder: inside.join(' / '), data });
        }
      }
    };
    await walk(await folder(path), []);
    return files;
  },
  // El navegador no programa avisos con la app cerrada: suenan mientras está abierta, y para eso
  // hace falta su permiso, que solo se puede pedir tras un clic.
  async setReminders(list) {
    if (list.length && window.Notification?.permission === 'default' && !askingToNotify) {
      askingToNotify = true;
      addEventListener('click', () => Notification.requestPermission(), { once: true, capture: true });
    }
    return false;
  },

  // Instalada como app (Chrome y Edge), «Abrir con J Notes» entrega aquí los archivos.
  async openedFiles() {
    const handles = launched.splice(0);
    return Promise.all(handles.map(async h => { const f = await h.getFile(); return { name: f.name, data: new Uint8Array(await f.arrayBuffer()) }; }));
  },
  onOpenFiles(fn) { takeLaunched = fn; },

  /** Word, Excel y PowerPoint como páginas: el texto de cada hoja dibujado en un PDF.
      `htmlToPDF` aquí solo abre el diálogo de imprimir y no devuelve ningún archivo. */
  async textToPDF(notes) {
    const { PDFDocument } = await import('./vendor/pdf-lib/dist/pdf-lib.esm.js');
    const pdf = await PDFDocument.create(), canvas = new OffscreenCanvas(1190, 1684), g = canvas.getContext('2d');
    const font = (size, weight = '') => { g.font = `${weight} ${size}px system-ui, sans-serif`; };
    let y = 0;
    const flush = async () => {
      if (!y) return;
      const image = await pdf.embedJpg(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
      pdf.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
      y = 0;
    };
    const line = async (text, height) => {
      if (y + height > 1590) await flush();
      if (!y) { const style = g.font; g.fillStyle = '#fff'; g.fillRect(0, 0, 1190, 1684); g.font = style; g.fillStyle = '#000'; y = 90; }
      y += height;
      g.fillText(text, 90, y);
    };
    for (const note of notes) {
      await flush();
      font(34, 'bold');
      await line(note.title, 50);
      font(24);
      for (const paragraph of note.body.split('\n')) {
        let text = '';
        // Se parte por palabras; lo que no tiene espacios (chino, japonés) o no cabe, por letras.
        for (const word of paragraph.split(/(\s+)/)) {
          if (g.measureText(text + word).width <= 1010) { text += word; continue; }
          if (text.trim()) { await line(text, 34); text = ''; }
          for (const letter of word) {
            if (g.measureText(text + letter).width > 1010) { await line(text, 34); text = ''; }
            text += letter;
          }
        }
        await line(text, 34);
      }
    }
    await flush();
    return pdf.save();
  },

  openFiles({ extensions, multiple = false } = {}) {
    return new Promise(done => {
      const input = Object.assign(document.createElement('input'), { type: 'file', multiple, hidden: true });
      if (extensions) input.accept = extensions.map(e => '.' + e).join(',');
      const finish = async files => {
        input.remove();
        done(await Promise.all(files.map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))));
      };
      input.onchange = () => finish([...input.files]);
      input.oncancel = () => finish([]);
      document.body.append(input);
      input.click();
    });
  },
  async saveFile(name, data) { return download(name, data); },
  // El navegador no crea PDF desde HTML: se abre su diálogo, con «Guardar como PDF».
  async printPDF(html) { await print(html); return null; },
  async htmlToPDF(html) { await print(html); return null; },
  printHTML: print,
  async openTemp(name, data) {
    const file = name.replace(/\.[^.]*$/, '') + '.pdf';
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    const tab = window.open(url, '_blank');
    if (tab) tab.opener = null; else download(file, data, 'application/pdf');
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60000);
  },
  // Un adjunto nunca se abre dentro de la página: se descarga.
  async openAttachment(id, name) {
    const data = await get(blobKey('img', id));
    if (!data) throw new Error('falta');
    return download(name, data);
  },
  async fetchPage(url) {
    if (!/^https?:/i.test(url)) throw new Error('Dirección no válida');
    const reply = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!reply.ok) throw new Error(String(reply.status));
    return (await reply.text()).slice(0, 4e6);
  },
  async openExternal(url) { if (/^(https?|mailto):/i.test(url)) window.open(url, '_blank', 'noopener,noreferrer'); },
  async spellcheck(enabled) { document.documentElement.spellcheck = !!enabled; },
  async dictionary() {},
  async companion(id, title, data, type, create) {
    if (create) alert(say('La segunda ventana no está disponible en la web.', 'The second window is not available on the web.'));
    return false;
  },
  async closeCompanion() {},
  onFlush(fn) {
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') fn(); });
    addEventListener('pagehide', () => fn());
    // La interfaz guarda 400 ms después del último cambio. Si se cierra antes, se guarda ya
    // y el navegador pregunta, para dar tiempo a que termine.
    let edited = 0;
    for (const type of ['input', 'pointerup']) addEventListener(type, () => { edited = Date.now(); }, true);
    addEventListener('beforeunload', e => {
      fn();
      if (Date.now() - edited < 800) { e.preventDefault(); e.returnValue = ''; }
    });
  },
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(e => console.warn(e));
})();
