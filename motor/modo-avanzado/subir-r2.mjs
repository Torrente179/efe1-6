// Configura CORS en el bucket de Cloudflare R2 y sube todos los artefactos de
// public/motor-avanzado/ a la ruta inmutable motor-avanzado/<revision-12>/ en R2.
// Nunca imprime claves ni secretos en consola.

import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configR2 } from '../../src/servidor/entorno.js';
import { r2Activo, r2Cabeza, r2ConfigurarCors, r2Guardar } from '../../src/servidor/r2.js';

const RAIZ = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const ORIGEN_MOTOR = join(RAIZ, 'public', 'motor-avanzado');

// Nota: S3/R2 PutBucketCors gestiona OPTIONS automáticamente a partir de los métodos permitidos
// (GET, HEAD, PUT); incluir OPTIONS como AllowedMethod produce MalformedXML en S3/R2.
const CORS_XML_ESTANDAR = `<?xml version="1.0" encoding="UTF-8"?>
<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <CORSRule>
    <AllowedOrigin>*</AllowedOrigin>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedHeader>Content-Type</AllowedHeader>
    <AllowedHeader>Range</AllowedHeader>
    <AllowedHeader>ETag</AllowedHeader>
    <AllowedHeader>Content-Length</AllowedHeader>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <ExposeHeader>Content-Length</ExposeHeader>
    <ExposeHeader>Content-Range</ExposeHeader>
    <ExposeHeader>Accept-Ranges</ExposeHeader>
    <ExposeHeader>Content-Type</ExposeHeader>
    <MaxAgeSeconds>86400</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`;

function tipoMime(ruta) {
  const ext = extname(ruta).toLowerCase();
  if (ext === '.wasm') return 'application/wasm';
  if (ext === '.js' || ext === '.mjs') return 'text/javascript; charset=utf-8';
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.txt' || /LICENSE|NOTICE/i.test(ruta)) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

async function listarArchivosRecursivo(carpeta) {
  const entradas = await readdir(carpeta, { withFileTypes: true });
  const rutas = [];
  for (const entrada of entradas) {
    if (entrada.name.startsWith('.')) continue;
    const completa = join(carpeta, entrada.name);
    if (entrada.isDirectory()) {
      rutas.push(...(await listarArchivosRecursivo(completa)));
    } else if (entrada.isFile()) {
      rutas.push(completa);
    }
  }
  return rutas.sort();
}

function formatoPeso(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

async function principal() {
  if (!r2Activo()) {
    throw new Error('Credenciales de Cloudflare R2 no configuradas en el entorno (.env).');
  }
  const { bucket } = configR2();
  const motorJson = JSON.parse(await readFile(join(ORIGEN_MOTOR, 'motor.json'), 'utf8'));
  const revisionCorta = String(motorJson.revision || 'a6b58c813537').slice(0, 12);
  const prefijoDestino = `motor-avanzado/${revisionCorta}`;

  console.log(`[r2:motor] Configurando reglas CORS en bucket "${bucket}"…`);
  try {
    await r2ConfigurarCors(CORS_XML_ESTANDAR);
    console.log('[r2:motor] CORS configurado correctamente.');
  } catch (errCors) {
    if (/\(403\)|AccessDenied/i.test(String(errCors?.message || ''))) {
      console.warn('[r2:motor] Aviso: el token S3 actual tiene permisos de lectura/escritura de objetos (no administración de bucket para PutBucketCors); se conservan las reglas CORS actuales del bucket y continúa la subida.');
    } else {
      throw errCors;
    }
  }

  const archivos = await listarArchivosRecursivo(ORIGEN_MOTOR);
  console.log(`[r2:motor] Subiendo ${archivos.length} archivos a r2://${bucket}/${prefijoDestino}/…`);

  for (const rutaCompleta of archivos) {
    const rel = relative(ORIGEN_MOTOR, rutaCompleta).split(sep).join(posix.sep);
    const clave = `${prefijoDestino}/${rel}`;
    const tipo = tipoMime(rel);
    const infoLocal = await stat(rutaCompleta);
    const bytes = await readFile(rutaCompleta);
    const inicio = Date.now();
    await r2Guardar(clave, bytes, tipo, {
      'cache-control': 'public, max-age=31536000, immutable'
    });
    const segs = ((Date.now() - inicio) / 1000).toFixed(1);
    console.log(`  ✓ ${clave} (${formatoPeso(infoLocal.size)}, ${tipo}) en ${segs} s`);
  }

  const claveWasm = `${prefijoDestino}/designcraft-web_bg.wasm`;
  const cabeza = await r2Cabeza(claveWasm);
  if (!cabeza || cabeza.bytes <= 0) {
    throw new Error(`La verificación HEAD falló para ${claveWasm}.`);
  }
  console.log(`[r2:motor] Verificación HEAD completada: ${claveWasm} -> ${cabeza.bytes} bytes (${formatoPeso(cabeza.bytes)}), tipo=${cabeza.tipo}`);
}

principal().catch((err) => {
  console.error('[r2:motor] Error:', err.message || String(err));
  process.exitCode = 1;
});
