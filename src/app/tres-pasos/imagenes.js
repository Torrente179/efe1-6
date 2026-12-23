// Tubería de imágenes de usuario a 300 ppp con IndexedDB dedicada ('paca-imagenes').
// Separa la copia maestra de imprenta (≤ 2560 px, sin metadatos EXIF/GPS) del proxy ligero
// para la Mesa de Trabajo (≤ 960 px WebP), liberando localStorage y diseno.json.

const BD_NOMBRE = 'paca-imagenes';
const BD_VERSION = 1;
const ALMACEN = 'imagenes';
const LADO_MAESTRO_MAX = 2560;
const LADO_PROXY_MAX = 960;
const PATRON_ASSET_ID = /^img_[a-f0-9]{16,40}$/;
const SUPERFICIES_MODELO = ['portada', 'contraportada', 'paginas', 'mes', 'dia', 'notas'];

const cacheProxyUrl = new Map();
const cacheMaestroUrl = new Map();
const memoriaRegistros = new Map();
const enCurso = new Map();

let promesaBd = null;

function tieneIndexedDB() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function abrirBd() {
  if (!tieneIndexedDB()) return Promise.resolve(null);
  if (promesaBd) return promesaBd;
  promesaBd = new Promise((resolver) => {
    let solicitud;
    try {
      solicitud = indexedDB.open(BD_NOMBRE, BD_VERSION);
    } catch {
      promesaBd = null;
      resolver(null);
      return;
    }
    solicitud.onupgradeneeded = () => {
      const bd = solicitud.result;
      if (!bd.objectStoreNames.contains(ALMACEN)) {
        bd.createObjectStore(ALMACEN, { keyPath: 'assetId' });
      }
    };
    solicitud.onsuccess = () => {
      const bd = solicitud.result;
      bd.onversionchange = () => {
        bd.close();
        promesaBd = null;
      };
      resolver(bd);
    };
    solicitud.onerror = () => {
      promesaBd = null;
      resolver(null);
    };
    solicitud.onblocked = () => {
      promesaBd = null;
      resolver(null);
    };
  });
  return promesaBd;
}

async function guardarRegistroBd(registro) {
  memoriaRegistros.set(registro.assetId, registro);
  const bd = await abrirBd();
  if (!bd) return;
  await new Promise((resolver) => {
    try {
      const tx = bd.transaction(ALMACEN, 'readwrite');
      tx.objectStore(ALMACEN).put(registro);
      tx.oncomplete = () => resolver();
      tx.onerror = tx.onabort = () => resolver();
    } catch {
      resolver();
    }
  });
}

async function leerRegistroBd(assetId) {
  if (!esAssetIdValido(assetId)) return null;
  if (memoriaRegistros.has(assetId)) return memoriaRegistros.get(assetId);
  const bd = await abrirBd();
  if (!bd) return null;
  const reg = await new Promise((resolver) => {
    try {
      const req = bd.transaction(ALMACEN, 'readonly').objectStore(ALMACEN).get(assetId);
      req.onsuccess = () => resolver(req.result || null);
      req.onerror = () => resolver(null);
    } catch {
      resolver(null);
    }
  });
  if (reg) memoriaRegistros.set(assetId, reg);
  return reg;
}

function esAssetIdValido(id) {
  return typeof id === 'string' && PATRON_ASSET_ID.test(id);
}

function extDeTipo(tipo) {
  if (tipo === 'image/png') return 'png';
  if (tipo === 'image/webp') return 'webp';
  return 'jpg';
}

function aHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

// Respaldo SHA-256 compacto por si el navegador ejecuta en contexto sin crypto.subtle
function sha256Respaldo(bytes) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const l = bytes.length;
  const bitHi = Math.floor((l * 8) / 0x100000000);
  const bitLo = (l * 8) >>> 0;
  const total = (((l + 9 + 63) >> 6) << 6);
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[l] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, bitHi, false);
  dv.setUint32(total - 4, bitLo, false);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

async function sha256Hex(buffer) {
  if (globalThis.crypto?.subtle?.digest) {
    const dig = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    return aHex(new Uint8Array(dig));
  }
  return sha256Respaldo(new Uint8Array(buffer));
}

function canvasABlob(canvas, tipo, calidad) {
  return new Promise((resolver, rechazar) => {
    canvas.toBlob((blob) => {
      if (blob) resolver(blob);
      else rechazar(new Error('No se pudo codificar la imagen'));
    }, tipo, calidad);
  });
}

