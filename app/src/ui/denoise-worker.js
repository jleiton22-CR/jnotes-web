// El filtro va aparte para que una grabación larga no congele la ventana.
import { denoise } from '../core/denoise.js';
onmessage = e => { const clean = denoise(e.data); postMessage(clean, [clean.buffer]); };
