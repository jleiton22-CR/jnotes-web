// El pago va en su propia página: así el código del cobro (Polar o Paddle) nunca corre junto a tus notas.
(async () => {
'use strict';
const config = window.JN_CONFIG ?? {};
const spanish = (navigator.language || 'es').startsWith('es');
const status = document.getElementById('status');
const show = (es, en) => { status.textContent = spanish ? es : en; };
await jnAccount.ready;
// Con «polarCheckout» (enlace de pago de Polar) se cobra con Polar; si no, con Paddle.
if (!config.polarCheckout && (!config.paddleToken || !config.paddlePrice)) return show('La compra todavía no está activada.', 'Purchases are not set up yet.');
if (!jnAccount.user) return show('Inicia sesión en J Notes antes de comprar.', 'Sign in to J Notes before buying.');
// Polar vuelve aquí con ?checkout_id=… después de pagar.
if (new URLSearchParams(location.search).has('checkout_id')) return confirm();
if (await jnAccount.refresh()) return show('Esta cuenta ya tiene J Notes Pro.', 'This account already has J Notes Pro.');

if (config.polarCheckout) {
  const checkout = new URL(config.polarCheckout);
  // El aviso de Polar devuelve «reference_id»: así se sabe de qué cuenta es la compra.
  checkout.searchParams.set('reference_id', jnAccount.user.id);
  if (jnAccount.user.email) checkout.searchParams.set('customer_email', jnAccount.user.email);
  return location.replace(checkout);
}
paddle();

// El pago se confirma por el aviso de Polar o Paddle al servidor, que puede tardar unos segundos.
async function confirm() {
  show('Pago recibido. Activando Pro…', 'Payment received. Turning Pro on…');
  for (let i = 0; i < 20; i++) {
    await new Promise(done => setTimeout(done, 3000));
    if (await jnAccount.refresh()) return location.assign('./');
  }
  show('El pago se recibió, pero aún no aparece. Vuelve a J Notes y pulsa «Ya lo compré» en unos minutos.',
    'Payment received but not showing yet. Go back to J Notes and choose “I already bought it” in a few minutes.');
}
function paddle() {
const script = document.createElement('script');
script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
script.onerror = () => show('No se pudo cargar el pago.', 'Checkout could not load.');
script.onload = () => {
  if (config.paddleSandbox) Paddle.Environment.set('sandbox');
  Paddle.Initialize({ token: config.paddleToken, eventCallback: event => { if (event.name === 'checkout.completed') confirm(); } });
  Paddle.Checkout.open({
    items: [{ priceId: config.paddlePrice, quantity: 1 }],
    customData: { user_id: jnAccount.user.id },
    ...(jnAccount.user.email && { customer: { email: jnAccount.user.email } }),
    settings: { locale: spanish ? 'es' : 'en' },
  });
};
document.head.append(script);
}
})();
