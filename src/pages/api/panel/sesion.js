// Entrada y salida del panel privado. La sesión es una galleta firmada que el navegador no
// deja leer a los guiones de la página.
import { GALLETA, panelActivo, claveCorrecta, nuevaSesion, sesionValida } from '../../../servidor/seguridad.js';
import { json, fallo, leerJson, mismoOrigen } from '../../../servidor/respuestas.js';

export const prerender = false;

// Freno a los intentos de adivinar la clave: pocos fallos por ventana y una pausa en cada uno.
// La cuenta vive en la memoria de este proceso. En Vercel cada función tiene la suya, así que
// para vender hay que llevarla al almacén compartido (ver src/servidor/LEEME.md).
const fallos = [];
const VENTANA = 10 * 60 * 1000;
const MAXIMO = 8;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

export async function GET({ cookies }) {
  return json({ activo: panelActivo(), dentro: await sesionValida(cookies.get(GALLETA)?.value) });
}

export async function POST({ request, cookies, url }) {
  if (!panelActivo()) return fallo(503, 'no-disponible', 'El panel no está configurado.');
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const cuerpo = await leerJson(request, 2048);
  // Desde aquí hasta apuntar el intento no hay ninguna espera: si llegan muchas peticiones a la
  // vez, cada una ve los intentos de las anteriores y no pueden pasar el tope todas juntas
  const ahora = Date.now();
  while (fallos.length && ahora - fallos[0] > VENTANA) fallos.shift();
  if (fallos.length >= MAXIMO) return fallo(429, 'espera', 'Demasiados intentos. Espera unos minutos.');
  fallos.push(ahora);
  if (!claveCorrecta(cuerpo?.clave)) {
    await pausa(700);
    return fallo(401, 'clave', 'La clave no es correcta.');
  }
  // Con la clave correcta, el intento apuntado se devuelve
  const reservado = fallos.indexOf(ahora);
  if (reservado >= 0) fallos.splice(reservado, 1);
  const sesion = await nuevaSesion();
  cookies.set(GALLETA, sesion.valor, { httpOnly: true, secure: url.protocol === 'https:', sameSite: 'strict', path: '/', maxAge: sesion.segundos });
  return json({ dentro: true });
}

export function DELETE({ cookies, request, url }) {
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  cookies.delete(GALLETA, { path: '/' });
  return json({ dentro: false });
}
