// Pago simulado: solo existe en modo de prueba. Hace lo que hará el aviso de una pasarela de
// verdad: decir cuánto se cobró y pedir que el pedido se marque como pagado, lo que envía los
// correos. Aquí «lo cobrado» es el total que enseñó la página de pago (`total`).
import { modoPrueba } from '../../../servidor/entorno.js';
import { leerPedido, actualizarPedido } from '../../../servidor/almacen.js';
import { autorizado, marcarPagado, vistaCliente, FALLOS } from '../../../servidor/pedidos.js';
import { json, fallo, falloDe, leerJson, mismoOrigen } from '../../../servidor/respuestas.js';

export const prerender = false;

export async function POST({ request, url }) {
  if (!modoPrueba()) return fallo(404, 'no-encontrado', 'No existe.');
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');
  const cuerpo = await leerJson(request);
  const pedido = cuerpo ? await leerPedido(cuerpo.pedido) : null;
  if (!autorizado(pedido, cuerpo?.ficha)) return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  if (cuerpo.resultado === 'rechazado') {
    const p = await actualizarPedido(pedido.id, (x) => { if (x.estado === 'pendiente') x.intentos = (x.intentos || 0) + 1; });
    return json({ ...vistaCliente(p), rechazado: true });
  }
  const total = Number(cuerpo.total);
  if (!Number.isFinite(total)) return fallo(400, 'cuerpo', 'Falta el total que se va a pagar.');
  // marcarPagado no da el pedido por pagado sin diseño ni si el total no es el que sale de él
  const r = await marcarPagado(pedido.id, { proveedor: 'simulado', referencia: `PRUEBA-${Date.now()}`, importe: total }, url.origin);
  if (r.error) return falloDe(FALLOS, r, r.pedido ? { pedido: vistaCliente(r.pedido) } : {});
  return json(vistaCliente(r.pedido));
}
