// Descarga de un archivo de un pedido (requiere sesión). Siempre como descarga y con su tipo
// declarado, para que nada de lo que subió un cliente se abra como página en este sitio.
import { GALLETA, sesionValida } from '../../../../../../servidor/seguridad.js';
import { leerPedido, leerArchivo } from '../../../../../../servidor/almacen.js';
import { ARCHIVOS } from '../../../../../../servidor/pedidos.js';
import { fallo } from '../../../../../../servidor/respuestas.js';

export const prerender = false;

export async function GET({ cookies, params }) {
  if (!(await sesionValida(cookies.get(GALLETA)?.value))) return fallo(401, 'sesion', 'Entra al panel.');
  const regla = Object.hasOwn(ARCHIVOS, params.nombre) ? ARCHIVOS[params.nombre] : null;
  const pedido = regla ? await leerPedido(params.id) : null;
  const bytes = pedido ? await leerArchivo(pedido.id, params.nombre) : null;
  if (!bytes) return fallo(404, 'no-encontrado', 'No existe ese archivo.');
  return new Response(bytes, {
    headers: {
      'Content-Type': regla.tipo,
      'Content-Disposition': `attachment; filename="${pedido.id}-${params.nombre}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    }
  });
}
