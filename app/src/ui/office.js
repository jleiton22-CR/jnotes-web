// Word, PowerPoint y Excel son zips de XML; Chromium ya sabe descomprimir.
import { officeNotes, rtfText } from '../core/officetext.js';

export { isOffice as hasText } from '../core/officetext.js';

/** Nombre → función que devuelve sus bytes. */
export function zipEntries(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), files = new Map();
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('zip');
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), local = view.getUint32(at + 42, true);
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const bytes = data.slice(start, start + size);
    files.set(name, async () => (method === 8
      ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : bytes));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

/** Las notas que salen de un documento (una por hoja en Excel). Vacío si no se pudo sacar texto. */
export async function documentNotes(ext, data, title) {
  if (ext === 'rtf') {
    const body = rtfText(new TextDecoder('windows-1252').decode(data));
    return body ? [{ title, body }] : [];
  }
  const entries = {};
  for (const [name, read] of zipEntries(data)) if (/\.(xml|rels)$/.test(name)) entries[name] = new TextDecoder().decode(await read());
  return officeNotes(entries, ext, title);
}
export const officeText = async (ext, data) => (await documentNotes(ext, data, '')).map(n => n.body).join('\n\n');

/** false mientras otro programa aún lo está escribiendo. */
export async function zipIsWhole(data) {
  try {
    const entries = [...zipEntries(data)];
    for (const [, read] of entries) await read();
    return entries.length > 0;
  } catch { return false; }
}
