// Subida directa de los archivos pesados de un pedido (imágenes a 300 ppp, PDF y artes del modo
// avanzado) a Cloudflare R2, sin que los bytes pasen por el servidor de funciones.
//
//   POST { archivos: [{ nombre, bytes, sha256 }] }
//     → { directa: true, urls: [{ nombre, url, metodo, cabeceras, caducaEn }] }
//     Cada URL sirve para subir exactamente ese archivo (tipo, tamaño y huella van en la firma),
//     una sola vez y durante poco tiempo: se piden justo antes de usarlas.
//   POST { accion: 'confirmar', archivos: [{ nombre, bytes, sha256 }] }
//     → { ok: true, confirmados: [...] }
//     El servidor comprueba lo subido y lo pasa a los archivos firmes del pedido.
//
// `sha256` es la huella del contenido en base64. diseno.json no sube por aquí: va siempre por
// PUT /api/pedidos/<id>/archivos/diseno.json, donde el servidor lo sanea, y va el primero,
// porque de él sale qué archivos admite el pedido.

import { pedidosDisponibles } from '../../../../servidor/entorno.js';
import { leerPedido, subidaDirectaDisponible } from '../../../../servidor/almacen.js';
import { autorizado, pedirSubida, confirmarSubida, FALLOS } from '../../../../servidor/pedidos.js';
import { json, fallo, falloDe, noDisponible, leerJson, mismoOrigen } from '../../../../servidor/respuestas.js';

export const prerender = false;

// Las URL caducan enseguida: no tiene sentido pedir muchas de una vez
const MAX_LOTE = 8;

export async function POST({ params, request, url }) {
  if (!pedidosDisponibles()) return noDisponible();
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');

  const pedido = await leerPedido(params.id);
  if (!autorizado(pedido, request.headers.get('x-ficha'))) {
    return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  }

  const cuerpo = await leerJson(request, 32 * 1024);
  if (!cuerpo || typeof cuerpo !== 'object' || !Array.isArray(cuerpo.archivos) || !cuerpo.archivos.length) {
    return fallo(400, 'cuerpo', 'No se pudieron leer los datos de subida.');
  }
  if (cuerpo.archivos.length > MAX_LOTE) {
    return fallo(400, 'lote', `Como mucho ${MAX_LOTE} archivos por petición.`);
  }
  if (!subidaDirectaDisponible()) {
    // Con el almacén en disco los archivos van por PUT /api/pedidos/<id>/archivos/<nombre>
    return cuerpo.accion === 'confirmar'
      ? fallo(400, 'sin-subida-directa', 'La subida directa no está activa en este servidor.')
      : json({ directa: false, urls: [] });
  }

  if (cuerpo.accion === 'confirmar') {
    const r = await confirmarSubida(pedido, cuerpo.archivos);
    if (r.error) return falloDe(FALLOS, r, { nombre: r.nombre || '' });
    return json({ ok: true, confirmados: r.confirmados });
  }

  const r = await pedirSubida(pedido, cuerpo.archivos);
  if (r.error) return falloDe(FALLOS, r, { nombre: r.nombre || '' });
  return json({ directa: true, urls: r.urls });
}
