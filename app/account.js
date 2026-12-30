// Cuenta y J Notes Pro en la web: inicio de sesión con Supabase (Apple, Google o Microsoft, con PKCE)
// y la compra, que anota el webhook de Paddle. Las notas no pasan por aquí: siguen en este equipo.
// El bloqueo vive en el navegador: quien edite el código puede saltárselo.
(() => {
'use strict';
const config = window.JN_CONFIG ?? {};
const configured = !!(config.supabaseUrl && config.supabaseKey);
// En tu propio equipo todo queda abierto, como la compilación personal de Apple.
// localStorage.paywall = '1' la muestra como la ve quien no tiene Pro.
const open = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && localStorage.getItem('paywall') !== '1';
const spanish = (navigator.language || 'es').startsWith('es');
const say = (es, en) => spanish ? es : en;
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
let session = read('jnSession'), cache = read('jnPro');
const bars = new Set();
// La app de Apple abre #claim=<compra firmada>. Se guarda mientras se inicia sesión y se quita de la dirección.
const linked = /^#claim=([\w.-]+)$/.exec(location.hash)?.[1];
if (linked) { sessionStorage.setItem('jnClaim', linked); history.replaceState(null, '', location.pathname + location.search); }

const save = value => {
  session = value;
  if (value) localStorage.setItem('jnSession', JSON.stringify(value));
  else { localStorage.removeItem('jnSession'); localStorage.removeItem('jnPro'); cache = null; }
  draw();
  // Sin cuenta no hay app: se tapa todo y se vuelve a empezar.
  if (!value && inside) { inside = false; wall(); setTimeout(() => location.reload(), 1500); }
};
const api = async (path, { token, body } = {}) => {
  const reply = await fetch(config.supabaseUrl + path, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: config.supabaseKey, ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  if (!reply.ok) throw Object.assign(new Error(String(reply.status)), { status: reply.status });
  return reply.status === 204 ? null : reply.json();
};
const keep = data => save({
  access: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000,
  user: { id: data.user.id, email: data.user.email ?? '' },
});

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function signIn(provider) {
  // Un proveedor sin activar mostraría una página de error de Supabase: se avisa antes.
  const enabled = await api('/auth/v1/settings').then(v => v.external?.[provider], () => null);
  if (enabled === false) return alert(say('Este inicio de sesión todavía no está activado.', 'This sign-in is not set up yet.'));
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  localStorage.setItem('jnVerifier', verifier);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const query = new URLSearchParams({ provider, redirect_to: location.origin + location.pathname, code_challenge: challenge, code_challenge_method: 's256' });
  if (provider === 'azure') query.set('scopes', 'email');
  location.assign(`${config.supabaseUrl}/auth/v1/authorize?${query}`);
}
/** La vuelta del proveedor: ?code=… se cambia por la sesión. */
async function finishSignIn() {
  const url = new URL(location.href), code = url.searchParams.get('code'), verifier = localStorage.getItem('jnVerifier');
  if (!configured || !verifier) return;
  const failed = url.searchParams.get('error_description');
  if (!code && !failed) return;
  localStorage.removeItem('jnVerifier');
  for (const name of ['code', 'error', 'error_code', 'error_description']) url.searchParams.delete(name);
  history.replaceState(null, '', url.pathname + url.search);
  try {
    if (!code) throw new Error(failed);
    keep(await api('/auth/v1/token?grant_type=pkce', { body: { auth_code: code, code_verifier: verifier } }));
  } catch (e) { console.warn(e); alert(say('No se pudo iniciar sesión. Inténtalo de nuevo.', 'Sign in failed. Try again.')); }
}
async function token() {
  if (!session) return null;
  if (session.expires - Date.now() > 60000) return session.access;
  try { keep(await api('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: session.refresh } })); }
  catch (e) { if (e.status === 400 || e.status === 401) save(null); return null; }
  return session.access;
}
/** Pregunta al servidor si la cuenta tiene Pro. Sin conexión vale lo último que se supo. */
async function refresh() {
  const access = configured && await token();
  if (!access) return false;
  try {
    const rows = await api('/rest/v1/purchases?select=transaction_id&revoked_at=is.null&limit=1', { token: access });
    cache = { user: session.user.id, pro: rows.length > 0 };
    localStorage.setItem('jnPro', JSON.stringify(cache));
    draw();
  } catch (e) { console.warn(e); }
  return pro();
}
const pro = () => open || !!(session && cache?.pro && cache.user === session.user.id);

async function signOut() {
  const access = await token();
  if (access) api('/auth/v1/logout?scope=local', { token: access, body: {} }).catch(() => {});
  save(null);
}

// ───── Ventanas ─────
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};
function dialog(title, ...content) {
  document.querySelector('dialog.account')?.remove();
  const node = el('dialog', { className: 'account' }, el('h2', { textContent: title }), ...content,
    el('button', { className: 'plain', textContent: say('Cerrar', 'Close'), onclick: () => node.remove() }));
  node.addEventListener('close', () => node.remove());
  document.body.append(node);
  node.showModal();
}
// Iconos fijos del código (nunca datos de fuera): logotipos de Apple, Google y Microsoft y los de cuenta.
const svg = (body, attrs = 'viewBox="0 0 24 24" fill="currentColor"') => `<svg ${attrs} aria-hidden="true">${body}</svg>`;
const line = body => svg(body, 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"');
const ICONS = {
  apple: svg('<path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>'),
  google: svg('<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>', 'viewBox="0 0 48 48"'),
  azure: svg('<path fill="#F25022" d="M2 2h9.5v9.5H2z"/><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z"/><path fill="#00A4EF" d="M2 12.5h9.5V22H2z"/><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z"/>', 'viewBox="0 0 24 24"'),
  person: line('<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9.5" r="3"/><path d="M6.2 18.4c1.2-2.4 3.300-3.600 5.800-3.600s4.600 1.200 5.800 3.600"/>'),
  signOut: line('<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>'),
};
const icon = name => el('span', { className: 'icon', innerHTML: ICONS[name] });
/** Botón con icono delante del texto. */
const iconButton = (name, label, props) => el('button', props, name && icon(name), el('span', { textContent: label }));

// Solo se muestran los accesos activados en el servidor; si no contesta, todos (signIn vuelve a comprobarlo).
let enabled = null;
if (configured) api('/auth/v1/settings').then(v => { enabled = v.external; }, () => {});
const providers = () => configured
  ? [['apple', 'Apple'], ['google', 'Google'], ['azure', 'Microsoft (Windows)']].filter(([id]) => enabled?.[id] !== false).map(([id, name]) =>
    iconButton(id, say(`Continuar con ${name}`, `Continue with ${name}`), { className: `sso ${id}`, onclick: () => signIn(id) }))
  : [el('p', { textContent: say('El inicio de sesión todavía no está activado.', 'Sign in is not set up yet.') })];
const canBuy = !!(config.paddleToken && config.paddlePrice);
/** Pantalla de entrada: logotipo, título, accesos, qué guarda la cuenta y el cambio entre entrar y crear. */
function ask(up) {
  dialog(up ? say('Crea tu cuenta', 'Create your account') : say('Inicia sesión en J Notes', 'Sign in to J Notes'),
    ...providers(),
    el('p', { className: 'fine', textContent: say('La cuenta guarda tu compra de J Notes Pro. Tus notas no se suben: siguen en este equipo o en tu carpeta.',
      'The account keeps your J Notes Pro purchase. Your notes are not uploaded: they stay on this computer or in your folder.') }),
    el('p', { className: 'switch' }, el('span', { textContent: up ? say('¿Ya tienes cuenta?', 'Already have an account?') : say('¿No tienes cuenta?', 'New to J Notes?') }),
      el('button', { className: 'link', textContent: up ? say('Inicia sesión', 'Sign in') : say('Créala', 'Create one'), onclick: () => ask(!up) })));
  const node = document.querySelector('dialog.account');
  node.classList.add('welcome');
  node.prepend(el('img', { className: 'logo', src: 'src/ui/icon.png', alt: '' }));
  const close = node.querySelector('button.plain');
  close.textContent = '✕';
  close.ariaLabel = say('Cerrar', 'Close');
  node.querySelector('button.sso')?.focus();
}

/** Une la compra de Apple a la cuenta, siempre tras confirmar en pantalla a cuál. */
function claim() {
  const transaction = configured && sessionStorage.getItem('jnClaim');
  if (!transaction) return false;
  const title = say('Usar en la web tu Pro de Apple', 'Use your Apple Pro on the web');
  if (!session) {
    dialog(title, el('p', { textContent: say('Inicia sesión o crea tu cuenta para unir la compra a ella.', 'Sign in or sign up to add the purchase to your account.') }), ...providers());
    return true;
  }
  const done = message => { sessionStorage.removeItem('jnClaim'); document.querySelector('dialog.account')?.remove(); alert(message); };
  const link = async () => {
    const access = await token();
    if (!access) return claim();
    try {
      const { pro: active } = await api('/functions/v1/apple-purchase', { token: access, body: { transaction } });
      await refresh();
      done(active ? say('Listo: esta cuenta ya tiene J Notes Pro.', 'Done: this account now has J Notes Pro.')
        : say('Esta compra fue reembolsada.', 'This purchase was refunded.'));
    } catch (e) {
      console.warn(e);
      if (e.status === 409) done(say('Esta compra ya está unida a otra cuenta.', 'This purchase already belongs to another account.'));
      else if (e.status === 400) done(say('No se pudo comprobar la compra. Ábrela de nuevo desde la app.', 'The purchase could not be checked. Open it again from the app.'));
      else alert(say('No se pudo conectar. Inténtalo de nuevo.', 'Could not connect. Try again.'));
    }
  };
  const who = session.user.email || say('esta cuenta', 'this account');
  dialog(title, el('p', { textContent: say(`La compra quedará unida a ${who} y no se podrá pasar a otra.`, `The purchase will belong to ${who} and cannot be moved later.`) }),
    el('button', { className: 'primary', textContent: say('Unir a esta cuenta', 'Add to this account'), onclick: link }),
    el('button', { textContent: say('Usar otra cuenta', 'Use another account'), onclick: async () => { await signOut(); claim(); } }));
  return true;
}

function offer() {
  const note = el('p', { textContent: say('Asistente, resúmenes y preguntas a tus notas, traducción, cifrado de libretas, tablas, mapas mentales y diagramas, capas, temas parecidos y diez plantillas. El asistente y los resúmenes necesitan Ollama instalado en tu equipo. US$14.99, una sola vez, para la web. No incluye las apps de Apple.',
    'Assistant, summaries and questions to your notes, translation, notebook encryption, tables, mind maps and diagrams, layers, similar topics and ten templates. The assistant and summaries need Ollama installed on your computer. US$14.99 once, for the web. Apple apps not included.') });
  if (!session) return dialog('J Notes Pro', note, el('p', { textContent: say('Primero inicia sesión o crea tu cuenta.', 'Sign in or sign up first.') }), ...providers());
  dialog('J Notes Pro', note,
    canBuy ? el('button', { className: 'primary', textContent: say('Comprar Pro', 'Buy Pro'), onclick: () => location.assign('buy.html') })
      : el('p', { textContent: say('La compra estará disponible muy pronto.', 'Purchases will be available very soon.') }),
    el('button', { textContent: say('Ya lo compré', 'I already bought it'), onclick: async () => {
      if (await refresh()) document.querySelector('dialog.account')?.remove();
      else alert(say('No encontramos una compra en esta cuenta.', 'No purchase found on this account.'));
    } }));
}

function profile() {
  dialog(session.user.email || say('Tu cuenta', 'Your account'),
    el('p', { textContent: pro() ? 'J Notes Pro ✓' : say('Versión gratis', 'Free version') }),
    !pro() && el('button', { className: 'primary', textContent: say('Obtener Pro', 'Get Pro'), onclick: offer }),
    iconButton('signOut', say('Cerrar sesión', 'Sign out'), { className: 'with-icon', onclick: () => { signOut(); document.querySelector('dialog.account')?.remove(); } }));
}

function fill(bar) {
  if (!session) return bar.replaceChildren(
    iconButton('person', say('Iniciar sesión', 'Sign in'), { onclick: () => ask(false) }),
    el('button', { className: 'primary', textContent: say('Crear cuenta', 'Sign up'), onclick: () => ask(true) }));
  const name = session.user.email || say('Cuenta', 'Account');
  bar.replaceChildren(el('button', { className: 'user', title: name, onclick: profile },
    el('span', { className: 'avatar', textContent: name[0].toUpperCase() }),
    el('span', { className: 'name', textContent: name + (pro() ? ' · Pro' : '') })));
}
function draw() {
  for (const bar of bars) if (bar.isConnected) fill(bar); else bars.delete(bar);
}

const ready = finishSignIn().then(() => { refresh(); });

// ───── Sin cuenta no se usa la web ─────
// Mientras está la pantalla de entrada, teclado y arrastrar no llegan a la app.
let locked = false, inside = false;
for (const type of ['keydown', 'paste', 'dragover', 'drop']) addEventListener(type, e => {
  if (!locked) return;
  e.stopImmediatePropagation();
  if (type === 'dragover' || type === 'drop') e.preventDefault();
}, true);
/** Pantalla de entrada a toda página, sin botón de cerrar. */
function wall() {
  locked = true;
  document.querySelector('.web-block.gate')?.remove();
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const box = el('dialog', { className: 'account welcome', open: true },
    el('img', { className: 'logo', src: 'src/ui/icon.png', alt: '' }),
    el('h2', { textContent: say('Entra a J Notes', 'Sign in to J Notes') }),
    el('p', { textContent: say('Necesitas una cuenta para usar J Notes. Si no tienes una, se crea al continuar.', 'You need an account to use J Notes. If you do not have one, it is created when you continue.') }),
    el('div', { className: 'providers' }, ...providers()),
    el('p', { className: 'fine' },
      el('a', { href: '../terms', textContent: say('Términos', 'Terms') }), ' · ',
      el('a', { href: '../privacy', textContent: say('Privacidad', 'Privacy') })));
  document.body.append(el('div', { className: 'web-block gate' }, box));
  // Si el servidor contesta después, se quitan los accesos que no estén activados.
  api('/auth/v1/settings').then(v => { enabled = v.external; box.querySelector('.providers').replaceChildren(...providers()); }, () => {});
}
/** Se resuelve solo con una cuenta; sin ella la app no llega a cargar (entrar recarga la página). */
async function gate() {
  if (!configured || open) return;
  if (!session) { wall(); await new Promise(() => {}); }
  inside = true;
  // Se comprueba sin hacer esperar: sin conexión vale la sesión guardada.
  token().then(access => access && api('/auth/v1/user', { token: access })).catch(e => { if (e.status === 401 || e.status === 403) save(null); });
}
addEventListener('storage', e => {
  if (e.key === 'jnSession' && (e.newValue ? locked : inside)) location.reload();
});

window.jnAccount = {
  ready, gate, pro, refresh, token, offer,
  get user() { return session?.user ?? null; },
  /** Verdadero si la función se puede usar; si no, muestra la oferta. */
  require() { if (pro()) return true; offer(); return false; },
  /** Los botones de arriba a la izquierda. */
  bar() {
    for (const old of bars) if (!old.isConnected) bars.delete(old);
    const bar = el('div', { className: 'account-bar' });
    bars.add(bar);
    fill(bar);
    return bar;
  },
  /** Para los enlaces ?signin y ?signup de la página de J Notes. */
  fromLink() {
    const query = new URLSearchParams(location.search);
    ready.then(() => {
      if (!claim() && !session && (query.has('signin') || query.has('signup'))) ask(query.has('signup'));
    });
  },
};
})();
