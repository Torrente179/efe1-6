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
        body: JSON.stringify({ pedido: ref.id, ficha: ref.ficha, resultado: b.dataset.resultado })
      });
      const datos = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(datos.mensaje || 'No se pudo registrar el pago.');
      if (datos.estado === 'pagado') { location.href = '/pedido/gracias' + rastro(ref); return; }
      estado.textContent = 'El pago fue rechazado. Puedes intentarlo otra vez.';
    } catch (e) {
      estado.textContent = e.message;
    }
    for (const x of botones.querySelectorAll('button')) x.disabled = false;
  });
}
