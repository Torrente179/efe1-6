import { defineConfig } from 'astro/config';

// Sitio estático: Vercel lo detecta y publica la carpeta dist/ sin configuración extra.
export default defineConfig({
  vite: {
    build: { target: 'es2022' },
  },
});
