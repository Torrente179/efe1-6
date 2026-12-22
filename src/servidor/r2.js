// Cliente S3 ligero y firmador AWS Signature Version 4 para Cloudflare R2 sin dependencias externas.
// Usa únicamente node:crypto y fetch estándar (región 'auto', servicio 's3', UNSIGNED-PAYLOAD).

import { createHash, createHmac } from 'node:crypto';
import * as httpNodo from 'node:http';
import { configR2 } from './entorno.js';

// Si el entorno de ejecución define un proxy HTTP/HTTPS estándar (p. ej. entornos corporativos
// o de pruebas), activa el despachador nativo de Node para que fetch() lo respete automáticamente.
if (
  typeof httpNodo.setGlobalProxyFromEnv === 'function' &&
  typeof process !== 'undefined' &&
  (process.env?.HTTPS_PROXY || process.env?.HTTP_PROXY || process.env?.https_proxy || process.env?.http_proxy)
) {
  try { httpNodo.setGlobalProxyFromEnv(); } catch {}
}

const REGION = 'auto';
const SERVICIO = 's3';
const ALGORITMO = 'AWS4-HMAC-SHA256';
const PAYLOAD_SIN_FIRMAR = 'UNSIGNED-PAYLOAD';

const codificarSegmento = (texto) =>
  encodeURIComponent(String(texto)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

const limpiarClave = (clave) => String(clave ?? '').replace(/^\/+/, '');

const hmac = (clave, datos) => createHmac('sha256', clave).update(datos).digest();
const sha256Hex = (datos) => createHash('sha256').update(datos).digest('hex');

function sellosTiempo(fecha = new Date()) {
  const amzDate = fecha.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const fechaCorta = amzDate.slice(0, 8);
  return { amzDate, fechaCorta };
}

function derivarClaveFirma(secreto, fechaCorta) {
  const kFecha = hmac(`AWS4${secreto}`, fechaCorta);
  const kRegion = hmac(kFecha, REGION);
  const kServicio = hmac(kRegion, SERVICIO);
  return hmac(kServicio, 'aws4_request');
}

function construirRutaYAnfitrion(cfg, clave = '') {
  const anfitrion = `${cfg.cuenta}.r2.cloudflarestorage.com`;
  const limpia = limpiarClave(clave);
  const rutaClave = limpia ? `/${limpia.split('/').map(codificarSegmento).join('/')}` : '';
  const rutaCanonica = `/${codificarSegmento(cfg.bucket)}${rutaClave}`;
  return { anfitrion, rutaCanonica, origen: `https://${anfitrion}` };
}

function serializarConsultaCanonica(pares) {
  const codificados = pares.map(([k, v]) => [codificarSegmento(k), codificarSegmento(v ?? '')]);
  codificados.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return codificados.map(([k, v]) => `${k}=${v}`).join('&');
}

function exigirCredenciales() {
  const cfg = configR2();
  if (!cfg.cuenta || !cfg.acceso || !cfg.secreto || !cfg.bucket) {
    throw new Error('Faltan credenciales de Cloudflare R2 en el entorno.');
  }
  return cfg;
}

export function r2Activo() {
  const cfg = configR2();
  return Boolean(cfg.cuenta && cfg.acceso && cfg.secreto && cfg.bucket);
}

// Genera una URL pre-firmada (PUT, GET o HEAD) con X-Amz-Algorithm=AWS4-HMAC-SHA256 y UNSIGNED-PAYLOAD.
// Todo lo que se pase en `contentType`, `cabeceras` y `consulta` queda dentro de la firma: quien use
// la URL tiene que enviar exactamente esas cabeceras con esos valores, o R2 la rechaza. Así se
// atan el tipo, el tamaño (content-length) y la huella (x-amz-checksum-sha256) de una subida.
// `desde` es el instante en que empieza a valer (por defecto, ahora). Con un instante redondeado,
// la misma petición da la misma URL durante un rato, y el navegador puede reutilizar su caché.
export function firmarUrlR2({ metodo = 'GET', clave, expiraSegundos = 900, contentType = '', cabeceras = {}, consulta = [], desde = null } = {}) {
  const cfg = exigirCredenciales();
  const verbo = String(metodo || 'GET').toUpperCase();
  const duracion = Math.max(1, Math.min(604800, Math.round(Number(expiraSegundos) || 900)));
  const { amzDate, fechaCorta } = sellosTiempo(desde instanceof Date && !Number.isNaN(desde.getTime()) ? desde : new Date());
  const alcance = `${fechaCorta}/${REGION}/${SERVICIO}/aws4_request`;
  const { anfitrion, rutaCanonica, origen } = construirRutaYAnfitrion(cfg, clave);

  const cabecerasMapa = { host: anfitrion };
  if (contentType) cabecerasMapa['content-type'] = String(contentType).trim();
  for (const [k, v] of Object.entries(cabeceras || {})) {
    if (v !== undefined && v !== null && v !== '') cabecerasMapa[k.toLowerCase()] = String(v).trim();
  }

  const nombresFirmados = Object.keys(cabecerasMapa).sort();
  const cabecerasCanonicas = nombresFirmados.map((k) => `${k}:${cabecerasMapa[k]}\n`).join('');
  const cabecerasFirmadas = nombresFirmados.join(';');

  const consultaCanonica = serializarConsultaCanonica([
    ...(Array.isArray(consulta) ? consulta : []),
    ['X-Amz-Algorithm', ALGORITMO],
    ['X-Amz-Credential', `${cfg.acceso}/${alcance}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(duracion)],
    ['X-Amz-SignedHeaders', cabecerasFirmadas]
  ]);

  const peticionCanonica = [
    verbo,
    rutaCanonica,
    consultaCanonica,
    cabecerasCanonicas,
    cabecerasFirmadas,
    PAYLOAD_SIN_FIRMAR
  ].join('\n');

  const cadenaParaFirmar = [
    ALGORITMO,
    amzDate,
    alcance,
    sha256Hex(peticionCanonica)
  ].join('\n');

  const firma = createHmac('sha256', derivarClaveFirma(cfg.secreto, fechaCorta))
    .update(cadenaParaFirmar)
    .digest('hex');

  return `${origen}${rutaCanonica}?${consultaCanonica}&X-Amz-Signature=${firma}`;
}

// `cabeceras` entran en la firma; `sinFirmar` viajan fuera de ella (las que un intermediario
// puede reescribir por el camino, como accept-encoding)
async function peticionR2({ metodo = 'GET', clave = '', consulta = [], cabeceras = {}, sinFirmar = {}, cuerpo = undefined }) {
  const cfg = exigirCredenciales();
  const verbo = String(metodo).toUpperCase();
  const { amzDate, fechaCorta } = sellosTiempo();
  const alcance = `${fechaCorta}/${REGION}/${SERVICIO}/aws4_request`;
  const { anfitrion, rutaCanonica, origen } = construirRutaYAnfitrion(cfg, clave);

  const mapa = {
    host: anfitrion,
    'x-amz-content-sha256': PAYLOAD_SIN_FIRMAR,
    'x-amz-date': amzDate
  };
  for (const [k, v] of Object.entries(cabeceras)) {
    if (v !== undefined && v !== null && v !== '') {
      mapa[k.toLowerCase()] = String(v).trim();
    }
  }

  const nombresFirmados = Object.keys(mapa).sort();
  const cabecerasCanonicas = nombresFirmados.map((k) => `${k}:${mapa[k]}\n`).join('');
  const cabecerasFirmadas = nombresFirmados.join(';');
  const consultaCanonica = serializarConsultaCanonica(consulta);

  const peticionCanonica = [
    verbo,
    rutaCanonica,
    consultaCanonica,
    cabecerasCanonicas,
    cabecerasFirmadas,
    PAYLOAD_SIN_FIRMAR
  ].join('\n');

  const cadenaParaFirmar = [
    ALGORITMO,
    amzDate,
    alcance,
    sha256Hex(peticionCanonica)
  ].join('\n');

  const firma = createHmac('sha256', derivarClaveFirma(cfg.secreto, fechaCorta))
    .update(cadenaParaFirmar)
    .digest('hex');

  const cabecerasHttp = { ...sinFirmar, ...mapa };
  delete cabecerasHttp.host;
  cabecerasHttp.Authorization = `${ALGORITMO} Credential=${cfg.acceso}/${alcance}, SignedHeaders=${cabecerasFirmadas}, Signature=${firma}`;

  const url = consultaCanonica ? `${origen}${rutaCanonica}?${consultaCanonica}` : `${origen}${rutaCanonica}`;
  return fetch(url, { method: verbo, headers: cabecerasHttp, body: cuerpo });
}

// R2 devuelve la huella de cada objeto entre comillas ("abc…"); aquí se guarda y se compara sin ellas
export const etagLimpio = (valor) => String(valor ?? '').trim().replace(/^W\//, '').replace(/^"+|"+$/g, '');

async function detalleError(res) {
  const texto = await res.text().catch(() => '');
  const codigo = /<Code>([^<]*)<\/Code>/.exec(texto)?.[1] || '';
  const mensaje = /<Message>([^<]*)<\/Message>/.exec(texto)?.[1] || '';
  return { codigo, mensaje, texto: texto.slice(0, 240) };
}

// Error de R2 con su estado HTTP y su código (AccessDenied, PreconditionFailed…) para que quien
// llama pueda distinguirlos sin leer el texto
async function errorR2(res, que) {
  const d = await detalleError(res);
  const error = new Error(`${que} (${res.status}${d.codigo ? ` ${d.codigo}` : ''}): ${d.mensaje || d.texto}`);
  error.estado = res.status;
  error.codigo = d.codigo;
  return error;
}

export async function r2Guardar(clave, bytes, contentType = 'application/octet-stream', cabecerasExtra = {}) {
  const cuerpo = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const res = await peticionR2({
    metodo: 'PUT',
    clave,
    cabeceras: {
      'content-type': contentType || 'application/octet-stream',
      'content-length': String(cuerpo.byteLength),
      ...cabecerasExtra
    },
    cuerpo
  });
  if (!res.ok) throw await errorR2(res, 'No se pudo guardar en R2');
  return {
    bytes: cuerpo.byteLength,
    tipo: contentType || 'application/octet-stream',
    etag: etagLimpio(res.headers.get('etag'))
  };
}

// Respuesta de lectura sin consumir (para pasar el cuerpo tal cual a quien descarga).
// `siEtag` hace la lectura condicional: si el objeto ya no es el de esa huella, R2 responde 412
// y aquí sale null, igual que si no existiera.
export async function r2Flujo(clave, opciones = {}) {
  const cabeceras = {};
  if (opciones.rango) cabeceras.range = opciones.rango;
  if (opciones.siEtag) cabeceras['if-match'] = `"${etagLimpio(opciones.siEtag)}"`;
  // Sin compresión por el camino: el tamaño que anuncia R2 es el del archivo
  const res = await peticionR2({ metodo: 'GET', clave, cabeceras, sinFirmar: { 'accept-encoding': 'identity' } });
  if (res.status === 404 || res.status === 412) {
    await res.arrayBuffer().catch(() => {});
    return null;
  }
  if (!res.ok) throw await errorR2(res, 'No se pudo leer de R2');
  return res;
}

export async function r2LeerBytes(clave, opciones = {}) {
  const res = await r2Flujo(clave, opciones);
  if (!res) return null;
  return new Uint8Array(await res.arrayBuffer());
}

export async function r2LeerTexto(clave, opciones = {}) {
  const bytes = await r2LeerBytes(clave, opciones);
  if (!bytes) return null;
  return new TextDecoder().decode(bytes);
}

export async function r2Cabeza(clave) {
  // x-amz-checksum-mode pide además la huella SHA-256 que R2 comprobó al recibir el objeto
  // Sin compresión por el camino: si no, para un JSON el tamaño anunciado no es el del objeto
  const res = await peticionR2({ metodo: 'HEAD', clave, cabeceras: { 'x-amz-checksum-mode': 'ENABLED' }, sinFirmar: { 'accept-encoding': 'identity' } });
  if (res.status === 404) return null;
  if (!res.ok) {
    const error = new Error(`No se pudo consultar cabecera en R2 (${res.status}).`);
    error.estado = res.status;
    throw error;
  }
  return {
    bytes: Number(res.headers.get('content-length') || 0),
    tipo: res.headers.get('content-type') || 'application/octet-stream',
    etag: etagLimpio(res.headers.get('etag')),
    sha256: res.headers.get('x-amz-checksum-sha256') || ''
  };
}

export async function r2Borrar(clave) {
  const res = await peticionR2({ metodo: 'DELETE', clave });
  if (!res.ok && res.status !== 404) throw await errorR2(res, 'No se pudo borrar de R2');
  await res.arrayBuffer().catch(() => {});
  return { ok: true };
}

// Copia dentro del bucket sin que los bytes pasen por este servidor. Con `siEtag` la copia solo
// se hace si el origen sigue siendo el objeto de esa huella (si cambió, error con estado 412).
// Con `contentType` la copia lleva sus propias cabeceras en vez de las del origen.
export async function r2Copiar(claveOrigen, claveDestino, opciones = {}) {
  const cfg = exigirCredenciales();
  const { rutaCanonica: fuente } = construirRutaYAnfitrion(cfg, claveOrigen);
  const cabeceras = { 'x-amz-copy-source': fuente };
  if (opciones.siEtag) cabeceras['x-amz-copy-source-if-match'] = `"${etagLimpio(opciones.siEtag)}"`;
  if (opciones.contentType) {
    cabeceras['x-amz-metadata-directive'] = 'REPLACE';
    cabeceras['content-type'] = opciones.contentType;
    if (opciones.contentDisposition) cabeceras['content-disposition'] = opciones.contentDisposition;
  }
  const res = await peticionR2({ metodo: 'PUT', clave: claveDestino, cabeceras });
  if (!res.ok) throw await errorR2(res, 'No se pudo copiar en R2');
  // Una copia puede responder 200 y traer el error en el cuerpo
  const xml = await res.text().catch(() => '');
  if (/<Error>/.test(xml)) {
    const error = new Error(`No se pudo copiar en R2: ${/<Message>([^<]*)<\/Message>/.exec(xml)?.[1] || xml.slice(0, 200)}`);
    error.estado = 500;
    error.codigo = /<Code>([^<]*)<\/Code>/.exec(xml)?.[1] || '';
    throw error;
  }
  return { etag: etagLimpio(decodificarXml(/<ETag>([\s\S]*?)<\/ETag>/.exec(xml)?.[1] || '')) };
}

function decodificarXml(texto) {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// Lista los objetos de un prefijo con su tamaño y su huella
export async function r2ListarObjetos(prefijo = '') {
  const objetos = [];
  let tokenContinuacion = '';
  const prefijoLimpio = limpiarClave(prefijo);

  while (true) {
    const consulta = [['list-type', '2']];
    if (prefijoLimpio) consulta.push(['prefix', prefijoLimpio]);
    if (tokenContinuacion) consulta.push(['continuation-token', tokenContinuacion]);

    const res = await peticionR2({ metodo: 'GET', clave: '', consulta });
    if (!res.ok) throw await errorR2(res, 'No se pudo listar R2');
    const xml = await res.text();
    for (const bloque of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const campo = (nombre) => decodificarXml(new RegExp(`<${nombre}>([\\s\\S]*?)</${nombre}>`).exec(bloque[1])?.[1] || '');
      objetos.push({
        clave: campo('Key'),
        bytes: Number(campo('Size')) || 0,
        etag: etagLimpio(campo('ETag')),
        modificado: campo('LastModified')
      });
    }
    const truncado = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml);
    if (!truncado) break;
    const sig = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
    if (!sig) break;
    tokenContinuacion = decodificarXml(sig[1]);
  }
  return objetos;
}

export async function r2ListarClaves(prefijo = '') {
  return (await r2ListarObjetos(prefijo)).map((o) => o.clave);
}

// ---------- CORS del bucket ----------
// El navegador solo puede subir directamente a R2 si el bucket declara que acepta peticiones
// del origen del sitio. Esa regla es del bucket, no de cada objeto.

export async function r2LeerCors() {
  const res = await peticionR2({ metodo: 'GET', clave: '', consulta: [['cors', '']] });
  if (res.status === 404) {
    await res.arrayBuffer().catch(() => {});
    return null;
  }
  if (!res.ok) throw await errorR2(res, 'No se pudo leer el CORS de R2');
  return res.text();
}

export async function r2ConfigurarCors(reglasXml) {
  const cuerpo = new TextEncoder().encode(String(reglasXml));
  const md5 = createHash('md5').update(cuerpo).digest('base64');
  const res = await peticionR2({
    metodo: 'PUT',
    clave: '',
    consulta: [['cors', '']],
    cabeceras: {
      'content-type': 'application/xml',
      'content-md5': md5,
      'content-length': String(cuerpo.byteLength)
    },
    cuerpo
  });
  if (!res.ok) throw await errorR2(res, 'No se pudo configurar CORS en R2');
  await res.arrayBuffer().catch(() => {});
  return { ok: true };
}

// Hace la misma pregunta previa (OPTIONS) que hará el navegador antes de una subida directa y
// dice si el bucket la acepta para ese origen. No necesita credenciales.
export async function r2AceptaOrigen(origenSitio, { metodo = 'PUT', cabeceras = ['content-type'], esperaMs = 4000 } = {}) {
  const cfg = exigirCredenciales();
  const { rutaCanonica, origen } = construirRutaYAnfitrion(cfg, 'comprobacion-cors');
  const res = await fetch(`${origen}${rutaCanonica}`, {
    method: 'OPTIONS',
    headers: {
      Origin: origenSitio,
      'Access-Control-Request-Method': metodo,
      // Vacía no vale: R2 responde 403. Sin cabeceras propias, el navegador tampoco la envía.
      ...(cabeceras.length ? { 'Access-Control-Request-Headers': cabeceras.join(',') } : {})
    },
    signal: AbortSignal.timeout(esperaMs)
  });
  await res.arrayBuffer().catch(() => {});
  const permitido = res.headers.get('access-control-allow-origin') || '';
  const metodos = (res.headers.get('access-control-allow-methods') || '').toUpperCase();
  return res.ok && (permitido === '*' || permitido === origenSitio) && metodos.includes(metodo);
}
