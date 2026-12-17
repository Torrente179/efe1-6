// Copia en R2 las obras del catálogo (src/contenido/arte/*.json): para cada una baja el original del
// museo, lo convierte y sube tres JPEG a <prefijo>/arte/<id>/:
//   maestra.jpg   lado mayor hasta 10 000 px, calidad 95 (la imprenta)
//   pantalla.jpg  lado mayor 2400 px, calidad 82 (la mesa y el libro)
//   mini.jpg      lado mayor 600 px, calidad 78 (las miniaturas de la bandeja)
//   media.webp    lado mayor 1400 px (la portada en la mesa)
//   r-<región>.webp  cada región que usa una plantilla, a resolución de imprenta («Tu agenda»)
// Va de una en una y borra cada original al terminar con él. Una obra que ya tiene sus tres copias
// se salta (con --forzar se rehace). Uso:
//   npm run r2:arte                     todas las que falten
//   npm run r2:arte -- --solo id1,id2   solo esas
//   npm run r2:arte -- --derivadas      solo las copias media y de región, a partir de las que ya están en R2
// Nunca imprime claves ni secretos. Necesita sharp (viene con Astro).

import { createWriteStream } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { configR2 } from './entorno.js';
import { r2Activo, r2Cabeza, r2Guardar, r2LeerBytes } from './r2.js';

const RAIZ = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CARPETA_ARTE = join(RAIZ, 'src', 'contenido', 'arte');
const CALIDADES = { maestra: { lado: 10000, calidad: 95 }, pantalla: { lado: 2400, calidad: 82 }, mini: { lado: 600, calidad: 78 } };
const AGENTE = 'Mozilla/5.0 (Macintosh) copia-de-arte/1.0';

sharp.cache(false);
sharp.concurrency(2);

const args = process.argv.slice(2);
const forzar = args.includes('--forzar');
const soloDerivadas = args.includes('--derivadas');
const PX_IMPRESION = 1800; // píxeles por ancho de portada a 300 ppp (148 mm ≈ 1748, con margen)
const CABECERAS = { 'cache-control': 'public, max-age=31536000, immutable' };

// Igual que claveRecorte de src/comun/arte.js
const claveRecorte = (r) => (Array.isArray(r) && r.length === 4 ? r : [0, 0, 1, 1]).map((n) => String(+Math.min(1, Math.max(0, n)).toFixed(4))).join('_');

// Regiones que usan las plantillas y los kits, con el ancho que necesita cada una a 300 ppp
async function regionesUsadas(obras) {
  const px = new Map(obras.map((o) => [o.id, o.px]));
  const regiones = new Map(); // id → Map(clave → { r, ancho })
  const anotar = (el) => {
    if (!el || el.tipo !== 'imagen' || typeof el.arte !== 'string' || !px.has(el.arte) || el.mosaico) return;
    const r = Array.isArray(el.recorte) && el.recorte.length === 4 ? el.recorte : [0, 0, 1, 1];
    const [IW, IH] = px.get(el.arte);
    const aspecto = (r[2] * IW) / (r[3] * IH);
    const ancho = Math.ceil(Math.max(el.w || 1, (el.h || el.w || 1) * aspecto) * PX_IMPRESION);
    if (!regiones.has(el.arte)) regiones.set(el.arte, new Map());
    const m = regiones.get(el.arte);
    const k = claveRecorte(r);
    m.set(k, { r, ancho: Math.max(ancho, (m.get(k) || {}).ancho || 0) });
  };
  const recorrer = (v, nivel = 0) => {
    if (nivel > 8 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach((x) => recorrer(x, nivel + 1)); return; }
    anotar(v);
    for (const x of Object.values(v)) if (x && typeof x === 'object') recorrer(x, nivel + 1);
  };
  const carpeta = join(RAIZ, 'src', 'contenido', 'plantillas');
  for (const n of (await readdir(carpeta)).filter((x) => x.endsWith('.json'))) recorrer(JSON.parse(await readFile(join(carpeta, n), 'utf8')));
  try { recorrer(JSON.parse(await readFile(join(RAIZ, 'src', 'contenido', 'kits.json'), 'utf8'))); } catch { /* sin kits */ }
  return regiones;
}

