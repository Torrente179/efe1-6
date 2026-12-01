// Lo que la página de pedido necesita saber antes de enseñar el formulario
import tienda from '../../contenido/tienda.json';
import { pedidosDisponibles, modoPrueba } from '../../servidor/entorno.js';
import { proveedorDePago } from '../../servidor/pagos.js';
import { importe } from '../../servidor/pedidos.js';
import { json } from '../../servidor/respuestas.js';

export const prerender = false;

export function GET() {
  const proveedor = proveedorDePago();
  return json({
    disponible: pedidosDisponibles(),
    prueba: modoPrueba(),
    pago: proveedor ? proveedor.id : null,
    pais: tienda.pais,
    importe: importe(),
    politicaDatos: typeof tienda.politicaDatos === 'string' ? tienda.politicaDatos : ''
  });
}
