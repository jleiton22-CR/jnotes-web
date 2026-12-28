// Port de Vault.swift con WebCrypto: PBKDF2-SHA256, AES-256-GCM (nonce‖cifrado‖etiqueta).
import { canonical, uuid, touch } from './model.js';

const subtle = globalThis.crypto.subtle;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const utf8 = s => new TextEncoder().encode(s);
const random = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
const normalized = r => r.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
export const isEncrypted = r => !!r?.vault && r.vault.isOff !== true;

async function derive(secret, salt, rounds) {
  const base = await subtle.importKey('raw', utf8(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function gcmSeal(key, data, iv) {
  const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv); out.set(sealed, 12);
  return out;
}
const gcmOpen = async (key, box) => new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: box.subarray(0, 12) }, key, box.subarray(12)));

/** Una clave de libreta utilizable para cifrar y para derivar el nonce. */
async function contentKey(raw) {
  return {
    aes: await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']),
    mac: await subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    raw,
  };
}

export async function createVault(password, rounds = 600000) {
  if (!password) throw new Error('Falta la contraseña');
  const raw = random(32);
  const letters = Array.from(random(25), n => ALPHABET[n % 32]).join('');
  const recovery = letters.match(/.{5}/g).join('-');
  const salt = random(16), recoverySalt = random(16);
  const keys = {
    keyID: uuid(), salt: b64(salt), recoverySalt: b64(recoverySalt), rounds,
    byPassword: b64(await gcmSeal(await derive(password, salt, rounds), raw, random(12))),
    byRecovery: b64(await gcmSeal(await derive(normalized(recovery), recoverySalt, rounds), raw, random(12))),
  };
  return { keys, key: await contentKey(raw), recovery };
}

export async function openVault(keys, secret) {
  for (const [box, s, salt] of [[keys.byPassword, secret, keys.salt], [keys.byRecovery, normalized(secret), keys.recoverySalt]]) {
    try { return await contentKey(await gcmOpen(await derive(s, unb64(salt), keys.rounds), unb64(box))); } catch { /* otra llave */ }
  }
  return null;
}
export async function openAll(keys, secret) {
  const found = [];
  for (const k of [keys, ...(keys.earlier ?? [])]) { const key = await openVault(k, secret); if (key) found.push(key); }
  return found;
}
export async function changePassword(keys, key, password) {
  const salt = random(16);
  return { ...keys, salt: b64(salt), byPassword: b64(await gcmSeal(await derive(password, salt, keys.rounds), key.raw, random(12))) };
}

export async function seal(value, key) {
  const data = utf8(canonical(value));
  const nonce = new Uint8Array(await subtle.sign('HMAC', key.mac, data)).slice(0, 12);
  return b64(await gcmSeal(key.aes, data, nonce));
}
export async function unseal(data, keys) {
  for (const key of keys) {
    try { return JSON.parse(new TextDecoder().decode(await gcmOpen(key.aes, unb64(data)))); } catch { /* otra llave */ }
  }
  return null;
}

/** Qué protege una página: su sección o su libreta. */
export function vaultOf(lib, page) {
  const section = lib.sections[page.sectionID];
  if (!section) return null;
  if (isEncrypted(section)) return section.id;
  return isEncrypted(lib.notebooks[section.notebookID]) ? section.notebookID : null;
}

/** La biblioteca tal como se escribe: lo de una libreta abierta va cifrado. `keys`: Map id → clave. */
export async function sealing(lib, keys, readInk) {
  if (!keys.size) return lib;
  const result = { ...lib, sections: { ...lib.sections }, pages: { ...lib.pages } };
  for (const [id, section] of Object.entries(lib.sections)) {
    const key = keys.get(section.notebookID)?.[0];
    if (section.sealed || !key || !isEncrypted(lib.notebooks[section.notebookID])) continue;
    result.sections[id] = { ...section, sealed: await seal({ title: section.title }, key), title: '' };
  }
  for (const [id, page] of Object.entries(lib.pages)) {
    const vault = vaultOf(lib, page), key = vault && keys.get(vault)?.[0];
    if (page.sealed || !key) continue;
    const ink = page.inkID ? await readInk(page.inkID) : page.ink ? unb64(page.ink) : null;
    if (page.inkID && !ink) continue;
    const content = { title: page.title, body: page.body, checklist: page.checklist, inkText: page.inkText,
      cards: page.cards, ink: ink ? b64(ink) : undefined, detectedLocales: page.detectedLocales };
    const hidden = { ...page, sealed: await seal(content, key), title: '', body: '', checklist: [], inkText: '', detectedLocales: [] };
    delete hidden.cards; delete hidden.inkID; delete hidden.ink;
    result.pages[id] = hidden;
  }
  return result;
}

/** Abre lo que las claves puedan abrir. `keepInk` guarda un dibujo y devuelve su id. */
export async function unsealing(lib, keys, keepInk) {
  if (!keys.length) return;
  for (const section of Object.values(lib.sections)) {
    if (!section.sealed) continue;
    const content = await unseal(section.sealed, keys);
    if (content) { section.title = content.title; delete section.sealed; }
  }
  for (const [id, page] of Object.entries(lib.pages)) {
    if (!page.sealed) continue;
    const content = await unseal(page.sealed, keys);
    if (!content) continue;
    let inkID;
    if (content.ink) { inkID = await keepInk(unb64(content.ink)); if (!inkID) continue; }
    const open = { ...page, title: content.title + page.title, body: content.body, checklist: content.checklist,
      inkText: content.inkText, detectedLocales: content.detectedLocales };
    if (content.cards) open.cards = content.cards;
    if (inkID) open.inkID = inkID;
    delete open.sealed;
    lib.pages[id] = open;
  }
}

/** Marca todo lo de una libreta como cambiado para que los demás tomen la forma nueva. */
export function touchAll(lib, id, device) {
  const notebook = lib.notebooks[id];
  const sections = notebook ? Object.values(lib.sections).filter(s => s.notebookID === id) : [lib.sections[id]];
  if (notebook) touch(notebook, device);
  for (const s of sections) {
    touch(s, device);
    for (const p of Object.values(lib.pages)) if (p.sectionID === s.id) touch(p, device);
  }
}
