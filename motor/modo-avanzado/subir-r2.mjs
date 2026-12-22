// Sube todos los artefactos de public/motor-avanzado/ a la ruta motor-avanzado/<revision-12>/
// del bucket de Cloudflare R2 e intenta poner sus reglas de CORS (src/servidor/cors-r2.js).
// Antes comprueba que el binario es el de la huella fijada en motor.json: la página del motor
// no ejecuta otro. Nunca imprime claves ni secretos en consola.

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import { configR2 } from '../../src/servidor/entorno.js';
import { r2Activo, r2Cabeza, r2ConfigurarCors, r2Guardar } from '../../src/servidor/r2.js';
import { xmlCors } from '../../src/servidor/cors-r2.js';

const RAIZ = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const ORIGEN_MOTOR = join(RAIZ, 'public', 'motor-avanzado');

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

  // Lo que se sube tiene que ser lo que motor.json dice: si no, la página lo rechazaría al cargarlo
  const wasmLocal = await readFile(join(ORIGEN_MOTOR, 'designcraft-web_bg.wasm'));
  const huellaLocal = createHash('sha256').update(wasmLocal).digest('hex');
  if (!/^[0-9a-f]{64}$/.test(String(motorJson.sha256 || '')) || motorJson.sha256 !== huellaLocal || motorJson.bytes !== wasmLocal.byteLength) {
    throw new Error('motor.json no coincide con designcraft-web_bg.wasm (tamaño o huella SHA-256). Vuelve a generarlo con compilar.sh antes de subir.');
  }

  console.log(`[r2:motor] Configurando reglas CORS en bucket "${bucket}"…`);
  try {
    await r2ConfigurarCors(xmlCors());
    console.log('[r2:motor] CORS configurado correctamente.');
  } catch (errCors) {
    if (errCors?.estado === 403) {
      console.warn('[r2:motor] Aviso: este token solo lee y escribe objetos y no puede cambiar el CORS del bucket; se conservan las reglas que tenga y continúa la subida. Para ponerlas a mano: node src/servidor/configurar-cors.mjs');
    } else {
      throw errCors;
    }
  }

  const archivos = await listarArchivosRecursivo(ORIGEN_MOTOR);
  console.log(`[r2:motor] Subiendo ${archivos.length} archivos a r2://${bucket}/${prefijoDestino}/…`);

  // El binario se sube comprimido (Brotli): baja unos 25 MB en vez de 95 y el navegador lo descomprime
  // solo, por la cabecera Content-Encoding. La huella se comprueba sobre el binario ya descomprimido.
  console.log('[r2:motor] Comprimiendo el binario (tarda alrededor de un minuto)…');
  const wasmComprimido = await promisify(brotliCompress)(wasmLocal, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: wasmLocal.byteLength }
  });

  for (const rutaCompleta of archivos) {
    const rel = relative(ORIGEN_MOTOR, rutaCompleta).split(sep).join(posix.sep);
    const clave = `${prefijoDestino}/${rel}`;
    const tipo = tipoMime(rel);
    const esMotor = rel === 'designcraft-web_bg.wasm';
    const bytes = esMotor ? wasmComprimido : await readFile(rutaCompleta);
    const inicio = Date.now();
    // El binario y su código no cambian dentro de una revisión; la página y motor.json sí pueden
    const fijo = !/\.(html|json)$/.test(rel);
    await r2Guardar(clave, bytes, tipo, {
      'cache-control': fijo ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(esMotor ? { 'content-encoding': 'br' } : {})
    });
    const segs = ((Date.now() - inicio) / 1000).toFixed(1);
    console.log(`  ✓ ${clave} (${formatoPeso(bytes.byteLength)}, ${tipo}) en ${segs} s`);
  }

  const claveWasm = `${prefijoDestino}/designcraft-web_bg.wasm`;
  const cabeza = await r2Cabeza(claveWasm);
  if (!cabeza || cabeza.bytes <= 0) {
    throw new Error(`La verificación HEAD falló para ${claveWasm}.`);
  }
  if (cabeza.bytes !== wasmComprimido.byteLength || cabeza.etag !== createHash('md5').update(wasmComprimido).digest('hex')) {
    throw new Error(`El binario que quedó en ${claveWasm} no es el que se subió.`);
  }
  console.log(`[r2:motor] Verificación HEAD completada: ${claveWasm} -> ${cabeza.bytes} bytes (${formatoPeso(cabeza.bytes)}), tipo=${cabeza.tipo}, SHA-256 ${huellaLocal}`);
}

principal().catch((err) => {
  console.error('[r2:motor] Error:', err.message || String(err));
  process.exitCode = 1;
});