// Copia media (desde la de pantalla) y copias de región (desde la maestra) de una obra
async function derivadas(obra, clave, regiones, { pantalla = null, maestra = null } = {}) {
  const hechas = [];
  if (forzar || !(await r2Cabeza(clave(obra.id, 'media.webp')).catch(() => null))) {
    const base = pantalla || await r2LeerBytes(clave(obra.id, 'pantalla.jpg'));
    if (base) {
      const media = await sharp(base).resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      await r2Guardar(clave(obra.id, 'media.webp'), media, 'image/webp', CABECERAS);
      hechas.push(`media ${(media.length / 1e3).toFixed(0)} KB`);
    }
  }
  const usadas = regiones.get(obra.id);
  if (!usadas) return hechas;
  const faltan = [];
  for (const [k, v] of usadas) if (forzar || !(await r2Cabeza(clave(obra.id, `r-${k}.webp`)).catch(() => null))) faltan.push([k, v]);
  if (!faltan.length) return hechas;
  const fuente = maestra || await r2LeerBytes(clave(obra.id, 'maestra.jpg'));
  if (!fuente) return hechas;
  const { width: MW, height: MH } = await sharp(fuente, { limitInputPixels: false }).metadata();
  for (const [k, { r, ancho }] of faltan) {
    const left = Math.max(0, Math.round(r[0] * MW)), top = Math.max(0, Math.round(r[1] * MH));
    const width = Math.max(1, Math.min(MW - left, Math.round(r[2] * MW))), height = Math.max(1, Math.min(MH - top, Math.round(r[3] * MH)));
    const buf = await sharp(fuente, { limitInputPixels: false }).extract({ left, top, width, height })
      .resize({ width: Math.min(ancho, width), withoutEnlargement: true }).webp({ quality: 86 }).toBuffer({ resolveWithObject: true });
    await r2Guardar(clave(obra.id, `r-${k}.webp`), buf.data, 'image/webp', CABECERAS);
    hechas.push(`región ${buf.info.width}×${buf.info.height} ${(buf.data.length / 1e6).toFixed(1)} MB`);
  }
  return hechas;
}
const solo = (() => { const i = args.indexOf('--solo'); return i >= 0 && args[i + 1] ? new Set(args[i + 1].split(',')) : null; })();

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function pedir(url, { intentos = 3, ms = 180000 } = {}) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': AGENTE }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
      if (res.ok) return res;
      ultimo = new Error(`HTTP ${res.status}`);
      await res.arrayBuffer().catch(() => {});
      if (res.status === 404 || res.status === 403) break;
    } catch (e) { ultimo = e; }
    await espera(3000 * (i + 1));
  }
  throw new Error(`${url.slice(0, 90)}: ${ultimo && ultimo.message}`);
}
async function aArchivo(url, ruta) {
  const res = await pedir(url, { ms: 1800000 });
  await pipeline(Readable.fromWeb(res.body), createWriteStream(ruta));
  return (await stat(ruta)).size;
}
const comoBuffer = async (url, ms = 180000) => Buffer.from(await (await pedir(url, { ms })).arrayBuffer());

// Imagen entera de un servidor IIIF, al tamaño final (lado mayor ≤ 10 000). Si el servidor pone
// límite al tamaño (maxWidth, maxArea, o el de Nasjonalmuseet, que no pasa de 4000), se pide a trozos.
async function originalIiif(base, carpeta) {
  const info = JSON.parse((await comoBuffer(`${base}/info.json`)).toString('utf8'));
  const W = info.width, H = info.height;
  const k = Math.min(1, CALIDADES.maestra.lado / Math.max(W, H));
  const tw = Math.round(W * k), th = Math.round(H * k);
  const v3 = String(info['@context'] || '').includes('/3/');
  const limite = Math.min(info.maxWidth || Infinity, info.maxHeight || Infinity, info.maxArea ? Math.sqrt(info.maxArea) : Infinity, base.includes('nasjonalmuseet') ? 4000 : Infinity);
  const ruta = join(carpeta, 'original.jpg');
  if (Math.max(tw, th) <= limite) {
    const tam = k === 1 ? (v3 ? 'max' : 'full') : `!${tw},${th}`;
    try { await aArchivo(`${base}/full/${tam}/0/default.jpg`, ruta); return ruta; } catch (e) {
      if (k < 1) throw e;
      await aArchivo(`${base}/full/${v3 ? 'full' : 'max'}/0/default.jpg`, ruta); return ruta;
    }
  }
  // A trozos, con las teselas propias del servidor (su tamaño y su factor de escala), de cuatro en cuatro
  const t = (info.tiles && info.tiles[0]) || { width: 512, scaleFactors: [1] };
  const tamT = t.width || 512;
  const factores = (t.scaleFactors || [1]).filter((f) => f <= 1 / k).sort((a, b) => b - a);
  const s = factores[0] || 1;
  const paso = tamT * s;
  const gw = Math.ceil(W / s), gh = Math.ceil(H / s);
  const tareas = [];
  for (let y = 0; y < H; y += paso) for (let x = 0; x < W; x += paso) tareas.push([x, y]);
  const piezas = [];
  let hechas = 0;
  const una = async ([x, y]) => {
    const rw = Math.min(paso, W - x), rh = Math.min(paso, H - y);
    const ow = Math.max(1, Math.ceil(rw / s));
    const buf = await comoBuffer(`${base}/${x},${y},${rw},${rh}/${ow},/0/default.jpg`, 120000);
    const { data, info: i } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    piezas.push({ input: data, raw: { width: i.width, height: i.height, channels: i.channels }, left: Math.min(Math.round(x / s), gw - i.width), top: Math.min(Math.round(y / s), gh - i.height) });
    if (++hechas % 100 === 0) console.log(`  · ${hechas} de ${tareas.length} trozos`);
  };
  const cola = [...tareas];
  await Promise.all(Array.from({ length: 4 }, async () => { while (cola.length) await una(cola.shift()); }));
  await sharp({ create: { width: gw, height: gh, channels: 3, background: '#ffffff' }, limitInputPixels: false })
    .composite(piezas).jpeg({ quality: 97 }).toFile(ruta);
  return ruta;
}

