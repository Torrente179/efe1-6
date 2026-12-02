// Subida directa pre-firmada de archivos pesados (activos de imagen a 300 ppp, PDFs y artes
// del modo avanzado) hacia Cloudflare R2 sin pasar los bytes por el servidor de funciones.
// Nota: diseno.json SIEMPRE debe subir por PUT /api/pedidos/[id]/archivos/diseno.json para
// que el servidor ejecute sanearDiseno.

import { pedidosDisponibles } from '../../../../servidor/entorno.js';
import {
  leerPedido,
  actualizarPedido,
  subidaDirectaDisponible,
  urlSubidaDirecta,
  comprobarArchivoDirecto
} from '../../../../servidor/almacen.js';
import { autorizado, reglaArchivo } from '../../../../servidor/pedidos.js';
import { json, fallo, noDisponible, leerJson, mismoOrigen } from '../../../../servidor/respuestas.js';

export const prerender = false;

const MAX_LOTE_ARCHIVOS = 120;

function extraerListaArchivos(cuerpo) {
  if (Array.isArray(cuerpo.archivos)) return cuerpo.archivos.slice(0, MAX_LOTE_ARCHIVOS);
  if (typeof cuerpo.nombre === 'string') {
    return [{ nombre: cuerpo.nombre, tipo: cuerpo.tipo, bytes: cuerpo.bytes }];
  }
  return [];
}

export async function POST({ params, request, url }) {
  if (!pedidosDisponibles()) return noDisponible();
  if (!mismoOrigen(request, url)) return fallo(403, 'origen', 'Petición no admitida.');

  const pedido = await leerPedido(params.id);
  if (!autorizado(pedido, request.headers.get('x-ficha'))) {
    return fallo(404, 'no-encontrado', 'No encontramos ese pedido.');
  }
  if (pedido.estado !== 'pendiente') {
    return fallo(409, 'pedido-cerrado', 'El pedido ya no admite cambios.');
  }

  const cuerpo = await leerJson(request, 128 * 1024);
  if (!cuerpo || typeof cuerpo !== 'object') {
    return fallo(400, 'cuerpo', 'No se pudieron leer los datos de subida.');
  }

  const listaCruda = extraerListaArchivos(cuerpo);

  if (cuerpo.accion === 'confirmar') {
    if (!subidaDirectaDisponible()) {
      return fallo(400, 'sin-subida-directa', 'La subida directa a R2 no está activa en este servidor.');
    }
    const nombresUnicos = [
      ...new Set(
        listaCruda
          .map((item) => (typeof item === 'string' ? item : String(item?.nombre || '')))
          .filter(Boolean)
      )
    ];
    if (!nombresUnicos.length) {
      return json({ ok: true, confirmados: [], archivos: pedido.archivos });
    }

    for (const nombre of nombresUnicos) {
      if (nombre === 'diseno.json') {
        return fallo(400, 'diseno-por-servidor', 'diseno.json debe enviarse directamente al servidor para su saneo.');
      }
      if (!reglaArchivo(nombre)) {
        return fallo(400, 'archivo-no-admitido', `El archivo ${nombre} no forma parte de un pedido.`);
      }
    }

    const verificaciones = await Promise.all(
      nombresUnicos.map(async (nombre) => {
        const regla = reglaArchivo(nombre);
        const info = await comprobarArchivoDirecto(pedido.id, nombre);
        return { nombre, regla, info };
      })
    );

    const confirmados = [];
    for (const { nombre, regla, info } of verificaciones) {
      if (!info) {
        return fallo(404, 'archivo-faltante', `El archivo ${nombre} no se encontró en el almacén.`);
      }
      if (info.bytes <= 0 || info.bytes > regla.max) {
        return fallo(413, 'tamano', `El archivo ${nombre} supera el tamaño permitido.`);
      }
      if (!regla.valido(info.cabecera)) {
        return fallo(422, 'contenido', `El archivo ${nombre} no tiene el formato esperado.`);
      }
      confirmados.push({ nombre, tipo: regla.tipo, bytes: info.bytes });
    }

    const mapaConfirmados = new Map(confirmados.map((a) => [a.nombre, a]));
    const actualizado = await actualizarPedido(pedido.id, (p) => {
      p.archivos = p.archivos.filter((a) => !mapaConfirmados.has(a.nombre)).concat(confirmados);
    });

    return json({
      ok: true,
      confirmados,
      archivos: actualizado ? actualizado.archivos : confirmados
    });
  }

  // Solicitud de URLs pre-firmadas de subida directa (PUT hacia Cloudflare R2)
  const validados = [];
  const vistos = new Set();
  for (const item of listaCruda) {
    const nombre = typeof item === 'string' ? item : String(item?.nombre || '');
    if (!nombre || vistos.has(nombre)) continue;
    vistos.add(nombre);

    if (nombre === 'diseno.json') {
      return fallo(400, 'diseno-por-servidor', 'diseno.json debe enviarse al servidor para ejecutar sanearDiseno.');
    }
    const regla = reglaArchivo(nombre);
    if (!regla) {
      return fallo(400, 'archivo-no-admitido', `El archivo ${nombre} no forma parte de un pedido.`);
    }
    if (item && typeof item === 'object' && item.bytes != null) {
      const nBytes = Number(item.bytes);
      if (!Number.isFinite(nBytes) || nBytes <= 0 || nBytes > regla.max) {
        return fallo(413, 'tamano', `El archivo ${nombre} supera el tamaño permitido.`);
      }
    }
    validados.push({ nombre, regla });
  }

  if (!subidaDirectaDisponible()) {
    return json({ directa: false, urls: [] });
  }

  const urls = validados.map(({ nombre, regla }) => ({
    nombre,
    tipo: regla.tipo,
    max: regla.max,
    url: urlSubidaDirecta(pedido.id, nombre, regla.tipo)
  }));

  return json({ directa: true, urls });
}
