// Recibe uno de los archivos del diseño de un pedido pendiente (cabecera x-ficha)
import { pedidosDisponibles } from '../../../../../servidor/entorno.js';
import { leerPedido } from '../../../../../servidor/almacen.js';
import { autorizado, recibirArchivo, ARCHIVOS } from '../../../../../servidor/pedidos.js';
import { json, fallo, noDisponible, leerBytes, mismoOrigen } from '../../../../../servidor/respuestas.js';

export const prerender = false;

const MENSAJES = {
  'archivo-no-admitido': [400, 'Ese archivo no forma parte de un pedido.'],
  'pedido-cerrado': [409, 'El pedido ya no admite cambios.'],
  tamano: [413, 'El archivo pesa demasiado.'],
  contenido: [422, 'El archivo no tiene el formato esperado.']
};

export async function PUT({ params, request, url }) {
  if (!pedidosDisponibles()) return noDisponible();
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const pedido = await leerPedido(params.id);
  if (!autorizado(pedido, request.headers.get('x-ficha'))) return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  const regla = Object.hasOwn(ARCHIVOS, params.nombre) ? ARCHIVOS[params.nombre] : null;
  if (!regla) return fallo(400, 'archivo-no-admitido', MENSAJES['archivo-no-admitido'][1]);
  const bytes = await leerBytes(request, regla.max);
  if (!bytes) return fallo(413, 'tamano', MENSAJES.tamano[1]);
  const r = await recibirArchivo(pedido, params.nombre, bytes);
  if (r.error) return fallo(MENSAJES[r.error][0], r.error, MENSAJES[r.error][1]);
  return json({ ok: true, nombre: params.nombre, bytes: bytes.byteLength });
}
