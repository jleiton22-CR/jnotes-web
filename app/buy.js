// El pago va en su propia página: así el código de Paddle nunca corre junto a tus notas.
(async () => {
'use strict';
const config = window.JN_CONFIG ?? {};
const spanish = (navigator.language || 'es').startsWith('es');
const status = document.getElementById('status');
const show = (es, en) => { status.textContent = spanish ? es : en; };
await jnAccount.ready;
if (!config.paddleToken || !config.paddlePrice) return show('La compra todavía no está activada.', 'Purchases are not set up yet.');
if (!jnAccount.user) return show('Inicia sesión en J Notes antes de comprar.', 'Sign in to J Notes before buying.');
if (await jnAccount.refresh()) return show('Esta cuenta ya tiene J Notes Pro.', 'This account already has J Notes Pro.');

// El pago se confirma por el aviso de Paddle al servidor, que puede tardar unos segundos.
async function confirm() {
  show('Pago recibido. Activando Pro…', 'Payment received. Turning Pro on…');
  for (let i = 0; i < 20; i++) {
    await new Promise(done => setTimeout(done, 3000));
    if (await jnAccount.refresh()) return location.assign('./');
  }
  show('El pago se recibió, pero aún no aparece. Vuelve a J Notes y pulsa «Ya lo compré» en unos minutos.',
    'Payment received but not showing yet. Go back to J Notes and choose “I already bought it” in a few minutes.');
}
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
})();
