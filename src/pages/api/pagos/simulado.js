// Pago simulado: solo existe en modo de prueba. Hace lo que hará el aviso de una pasarela de
// verdad: marcar el pedido como pagado, lo que envía los correos.
import { modoPrueba } from '../../../servidor/entorno.js';
import { leerPedido, actualizarPedido } from '../../../servidor/almacen.js';
import { autorizado, marcarPagado, vistaCliente } from '../../../servidor/pedidos.js';
import { json, fallo, leerJson, mismoOrigen } from '../../../servidor/respuestas.js';

export const prerender = false;

export async function POST({ request, url }) {
  if (!modoPrueba()) return fallo(404, 'no-encontrado', 'No existe.');
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const cuerpo = await leerJson(request);
  const pedido = cuerpo ? await leerPedido(cuerpo.pedido) : null;
  if (!autorizado(pedido, cuerpo?.ficha)) return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  // Sin el diseño no hay nada que fabricar: no se da el pedido por pagado
  if (!pedido.archivos.some((x) => x.nombre === 'diseno.json')) return fallo(409, 'sin-diseno', 'Al pedido le falta el diseño. Vuelve a hacerlo desde tu agenda.');
  if (cuerpo.resultado === 'rechazado') {
    const p = await actualizarPedido(pedido.id, (x) => { if (x.estado === 'pendiente') x.intentos = (x.intentos || 0) + 1; });
    return json({ ...vistaCliente(p), rechazado: true });
  }
  const pagado = await marcarPagado(pedido.id, { proveedor: 'simulado', referencia: `PRUEBA-${Date.now()}` }, url.origin);
  return json(vistaCliente(pagado));
}
