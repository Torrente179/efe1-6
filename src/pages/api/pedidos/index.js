// Crea un pedido pendiente de pago. El precio lo pone el servidor, nunca el navegador: el de
// aquí es provisional y el firme sale del diseño guardado (POST /api/pedidos/<id>/pago).
import { pedidosDisponibles, modoPrueba } from '../../../servidor/entorno.js';
import { subidaDirectaDisponible } from '../../../servidor/almacen.js';
import { proveedorDePago } from '../../../servidor/pagos.js';
import { validarPedido, nuevoPedido, importe, ARCHIVOS } from '../../../servidor/pedidos.js';
import { json, fallo, noDisponible, leerJson, mismoOrigen } from '../../../servidor/respuestas.js';

export const prerender = false;

export async function POST({ request, url }) {
  if (!pedidosDisponibles()) return noDisponible();
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const proveedor = proveedorDePago();
  if (!proveedor) return noDisponible();
  // Con una pasarela de verdad no se puede cobrar sin precio
  if (importe().total == null && !modoPrueba()) return fallo(503, 'sin-precio', 'Falta fijar el precio de la agenda.');

  const cuerpo = await leerJson(request);
  if (!cuerpo) return fallo(400, 'cuerpo', 'No se pudieron leer los datos del pedido.');
  const { errores, cliente, envio, diseno } = validarPedido(cuerpo);
  if (Object.keys(errores).length) return fallo(422, 'datos', 'Revisa los datos marcados.', { errores });

  const { pedido, ficha } = await nuevoPedido({ cliente, envio, diseno });
  return json({
    id: pedido.id,
    ficha,
    importe: pedido.importe,
    archivos: Object.keys(ARCHIVOS),
    subidaDirecta: subidaDirectaDisponible()
  }, 201);
}
