// Sílabas de los idiomas sin reglas propias, con los patrones de TeX del paquete «hyphen» (ISC).
const PATTERNS = { en: ['en-us', 'EnUs'], fr: ['fr', 'Fr'], de: ['de-1996', 'De1996'], it: ['it', 'It'], pt: ['pt', 'Pt'] };
const loaded = new Map();
const script = name => new Promise((resolve, reject) => {
  const node = Object.assign(document.createElement('script'), { src: new URL(`../../vendor/hyphen/${name}.js`, import.meta.url).href, onload: resolve, onerror: reject });
  document.head.append(node);
});

/** La función que parte un texto en sílabas en ese idioma, o null si no hay patrones. */
export async function splitter(locale) {
  const found = PATTERNS[locale.slice(0, 2)];
  if (!found) return null;
  const [file, name] = found;
  if (!loaded.has(file)) loaded.set(file, (async () => {
    if (!window.createHyphenator) await script('hyphen');
    await script('patterns/' + file);
    const patterns = window['hyphenationPatterns' + name];
    return window.createHyphenator(patterns, { hyphenChar: '·', minWordLength: 4 });
  })().catch(e => { console.error(e); loaded.delete(file); return null; }));
  return loaded.get(file);
}
