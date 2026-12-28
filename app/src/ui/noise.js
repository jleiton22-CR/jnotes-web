// Copia limpia de una grabación, en AAC como la original.
import { muxM4A } from '../core/m4a.js';

const RATE = 44100;
export async function reduceNoise(data) {
  const format = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 1, bitrate: 96000, aac: { format: 'aac' } };
  if (!globalThis.AudioEncoder || !(await AudioEncoder.isConfigSupported(format)).supported) throw new Error('AAC');
  const context = new OfflineAudioContext(1, 1, RATE);
  const audio = await context.decodeAudioData(data.slice().buffer);
  const mono = new Float32Array(audio.length), channels = audio.numberOfChannels;
  for (let c = 0; c < channels; c++) {
    const samples = audio.getChannelData(c);
    for (let i = 0; i < samples.length; i++) mono[i] += samples[i] / channels;
  }
  const clean = await new Promise((done, fail) => {
    const worker = new Worker(new URL('./denoise-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => { worker.terminate(); done(e.data); };
    worker.onerror = e => { worker.terminate(); fail(new Error(e.message || 'filtro')); };
    worker.postMessage(mono, [mono.buffer]);
  });
  const frames = [];
  let config = null, failed = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const description = meta?.decoderConfig?.description;
      if (description) config = new Uint8Array(description.buffer ?? description, description.byteOffset ?? 0, description.byteLength).slice();
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      frames.push(bytes);
    },
    error: e => { failed = e; },
  });
  encoder.configure(format);
  for (let at = 0; at < clean.length; at += RATE) {
    const piece = clean.slice(at, at + RATE);
    const block = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfChannels: 1, numberOfFrames: piece.length, timestamp: Math.round(at / RATE * 1e6), data: piece });
    encoder.encode(block);
    block.close();
  }
  await encoder.flush();
  encoder.close();
  if (failed || !frames.length) throw failed ?? new Error('AAC');
  // AAC-LC, 44,1 kHz, mono, si el codificador no lo dice.
  return { data: muxM4A(frames, { sampleRate: RATE, channels: 1, config: config ?? Uint8Array.of(0x12, 0x08) }), duration: audio.duration };
}
