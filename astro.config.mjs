import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import node from '@astrojs/node';
import { precargaModulos } from './src/servidor/precarga-modulos.mjs';

// La dirección pública, para la tarjeta que sale al compartir un enlace. Vercel da aquí el dominio de
// producción (el propio, cuando lo haya), también en las vistas previas.
const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL || 'efe1-6.vercel.app';

// Las páginas son estáticas. Solo las rutas /api se ejecutan en el servidor (pedidos y panel).
// En Vercel se usa su adaptador; en este equipo, el de Node, para probar con `npm run preview`.
export default defineConfig({
  site: `https://${dominio}`,
  adapter: process.env.VERCEL ? vercel() : node({ mode: 'standalone' }),
  // El CSS va dentro del HTML: la página se pinta con la primera respuesta, sin otra ida y vuelta
  build: { inlineStylesheets: 'always' },
  // La agenda 3D ya no es una página aparte: vive en el último paso
  redirects: { '/agenda-3d': '/' },
  integrations: [precargaModulos({ 'index.html': ['papel-motor', 'motor', 'editor'] })],
  vite: {
    build: { target: 'es2022' },
  },
});
