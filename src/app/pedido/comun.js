// Lo que comparten las páginas del pedido

// El número y la ficha del pedido viajan detrás de #, que no se envía al servidor
export function pedidoDeLaDireccion() {
  const q = new URLSearchParams(location.hash.slice(1));
  return { id: q.get('pedido') || '', ficha: q.get('ficha') || '' };
}

export const rastro = ({ id, ficha }) => `#pedido=${encodeURIComponent(id)}&ficha=${encodeURIComponent(ficha)}`;

export async function estadoDelPedido({ id, ficha }) {
  if (!/^PA-[A-Z0-9]{8}$/.test(id) || !ficha) return null;
  const r = await fetch(`/api/pedidos/${id}`, { headers: { 'x-ficha': ficha } });
  return r.ok ? r.json() : null;
}

export function dinero(importe) {
  if (!importe || importe.total == null) return 'Sin precio todavía';
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: importe.moneda, maximumFractionDigits: 0 }).format(importe.total);
}