async function decodificarImagen(archivo) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
      return {
        fuente: bmp,
        ancho: bmp.width,
        alto: bmp.height,
        cerrar: () => { try { bmp.close(); } catch { /* ignorar */ } }
      };
    } catch {
      try {
        const bmp = await createImageBitmap(archivo);
        return {
          fuente: bmp,
          ancho: bmp.width,
          alto: bmp.height,
          cerrar: () => { try { bmp.close(); } catch { /* ignorar */ } }
        };
      } catch { /* cae a Image */ }
    }
  }
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return {
      fuente: img,
      ancho: img.naturalWidth || img.width,
      alto: img.naturalHeight || img.height,
      cerrar: () => URL.revokeObjectURL(url)
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function detectarTransparencia(fuente, tipoArchivo) {
  if (tipoArchivo && !/png|webp|gif|svg|avif/i.test(tipoArchivo)) return false;
  const muestra = document.createElement('canvas');
  muestra.width = 48;
  muestra.height = 48;
  const gm = muestra.getContext('2d', { willReadFrequently: true });
  if (!gm) return false;
  gm.clearRect(0, 0, 48, 48);
  gm.drawImage(fuente, 0, 0, 48, 48);
  const datos = gm.getImageData(0, 0, 48, 48).data;
  for (let i = 3; i < datos.length; i += 4) {
    if (datos[i] < 250) return true;
  }
  return false;
}

function dibujarEscalado(fuente, ancho, alto, fondoOpaco = false) {
  const c = document.createElement('canvas');
  c.width = ancho;
  c.height = alto;
  const g = c.getContext('2d');
  if (!g) throw new Error('Sin contexto 2D disponible');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  if (fondoOpaco) {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, ancho, alto);
  }
  g.drawImage(fuente, 0, 0, ancho, alto);
  return c;
}

/**
 * Procesa un File/Blob de imagen del usuario:
 * - Genera maestro a 300 ppp (lado <= 2560 px, sin EXIF/GPS) y proxy ligero (lado <= 960 px WebP).
 * - Calcula assetId determinista SHA-256 ('img_' + 20 hex) y persiste ambos blobs en IndexedDB.
 */
export async function procesarImagenUsuario(archivo) {
  if (!archivo || typeof document === 'undefined') {
    throw new Error('Procesamiento de imagen disponible solo en el navegador');
  }
  const dec = await decodificarImagen(archivo);
  try {
    const anchoOrig = Math.max(1, dec.ancho || 1);
    const altoOrig = Math.max(1, dec.alto || 1);
    const ar = +(anchoOrig / altoOrig).toFixed(6);

    const kMaestro = Math.min(1, LADO_MAESTRO_MAX / Math.max(anchoOrig, altoOrig));
    const anchoPx = Math.max(1, Math.round(anchoOrig * kMaestro));
    const altoPx = Math.max(1, Math.round(altoOrig * kMaestro));

    const tieneAlfa = detectarTransparencia(dec.fuente, archivo.type || '');
    const canvasMaestro = dibujarEscalado(dec.fuente, anchoPx, altoPx, !tieneAlfa);

    let blobMaestro;
    if (tieneAlfa) {
      blobMaestro = await canvasABlob(canvasMaestro, 'image/webp', 0.92).catch(() => null);
      if (!blobMaestro || blobMaestro.type !== 'image/webp') {
        blobMaestro = await canvasABlob(canvasMaestro, 'image/png');
      }
    } else {
      blobMaestro = await canvasABlob(canvasMaestro, 'image/jpeg', 0.92);
    }

    const tipo = blobMaestro.type === 'image/png'
      ? 'image/png'
      : blobMaestro.type === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';
    const ext = extDeTipo(tipo);

    const kProxy = Math.min(1, LADO_PROXY_MAX / Math.max(anchoPx, altoPx));
    const anchoProxy = Math.max(1, Math.round(anchoPx * kProxy));
    const altoProxy = Math.max(1, Math.round(altoPx * kProxy));
    const canvasProxy = dibujarEscalado(canvasMaestro, anchoProxy, altoProxy, !tieneAlfa);

    let blobProxy = await canvasABlob(canvasProxy, 'image/webp', 0.82).catch(() => null);
    if (!blobProxy || !blobProxy.size) {
      blobProxy = await canvasABlob(canvasProxy, tipo, 0.82);
    }

    const bytesMaestro = await blobMaestro.arrayBuffer();
    const hashHex = await sha256Hex(bytesMaestro);
    const assetId = `img_${hashHex.slice(0, 20)}`;

    const registro = {
      assetId,
      maestro: blobMaestro,
      proxy: blobProxy,
      tipo,
      ext,
      anchoPx,
      altoPx,
      ar,
      fecha: Date.now()
    };

    await guardarRegistroBd(registro);

    let proxyUrl = cacheProxyUrl.get(assetId);
    if (!proxyUrl && typeof URL !== 'undefined' && URL.createObjectURL) {
      proxyUrl = URL.createObjectURL(blobProxy);
      cacheProxyUrl.set(assetId, proxyUrl);
    }

    return { assetId, proxyUrl: proxyUrl || '', ar, anchoPx, altoPx, tipo, ext };
  } finally {
    dec.cerrar();
  }
}

