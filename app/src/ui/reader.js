// Lector inmersivo: frase a frase, con sílabas, enfoque de línea y lectura en voz alta.
import { store, saveSettings } from './store.js';
import { h, t, es, sheet } from './ui.js';
import { split } from '../core/syllables.js';
import { splitter } from './hyphenation.js';

export function reader(text, locale) {
  speechSynthesis.cancel();
  const options = { size: 24, wide: false, spaced: false, theme: 'sepia', syllables: false, focus: true, ...store.settings.reader };
  // El español tiene reglas propias; los demás, patrones que se cargan al abrir.
  let divide = locale.startsWith('es') ? split : null;
  const sentences = [...new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text.trim() || '—')].map(s => s.segment).filter(s => s.trim());
  let current = 0, reading = 0;
  const body = h('div', { class: 'reader', tabindex: 0 });
  // Cada palabra en su propio elemento, con su posición dentro de la frase para marcarla al leer.
  const nodes = sentences.map((sentence, i) => {
    const node = h('span', { class: 'sentence', onclick: () => go(i) });
    let at = 0;
    for (const piece of sentence.split(/(\s+)/)) {
      if (piece) node.append(/\s/.test(piece) ? piece : h('span', { 'data-at': at, 'data-word': piece }, piece));
      at += piece.length;
    }
    return node;
  });
  const paint = () => {
    body.className = `reader ${options.theme}${options.spaced ? ' spaced' : ''}${options.focus ? ' focus' : ''}`;
    body.style.fontSize = options.size + 'px';
    body.style.lineHeight = options.wide ? '2.4' : '1.6';
    for (const word of body.querySelectorAll('[data-word]')) word.textContent = options.syllables && divide ? divide(word.dataset.word) : word.dataset.word;
    nodes.forEach((n, i) => n.classList.toggle('current', i === current));
  };
  const change = more => { Object.assign(options, more); saveSettings({ reader: { ...options } }); paint(); };
  function go(i) {
    current = Math.max(0, Math.min(sentences.length - 1, i));
    body.querySelector('.spoken')?.classList.remove('spoken');
    paint();
    nodes[current].scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (reading) speak();
  }
  function stop() { reading = 0; speechSynthesis.cancel(); play.textContent = '🔊 ' + t('Read Aloud'); }
  function speak() {
    const turn = ++reading;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(sentences[current]);
    u.lang = locale;
    u.voice = speechSynthesis.getVoices().find(v => v.lang === locale) ?? null;
    u.onboundary = e => {
      if (turn !== reading || e.name !== 'word') return;
      body.querySelector('.spoken')?.classList.remove('spoken');
      [...nodes[current].querySelectorAll('[data-at]')].findLast(w => +w.dataset.at <= e.charIndex)?.classList.add('spoken');
    };
    u.onend = () => { if (turn !== reading) return; if (current < sentences.length - 1) go(current + 1); else stop(); };
    play.textContent = '⏹ ' + t('Stop Reading');
    speechSynthesis.speak(u);
  }
  const play = h('button', { onclick: () => (reading ? stop() : speak()) }, '🔊 ' + t('Read Aloud'));
  const toggle = (label, key, disabled) => h('button', { class: options[key] ? 'on' : '', disabled, onclick: e => { change({ [key]: !options[key] }); e.target.classList.toggle('on', options[key]); } }, label);
  body.append(...nodes);
  body.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(current + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(current - 1); }
  });
  paint();
  const s = sheet(t('Immersive Reader'), [h('div', { class: 'row-buttons' },
    h('button', { title: t('Previous'), onclick: () => go(current - 1) }, '‹'), play, h('button', { title: es('Siguiente', 'Next'), onclick: () => go(current + 1) }, '›'),
    h('button', { onclick: () => change({ size: Math.max(16, options.size - 4) }) }, t('Smaller')),
    h('button', { onclick: () => change({ size: Math.min(64, options.size + 4) }) }, t('Larger')),
    toggle(t('Line Focus'), 'focus'), toggle(t('Syllables'), 'syllables', !divide), toggle(t('Wide') + ' ↕', 'wide'), toggle(t('Space Between Letters'), 'spaced'),
    h('select', { title: t('Background'), onchange: e => change({ theme: e.target.value }) }, [['sepia', 'Sepia'], ['white', 'White'], ['black', 'Black']].map(([v, l]) => h('option', { value: v, selected: options.theme === v }, t(l))))), body], { wide: true });
  if (!divide) splitter(locale).then(found => {
    if (!found) return;
    divide = found;
    s.dialog.querySelectorAll('button:disabled').forEach(b => { if (b.textContent === t('Syllables')) b.disabled = false; });
    paint();
  });
  s.dialog.addEventListener('close', () => { reading = 0; speechSynthesis.cancel(); });
  body.focus();
}
