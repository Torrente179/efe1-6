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

// Genera una URL pre-firmada (PUT o GET/HEAD) con X-Amz-Algorithm=AWS4-HMAC-SHA256 y UNSIGNED-PAYLOAD.
export function firmarUrlR2({ metodo = 'GET', clave, expiraSegundos = 900, contentType = '' } = {}) {
  const cfg = exigirCredenciales();
  const verbo = String(metodo || 'GET').toUpperCase();
  const duracion = Math.max(1, Math.min(604800, Math.round(Number(expiraSegundos) || 900)));
  const { amzDate, fechaCorta } = sellosTiempo();
  const alcance = `${fechaCorta}/${REGION}/${SERVICIO}/aws4_request`;
  const { anfitrion, rutaCanonica, origen } = construirRutaYAnfitrion(cfg, clave);

  const cabecerasMapa = { host: anfitrion };
  if (contentType) cabecerasMapa['content-type'] = String(contentType).trim();

  const nombresFirmados = Object.keys(cabecerasMapa).sort();
  const cabecerasCanonicas = nombresFirmados.map((k) => `${k}:${cabecerasMapa[k]}\n`).join('');
  const cabecerasFirmadas = nombresFirmados.join(';');

  const consultaCanonica = serializarConsultaCanonica([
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

async function peticionR2({ metodo = 'GET', clave = '', consulta = [], cabeceras = {}, cuerpo = undefined }) {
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

  const cabecerasHttp = { ...mapa };
  delete cabecerasHttp.host;
  cabecerasHttp.Authorization = `${ALGORITMO} Credential=${cfg.acceso}/${alcance}, SignedHeaders=${cabecerasFirmadas}, Signature=${firma}`;

  const url = consultaCanonica ? `${origen}${rutaCanonica}?${consultaCanonica}` : `${origen}${rutaCanonica}`;
  return fetch(url, { method: verbo, headers: cabecerasHttp, body: cuerpo });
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
  if (!res.ok) {
    const detalle = await res.text().catch(() => '');
    throw new Error(`No se pudo guardar en R2 (${res.status}): ${detalle.slice(0, 240)}`);
  }
  return {
    bytes: cuerpo.byteLength,
    tipo: contentType || 'application/octet-stream',
    etag: res.headers.get('etag') || ''
  };
}

export async function r2LeerBytes(clave, opciones = {}) {
  const cabeceras = {};
  if (opciones.rango) cabeceras.range = opciones.rango;
  const res = await peticionR2({ metodo: 'GET', clave, cabeceras });
  if (res.status === 404) return null;
  if (!res.ok) {
    const detalle = await res.text().catch(() => '');
    throw new Error(`No se pudo leer de R2 (${res.status}): ${detalle.slice(0, 240)}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function r2LeerTexto(clave) {
  const bytes = await r2LeerBytes(clave);
  if (!bytes) return null;
  return new TextDecoder().decode(bytes);
}

export async function r2Cabeza(clave) {
  const res = await peticionR2({ metodo: 'HEAD', clave });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`No se pudo consultar cabecera en R2 (${res.status}).`);
  }
  return {
    bytes: Number(res.headers.get('content-length') || 0),
    tipo: res.headers.get('content-type') || 'application/octet-stream',
    etag: res.headers.get('etag') || ''
  };
}

function decodificarXml(texto) {
  return texto
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export async function r2ListarClaves(prefijo = '') {
  const claves = [];
  let tokenContinuacion = '';
  const prefijoLimpio = limpiarClave(prefijo);

  while (true) {
    const consulta = [['list-type', '2']];
    if (prefijoLimpio) consulta.push(['prefix', prefijoLimpio]);
    if (tokenContinuacion) consulta.push(['continuation-token', tokenContinuacion]);

    const res = await peticionR2({ metodo: 'GET', clave: '', consulta });
    if (!res.ok) {
      const detalle = await res.text().catch(() => '');
      throw new Error(`No se pudo listar R2 (${res.status}): ${detalle.slice(0, 240)}`);
    }
    const xml = await res.text();
    for (const coincidencia of xml.matchAll(/<Key>([\s\S]*?)<\/Key>/g)) {
      claves.push(decodificarXml(coincidencia[1]));
    }
    const truncado = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml);
    if (!truncado) break;
    const sig = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
    if (!sig) break;
    tokenContinuacion = decodificarXml(sig[1]);
  }
  return claves;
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
  if (!res.ok) {
    const detalle = await res.text().catch(() => '');
    throw new Error(`No se pudo configurar CORS en R2 (${res.status}): ${detalle.slice(0, 240)}`);
  }
  return { ok: true };
}
