// Un pedido completo para el panel (requiere sesión). El resumen de la ficha del cliente no sale de aquí.
import { GALLETA, sesionValida } from '../../../../../servidor/seguridad.js';
import { leerPedido } from '../../../../../servidor/almacen.js';
import { json, fallo } from '../../../../../servidor/respuestas.js';

export const prerender = false;

export async function GET({ cookies, params }) {
  if (!(await sesionValida(cookies.get(GALLETA)?.value))) return fallo(401, 'sesion', 'Entra al panel.');
  const pedido = await leerPedido(params.id);
  if (!pedido) return fallo(404, 'no-encontrado', 'No existe ese pedido.');
  const { fichaResumen, ...visible } = pedido;
  return json(visible);
}
