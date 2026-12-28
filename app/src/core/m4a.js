// Envuelve tramas AAC en un contenedor MP4 (.m4a), que el iPhone, el iPad y el Mac reproducen.
const join = parts => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u32 = (...values) => { const u = new Uint8Array(values.length * 4), v = new DataView(u.buffer); values.forEach((x, i) => v.setUint32(i * 4, x >>> 0)); return u; };
const u16 = (...values) => { const u = new Uint8Array(values.length * 2), v = new DataView(u.buffer); values.forEach((x, i) => v.setUint16(i * 2, x)); return u; };
const text = s => Uint8Array.from(s, c => c.charCodeAt(0));
const box = (type, ...content) => { const body = join(content); return join([u32(body.length + 8), text(type), body]); };
const full = (type, flags, ...content) => box(type, u32(flags), ...content);
const tag = (id, ...content) => { const body = join(content); return join([Uint8Array.of(id, body.length), body]); };

/** frames: [Uint8Array]; config: AudioSpecificConfig del codificador. Cada trama lleva 1024 muestras. */
export function muxM4A(frames, { sampleRate, channels, config }) {
  const duration = frames.length * 1024, sizes = frames.map(f => f.length);
  const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const esds = full('esds', 0, tag(3, u16(1), Uint8Array.of(0),
    tag(4, Uint8Array.of(0x40, 0x15, 0, 0, 0), u32(128000, 128000), tag(5, config)), tag(6, Uint8Array.of(2))));
  const mp4a = box('mp4a', new Uint8Array(6), u16(1), new Uint8Array(8), u16(channels, 16, 0, 0), u32(sampleRate * 65536), esds);
  const moov = offset => box('moov',
    full('mvhd', 0, u32(0, 0, sampleRate, duration, 0x10000), u16(0x100, 0), u32(0, 0), matrix, new Uint8Array(24), u32(2)),
    box('trak',
      full('tkhd', 7, u32(0, 0, 1, 0, duration, 0, 0), u16(0, 0, 0x100, 0), matrix, u32(0, 0)),
      box('mdia',
        full('mdhd', 0, u32(0, 0, sampleRate, duration), u16(0x55c4, 0)),
        full('hdlr', 0, u32(0), text('soun'), u32(0, 0, 0), text('sound\0')),
        box('minf', full('smhd', 0, u16(0, 0)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', full('stsd', 0, u32(1), mp4a),
            full('stts', 0, u32(1, frames.length, 1024)),
            full('stsc', 0, u32(1, 1, frames.length, 1)),
            full('stsz', 0, u32(0, frames.length, ...sizes)),
            full('stco', 0, u32(1, offset)))))));
  const ftyp = box('ftyp', text('M4A '), u32(0), text('M4A mp42isom'));
  const offset = ftyp.length + moov(0).length + 8;
  return join([ftyp, moov(offset), box('mdat', ...frames)]);
}
