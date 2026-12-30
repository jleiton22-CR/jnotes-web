// La cámara del equipo, para añadir una foto o leer una tarjeta de visita.
import { h, t, toast } from './ui.js';

/** Devuelve { name, data } con la foto, o null si se cancela o no hay cámara. */
export async function takePhoto() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 } } }); }
  catch { toast(t('No camera was found.')); return null; }
  return new Promise(resolve => {
    const video = h('video', { autoplay: true, playsInline: true, muted: true, style: 'width:100%;border-radius:8px' });
    video.srcObject = stream;
    const finish = file => { stream.getTracks().forEach(track => track.stop()); dialog.close(); dialog.remove(); resolve(file); };
    const dialog = h('dialog', { class: 'ask camera' }, video, h('footer', null,
      h('button', { type: 'button', onclick: () => finish(null) }, t('Cancel')),
      h('button', { type: 'button', class: 'primary', onclick: async () => {
        if (!video.videoWidth) return;
        const c = new OffscreenCanvas(video.videoWidth, video.videoHeight);
        c.getContext('2d').drawImage(video, 0, 0);
        finish({ name: 'photo.jpg', data: new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()) });
      } }, t('Take Photo'))));
    dialog.addEventListener('cancel', e => { e.preventDefault(); finish(null); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
