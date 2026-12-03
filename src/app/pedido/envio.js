// Envío de los archivos de un pedido, con avance y reintentos.
//
// El diseño (diseno.json) va siempre al servidor, que lo sanea, y va el primero: de él sale qué
// archivos admite el pedido. Los demás (imágenes a 300 ppp, portada, artes del modo avanzado)
// suben directamente al almacén cuando está en R2: el servidor firma una URL para cada archivo,
// que solo sirve para ese contenido (tipo, tamaño y huella SHA-256) y caduca enseguida, así que
// se pide justo antes de usarla y otra vez en cada reintento. Con el almacén en disco, esos
// archivos también pasan por el servidor.

const INTENTOS = 4;
const A_LA_VEZ = 2;
// Una subida que lleva este tiempo sin avanzar ni responder se da por cortada y se reintenta
const ESPERA_SIN_AVANCE = 45000;

// `causa`: 'almacen' (el almacén no acepta subidas desde esta página), 'red' (sin conexión),
// 'servidor' (el servidor rechazó el archivo: no sirve reintentar) u 'otro'.
export class FalloEnvio extends Error {
  constructor(mensaje, { causa = 'otro', nombre = '' } = {}) {
    super(mensaje);
    this.name = 'FalloEnvio';
    this.causa = causa;
    this.nombre = nombre;
  }
}

export const MENSAJES = {
  almacen: 'El almacén de archivos todavía no acepta envíos desde esta página. No es un problema de tu conexión ni de tu diseño, que sigue guardado en este navegador. Inténtalo más tarde.',
  red: 'Se cortó la conexión mientras se enviaba tu diseño. Comprueba tu internet y vuelve a intentarlo.',
  otro: 'No se pudieron enviar todos los archivos de tu diseño. Vuelve a intentarlo.'
};

