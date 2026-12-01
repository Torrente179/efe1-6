// Confirmación del pedido: lo que el cliente ve al volver del pago
import { pedidoDeLaDireccion, estadoDelPedido, rastro, dinero } from './comun.js';

const $ = (s) => document.querySelector(s);
const ref = pedidoDeLaDireccion();
const [pedido, tienda] = await Promise.all([
  estadoDelPedido(ref).catch(() => null),
  fetch('/api/tienda').then((r) => (r.ok ? r.json() : null)).catch(() => null)
]);

if (!pedido) {
  $('#gr-texto').textContent = 'No encontramos ese pedido. Si acabas de pagar, revisa tu correo: ahí llega la confirmación.';
} else {
  $('#gr-id').textContent = pedido.id;
  $('#gr-agenda').textContent = pedido.diseno.nombre ? `Agenda 2027 de ${pedido.diseno.nombre}` : 'Agenda 2027';
  $('#gr-ciudad').textContent = pedido.ciudad;
  $('#gr-total').textContent = dinero(pedido.importe);
  $('#gr-datos').hidden = false;
  if (pedido.estado === 'pagado') {
    $('#gr-titulo').textContent = 'Pedido recibido';
    $('#gr-texto').textContent = `Gracias, ${pedido.nombre}. Te enviamos la confirmación a ${pedido.correo}. Ahora imprimimos y encuadernamos tu agenda, y te escribimos cuando salga hacia tu dirección.`;
  } else {
    $('#gr-titulo').textContent = 'Pedido pendiente de pago';
    $('#gr-texto').textContent = 'El pedido está creado, pero el pago no se ha completado.';
    if (tienda && tienda.pago === 'simulado') {
      const pagar = $('#gr-pagar');
      pagar.href = '/pago-prueba' + rastro(ref);
      pagar.hidden = false;
    }
  }
}
