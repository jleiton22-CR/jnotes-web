// Fuentes importadas: se guardan en los datos de la app y se registran al abrir.
import { fontNames } from '../core/fontname.js';
import { t, es, toast } from './ui.js';

export let imported = [];
async function register(data) {
  const names = fontNames(data);
  if (!names) return null;
  for (const name of new Set([names.postScript, names.family])) {
    const face = new FontFace(name, data.slice().buffer);
    await face.load();
    document.fonts.add(face);
  }
  if (!imported.some(f => f.postScript === names.postScript)) imported.push(names);
  return names;
}
export async function loadFonts() {
  for (const { name } of await jn.listFiles('fonts')) {
    try { await register(await jn.readBytes('fonts/' + name)); } catch (e) { console.warn(name, e.message); }
  }
}
export async function importFont() {
  const [file] = await jn.openFiles({ title: t('Import Font'), extensions: ['ttf', 'otf', 'ttc'] });
  if (!file) return null;
  const data = new Uint8Array(file.data);
  try {
    const names = await register(data);
    if (!names) throw new Error('formato');
    await jn.writeBytes('fonts/' + file.name.replace(/[\\/:*?"<>|]/g, '-'), data);
    return names;
  } catch { toast(es('No es una fuente que se pueda usar.', 'That is not a usable font.')); return null; }
}
