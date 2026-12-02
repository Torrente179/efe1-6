// Configuración del servidor de pedidos y almacenamiento. Todo sale de variables de entorno
// (ver .env.example). En ejecución local bajo Node también lee .env si las variables aún no están
// cargadas en process.env, sin pisar nunca lo definido explícitamente en el entorno.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let cacheArchivoEnv = null;

function rutaArchivoEnv() {
  const desdeCwd = resolve(process.cwd(), '.env');
  if (existsSync(desdeCwd)) return desdeCwd;
  try {
    const desdeModulo = fileURLToPath(new URL('../../.env', import.meta.url));
    if (existsSync(desdeModulo)) return desdeModulo;
  } catch {}
  return '';
}

function leerArchivoEnv() {
  if (cacheArchivoEnv) return cacheArchivoEnv;
  cacheArchivoEnv = {};
  try {
    if (typeof process === 'undefined' || process.env?.VERCEL) return cacheArchivoEnv;
    const ruta = rutaArchivoEnv();
    if (!ruta) return cacheArchivoEnv;
    const texto = readFileSync(ruta, 'utf8');
    for (const lineaCruda of texto.split(/\r?\n/)) {
      const linea = lineaCruda.trim();
      if (!linea || linea.startsWith('#')) continue;
      const idx = linea.indexOf('=');
      if (idx <= 0) continue;
      const clave = linea.slice(0, idx).trim();
      let valor = linea.slice(idx + 1).trim();
      if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
        valor = valor.slice(1, -1);
      }
      cacheArchivoEnv[clave] = valor;
    }
  } catch {
    // En entornos sin sistema de archivos local se ignora silenciosamente
  }
  return cacheArchivoEnv;
}

const leer = (nombre) => {
  if (typeof process !== 'undefined' && process.env && Object.hasOwn(process.env, nombre)) {
    return String(process.env[nombre] ?? '').trim();
  }
  const deMeta = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env[nombre] : undefined;
  if (deMeta !== undefined && deMeta !== '') {
    return String(deMeta).trim();
  }
  const deArchivo = leerArchivoEnv()[nombre];
  return String(deArchivo ?? '').trim();
};

// PACA_MODO=prueba: pago simulado y correos guardados como archivos/objetos.
export const modoPrueba = () => leer('PACA_MODO') === 'prueba';

// PACA_MODO=activo: modo de producción para recibir pedidos reales.
export const modoActivo = () => leer('PACA_MODO') === 'activo';

export const carpetaDatos = () => leer('PACA_DATOS') || '.datos';

// Permite forzar almacenamiento local en disco aunque existan credenciales R2 (PACA_ALMACEN=disco)
export const almacenForzadoDisco = () => leer('PACA_ALMACEN').toLowerCase() === 'disco';

// Frase de paso del panel privado. Con menos de 12 caracteres el panel queda desactivado.
export const clavePanel = () => {
  const c = leer('PACA_PANEL_CLAVE');
  return c.length >= 12 ? c : '';
};

// Adónde llega el aviso de cada pedido pagado
export const correoPedidos = () => leer('PACA_CORREO_PEDIDOS');

export const secretoConfigurado = () => leer('PACA_SECRETO');

// Configuración S3 de Cloudflare R2 y URL opcional pública del motor WASM
export const configR2 = () => ({
  cuenta: leer('R2_ACCOUNT_ID'),
  acceso: leer('R2_ACCESS_KEY_ID'),
  secreto: leer('R2_SECRET_ACCESS_KEY'),
  bucket: leer('R2_BUCKET') || 'efe16',
  prefijo: (leer('R2_PREFIJO') || 'paca').replace(/^\/+|\/+$/g, ''),
  wasmUrlPublica: leer('PUBLIC_MOTOR_WASM_URL')
});

// Orígenes del sitio publicado (https://dominio, varios separados por comas). Son los que el
// bucket de R2 tiene que aceptar, además de los de desarrollo, para la subida directa.
export const origenesSitio = () => {
  const lista = [];
  for (const crudo of leer('PACA_ORIGENES_SITIO').split(',')) {
    try {
      const u = new URL(crudo.trim());
      if ((u.protocol === 'https:' || u.protocol === 'http:') && !lista.includes(u.origin)) lista.push(u.origin);
    } catch {}
  }
  return lista;
};

// ¿Puede este servidor recibir pedidos ahora mismo?
export const pedidosDisponibles = () => modoPrueba() || modoActivo();
