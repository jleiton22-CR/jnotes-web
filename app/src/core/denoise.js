// Reducción de ruido por puerta espectral: el ruido de fondo se estima en cada frecuencia y se resta.
function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(angle), wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

/** Devuelve las mismas muestras, en la misma cantidad, con el ruido constante atenuado. */
export function denoise(samples, { size = 2048, floor = 0.1, strength = 2 } = {}) {
  const hop = size / 4, frames = Math.ceil((samples.length + size) / hop), bins = size / 2 + 1;
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));
  const analyze = f => {
    const re = new Float64Array(size), im = new Float64Array(size), at = f * hop - size + hop;
    for (let i = 0; i < size; i++) re[i] = (samples[at + i] ?? 0) * window[i];
    fft(re, im);
    return [re, im];
  };
  // El ruido de cada banda: el nivel que se supera en el 90 % del tiempo (sobre una muestra de tramos).
  const stride = Math.max(1, Math.floor(frames / 600)), seen = [];
  for (let f = 3; f < frames - 3; f += stride) { const [re, im] = analyze(f); seen.push(Float32Array.from({ length: bins }, (_, k) => Math.hypot(re[k], im[k]))); }
  if (!seen.length) return Float32Array.from(samples);
  const noise = new Float32Array(bins), column = new Float32Array(seen.length);
  for (let k = 0; k < bins; k++) {
    for (let i = 0; i < seen.length; i++) column[i] = seen[i][k];
    column.sort();
    noise[k] = column[Math.floor(seen.length * 0.1)] * 2;
  }
  const out = new Float32Array(samples.length), gain = new Float32Array(bins).fill(1), raw = new Float32Array(bins);
  for (let f = 0; f < frames; f++) {
    const [re, im] = analyze(f);
    for (let k = 0; k < bins; k++) { const level = Math.hypot(re[k], im[k]); raw[k] = level > 0 ? Math.max(floor, 1 - strength * noise[k] / level) : floor; }
    for (let k = 0; k < bins; k++) {
      // Suavizado en frecuencia y en el tiempo: evita el «ruido musical».
      const target = (raw[Math.max(0, k - 1)] + raw[k] + raw[Math.min(bins - 1, k + 1)]) / 3;
      gain[k] = target > gain[k] ? target : gain[k] * 0.6 + target * 0.4;
      re[k] *= gain[k]; im[k] *= gain[k];
      if (k && k < size / 2) { re[size - k] = re[k]; im[size - k] = -im[k]; }
    }
    fft(re, im, true);
    const at = f * hop - size + hop;
    // Ventana al cuadrado a saltos de un cuarto suma 1,5.
    for (let i = 0; i < size; i++) if (at + i >= 0 && at + i < out.length) out[at + i] += re[i] / size * window[i] / 1.5;
  }
  return out;
}
