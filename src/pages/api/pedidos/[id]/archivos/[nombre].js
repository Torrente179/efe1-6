// Recibe uno de los archivos del diseño de un pedido pendiente (cabecera x-ficha). El diseño
// (diseno.json) entra siempre por aquí, para sanearlo; los archivos pesados suben directamente
// al almacén cuando está en R2 (ver ../subida.js).
import { pedidosDisponibles } from '../../../../../servidor/entorno.js';
import { leerPedido } from '../../../../../servidor/almacen.js';
import { autorizado, recibirArchivo, reglaArchivo, FALLOS } from '../../../../../servidor/pedidos.js';
import { json, fallo, falloDe, noDisponible, leerBytes, mismoOrigen } from '../../../../../servidor/respuestas.js';

export const prerender = false;

export async function PUT({ params, request, url }) {
  if (!pedidosDisponibles()) return noDisponible();
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const pedido = await leerPedido(params.id);
  if (!autorizado(pedido, request.headers.get('x-ficha'))) return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  const regla = reglaArchivo(params.nombre);
  if (!regla) return falloDe(FALLOS, { error: 'archivo-no-admitido' });
  const bytes = await leerBytes(request, regla.max);
  if (!bytes) return falloDe(FALLOS, { error: 'tamano' });
  const r = await recibirArchivo(pedido, params.nombre, bytes);
  if (r.error) return falloDe(FALLOS, r);
  return json({ ok: true, nombre: params.nombre, bytes: r.bytes });
}