// Para quien administra el sitio (va a la consola, no al cliente): por qué el almacén no acepta
// subidas desde esta página, según lo que dice /api/tienda
export function avisoDeAlmacen(tienda) {
  const origen = typeof location !== 'undefined' ? location.origin : 'este origen';
  return tienda && tienda.subidaMotivo === 'origen'
    ? `[pedido] ${origen} no está entre los orígenes del sitio (variable PACA_ORIGENES_SITIO), así que tampoco está en la regla de CORS del bucket de R2. Hay que ponerlo en la variable y en la regla: node src/servidor/configurar-cors.mjs`
    : `[pedido] El bucket de R2 no acepta subidas desde ${origen} (falta su regla de CORS). Para verla lista para pegar en Cloudflare: node src/servidor/configurar-cors.mjs`;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Huella SHA-256 en base64 ----------
// SHA-256 propio para cuando el navegador no ofrece crypto.subtle (página abierta por http
// desde otra máquina, al probar en un teléfono)
function sha256Propio(m) {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const largo = (((m.length + 9 + 63) >> 6) << 6);
  const relleno = new Uint8Array(largo - (m.length & ~63));
  relleno.set(m.subarray(m.length & ~63));
  relleno[m.length & 63] = 0x80;
  const vista = new DataView(relleno.buffer);
  vista.setUint32(relleno.length - 8, Math.floor((m.length * 8) / 0x100000000));
  vista.setUint32(relleno.length - 4, (m.length * 8) >>> 0);
  const bloque = (b, o) => {
    for (let i = 0; i < 16; i++) W[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15];
      const y = W[i - 2];
      W[i] = (W[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0;
    }
    let a = H[0] | 0, bb = H[1] | 0, c = H[2] | 0, d = H[3] | 0, e = H[4] | 0, f = H[5] | 0, g = H[6] | 0, h = H[7] | 0;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  };
  const enteros = m.length & ~63;
  for (let o = 0; o < enteros; o += 64) bloque(m, o);
  for (let o = 0; o < relleno.length; o += 64) bloque(relleno, o);
  const salida = new Uint8Array(32);
  const v = new DataView(salida.buffer);
  for (let i = 0; i < 8; i++) v.setUint32(i * 4, H[i]);
  return salida;
}

export async function sha256Base64(blob) {
  const datos = await blob.arrayBuffer();
  const resumen = globalThis.crypto && crypto.subtle && crypto.subtle.digest
    ? new Uint8Array(await crypto.subtle.digest('SHA-256', datos))
    : sha256Propio(new Uint8Array(datos));
  let binario = '';
  for (const b of resumen) binario += String.fromCharCode(b);
  return btoa(binario);
}

// ---------- Peticiones ----------
// PUT con avance. Nunca rechaza: devuelve { estado, datos }, con estado 0 si no hubo respuesta.
function poner(url, cabeceras, blob, alAvanzar) {
  return new Promise((resolver) => {
    const x = new XMLHttpRequest();
    // Si la conexión se cae sin avisar, el navegador puede tardar minutos en darse cuenta
    let ultimo = Date.now();
    const vigia = setInterval(() => { if (Date.now() - ultimo > ESPERA_SIN_AVANCE) x.abort(); }, 3000);
    const acabar = (resultado) => { clearInterval(vigia); resolver(resultado); };
    x.open('PUT', url);
    for (const [k, v] of Object.entries(cabeceras)) x.setRequestHeader(k, v);
    x.upload.onprogress = (ev) => { ultimo = Date.now(); alAvanzar(ev.loaded); };
    x.onload = () => {
      let datos = null;
      try { datos = JSON.parse(x.responseText); } catch {}
      acabar({ estado: x.status, datos });
    };
    x.onerror = x.onabort = x.ontimeout = () => acabar({ estado: 0, datos: null });
    x.send(blob);
  });
}

async function pedir(ruta, ficha, cuerpo) {
  try {
    const r = await fetch(ruta, {
      method: cuerpo ? 'POST' : 'GET',
      headers: cuerpo ? { 'x-ficha': ficha, 'Content-Type': 'application/json' } : { 'x-ficha': ficha },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(ESPERA_SIN_AVANCE)
    });
    return { estado: r.status, datos: await r.json().catch(() => ({})) };
  } catch {
    return { estado: 0, datos: {} };
  }
}

// ¿Por qué no llegó la subida directa? El servidor sabe si el almacén acepta este origen.
async function porQueNoLlega() {
  try {
    const r = await fetch('/api/tienda', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!r.ok) return 'otro';
    const tienda = await r.json();
    if (tienda.subidaDirecta && tienda.subidaLista === false) {
      console.error(avisoDeAlmacen(tienda));
      return 'almacen';
    }
    return 'otro';
  } catch {
    return 'red';
  }
}

// Un fallo que da el servidor con un 4xx no cambia por repetirlo (salvo los que se dicen abajo)
const rechazo = (r, nombre) => new FalloEnvio(r.datos && r.datos.mensaje ? r.datos.mensaje : MENSAJES.otro, { causa: 'servidor', nombre });

// ---------- Un archivo ----------
async function porServidor({ id, ficha }, archivo, alAvanzar) {
  let ultimo = null;
  for (let intento = 1; intento <= INTENTOS; intento++) {
    if (intento > 1) await esperar(700 * 2 ** (intento - 2));
    alAvanzar(0);
    const r = await poner(`/api/pedidos/${id}/archivos/${archivo.nombre}`, { 'x-ficha': ficha, 'Content-Type': 'application/octet-stream' }, archivo.blob, alAvanzar);
    if (r.estado >= 200 && r.estado < 300) return;
    ultimo = r;
    if (r.estado >= 400 && r.estado < 500) throw rechazo(r, archivo.nombre);
  }
  throw new FalloEnvio(ultimo && ultimo.estado === 0 && !navigator.onLine ? MENSAJES.red : MENSAJES.otro, { causa: ultimo && ultimo.estado === 0 ? 'red' : 'otro', nombre: archivo.nombre });
}

async function directo({ id, ficha }, archivo, alAvanzar) {
  const ruta = `/api/pedidos/${id}/subida`;
  const anuncio = { nombre: archivo.nombre, bytes: archivo.blob.size, sha256: archivo.sha256 };
  let causa = 'otro';
  for (let intento = 1; intento <= INTENTOS; intento++) {
    if (intento > 1) {
      await esperar(700 * 2 ** (intento - 2));
      // Puede que el intento anterior llegara entero y solo se perdiera la respuesta
      const ya = await pedir(ruta, ficha, { accion: 'confirmar', archivos: [anuncio] });
      if (ya.estado === 200) return;
      if (ya.estado === 422 || (ya.estado === 409 && ya.datos.error === 'pedido-cerrado')) throw rechazo(ya, archivo.nombre);
    }
    alAvanzar(0);
    const firma = await pedir(ruta, ficha, { archivos: [anuncio] });
    if (firma.estado === 0) { causa = 'red'; continue; }
    if (firma.estado >= 400 && firma.estado < 500) throw rechazo(firma, archivo.nombre);
    const destino = firma.estado === 200 && firma.datos.directa && firma.datos.urls ? firma.datos.urls[0] : null;
    if (!destino) continue;

    const r = await poner(destino.url, destino.cabeceras, archivo.blob, alAvanzar);
    if (r.estado === 0) {
      // Sin respuesta: o no hay conexión, o el almacén no deja subir desde esta página
      causa = await porQueNoLlega();
      if (causa === 'almacen') throw new FalloEnvio(MENSAJES.almacen, { causa, nombre: archivo.nombre });
      continue;
    }
    // 412: ya había algo subido con ese nombre. Lo decide la confirmación.
    if (r.estado !== 412 && (r.estado < 200 || r.estado >= 300)) { causa = 'otro'; continue; }

    const conf = await pedir(ruta, ficha, { accion: 'confirmar', archivos: [anuncio] });
    if (conf.estado === 200) return;
    if (conf.estado === 0) { causa = 'red'; continue; }
    // 404 (no llegó) y «distinto» (llegó otra cosa y el servidor la quitó) se arreglan subiendo otra vez
    if (conf.estado === 404 || conf.datos.error === 'distinto') { causa = 'otro'; continue; }
    if (conf.estado >= 400 && conf.estado < 500) throw rechazo(conf, archivo.nombre);
  }
  throw new FalloEnvio(MENSAJES[causa] || MENSAJES.otro, { causa, nombre: archivo.nombre });
}

// ---------- Todos ----------
// archivos: [{ nombre, blob }] con diseno.json el primero.
// alAvanzar({ enviados, total, hechos, cuantos }) se llama con cada avance, en bytes y en archivos.
export async function enviarArchivos({ id, ficha, archivos, directa, alAvanzar = () => {} }) {
  const pedido = { id, ficha };
  const total = archivos.reduce((n, a) => n + a.blob.size, 0);
  const llevado = new Map();
  let hechos = 0;
  const avisar = () => {
    let enviados = 0;
    for (const n of llevado.values()) enviados += n;
    alAvanzar({ enviados: Math.min(enviados, total), total, hechos, cuantos: archivos.length });
  };
  const avance = (archivo) => (bytes) => { llevado.set(archivo.nombre, Math.min(bytes, archivo.blob.size)); avisar(); };
  const terminado = (archivo) => { llevado.set(archivo.nombre, archivo.blob.size); hechos++; avisar(); };

  // Lo que el pedido ya tiene (de un intento anterior) no se vuelve a enviar
  const estado = await pedir(`/api/pedidos/${id}`, ficha);
  if (estado.estado === 0) throw new FalloEnvio(MENSAJES.red, { causa: 'red' });
  const yaEsta = new Map((estado.datos.archivos || []).map((a) => [a.nombre, a]));
  avisar();

  const [diseno, ...resto] = archivos;
  if (yaEsta.has(diseno.nombre)) terminado(diseno);
  else { await porServidor(pedido, diseno, avance(diseno)); terminado(diseno); }

  const cola = [...resto];
  let fallo = null;
  const trabajar = async () => {
    while (cola.length && !fallo) {
      const archivo = cola.shift();
      try {
        if (directa) {
          archivo.sha256 = archivo.sha256 || (await sha256Base64(archivo.blob));
          const previo = yaEsta.get(archivo.nombre);
          if (!previo || previo.bytes !== archivo.blob.size || previo.sha256 !== archivo.sha256) await directo(pedido, archivo, avance(archivo));
        } else if (!yaEsta.has(archivo.nombre) || yaEsta.get(archivo.nombre).bytes !== archivo.blob.size) {
          await porServidor(pedido, archivo, avance(archivo));
        }
        terminado(archivo);
      } catch (e) {
        fallo = fallo || e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, cola.length) }, trabajar));
  if (fallo) throw fallo instanceof FalloEnvio ? fallo : new FalloEnvio(MENSAJES.otro, { causa: 'otro' });
}
