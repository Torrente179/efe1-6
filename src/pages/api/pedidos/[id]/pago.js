// Cierra un pedido y dice adónde ir a pagarlo (cabecera x-ficha). Al cerrarlo el servidor vuelve
// a leer el diseño guardado, comprueba sus archivos en el almacén y pone el importe firme; desde
// ese momento el pedido no admite más archivos, así que lo que se paga es lo que se fabrica.
import { pedidosDisponibles, modoPrueba } from '../../../../servidor/entorno.js';
import { leerPedido } from '../../../../servidor/almacen.js';
import { proveedorDePago } from '../../../../servidor/pagos.js';
import { autorizado, cerrarPedido, vistaCliente, FALLOS } from '../../../../servidor/pedidos.js';
import { json, fallo, falloDe, noDisponible, mismoOrigen } from '../../../../servidor/respuestas.js';

export const prerender = false;

export async function POST({ params, request, url }) {
  if (!pedidosDisponibles()) return noDisponible();
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const proveedor = proveedorDePago();
  if (!proveedor) return noDisponible();

  const ficha = request.headers.get('x-ficha');
  const pedido = await leerPedido(params.id);
  if (!autorizado(pedido, ficha)) return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');

  const r = await cerrarPedido(pedido.id);
  if (r.error) return falloDe(FALLOS, r, r.faltan ? { faltan: r.faltan, falta: r.falta || '' } : {});
  // Con una pasarela de verdad no se puede cobrar sin precio
  if (r.pedido.importe?.total == null && !modoPrueba()) return fallo(503, 'sin-precio', 'Falta fijar el precio de la agenda.');
  return json({
    ...vistaCliente(r.pedido),
    pago: r.pedido.estado === 'pendiente' ? proveedor.iniciar(r.pedido, ficha, url.origin) : null
  });
}
