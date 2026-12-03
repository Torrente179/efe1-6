// Almacén dual transparente de pedidos y archivos:
// - Si Cloudflare R2 está configurado (r2Activo() y PACA_ALMACEN !== 'disco'), persiste en:
//     r2://<bucket>/<prefijo>/pedidos/<id>/pedido.json
//     r2://<bucket>/<prefijo>/pedidos/<id>/archivos/<versión>/<nombre>   archivos firmes: solo escribe el servidor
//     r2://<bucket>/<prefijo>/entrada/<id>/<nombre>            adonde sube el navegador (URL prefirmada)
//     r2://<bucket>/<prefijo>/correos/<fecha>-<n>.txt
//     r2://<bucket>/<prefijo>/datos/<nombre>
// - En caso contrario, cae limpiamente a la carpeta local .datos/ en disco.
//
// Un archivo que sube el navegador nunca se lee desde `entrada/`: al confirmarlo se comprueba y
// se copia a `archivos/`, y en el pedido quedan su versión, su tamaño y sus huellas.
//
// Un archivo firme no se vuelve a escribir nunca: cada vez que llega uno (aunque sea con un
// nombre que ya existe) se guarda en una versión nueva, y lo único que decide cuál vale es la
// ficha del pedido (`pedido.json`), que se escribe de forma condicionada. Así un envío que
// termina tarde, con el pedido ya cerrado o pagado, no puede cambiar lo que el pedido tiene
// apuntado: como mucho deja una versión suelta, que se borra.
// Lo que se queda en `entrada/` es de subidas que nadie confirmó (pedidos abandonados a medias):
// va todo bajo un mismo prefijo para poder caducarlo con una sola regla de ciclo de vida del bucket.

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { almacenForzadoDisco, carpetaDatos, configR2 } from './entorno.js';
import {
  r2Activo,
  r2AceptaOrigen,
  firmarUrlR2,
  r2Guardar,
  r2Flujo,
  r2LeerBytes,
  r2LeerTexto,
  r2Cabeza,
  r2Copiar,
  r2Borrar,
  r2ListarClaves,
  r2ListarObjetos,
  etagLimpio
} from './r2.js';
import { CABECERAS_SUBIDA, origenesCors } from './cors-r2.js';

// Vida de una URL prefirmada. La de subida solo tiene que servir para EMPEZAR el envío: el
// navegador la pide justo antes de usarla. La de descarga la abre el panel al momento.
export const CADUCIDAD_SUBIDA = 120;
export const CADUCIDAD_DESCARGA = 60;

const ID = /^PA-[A-Z0-9]{8}$/;
const NOMBRE_ARCHIVO_SEGURO = /^[A-Za-z0-9._-]{1,120}$/;
const VERSION = /^[a-f0-9]{16}$/;

const usarR2 = () => r2Activo() && !almacenForzadoDisco();
const raiz = () => resolve(process.cwd(), carpetaDatos());

export const idValido = (id) => typeof id === 'string' && ID.test(id);

function exigirId(id) {
  if (!idValido(id)) throw new Error('Identificador de pedido no válido');
  return id;
}

function exigirNombre(nombre) {
  const texto = String(nombre ?? '');
  if (!NOMBRE_ARCHIVO_SEGURO.test(texto) || texto.includes('..')) {
    throw new Error('Nombre de archivo no válido');
  }
  return texto;
}

const carpetaPedido = (id) => join(raiz(), 'pedidos', exigirId(id));

function prefijoR2() {
  return configR2().prefijo || 'paca';
}

const clavePedidoR2 = (id) => `${prefijoR2()}/pedidos/${exigirId(id)}/pedido.json`;
// Dónde está un archivo firme. `version` es la que quedó apuntada en el pedido; los pedidos
// anteriores a las versiones tienen sus archivos directamente en `archivos/`.
const versionDe = (fijado) => (fijado && typeof fijado.version === 'string' && VERSION.test(fijado.version) ? fijado.version : '');
const nuevaVersion = () => randomBytes(8).toString('hex');
const claveArchivoR2 = (id, nombre, version = '') =>
  `${prefijoR2()}/pedidos/${exigirId(id)}/archivos/${version ? `${version}/` : ''}${exigirNombre(nombre)}`;
