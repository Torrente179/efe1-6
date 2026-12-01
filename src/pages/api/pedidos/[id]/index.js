// Estado de un pedido para quien tiene su ficha (cabecera x-ficha)
import { pedidosDisponibles } from '../../../../servidor/entorno.js';
import { leerPedido } from '../../../../servidor/almacen.js';
import { autorizado, vistaCliente } from '../../../../servidor/pedidos.js';
import { json, fallo, noDisponible } from '../../../../servidor/respuestas.js';

export const prerender = false;

export async function GET({ params, request }) {
  if (!pedidosDisponibles()) return noDisponible();
  const pedido = await leerPedido(params.id);
  // La misma respuesta si no existe o si la ficha no coincide
  if (!autorizado(pedido, request.headers.get('x-ficha'))) return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  return json(vistaCliente(pedido));
}
