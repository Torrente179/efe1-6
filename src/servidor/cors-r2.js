// Reglas de CORS del bucket de R2. Sin ellas el navegador no puede subir archivos directamente
// al bucket ni descargar de él desde las páginas del sitio: R2 responde 403 a la pregunta previa
// (OPTIONS) y la subida no llega a empezar.
//
// Las reglas son del bucket. El token de objetos del sitio no puede cambiarlas (R2 responde
// AccessDenied): las pega el dueño de la cuenta en el panel de Cloudflare. Para verlas listas
// para copiar:  node src/servidor/configurar-cors.mjs

import { origenesSitio } from './entorno.js';

// Los puertos no admiten comodín: cada origen de desarrollo va escrito entero
export const ORIGENES_DESARROLLO = [
  'http://localhost:4321',
  'http://localhost:4330',
  'http://127.0.0.1:4321',
  'http://127.0.0.1:4330'
];

// Cabeceras que el navegador envía en la subida directa (las mismas que firma almacen.js)
export const CABECERAS_SUBIDA = ['Content-Type', 'x-amz-checksum-sha256', 'If-None-Match'];

export function origenesCors(extra = []) {
  const lista = [];
  for (const o of [...ORIGENES_DESARROLLO, ...origenesSitio(), ...extra]) {
    if (o && !lista.includes(o)) lista.push(o);
  }
  return lista;
}

// Tal como lo pide la pestaña JSON de «CORS Policy» en el panel de Cloudflare
export function reglasCors(origenes = origenesCors()) {
  return [
    {
      AllowedOrigins: origenes,
      AllowedMethods: ['GET', 'HEAD', 'PUT'],
      AllowedHeaders: CABECERAS_SUBIDA,
      ExposeHeaders: ['ETag'],
      MaxAgeSeconds: 3600
    }
  ];
}

// Las mismas reglas en el XML de la interfaz S3 (PutBucketCors)
export function xmlCors(reglas = reglasCors()) {
  const etiquetas = (nombre, valores) => valores.map((v) => `    <${nombre}>${String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${nombre}>`).join('\n');
  const cuerpo = reglas.map((r) => [
    '  <CORSRule>',
    etiquetas('AllowedOrigin', r.AllowedOrigins),
    etiquetas('AllowedMethod', r.AllowedMethods),
    etiquetas('AllowedHeader', r.AllowedHeaders),
    etiquetas('ExposeHeader', r.ExposeHeaders),
    `    <MaxAgeSeconds>${r.MaxAgeSeconds}</MaxAgeSeconds>`,
    '  </CORSRule>'
  ].join('\n')).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">\n${cuerpo}\n</CORSConfiguration>`;
}
