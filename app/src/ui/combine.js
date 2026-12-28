// Combinar páginas (con su tinta) y cuadernos.
import { store, device, changed, keepVersion, drawingFor, flush } from './store.js';
import * as M from '../core/model.js';
import { canCombine, combinePage, combineNotebook } from '../core/combine.js';
import { decodeDrawing, appendDrawing, samples } from '../core/ink.js';
import { t, es, toast, confirmBox } from './ui.js';

const lowest = drawing => Math.max(0, ...drawing.strokes.flatMap(s => (s.samples ??= samples(s)).map(p => p.y)));

export async function combinePages(source, target) {
  if (!canCombine(store.lib, source, target)) return toast(es('Estas páginas no se pueden combinar. Las de PDF y las cifradas quedan aparte.', 'These pages cannot be combined. PDF and encrypted pages stay apart.'));
  const from = store.lib.pages[source], to = store.lib.pages[target];
  const layers = id => M.layersOf(store.lib, id).filter(e => e.fileID);
  const read = async e => { const bytes = await jn.readBlob('img', e.fileID); return bytes && decodeDrawing(bytes); };
  const [fromInk, toInk, fromLayers, toLayers] = await Promise.all([
    drawingFor(from.inkID), drawingFor(to.inkID), Promise.all(layers(source).map(read)), Promise.all(layers(target).map(read))]);
  if (!fromInk || !toInk || fromLayers.includes(null) || toLayers.includes(null)) return toast(t('Handwriting is still downloading'));
  const objects = Object.values(store.lib.elements)
    .filter(e => e.pageID === target && e.kind !== 'layer' && e.pdfIndex === undefined && !e.stamp.isDeleted);
  const end = Math.max(0, ...objects.map(e => e.y + e.height), lowest(toInk), ...toLayers.map(lowest));
  const drop = end > 0 ? end + 24 : 0;
  const layerFiles = new Map();
  for (const [i, layer] of layers(source).entries()) {
    layerFiles.set(layer.id, await jn.putBlob('img', appendDrawing(decodeDrawing(null), fromLayers[i], drop)));
  }
  let inkID;
  if (fromInk.strokes.length) inkID = await jn.putBlob('drawing', appendDrawing(toInk, fromInk, drop));
  keepVersion(target);
  if (!combinePage(store.lib, source, target, device(), { drop, layerFiles })) return;
  if (inkID) store.lib.pages[target].inkID = inkID;
  changed();
  flush();
  toast(es('Páginas combinadas. La original está en Eliminadas recientemente.', 'Pages combined. The original is in Recently Deleted.'));
}

export async function combineNotebooks(source, target) {
  const ok = await confirmBox(es('¿Combinar estos cuadernos?', 'Combine these notebooks?'),
    es(`Todas las secciones y páginas de «${source.title}» pasan a «${target.title}».`, `All sections and pages of “${source.title}” move to “${target.title}”.`), es('Combinar', 'Combine'));
  if (!ok || !combineNotebook(store.lib, source.id, target.id, device())) return false;
  changed();
  return true;
}
