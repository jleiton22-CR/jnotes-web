// Anotaciones PDF estándar, que otros lectores pueden mover o borrar. Cada una lleva su apariencia.
import { PDFName, PDFString, PDFHexString } from '../../vendor/pdf-lib/dist/pdf-lib.esm.js';

const n = v => +v.toFixed(2);
function bounds(points, pad = 0) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad].map(n);
}
function add(doc, page, dict) {
  const ref = doc.context.register(doc.context.obj({ Type: 'Annot', F: 4, ...dict }));
  page.node.addAnnot(ref);
}
const form = (doc, rect, content, resources) => doc.context.register(doc.context.stream(content, { Type: 'XObject', Subtype: 'Form', BBox: rect, Resources: resources }));

/** points en coordenadas del PDF; color [r, g, b] de 0 a 1. */
export function inkAnnotation(doc, page, { points, width, color, alpha = 1 }) {
  if (!points.length) return;
  const rect = bounds(points, width);
  const [first, ...rest] = points;
  const path = `${n(first[0])} ${n(first[1])} m ` + (rest.length ? rest : [first]).map(p => `${n(p[0])} ${n(p[1])} l`).join(' ');
  const content = `/G gs ${color.map(n).join(' ')} RG ${n(width)} w 1 J 1 j ${path} S`;
  const appearance = form(doc, rect, content, { ExtGState: { G: { Type: 'ExtGState', CA: alpha } } });
  add(doc, page, { Subtype: 'Ink', Rect: rect, InkList: [points.flatMap(p => [n(p[0]), n(p[1])])], C: color.map(n), CA: alpha, BS: { W: n(width) }, AP: { N: appearance } });
}

/**
 * Objeto visible como imagen. corners = [abajoIzq, abajoDer, arribaIzq] en coordenadas del PDF, tal como se ven:
 * así vale también en páginas giradas o recortadas.
 */
export function pictureAnnotation(doc, page, image, corners, { subtype = 'Stamp', contents = '' } = {}) {
  const [bl, br, tl] = corners, tr = [br[0] + tl[0] - bl[0], br[1] + tl[1] - bl[1]];
  const rect = bounds([bl, br, tl, tr]);
  const matrix = [br[0] - bl[0], br[1] - bl[1], tl[0] - bl[0], tl[1] - bl[1], bl[0], bl[1]].map(n);
  const appearance = form(doc, rect, `q ${matrix.join(' ')} cm /I Do Q`, { XObject: { I: image.ref } });
  const extra = subtype === 'FreeText' ? { DA: PDFString.of('0 0 0 rg /Helv 12 Tf') } : { Name: 'JNotes' };
  add(doc, page, { Subtype: subtype, Rect: rect, Contents: PDFHexString.fromText(contents), AP: { N: appearance }, ...extra });
}

export function commentAnnotation(doc, page, rect, text) {
  add(doc, page, { Subtype: 'Text', Rect: bounds(rect), Contents: PDFHexString.fromText(text), Name: PDFName.of('Comment') });
}

export function linkAnnotation(doc, page, rect, url) {
  add(doc, page, { Subtype: 'Link', Rect: bounds(rect), Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) } });
}
