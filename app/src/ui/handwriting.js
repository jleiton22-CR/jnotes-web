// Lo escrito a mano y lo grabado, leídos por Windows. Nada sale del equipo.
import { samples } from '../core/ink.js';
import { inkLines, inkRows, mathText, equalsSigns } from '../core/inktext.js';
import { suggestion } from '../core/math.js';
import { store } from './store.js';
import { es, toast } from './ui.js';

export const canRecognize = () => store.info.platform === 'win32' && !!jn.recognizeInk;

/** El texto de unos trazos, '' si no dicen nada y null si Windows no pudo leerlos. */
export async function inkText(strokes, quiet = false) {
  if (!strokes.length) return '';
  const words = await jn.recognizeInk(strokes.map(s => samples(s).map(p => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10])));
  if (!words) { if (!quiet) toast(es('Windows no tiene reconocimiento de escritura para tu idioma.', 'Windows has no handwriting recognition for your language.')); return null; }
  return inkLines(words);
}

/** Las palabras escritas que el corrector de Windows no conoce, con su caja y sus propuestas. */
export async function misspelledInk(strokes) {
  const words = await jn.recognizeInk(strokes.map(s => samples(s).map(p => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10])));
  if (!words) return null;
  return words.flatMap(w => {
    const bare = w.text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    return bare.length > 1 && jn.misspelled(bare) ? [{ ...w, text: bare, suggestions: jn.suggestions(bare) }] : [];
  });
}

/** Los renglones escritos, leídos como cuentas; null si Windows no puede leerlos. */
export async function mathRows(strokes) {
  const points = strokes.map(s => samples(s).map(p => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]));
  const signs = equalsSigns(points), taken = new Set(signs.flatMap(s => s.strokes));
  const rest = points.filter((_, i) => !taken.has(i));
  if (!rest.length) return [];
  const words = await jn.recognizeInk(rest);
  if (!words) return null;
  return inkRows([...words, ...signs]).map(row => ({ ...row, text: mathText(row.text) }));
}

/** Las cuentas y ecuaciones escritas a mano, con su respuesta y su caja. */
export async function inkMath(strokes) {
  const rows = await mathRows(strokes);
  return rows && rows.flatMap(row => {
    const hint = suggestion(row.text);
    return hint ? [{ ...row, answer: hint.answer }] : [];
  });
}

/** El audio de una grabación como WAV mono de 16 kHz, que es lo que entiende el reconocedor. */
async function wave(data) {
  const context = new AudioContext(), decoded = await context.decodeAudioData(data.slice().buffer);
  context.close();
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = decoded; source.connect(offline.destination); source.start();
  const samples_ = (await offline.startRendering()).getChannelData(0);
  const bytes = new Uint8Array(44 + samples_.length * 2), view = new DataView(bytes.buffer);
  const tag = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); tag(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, samples_.length * 2, true);
  samples_.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return bytes;
}

/** Las frases de una grabación; null si Windows no puede transcribir. */
export async function transcribe(data, language) {
  const lines = await jn.transcribe(await wave(data), language);
  if (!lines) toast(es('Windows no tiene reconocimiento de voz instalado. Añádelo en Configuración › Hora e idioma › Voz.', 'Windows has no speech recognition installed. Add it in Settings › Time & language › Speech.'));
  return lines;
}
