// Libretas y secciones cifradas con contraseña, y candados.
import { createVault, openVault, changePassword, touchAll } from '../core/vault.js';
import { sha256 } from '../core/sha256.js';
import { store, device, changed, unlockVault, lockVault, holdsFiles, saveSettings, flush } from './store.js';
import { t, es, ask, sheet, toast, confirmBox, h } from './ui.js';
import { requirePro } from './pro.js';

const record = id => store.lib.notebooks[id] ?? store.lib.sections[id];

export async function encrypt(id) {
  if (!requirePro()) return;
  // Lo leído de la escritura no puede quedar en claro.
  localStorage.removeItem('inkTexts');
  if (holdsFiles(id)) return toast(es('No se puede cifrar: tiene PDF, imágenes, audio, objetos, PDF anotados o portada, que no se cifran.', 'It holds files that are not encrypted.'));
  const values = await ask(t('Encrypt with Password'), [{ type: 'password', label: t('Password') }, { type: 'password', label: es('Repetir contraseña', 'Repeat password') }],
    { message: es('Mínimo 8 caracteres. Sin la contraseña o la clave de recuperación no hay forma de abrirlas.', 'At least 8 characters.') });
  if (!values) return;
  if (values[0].length < 8 || values[0] !== values[1]) return toast(es('La contraseña debe tener 8 caracteres o más y coincidir.', 'Passwords must match and have 8 characters or more.'));
  const { keys, key, recovery } = await createVault(values[0]);
  if (!(await keepRecovery(recovery))) return;
  const previous = record(id).vault;
  if (previous) keys.earlier = [{ ...previous, earlier: undefined }, ...(previous.earlier ?? [])];
  record(id).vault = keys;
  store.keys.set(id, [key]);
  touchAll(store.lib, id, device());
  changed();
  await flush();
}

/** Nada se cifra hasta que se dice que la clave quedó guardada. */
function keepRecovery(recovery) {
  return new Promise(resolve => {
    let saved = false;
    const window_ = sheet(t('Recovery key'), [h('p', null, es('Guárdala ahora: solo se muestra esta vez.', 'Save it now; it is shown only once.')), h('code', { class: 'recovery' }, recovery),
      h('button', { onclick: () => navigator.clipboard.writeText(recovery) }, t('Copy'))],
    { buttons: close => [h('button', { class: 'primary', onclick: () => { saved = true; close(); } }, t('I saved the recovery key'))] });
    window_.dialog.querySelector('header button').textContent = t('Cancel');
    window_.dialog.addEventListener('close', () => resolve(saved));
  });
}

export async function unlock(id) {
  const values = await ask(t('Unlock'), [{ type: 'password', label: es('Contraseña o clave de recuperación', 'Password or recovery key') }], { ok: t('Unlock') });
  if (values && !(await unlockVault(id, values[0]))) toast(es('Contraseña incorrecta.', 'Wrong password.'));
}
export const lockNow = lockVault;

export async function newPassword(id) {
  const values = await ask(t('Change Password'), [{ type: 'password', label: es('Contraseña actual', 'Current password') }, { type: 'password', label: es('Nueva contraseña', 'New password') }]);
  if (!values) return;
  const key = await openVault(record(id).vault, values[0]);
  if (!key || values[1].length < 8) return toast(es('Contraseña actual incorrecta o la nueva es muy corta.', 'Wrong password or too short.'));
  record(id).vault = await changePassword(record(id).vault, key, values[1]);
  changed();
  const target = record(id);
  target.stamp.updatedAt = Date.now() / 1000 - 978307200;
  target.stamp.version.counters[device()] = (target.stamp.version.counters[device()] ?? 0) + 1;
}

export async function removeEncryption(id) {
  if (!(await confirmBox(t('Remove this encryption?'), t('The notes will be stored and synced without encryption again.'), t('Remove Encryption')))) return;
  record(id).vault = { ...record(id).vault, isOff: true };
  touchAll(store.lib, id, device());
  changed();
}

/** Candado: oculta la libreta tras un PIN de este equipo (no cifra). */
export async function askPIN() {
  const fresh = !store.settings.pin;
  // Al crearlo se escribe dos veces: un error de tecleo dejaría la libreta cerrada.
  const values = await ask(fresh ? es('Crea un PIN para las libretas con candado', 'Create a PIN') : 'PIN',
    [{ type: 'password', label: 'PIN' }, ...(fresh ? [{ type: 'password', label: es('Repetir PIN', 'Repeat PIN') }] : [])], { ok: fresh ? t('Save') : t('Unlock') });
  if (!values?.[0]) return false;
  if (fresh && values[0] !== values[1]) { toast(es('Los PIN no coinciden.', 'The PINs do not match.')); return false; }
  const hash = sha256(device() + values[0]);
  if (!store.settings.pin) await saveSettings({ pin: hash });
  if (store.settings.pin !== hash) { toast(es('PIN incorrecto.', 'Wrong PIN.')); return false; }
  return true;
}