/**
 * Devuelve síncronamente la URL blob: del proxy en caché si ya está cargada, o ''.
 */
export function obtenerUrlProxy(assetId) {
  if (!esAssetIdValido(assetId)) return '';
  return cacheProxyUrl.get(assetId) || '';
}

async function resolverUrlActivo(assetId, modo) {
  const esMaestro = modo === 'maestro';
  const cache = esMaestro ? cacheMaestroUrl : cacheProxyUrl;
  if (cache.has(assetId)) return cache.get(assetId);

  const claveCurso = `${modo}:${assetId}`;
  if (enCurso.has(claveCurso)) return enCurso.get(claveCurso);

  const tarea = (async () => {
    const reg = await leerRegistroBd(assetId);
    if (!reg) return '';
    const blob = esMaestro ? (reg.maestro || reg.proxy) : (reg.proxy || reg.maestro);
    if (!blob || typeof URL === 'undefined' || !URL.createObjectURL) return '';
    const url = URL.createObjectURL(blob);
    cache.set(assetId, url);
    return url;
  })();

  enCurso.set(claveCurso, tarea);
  try {
    return await tarea;
  } finally {
    enCurso.delete(claveCurso);
  }
}

/**
 * Carga en lote un mapa { [assetId]: blobUrl } del proxy (editor/vistas 3D) o del maestro (pedido/imprenta).
 */
export async function cargarMapaActivos(assetIds, { modo = 'proxy' } = {}) {
  const mapa = {};
  if (!assetIds || typeof URL === 'undefined' || !URL.createObjectURL) return mapa;
  const unicos = [...new Set([...assetIds].filter(esAssetIdValido))];
  if (!unicos.length) return mapa;
  const modoReal = modo === 'maestro' ? 'maestro' : 'proxy';
  await Promise.all(unicos.map(async (id) => {
    const url = await resolverUrlActivo(id, modoReal);
    if (url) mapa[id] = url;
  }));
  return mapa;
}

/**
 * Recupera el Blob maestro a resolución de imprenta (300 ppp) listo para subir a R2 / servidor.
 */
export async function leerBlobMaestro(assetId) {
  if (!esAssetIdValido(assetId)) return null;
  const reg = await leerRegistroBd(assetId);
  const blob = reg && (reg.maestro || reg.proxy);
  if (!blob) return null;
  const tipo = reg.tipo === 'image/png' || blob.type === 'image/png'
    ? 'image/png'
    : reg.tipo === 'image/webp' || blob.type === 'image/webp'
      ? 'image/webp'
      : 'image/jpeg';
  const ext = reg.ext === 'png' || reg.ext === 'webp' || reg.ext === 'jpg'
    ? reg.ext
    : extDeTipo(tipo);
  return {
    assetId,
    blob,
    tipo,
    ext,
    nombreArchivo: `activo-${assetId}.${ext}`,
    anchoPx: Number(reg.anchoPx) || 0,
    altoPx: Number(reg.altoPx) || 0
  };
}

/**
 * Recorre diseno?.modelo (portada, contraportada, paginas, mes, dia, notas y todas las claves de retoques)
 * y devuelve la lista sin duplicados de todos los el.assetId válidos.
 */
export function recolectarActivosDiseno(diseno) {
  if (!diseno || typeof diseno !== 'object') return [];
  const modelo = diseno.modelo && typeof diseno.modelo === 'object' ? diseno.modelo : diseno;
  const ids = new Set();
  const revisarLista = (lista) => {
    if (!Array.isArray(lista)) return;
    for (const el of lista) {
      if (el && esAssetIdValido(el.assetId)) ids.add(el.assetId);
    }
  };
  for (const sup of SUPERFICIES_MODELO) revisarLista(modelo[sup]);
  if (modelo.retoques && typeof modelo.retoques === 'object' && !Array.isArray(modelo.retoques)) {
    for (const lista of Object.values(modelo.retoques)) revisarLista(lista);
  }
  return [...ids];
}