async function original(obra, carpeta) {
  const f = obra.fuente;
  // Copia en el propio sitio (public/arte-local/<id>/maestra.jpg): se sube tal cual
  if (f.tipo === 'local') return join(RAIZ, 'public', 'arte-local', obra.id, 'maestra.jpg');
  if (f.tipo === 'iiif') return originalIiif(f.iiif.replace(/\/+$/, ''), carpeta);
  const ruta = join(carpeta, 'original');
  try { await aArchivo(f.maestra, ruta); } catch (e) {
    console.warn(`  · sin el archivo maestro (${e.message}); se usa la imagen de pantalla del museo`);
    await aArchivo(f.pantalla, ruta);
  }
  return ruta;
}

async function leerCatalogo() {
  const archivos = (await readdir(CARPETA_ARTE)).filter((n) => n.endsWith('.json')).sort();
  const obras = [];
  for (const n of archivos) obras.push(...JSON.parse(await readFile(join(CARPETA_ARTE, n), 'utf8')));
  return obras;
}

async function principal() {
  if (!r2Activo()) throw new Error('R2 no está configurado (faltan las variables R2_* en .env).');
  const prefijo = configR2().prefijo;
  const clave = (id, c) => `${prefijo}/arte/${id}/${/\./.test(c) ? c : c + '.jpg'}`;
  const todas = await leerCatalogo();
  const regiones = await regionesUsadas(todas);
  // Las fotos con la licencia pendiente no tienen copia que subir: solo existen como vista previa
  const obras = todas.filter((o) => (!solo || solo.has(o.id)) && o.licenciaPendiente !== true);
  if (soloDerivadas) {
    let total = 0;
    for (const [n, obra] of obras.entries()) {
      try {
        const hechas = await derivadas(obra, clave, regiones);
        total += hechas.length;
        console.log(`[${n + 1}/${obras.length}] ${obra.id}: ${hechas.length ? hechas.join(', ') : 'nada que hacer'}`);
      } catch (e) { console.error(`[${n + 1}/${obras.length}] ${obra.id}: FALLÓ: ${e.message}`); }
    }
    console.log(`\nCopias nuevas: ${total}.`);
    return;
  }
  const resumen = { hechas: 0, saltadas: 0, fallidas: [], bytes: 0 };
  for (const [n, obra] of obras.entries()) {
    const etiqueta = `[${n + 1}/${obras.length}] ${obra.id}`;
    if (!forzar) {
      const hay = await Promise.all(Object.keys(CALIDADES).map((c) => r2Cabeza(clave(obra.id, c)).catch(() => null)));
      if (hay.every(Boolean)) { resumen.saltadas++; console.log(`${etiqueta}: ya está`); continue; }
    }
    const carpeta = await mkdtemp(join(tmpdir(), 'arte-'));
    try {
      const t0 = Date.now();
      const ruta = await original(obra, carpeta);
      const peso = (await stat(ruta)).size;
      const meta = await sharp(ruta, { limitInputPixels: false }).metadata();
      const subidas = [];
      const copias = {};
      for (const [c, { lado, calidad }] of Object.entries(CALIDADES)) {
        const salida = await sharp(ruta, { limitInputPixels: false, failOn: 'none' })
          .rotate()
          .toColourspace('srgb')
          .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: calidad, mozjpeg: true, chromaSubsampling: c === 'maestra' ? '4:4:4' : '4:2:0' })
          .toBuffer({ resolveWithObject: true });
        await r2Guardar(clave(obra.id, c), salida.data, 'image/jpeg', CABECERAS);
        copias[c] = salida.data;
        subidas.push(`${c} ${salida.info.width}×${salida.info.height} ${(salida.data.length / 1e6).toFixed(1)} MB`);
        resumen.bytes += salida.data.length;
      }
      subidas.push(...(await derivadas(obra, clave, regiones, { pantalla: copias.pantalla, maestra: copias.maestra })));
      resumen.hechas++;
      console.log(`${etiqueta}: original ${meta.width}×${meta.height} (${(peso / 1e6).toFixed(1)} MB) → ${subidas.join(', ')} · ${Math.round((Date.now() - t0) / 1000)} s`);
    } catch (e) {
      resumen.fallidas.push(obra.id);
      console.error(`${etiqueta}: FALLÓ: ${e.message}`);
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }
  }
  console.log(`\nHechas ${resumen.hechas}, ya estaban ${resumen.saltadas}, fallidas ${resumen.fallidas.length}${resumen.fallidas.length ? ': ' + resumen.fallidas.join(', ') : ''}. Subido: ${(resumen.bytes / 1e9).toFixed(2)} GB.`);
}

principal().catch((e) => { console.error(e.message); process.exit(1); });
