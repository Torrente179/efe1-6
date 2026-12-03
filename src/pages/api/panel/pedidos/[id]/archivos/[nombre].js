// Descarga de un archivo de un pedido (requiere sesión). Siempre como descarga y con su tipo
// declarado, para que nada de lo que subió un cliente se abra como página en este sitio.
//
// Solo se entregan archivos apuntados en el pedido, en la versión apuntada, y solo si lo que hay
// en el almacén sigue siendo aquello (mismo tamaño y mismo ETag; en disco, mismo SHA-256). Con ?directa=1 y el almacén en R2 no pasan los bytes
// por el servidor: se responde con una redirección a un enlace del bucket que caduca enseguida.
import { GALLETA, sesionValida } from '../../../../../../servidor/seguridad.js';
import { leerPedido, abrirArchivo, estadoArchivo, subidaDirectaDisponible, urlDescargaDirecta } from '../../../../../../servidor/almacen.js';
import { reglaArchivo } from '../../../../../../servidor/pedidos.js';
import { fallo } from '../../../../../../servidor/respuestas.js';

export const prerender = false;

const ALTERADO = 'El archivo del almacén no es el que se apuntó en el pedido.';

export async function GET({ cookies, params, url }) {
  if (!(await sesionValida(cookies.get(GALLETA)?.value))) return fallo(401, 'sesion', 'Entra al panel.');
  const regla = reglaArchivo(params.nombre);
  const pedido = regla ? await leerPedido(params.id) : null;
  const apuntado = pedido ? (pedido.archivos || []).find((a) => a.nombre === params.nombre) : null;
  if (!apuntado) return fallo(404, 'no-encontrado', 'No existe ese archivo.');

  if (url.searchParams.get('directa') === '1' && subidaDirectaDisponible()) {
    const estado = await estadoArchivo(pedido.id, apuntado.nombre, apuntado);
    if (estado === 'falta') return fallo(404, 'no-encontrado', 'No existe ese archivo.');
    if (estado !== 'ok') return fallo(409, 'alterado', ALTERADO);
    return new Response(null, {
      status: 302,
      headers: {
        Location: urlDescargaDirecta(pedido.id, apuntado.nombre, regla.tipo, apuntado),
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer'
      }
    });
  }

  const abierto = await abrirArchivo(pedido.id, apuntado.nombre, apuntado);
  if (!abierto) {
    const estado = await estadoArchivo(pedido.id, apuntado.nombre, apuntado);
    return estado === 'alterado' ? fallo(409, 'alterado', ALTERADO) : fallo(404, 'no-encontrado', 'No existe ese archivo.');
  }
  const cabeceras = {
    'Content-Type': regla.tipo,
    'Content-Disposition': `attachment; filename="${pedido.id}-${apuntado.nombre}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  };
  if (abierto.bytes != null) cabeceras['Content-Length'] = String(abierto.bytes);
  return new Response(abierto.cuerpo, { headers: cabeceras });
}
