// Nombres de una fuente TrueType/OpenType: PostScript (el que guarda la app de Apple) y familia.
export function fontNames(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(...bytes.subarray(at, at + 4));
  try {
    const start = tag(0) === 'ttcf' ? view.getUint32(12) : 0;
    const version = view.getUint32(start);
    if (version !== 0x00010000 && tag(start) !== 'OTTO' && tag(start) !== 'true') return null;
    for (let i = 0, count = view.getUint16(start + 4); i < count; i++) {
      const entry = start + 12 + i * 16;
      if (tag(entry) !== 'name') continue;
      const table = view.getUint32(entry + 8), records = view.getUint16(table + 2), strings = table + view.getUint16(table + 4);
      const found = {};
      for (let r = 0; r < records; r++) {
        const at = table + 6 + r * 12, platform = view.getUint16(at), id = view.getUint16(at + 6);
        const length = view.getUint16(at + 8), offset = strings + view.getUint16(at + 10);
        if (id !== 1 && id !== 6) continue;
        const text = new TextDecoder(platform === 1 ? 'latin1' : 'utf-16be').decode(bytes.subarray(offset, offset + length));
        if (platform !== 1 || !found[id]) found[id] = text;
      }
      return found[6] || found[1] ? { postScript: found[6] ?? found[1], family: found[1] ?? found[6] } : null;
    }
  } catch { /* archivo truncado */ }
  return null;
}
