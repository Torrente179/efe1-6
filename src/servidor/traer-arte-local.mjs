// Baja de su fuente oficial las fotos del catálogo con copia en el propio sitio (fuente «local» con
// `origen`) y deja en public/arte-local/<id>/ sus copias: mini.jpg (600 px), pantalla.jpg (2400 px) y
// maestra.jpg (la de imprenta: lado corto hasta 3000 px, para que un recorte vertical a sangre de la
// portada con su vuelta pase de 2000 × 3000 px). Las fotos con la licencia pendiente no se bajan nunca.
// Uso: npm run arte:local [-- --forzar]   (necesita sharp, que viene con Astro)
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const RAIZ = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const AGENTE = 'efe1-6-portadas/1.0 (https://github.com/Torrente179/efe1-6)';
const forzar = process.argv.includes('--forzar');
sharp.cache(false);

const existe = (r) => stat(r).then(() => true, () => false);
const obras = JSON.parse(await readFile(join(RAIZ, 'src/contenido/arte/portadas-premium.json'), 'utf8'));
let fallos = 0;
for (const o of obras) {
  if (o.licenciaPendiente || !o.fuente || o.fuente.tipo !== 'local' || !o.fuente.origen) continue;
  const dir = join(RAIZ, 'public/arte-local', o.id);
  if (!forzar && await existe(join(dir, 'maestra.jpg'))) { console.log(`${o.id}: ya está`); continue; }
  try {
    const res = await fetch(o.fuente.origen, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(600000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(buf, { limitInputPixels: false }).metadata();
    const k = Math.min(1, 3000 / Math.min(meta.width, meta.height));
    await mkdir(dir, { recursive: true });
    const base = () => sharp(buf, { limitInputPixels: false, failOn: 'none' }).rotate().toColourspace('srgb');
    const maestra = await base().resize({ width: Math.round(meta.width * k), height: Math.round(meta.height * k) })
      .jpeg({ quality: 88, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    await writeFile(join(dir, 'maestra.jpg'), maestra.data);
    for (const [n, lado, q] of [['pantalla', 2400, 82], ['mini', 600, 78]]) {
      await writeFile(join(dir, `${n}.jpg`), await base().resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: q, mozjpeg: true }).toBuffer());
    }
    console.log(`${o.id}: original ${meta.width}×${meta.height} (${(buf.length / 1e6).toFixed(1)} MB) → maestra ${maestra.info.width}×${maestra.info.height} (${(maestra.data.length / 1e6).toFixed(1)} MB)`);
  } catch (e) {
    fallos++;
    console.error(`${o.id}: FALLÓ: ${e.message}`);
  }
}
if (fallos) process.exitCode = 1;
