// Entrada y salida del panel privado. La sesión es una galleta firmada que el navegador no
// deja leer a los guiones de la página.
import { GALLETA, panelActivo, claveCorrecta, nuevaSesion, sesionValida } from '../../../servidor/seguridad.js';
import { json, fallo, leerJson, mismoOrigen } from '../../../servidor/respuestas.js';

export const prerender = false;

// Freno a los intentos de adivinar la clave: pocos fallos por ventana y una pausa en cada uno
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
  const ahora = Date.now();
  while (fallos.length && ahora - fallos[0] > VENTANA) fallos.shift();
  if (fallos.length >= MAXIMO) return fallo(429, 'espera', 'Demasiados intentos. Espera unos minutos.');
  const cuerpo = await leerJson(request, 2048);
  if (!claveCorrecta(cuerpo?.clave)) {
    fallos.push(ahora);
    await pausa(700);
    return fallo(401, 'clave', 'La clave no es correcta.');
  }
  const sesion = await nuevaSesion();
  cookies.set(GALLETA, sesion.valor, { httpOnly: true, secure: url.protocol === 'https:', sameSite: 'strict', path: '/', maxAge: sesion.segundos });
  return json({ dentro: true });
}

export function DELETE({ cookies, request, url }) {
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  cookies.delete(GALLETA, { path: '/' });
  return json({ dentro: false });
}
