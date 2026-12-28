// Calendario de tareas: el mes, y las del día elegido, las atrasadas y las que no tienen fecha.
import * as M from '../core/model.js';
import { splitDue, setDue } from '../core/due.js';
import * as R from '../core/richtext.js';
import { store, update } from './store.js';
import { h, t, es, sheet, menu, formatDate } from './ui.js';

const sameDay = (a, b) => a.toDateString() === b.toDateString();

/** open(id), visible(page), inbox() y dated() vienen de la ventana principal. */
export function calendar({ open, visible, inbox, dated, newPage }) {
  let day = new Date();
  let month = new Date(day.getFullYear(), day.getMonth(), 1);
  const box = h('div');
  const tasks = () => M.markedLines(store.lib).filter(x => /^\s*☐/.test(x.line) && visible(x.page)).map(x => {
    const { text, due } = splitDue(R.plain(x.line.replace(/^\s*☐\s*/, '')));
    return { ...x, text, due };
  });
  const change = (task, fn) => {
    update('pages', task.page.id, p => {
      const rows = p.body.split('\n');
      if (!/^\s*☐/.test(rows[task.index] ?? '')) return;
      rows[task.index] = fn(rows[task.index]);
      p.body = rows.join('\n');
    });
    draw();
  };
  const at9 = date => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 9);
  const later = days => { const d = new Date(); d.setDate(d.getDate() + days); return d; };
  const row = task => h('div', { class: 'task-row' },
    h('button', { title: t('Done'), onclick: () => change(task, line => line.replace('☐', '☑')) }, '○'),
    h('button', { class: 'row-button', onclick: () => { s.close(); open(task.page.id); } }, h('span', null, task.text), task.due && h('small', null, formatDate(task.due, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))),
    h('button', { title: t('Date'), onclick: e => menu(e, [
      { label: t('Selected Day'), action: () => change(task, l => setDue(at9(day), l)) },
      { label: t('Tomorrow'), action: () => change(task, l => setDue(at9(later(1)), l)) },
      { label: t('Next Week'), action: () => change(task, l => setDue(at9(later(7)), l)) },
      task.due && { label: t('No Date'), action: () => change(task, l => setDue(null, l)) },
    ]) }, '📅'));
  const section = (title, list, empty) => (list.length || empty) && h('section', null, h('h3', null, title), list.length ? list.map(row) : h('p', { class: 'hint' }, t('Nothing here yet')));
  const newTask = () => {
    const text = h('input', { placeholder: t('Task') }), time = h('input', { type: 'time', value: '09:00' });
    return h('form', { class: 'row-buttons', onsubmit: e => {
      e.preventDefault();
      const value = text.value.trim();
      if (!value) return;
      const [hour, minute] = (time.value || '09:00').split(':').map(Number);
      newPage(inbox(), { title: t('Task'), body: setDue(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute), '☐ ' + value) });
      draw();
    } }, text, time, h('button', { type: 'submit' }, t('Add')));
  };
  function draw() {
    const all = tasks(), marks = dated();
    const first = (month.getDay() + 6) % 7, days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const move = by => { month = new Date(month.getFullYear(), month.getMonth() + by, 1); draw(); };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    box.replaceChildren(h('div', { class: 'row-buttons' }, h('button', { onclick: () => move(-1) }, '‹'), h('b', null, formatDate(month, { month: 'long', year: 'numeric' })), h('button', { onclick: () => move(1) }, '›')),
      h('div', { class: 'month' }, Array(first).fill(0).map(() => h('span')), Array.from({ length: days }, (_, i) => {
        const date = new Date(month.getFullYear(), month.getMonth(), i + 1);
        const here = marks.filter(x => sameDay(x.date, date));
        return h('div', { class: sameDay(date, day) ? 'chosen' : '', onclick: () => { day = date; draw(); } }, h('small', null, i + 1),
          here.map(x => h('button', { title: x.line, onclick: e => { e.stopPropagation(); s.close(); open(x.page.id); } }, x.line.replace(/@\S+( \d\d?:\d\d)?/, ''))));
      })),
      h('h3', null, t('New Task') + ' · ' + formatDate(day, { dateStyle: 'medium' })), newTask(),
      section(t('On This Day'), all.filter(x => x.due && sameDay(x.due, day)), true) || '',
      section(t('Overdue'), all.filter(x => x.due && x.due < today)) || '',
      section(t('Without a Date'), all.filter(x => !x.due)) || '',
      h('p', { class: 'hint' }, es('Las tareas son las líneas que empiezan con ☐. La fecha se escribe @2026-12-31 15:00.', 'Tasks are lines starting with ☐. Dates are written @2026-12-31 15:00.')));
  }
  draw();
  const s = sheet(t('Task Calendar'), box, { wide: true });
}
