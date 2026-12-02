// Pago simulado: aprueba o rechaza el pago de un pedido en modo de prueba
import { pedidoDeLaDireccion, estadoDelPedido, rastro, dinero } from './comun.js';

const $ = (s) => document.querySelector(s);
const estado = $('#pp-estado');
const botones = $('#pp-botones');
const ref = pedidoDeLaDireccion();
const pedido = await estadoDelPedido(ref).catch(() => null);

if (!pedido) {
  estado.textContent = 'No encontramos ese pedido, o este sitio no está en modo de prueba.';
} else if (pedido.estado === 'pagado') {
  location.replace('/pedido/gracias' + rastro(ref));
} else {
  $('#pp-id').textContent = pedido.id;
  $('#pp-nombre').textContent = pedido.nombre;
  // Lo que esta página enseña es lo que la pasarela de prueba «cobra»: viaja con el pago y el
  // servidor lo compara con el total que sale del diseño guardado
  let total = pedido.importe ? pedido.importe.total : null;
  $('#pp-total').textContent = dinero(pedido.importe);
  $('#pp-datos').hidden = false;
  botones.hidden = false;
  botones.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-resultado]');
    if (!b) return;
    for (const x of botones.querySelectorAll('button')) x.disabled = true;
    estado.textContent = 'Registrando el pago…';
    try {
      const r = await fetch('/api/pagos/simulado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pedido: ref.id, ficha: ref.ficha, resultado: b.dataset.resultado, total })
      });
      const datos = await r.json().catch(() => ({}));
      if (r.status === 409 && datos.error === 'importe' && datos.pedido && datos.pedido.importe) {
        // El total del pedido no era el que se enseñaba: se enseña el bueno y no se da por pagado
        total = datos.pedido.importe.total;
        $('#pp-total').textContent = dinero(datos.pedido.importe);
        throw new Error(`El total del pedido es ${dinero(datos.pedido.importe)}. Revísalo y aprueba el pago otra vez.`);
      }
      if (!r.ok) throw new Error(datos.mensaje || 'No se pudo registrar el pago.');
      if (datos.estado === 'pagado') { location.href = '/pedido/gracias' + rastro(ref); return; }
      estado.textContent = 'El pago fue rechazado. Puedes intentarlo otra vez.';
    } catch (e) {
      estado.textContent = e.message;
    }
    for (const x of botones.querySelectorAll('button')) x.disabled = false;
  });
}
