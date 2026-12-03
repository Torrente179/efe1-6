// Archivos de un pedido tal como están en el almacén (requiere sesión): los apuntados en el
// pedido, con su estado, y lo que haya guardado sin apuntar (subidas que no se confirmaron).
import { GALLETA, sesionValida } from '../../../../../../servidor/seguridad.js';
import { leerPedido, archivosEnAlmacen, subidaDirectaDisponible } from '../../../../../../servidor/almacen.js';
import { reglaArchivo } from '../../../../../../servidor/pedidos.js';
import { json, fallo } from '../../../../../../servidor/respuestas.js';

export const prerender = false;

export async function GET({ cookies, params }) {
  if (!(await sesionValida(cookies.get(GALLETA)?.value))) return fallo(401, 'sesion', 'Entra al panel.');
  const pedido = await leerPedido(params.id);
  if (!pedido) return fallo(404, 'no-encontrado', 'No existe ese pedido.');

  const enR2 = subidaDirectaDisponible();
  const real = await archivosEnAlmacen(pedido.id).catch(() => null);
  const apuntados = pedido.archivos || [];
  const base = `/api/panel/pedidos/${pedido.id}/archivos`;

  // Cada archivo apuntado se busca en su versión: las demás versiones de ese nombre no cuentan
  const esElApuntado = (f, a) => f.nombre === a.nombre && f.version === (a.version || '');
  const archivos = apuntados.map((a) => {
    const guardado = real ? real.firmes.find((f) => esElApuntado(f, a)) : null;
    let estado = 'ok';
    if (!real) estado = 'sin-comprobar';
    else if (!guardado) estado = 'falta';
    else if (guardado.bytes !== a.bytes || (a.etag && guardado.etag && guardado.etag !== a.etag)) estado = 'alterado';
    return {
      nombre: a.nombre,
      tipo: a.tipo,
      bytes: a.bytes,
      estado,
      // En R2 la descarga sale directamente del bucket con un enlace que caduca enseguida
      descarga: reglaArchivo(a.nombre) ? `${base}/${a.nombre}${enR2 ? '?directa=1' : ''}` : ''
    };
  });

  const sinApuntar = real
    ? [
        ...real.firmes.filter((f) => !apuntados.some((a) => esElApuntado(f, a))).map((f) => ({ nombre: f.nombre, bytes: f.bytes, lugar: 'archivos' })),
        ...real.entrada.map((f) => ({ nombre: f.nombre, bytes: f.bytes, lugar: 'entrada' }))
      ]
    : [];

  return json({ almacen: enR2 ? 'r2' : 'disco', comprobado: !!real, archivos, sinApuntar });
}
