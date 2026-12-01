// Identificadores, fichas y la sesión del panel privado.

import { randomBytes, createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { clavePanel, modoPrueba, secretoConfigurado } from './entorno.js';
import { leerDato, guardarDato } from './almacen.js';

// Sin letras ni cifras que se confundan al dictarlas (0/O, 1/I)
const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// Número de pedido: «PA-» y ocho caracteres al azar
export function nuevoId() {
  const bytes = randomBytes(8);
  let s = '';
  for (const b of bytes) s += ALFABETO[b % ALFABETO.length];
  return `PA-${s}`;
}

// Ficha secreta del pedido: quien la tiene puede subir sus archivos y ver su estado
export const nuevaFicha = () => randomBytes(24).toString('base64url');

export const resumen = (texto) => createHash('sha256').update(String(texto)).digest('base64url');

// Comparación en tiempo constante (sobre resúmenes, para que la longitud no cuente)
export function iguales(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

// Secreto para firmar la sesión del panel: el de PACA_SECRETO o, en modo de prueba, uno
// generado y guardado junto a los datos
let secretoEnMemoria = '';
async function secreto() {
  if (secretoEnMemoria) return secretoEnMemoria;
  let s = secretoConfigurado();
  if (!s && modoPrueba()) {
    s = await leerDato('secreto.txt');
    if (!s) {
      s = randomBytes(32).toString('base64url');
      await guardarDato('secreto.txt', s);
    }
  }
  if (!s) throw new Error('Falta PACA_SECRETO');
  secretoEnMemoria = s;
  return s;
}

const firma = async (texto) => createHmac('sha256', await secreto()).update(texto).digest('base64url');

// ---------- Sesión del panel ----------
export const GALLETA = 'paca_panel';
const HORAS = 12;

export const panelActivo = () => !!clavePanel();

export const claveCorrecta = (clave) => panelActivo() && typeof clave === 'string' && iguales(clave, clavePanel());

export async function nuevaSesion() {
  const caduca = Date.now() + HORAS * 3600 * 1000;
  return { valor: `v1.${caduca}.${await firma(`panel.${caduca}`)}`, segundos: HORAS * 3600 };
}

export async function sesionValida(valor) {
  if (!panelActivo() || typeof valor !== 'string') return false;
  const [version, caduca, sello] = valor.split('.');
  if (version !== 'v1' || !/^\d+$/.test(caduca || '') || !sello) return false;
  if (Number(caduca) < Date.now()) return false;
  return iguales(sello, await firma(`panel.${caduca}`));
}
