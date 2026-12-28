// La fecha de una tarea va en la propia línea (« @2026-12-31 09:00»), así viaja con la página.
const DUE = /\s*@(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/;
export function splitDue(line) {
  const m = DUE.exec(line);
  return m ? { text: line.replace(DUE, ''), due: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) } : { text: line, due: null };
}
export function setDue(due, line) {
  const { text } = splitDue(line), two = n => String(n).padStart(2, '0');
  return due ? `${text} @${due.getFullYear()}-${two(due.getMonth() + 1)}-${two(due.getDate())} ${two(due.getHours())}:${two(due.getMinutes())}` : text;
}
