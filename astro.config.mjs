import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import node from '@astrojs/node';
import { precargaModulos } from './src/servidor/precarga-modulos.mjs';

// Las páginas son estáticas. Solo las rutas /api se ejecutan en el servidor (pedidos y panel).
// En Vercel se usa su adaptador; en este equipo, el de Node, para probar con `npm run preview`.
export default defineConfig({
  adapter: process.env.VERCEL ? vercel() : node({ mode: 'standalone' }),
  // El CSS va dentro del HTML: la página se pinta con la primera respuesta, sin otra ida y vuelta
  build: { inlineStylesheets: 'always' },
  integrations: [precargaModulos({ 'index.html': ['papel-motor', 'motor', 'editor'] })],
  vite: {
    build: { target: 'es2022' },
  },
});
