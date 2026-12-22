// Integración de Astro: escribe en cada página estática un <link rel="modulepreload"> por cada
// módulo que va a necesitar. Sin eso el navegador los descubre en cascada (la página pide el código,
// el código pide sus módulos, esos piden los suyos…) y cada escalón cuesta una ida y vuelta.
//
// `dinamicos` dice, por página, qué import() de su código se necesitan también nada más abrir
// (por el nombre del archivo, sin la huella).
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ESTATICO = /(?:\bfrom|\bimport)\s*["'`](\.[^"'`]+\.js)["'`]/g;
const DINAMICO = /\bimport\(\s*["'`](\.[^"'`]+\.js)["'`]\s*\)/g;
const ENTRADA = /<script type="module" src="(\/[^"]+\.js)"><\/script>/g;

async function paginasDe(carpeta) {
  const entradas = await readdir(carpeta, { withFileTypes: true, recursive: true });
  return entradas.filter((e) => e.isFile() && e.name.endsWith('.html')).map((e) => join(e.parentPath, e.name));
}

export function precargaModulos(dinamicos = {}) {
  return {
    name: 'precarga-modulos',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const raiz = fileURLToPath(dir);
        const codigo = new Map();
        const leer = async (ruta) => {
          if (!codigo.has(ruta)) codigo.set(ruta, await readFile(join(raiz, ruta), 'utf8'));
          return codigo.get(ruta);
        };
        const importados = (texto, desde, patron) => [...texto.matchAll(patron)].map((m) => posix.join(posix.dirname(desde), m[1]));

        for (const pagina of await paginasDe(raiz)) {
          const html = await readFile(pagina, 'utf8');
          const entradas = [...html.matchAll(ENTRADA)].map((m) => m[1]);
          if (!entradas.length) continue;
          const nombre = pagina.slice(raiz.length).replaceAll('\\', '/').replace(/^\//, '');
          const pedidos = dinamicos[nombre] || [];
          const vistos = new Set();
          const cola = [...entradas];
          for (const entrada of entradas) {
            const rutas = importados(await leer(entrada), entrada, DINAMICO);
            for (const p of pedidos) {
              const ruta = rutas.find((r) => basename(r).split('.')[0] === p);
              if (ruta) cola.push(ruta); else logger.warn(`${nombre}: no se encontró el módulo «${p}» para precargarlo`);
            }
          }
          while (cola.length) {
            const ruta = cola.shift();
            if (vistos.has(ruta)) continue;
            vistos.add(ruta);
            cola.push(...importados(await leer(ruta), ruta, ESTATICO));
          }
          const enlaces = [...vistos].map((r) => `<link rel="modulepreload" href="${r}">`).join('');
          await writeFile(pagina, html.replace('</head>', `${enlaces}</head>`));
        }
      }
    }
  };
}
