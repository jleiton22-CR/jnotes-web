// Basic y Pro, con los criterios de la app de Mac (App/Pro.swift). Nunca se bloquea lo ya escrito.
// En Windows todavía no hay forma de comprar Pro, así que todo está abierto. Para ver la app como alguien
// sin Pro (solo pruebas): localStorage.paywall = '1', que no se sincroniza. Equivale a `-paywall` en Apple.
import { h, t, es, sheet } from './ui.js';

export const unlocked = () => window.jnAccount.pro() && localStorage.getItem('paywall') !== '1';

export const PRO_TEMPLATES = new Set(['organStudy', 'boneStudy', 'physiology', 'notebookIndex', 'studySession',
  'yearHabits', 'mindMap', 'dayPlanner', 'brainDump', 'monthPlanner']);

/** true si se puede usar; si no, enseña qué trae Pro. */
export function requirePro() {
  if (unlocked()) return true;
  window.jnAccount.offer();
  return false;
  if (document.querySelector('.pro-offer')) return false;
  const list = ['Assistant, summaries, tasks and questions to your notes', 'Translation', 'Password encryption', 'Tables',
    'Mind maps and diagrams', 'Layers', 'Similar topics and merging them', 'Ten study and planning templates'];
  sheet('J Notes Pro', h('div', { class: 'pro-offer' }, h('ul', null, list.map(x => h('li', null, t(x)))),
    h('p', { class: 'hint' }, t('Writing, handwriting, PDFs, sync and everything you already made stay free.')),
    h('p', { class: 'hint' }, es('En Windows todavía no se puede comprar Pro.', 'Pro cannot be bought on Windows yet.'))));
  return false;
}
