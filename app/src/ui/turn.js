// Pasar página deslizando con dos dedos, como en el Mac: en el panel táctil o en la pantalla.
// Solo cuando la hoja ya no se puede desplazar más en esa dirección al empezar el gesto.

// Fuera de cada editor: un deslizamiento sigue enviando eventos cuando la página nueva ya está puesta.
let sum = 0, locked = false, from = null, idle;
const rest = () => { sum = 0; locked = false; from = null; };

const edges = (el, vertical) => vertical
  ? { back: el.scrollTop <= 2, next: el.scrollTop + el.clientHeight >= el.scrollHeight - 2 }
  : { back: el.scrollLeft <= 2, next: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 };

/** turn(1) es la página siguiente; turn(-1), la anterior. */
export function turnGesture(scroller, { vertical, turn }) {
  scroller.addEventListener('wheel', e => {
    if (e.ctrlKey) return; // pellizcar
    const main = vertical() ? e.deltaY : e.deltaX, cross = vertical() ? e.deltaX : e.deltaY;
    clearTimeout(idle);
    idle = setTimeout(rest, 250);
    from ??= edges(scroller, vertical());
    if (locked || Math.abs(main) <= Math.abs(cross) * 2) return;
    if (!(main > 0 ? from.next : from.back)) return;
    sum += main;
    if (Math.abs(sum) < 180) return;
    locked = true;
    turn(Math.sign(sum));
  }, { passive: true });

  let start = null, last = null;
  const middle = list => ({ x: (list[0].clientX + list[1].clientX) / 2, y: (list[0].clientY + list[1].clientY) / 2 });
  scroller.addEventListener('touchstart', e => {
    start = e.touches.length === 2 ? { ...middle(e.touches), edges: edges(scroller, vertical()) } : null;
    last = start;
  }, { passive: true });
  scroller.addEventListener('touchmove', e => { if (start && e.touches.length === 2) last = middle(e.touches); }, { passive: true });
  scroller.addEventListener('touchend', () => {
    if (!start || !last) return;
    const dx = start.x - last.x, dy = start.y - last.y, main = vertical() ? dy : dx, cross = vertical() ? dx : dy;
    const can = main > 0 ? start.edges.next : start.edges.back;
    start = null;
    if (can && Math.abs(main) > 90 && Math.abs(main) > Math.abs(cross) * 2) turn(Math.sign(main));
  }, { passive: true });
}
