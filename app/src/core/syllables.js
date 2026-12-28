// Sílabas del español. Para otros idiomas no hay reglas aquí y las palabras quedan enteras.
const VOWEL = 'aeiouáéíóúü', STRONG = 'aeoáéóíú';
const vowel = c => VOWEL.includes(c);
const PAIRS = ['pr', 'br', 'tr', 'dr', 'cr', 'kr', 'gr', 'fr', 'pl', 'bl', 'cl', 'kl', 'gl', 'fl', 'ch', 'll', 'rr'];

export function syllables(word) {
  const w = word.toLocaleLowerCase('es'), cuts = [];
  if (w.length < 3) return [word];
  // La «u» muda de «que», «gui» no cuenta como vocal aparte, y la «y» final o antes de consonante sí.
  const isVowel = i => vowel(w[i]) || (w[i] === 'y' && (i + 1 >= w.length || !vowel(w[i + 1])) && i > 0);
  let i = 0;
  while (i < w.length && !isVowel(i)) i++;
  while (i < w.length) {
    let next = i + 1;
    while (next < w.length && !isVowel(next)) next++;
    if (next >= w.length) break;
    const between = next - i - 1;
    if (!between) {
      // Hiato: dos fuertes (o una débil con tilde) se separan.
      if (STRONG.includes(w[i]) && STRONG.includes(w[next])) cuts.push(next);
    } else if (between === 1) cuts.push(i + 1);
    else {
      const pair = w.slice(next - 2, next);
      cuts.push(PAIRS.includes(pair) ? next - 2 : next - 1);
    }
    i = next;
  }
  return [0, ...cuts].map((start, n, all) => word.slice(start, all[n + 1]));
}
export const split = text => text.replace(/\p{L}+/gu, w => syllables(w).join('·'));
