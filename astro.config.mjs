import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import node from '@astrojs/node';

// Las páginas son estáticas. Solo las rutas /api se ejecutan en el servidor (pedidos y panel).
// En Vercel se usa su adaptador; en este equipo, el de Node, para probar con `npm run preview`.
export default defineConfig({
  adapter: process.env.VERCEL ? vercel() : node({ mode: 'standalone' }),
  vite: {
    build: { target: 'es2022' },
  },
});