const rutaArchivoDisco = (id, nombre, version = '') =>
  version ? join(carpetaPedido(id), 'archivos', version, exigirNombre(nombre)) : join(carpetaPedido(id), 'archivos', exigirNombre(nombre));
const claveEntradaR2 = (id, nombre) => `${prefijoR2()}/entrada/${exigirId(id)}/${exigirNombre(nombre)}`;
const claveDatoR2 = (nombre) => `${prefijoR2()}/datos/${exigirNombre(nombre)}`;
const claveCorreoR2 = (nombre) => `${prefijoR2()}/correos/${exigirNombre(nombre)}`;

const sha256Base64 = (bytes) => createHash('sha256').update(bytes).digest('base64');
const adjunto = (id, nombre) => `attachment; filename="${id}-${nombre}"`;

// Escribe en un archivo temporal y lo renombra en disco para evitar escrituras truncadas
async function escribirDisco(ruta, contenido) {
  const temporal = `${ruta}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  await writeFile(temporal, contenido);
  await rename(temporal, ruta);
}

// Cola por pedido para serializar lecturas-modificaciones-escrituras concurrentes en el mismo proceso
const colasPedido = new Map();
function encolarPedido(id, tarea) {
  const previa = colasPedido.get(id) || Promise.resolve();
  const actual = previa.catch(() => {}).then(tarea);
  colasPedido.set(id, actual);
  actual.finally(() => {
    if (colasPedido.get(id) === actual) colasPedido.delete(id);
  });
  return actual;
}

// Crea el pedido solo si su número está libre. Devuelve null si ya existía.
export async function crearPedido(pedido) {
  exigirId(pedido.id);
  const texto = JSON.stringify(pedido, null, 2);
  if (usarR2()) {
    try {
      await r2Guardar(clavePedidoR2(pedido.id), texto, 'application/json; charset=utf-8', { 'if-none-match': '*' });
    } catch (e) {
      if (e.estado === 412) return null;
      throw e;
    }
    return pedido;
  }
  const carpeta = carpetaPedido(pedido.id);
  await mkdir(join(carpeta, 'archivos'), { recursive: true });
  try {
    await writeFile(join(carpeta, 'pedido.json'), texto, { flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') return null;
    throw e;
  }
  return pedido;
}

export async function leerPedido(id) {
  if (!idValido(id)) return null;
  if (usarR2()) {
    try {
      const texto = await r2LeerTexto(clavePedidoR2(id));
      return texto ? JSON.parse(texto) : null;
    } catch {
      return null;
    }
  }
  try {
    return JSON.parse(await readFile(join(carpetaPedido(id), 'pedido.json'), 'utf8'));
  } catch {
    return null;
  }
}

// En R2 cada escritura va condicionada a la versión que se leyó: si otra función del servidor
// cambió el pedido entre medias, se vuelve a leer y se repite el cambio en vez de pisarlo.
async function actualizarEnR2(id, cambiar) {
  const clave = clavePedidoR2(id);
  for (let intento = 0; intento < 6; intento++) {
    const res = await r2Flujo(clave);
    if (!res) return null;
    const etag = etagLimpio(res.headers.get('etag'));
    const pedido = JSON.parse(await res.text());
    const nuevo = cambiar(pedido) || pedido;
    try {
      await r2Guardar(clave, JSON.stringify(nuevo, null, 2), 'application/json; charset=utf-8', { 'if-match': `"${etag}"` });
      return nuevo;
    } catch (e) {
      if (e.estado !== 412) throw e;
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * (intento + 1)));
    }
  }
  throw new Error('No se pudo actualizar el pedido: demasiados cambios a la vez.');
}

// `cambiar` puede ejecutarse más de una vez (ver actualizarEnR2): solo debe tocar el pedido que recibe
export function actualizarPedido(id, cambiar) {
  if (!idValido(id)) return Promise.resolve(null);
  return encolarPedido(id, async () => {
    if (usarR2()) return actualizarEnR2(id, cambiar);
    const pedido = await leerPedido(id);
    if (!pedido) return null;
    const nuevo = cambiar(pedido) || pedido;
    await escribirDisco(join(carpetaPedido(id), 'pedido.json'), JSON.stringify(nuevo, null, 2));
    return nuevo;
  });
}

export async function listarPedidos() {
  if (usarR2()) {
    const base = `${prefijoR2()}/pedidos/`;
    let claves = [];
    try {
      claves = await r2ListarClaves(base);
    } catch {
      return [];
    }
    const ids = new Set();
    for (const clave of claves) {
      if (!clave.startsWith(base) || !clave.endsWith('/pedido.json')) continue;
      const resto = clave.slice(base.length);
      const id = resto.split('/')[0];
      if (idValido(id)) ids.add(id);
    }
    const pedidos = (await Promise.all([...ids].map(leerPedido))).filter(Boolean);
    return pedidos.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
  }

  let ids = [];
  try {
    ids = await readdir(join(raiz(), 'pedidos'));
  } catch {
    return [];
  }
  const pedidos = (await Promise.all(ids.filter(idValido).map(leerPedido))).filter(Boolean);
  return pedidos.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
}

// ---------- Archivos firmes de un pedido ----------
// Lo que queda apuntado de cada archivo en el pedido (`fijado`): { version, bytes, etag, sha256 }.
// `version` dice dónde está guardado; `etag` es la huella que da R2 al objeto y `sha256` (base64)
// la del contenido.

// `nombre` ya viene comprobado contra las reglas de archivos admitidos (pedidos.js).
// Guarda el archivo en una versión nueva y devuelve lo que hay que apuntar en el pedido. Hasta
// que se apunta, el archivo no cuenta para nadie.
export async function guardarArchivo(id, nombre, bytes, tipo = 'application/octet-stream') {
  const sha256 = sha256Base64(bytes);
  const version = nuevaVersion();
  if (usarR2()) {
    const r = await r2Guardar(claveArchivoR2(id, nombre, version), bytes, tipo, { 'content-disposition': adjunto(id, nombre) });
    return { version, bytes: bytes.byteLength, etag: r.etag, sha256 };
  }
  const ruta = rutaArchivoDisco(id, nombre, version);
  await mkdir(join(ruta, '..'), { recursive: true });
  await escribirDisco(ruta, bytes);
  return { version, bytes: bytes.byteLength, etag: '', sha256 };
}

// Quita una versión que ya no vale: la que se sustituyó o la que no llegó a apuntarse
export async function borrarArchivoFirme(id, nombre, fijado) {
  const version = versionDe(fijado);
  if (!idValido(id) || !version) return;
  try {
    if (usarR2()) await r2Borrar(claveArchivoR2(id, nombre, version));
    else await rm(join(carpetaPedido(id), 'archivos', version), { recursive: true, force: true });
  } catch {}
}

const coincide = (bytes, fijado) =>
  !fijado ||
  ((fijado.bytes == null || bytes.byteLength === fijado.bytes) && (!fijado.sha256 || sha256Base64(bytes) === fijado.sha256));

// Lee entero un archivo firme. Con `fijado` (lo apuntado en el pedido) devuelve null si lo que
// hay en el almacén no es aquello: se compara el tamaño y se vuelve a calcular su SHA-256.
export async function leerArchivo(id, nombre, fijado = null) {
  if (!idValido(id)) return null;
  let limpio;
  try {
    limpio = exigirNombre(nombre);
  } catch {
    return null;
  }
  let bytes = null;
  if (usarR2()) {
    try {
      bytes = await r2LeerBytes(claveArchivoR2(id, limpio, versionDe(fijado)), fijado?.etag ? { siEtag: fijado.etag } : {});
    } catch {
      return null;
    }
  } else {
    try {
      bytes = await readFile(rutaArchivoDisco(id, limpio, versionDe(fijado)));
    } catch {
      return null;
    }
  }
  return bytes && coincide(bytes, fijado) ? bytes : null;
}

// Lo mismo, pero sin cargar el archivo en memoria cuando viene de R2: devuelve el cuerpo para
// pasárselo tal cual a quien descarga. Aquí no se recalcula el SHA-256: R2 solo entrega el
// objeto si su ETag sigue siendo el apuntado, y se compara el tamaño.
export async function abrirArchivo(id, nombre, fijado = null) {
  if (!usarR2()) {
    const bytes = await leerArchivo(id, nombre, fijado);
    return bytes ? { cuerpo: bytes, bytes: bytes.byteLength } : null;
  }
  if (!idValido(id)) return null;
  let res = null;
  try {
    res = await r2Flujo(claveArchivoR2(id, nombre, versionDe(fijado)), fijado?.etag ? { siEtag: fijado.etag } : {});
  } catch {
    return null;
  }
  if (!res) return null;
  // Si aun así llega comprimido, el tamaño anunciado no es el del archivo y no sirve para comparar
  const comprimido = !!res.headers.get('content-encoding');
  const anunciado = Number(res.headers.get('content-length') || 0);
  if (fijado && fijado.bytes != null && !comprimido && anunciado !== fijado.bytes) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  return { cuerpo: res.body, bytes: comprimido ? (fijado?.bytes ?? null) : anunciado };
}

// ¿Sigue el archivo firme en el almacén tal como se apuntó? 'ok' | 'falta' | 'alterado'
// En R2 se miran el tamaño y el ETag (sin traer el archivo); en disco, el tamaño y el SHA-256.
export async function estadoArchivo(id, nombre, fijado = null) {
  if (!idValido(id)) return 'falta';
  try {
    if (usarR2()) {
      const info = await r2Cabeza(claveArchivoR2(id, nombre, versionDe(fijado)));
      if (!info) return 'falta';
      if (fijado && ((fijado.bytes != null && info.bytes !== fijado.bytes) || (fijado.etag && info.etag !== fijado.etag))) return 'alterado';
      return 'ok';
    }
    const bytes = await readFile(rutaArchivoDisco(id, nombre, versionDe(fijado)));
    return coincide(bytes, fijado) ? 'ok' : 'alterado';
  } catch {
    return 'falta';
  }
}

// Todo lo que hay guardado de un pedido, esté apuntado o no: los archivos firmes, cada uno con
// su versión ('' en los pedidos anteriores a las versiones), y lo que se quedó en la entrada.
export async function archivosEnAlmacen(id) {
  const vacio = { firmes: [], entrada: [] };
  if (!idValido(id)) return vacio;
  const partir = (resto) => {
    const trozos = resto.split('/');
    if (trozos.length === 1) return { version: '', nombre: trozos[0] };
    if (trozos.length === 2 && VERSION.test(trozos[0])) return { version: trozos[0], nombre: trozos[1] };
    return null;
  };
  if (usarR2()) {
    const baseFirmes = `${prefijoR2()}/pedidos/${id}/archivos/`;
    const baseEntrada = `${prefijoR2()}/entrada/${id}/`;
    const [guardados, sueltos] = await Promise.all([r2ListarObjetos(baseFirmes), r2ListarObjetos(baseEntrada)]);
    const firmes = [];
    for (const o of guardados) {
      const sitio = partir(o.clave.slice(baseFirmes.length));
      if (sitio && NOMBRE_ARCHIVO_SEGURO.test(sitio.nombre)) firmes.push({ ...sitio, bytes: o.bytes, etag: o.etag });
    }
    const entrada = sueltos
      .map((o) => ({ nombre: o.clave.slice(baseEntrada.length), bytes: o.bytes, etag: o.etag }))
      .filter((o) => NOMBRE_ARCHIVO_SEGURO.test(o.nombre));
    return { firmes, entrada };
  }
  const carpeta = join(carpetaPedido(id), 'archivos');
  const firmes = [];
  const mirar = async (dentro, version) => {
    for (const nombre of await readdir(dentro).catch(() => [])) {
      const info = await stat(join(dentro, nombre)).catch(() => null);
      if (!info) continue;
      if (info.isDirectory()) { if (!version && VERSION.test(nombre)) await mirar(join(dentro, nombre), nombre); continue; }
      if (info.isFile() && NOMBRE_ARCHIVO_SEGURO.test(nombre) && !nombre.endsWith('.tmp')) firmes.push({ version, nombre, bytes: info.size, etag: '' });
    }
  };
  await mirar(carpeta, '');
  return { firmes, entrada: [] };
}

// Borra las versiones que el pedido no tiene apuntadas (sustituidas o que no llegaron a
// apuntarse). Se llama con el pedido ya cerrado, cuando ya no puede apuntarse ninguna más.
export async function limpiarVersionesSueltas(id, apuntados = []) {
  let quitadas = 0;
  try {
    const { firmes } = await archivosEnAlmacen(id);
    for (const f of firmes) {
      if (!f.version || apuntados.some((a) => a.nombre === f.nombre && versionDe(a) === f.version)) continue;
      await borrarArchivoFirme(id, f.nombre, f);
      quitadas++;
    }
  } catch {}
  return quitadas;
}

// ---------- Subida directa pre-firmada a Cloudflare R2 ----------
export function subidaDirectaDisponible() {
  return usarR2();
}

// ¿Está este origen entre los propios del sitio (los de desarrollo y los de PACA_ORIGENES_SITIO)?
// La regla de CORS del bucket sale de esa misma lista: un origen que no está aquí tampoco está allí.
export const origenConfigurado = (origen) => typeof origen === 'string' && origenesCors().includes(origen);

// ¿Acepta el bucket subidas del navegador desde este origen? Lo decide el CORS del bucket
// (cors-r2.js). true | false, o null solo si no se pudo preguntar. La respuesta se recuerda un rato.
// El origen sale de la cabecera Host, que escribe quien llama: al bucket solo se le pregunta por
// los orígenes propios, y uno que no lo es cuenta como «no listo» sin preguntar. La memoria tiene tope.
const corsVisto = new Map();
export async function subidaDirectaLista(origen) {
  if (!usarR2()) return null;
  if (!origenConfigurado(origen)) return false;
  if (corsVisto.size > 32) corsVisto.clear();
  const visto = corsVisto.get(origen);
  if (visto && Date.now() - visto.cuando < (visto.valor ? 600000 : 30000)) return visto.valor;
  let valor = null;
  try {
    valor = await r2AceptaOrigen(origen, { cabeceras: CABECERAS_SUBIDA.map((c) => c.toLowerCase()) });
  } catch {
    return null;
  }
  corsVisto.set(origen, { valor, cuando: Date.now() });
  return valor;
}

// URL para que el navegador suba UN archivo a la entrada del pedido. La firma ata el tipo, el
// tamaño exacto y la huella SHA-256 del contenido, y `if-none-match: *` hace que solo sirva
// mientras no haya nada subido con ese nombre: con ella no se puede subir otra cosa ni cambiar
// lo ya subido. El navegador tiene que enviar las cabeceras de `cabeceras` tal cual.
export function urlSubidaDirecta(id, nombre, { tipo = 'application/octet-stream', bytes, sha256 } = {}) {
  if (!usarR2()) return null;
  const url = firmarUrlR2({
    metodo: 'PUT',
    clave: claveEntradaR2(id, nombre),
    expiraSegundos: CADUCIDAD_SUBIDA,
    contentType: tipo,
    cabeceras: {
      'content-length': String(bytes),
      'x-amz-checksum-sha256': sha256,
      'if-none-match': '*'
    }
  });
  return {
    url,
    cabeceras: { 'Content-Type': tipo, 'x-amz-checksum-sha256': sha256, 'If-None-Match': '*' },
    caducaEn: CADUCIDAD_SUBIDA
  };
}

// Lo que hay en la entrada con ese nombre: tamaño, huellas y los primeros bytes (para comprobar
// el formato sin traer el archivo entero). null si no hay nada.
export async function comprobarArchivoDirecto(id, nombre) {
  if (!usarR2() || !idValido(id)) return null;
  let clave;
  try {
    clave = claveEntradaR2(id, nombre);
  } catch {
    return null;
  }
  const info = await r2Cabeza(clave);
  if (!info || info.bytes <= 0) return null;
  const tope = Math.min(31, info.bytes - 1);
  // La lectura va condicionada a la huella recién vista: son los bytes de ese mismo objeto
  const cabecera = await r2LeerBytes(clave, { rango: `bytes=0-${tope}`, siEtag: info.etag });
  if (!cabecera) return null;
  return {
    bytes: info.bytes,
    tipo: info.tipo,
    etag: info.etag,
    sha256: info.sha256,
    cabecera
  };
}

// Pasa un archivo ya comprobado de la entrada a los archivos firmes del pedido, en una versión
// nueva. La copia solo se hace si el objeto de la entrada sigue siendo el de `etag` (el que se
// comprobó); sale con el tipo que marca la regla, no con el que dijo el navegador. Devuelve lo
// que hay que apuntar.
export async function fijarArchivoDirecto(id, nombre, { etag, tipo, sha256 = '' }) {
  const version = nuevaVersion();
  const destino = claveArchivoR2(id, nombre, version);
  const entrada = claveEntradaR2(id, nombre);
  await r2Copiar(entrada, destino, { siEtag: etag, contentType: tipo, contentDisposition: adjunto(id, nombre) });
  const firme = await r2Cabeza(destino);
  if (!firme || firme.etag !== etagLimpio(etag)) {
    await r2Borrar(destino).catch(() => {});
    throw new Error('La copia del archivo no coincide con el original.');
  }
  await r2Borrar(entrada).catch(() => {});
  return { version, bytes: firme.bytes, etag: firme.etag, sha256 };
}

export async function descartarEntrada(id, nombre) {
  if (!usarR2() || !idValido(id)) return;
  try {
    await r2Borrar(claveEntradaR2(id, nombre));
  } catch {}
}

// Enlace de descarga de un archivo firme directamente desde R2, para el panel: caduca enseguida
// y R2 lo entrega siempre como archivo adjunto y con el tipo de la regla.
export function urlDescargaDirecta(id, nombre, tipo = 'application/octet-stream', fijado = null) {
  if (!usarR2()) return null;
  return firmarUrlR2({
    metodo: 'GET',
    clave: claveArchivoR2(id, nombre, versionDe(fijado)),
    expiraSegundos: CADUCIDAD_DESCARGA,
    consulta: [
      ['response-content-disposition', adjunto(id, nombre)],
      ['response-content-type', tipo]
    ]
  });
}

// Borra un pedido entero del almacén: su ficha y todos sus archivos. Lo usan las pruebas.
export async function borrarPedido(id) {
  if (!idValido(id)) return 0;
  if (usarR2()) {
    const claves = [
      ...(await r2ListarClaves(`${prefijoR2()}/pedidos/${id}/`)),
      ...(await r2ListarClaves(`${prefijoR2()}/entrada/${id}/`))
    ];
    for (const clave of claves) await r2Borrar(clave);
    return claves.length;
  }
  const carpeta = carpetaPedido(id);
  let borrados = (await archivosEnAlmacen(id)).firmes.length;
  await rm(join(carpeta, 'archivos'), { recursive: true, force: true });
  await unlink(join(carpeta, 'pedido.json')).then(() => borrados++, () => {});
  return borrados;
}

// ---------- Datos sueltos del servidor ----------
export async function leerDato(nombre) {
  const limpio = exigirNombre(nombre);
  if (usarR2()) {
    try {
      return ((await r2LeerTexto(claveDatoR2(limpio))) || '').trim();
    } catch {
      return '';
    }
  }
  try {
    return (await readFile(join(raiz(), limpio), 'utf8')).trim();
  } catch {
    return '';
  }
}

export async function guardarDato(nombre, valor) {
  const limpio = exigirNombre(nombre);
  if (usarR2()) {
    await r2Guardar(claveDatoR2(limpio), String(valor), 'text/plain; charset=utf-8');
    return;
  }
  await mkdir(raiz(), { recursive: true });
  await escribirDisco(join(raiz(), limpio), String(valor));
}

let cuentaCorreos = 0;
export async function guardarCorreo(texto) {
  const nombre = `${new Date().toISOString().replace(/[:.]/g, '-')}-${++cuentaCorreos}.txt`;
  if (usarR2()) {
    await r2Guardar(claveCorreoR2(nombre), String(texto), 'text/plain; charset=utf-8');
    return nombre;
  }
  const carpeta = join(raiz(), 'correos');
  await mkdir(carpeta, { recursive: true });
  await escribirDisco(join(carpeta, nombre), String(texto));
  return nombre;
}
