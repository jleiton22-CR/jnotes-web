// Qué hacer con la copia de un archivo que se está editando en otro programa (como `collectEdits` en el Mac).
// base: la versión de la que partieron la nota y la copia. current: la que muestra la nota.
// saved: la de la copia si cambió su fecha y se pudo leer entera; null si aún se está escribiendo.
export function editStep({ base, current, changed, saved }) {
  if (changed) {
    if (!saved) return 'wait';
    if (saved === base) return 'seen';
    if (current === base) return 'replace';
    return saved === current ? 'adopt' : 'keepBoth';
  }
  return current !== base ? 'refresh' : 'none';
}

/** Nombre de la copia: válido en Windows. */
export function copyName(name) {
  let safe = String(name).split(/[\\/]/).pop().replace(/[\u0000-\u001f\\/:*?"<>|]/g, '-').replace(/[. ]+$/, '');
  if (!safe || safe.startsWith('.')) safe = 'File' + safe;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe)) safe = '_' + safe;
  const dot = safe.lastIndexOf('.'), extension = dot > 0 ? safe.slice(dot) : '';
  return safe.length > 120 ? safe.slice(0, 120 - extension.length) + extension : safe;
}
