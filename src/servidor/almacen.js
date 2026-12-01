// Almacén de pedidos. Esta versión guarda en una carpeta del equipo (modo de prueba):
//   <datos>/pedidos/<id>/pedido.json      el pedido
//   <datos>/pedidos/<id>/archivos/<nombre> los archivos del diseño
//   <datos>/correos/<fecha>-<n>.txt        los correos que se habrían enviado
// Para vender hará falta otra versión con la misma interfaz sobre una base de datos y un
// almacén de archivos (en Vercel, Postgres y Blob): en sus servidores no se puede escribir
// en disco.

import { mkdir, readFile, writeFile, readdir, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { carpetaDatos } from './entorno.js';

const ID = /^PA-[A-Z0-9]{8}$/;
const raiz = () => resolve(process.cwd(), carpetaDatos());
const carpetaPedido = (id) => {
  if (!ID.test(id)) throw new Error('Identificador de pedido no válido');
  return join(raiz(), 'pedidos', id);
};

// Escribe en un archivo temporal y lo renombra, para no dejar un pedido a medias
async function escribir(ruta, contenido) {
  const temporal = `${ruta}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporal, contenido);
  await rename(temporal, ruta);
}

export const idValido = (id) => typeof id === 'string' && ID.test(id);

export async function crearPedido(pedido) {
  const carpeta = carpetaPedido(pedido.id);
  await mkdir(join(carpeta, 'archivos'), { recursive: true });
  await escribir(join(carpeta, 'pedido.json'), JSON.stringify(pedido, null, 2));
  return pedido;
}

export async function leerPedido(id) {
  if (!idValido(id)) return null;
  try {
    return JSON.parse(await readFile(join(carpetaPedido(id), 'pedido.json'), 'utf8'));
  } catch {
    return null;
  }
}

export async function actualizarPedido(id, cambiar) {
  const pedido = await leerPedido(id);
  if (!pedido) return null;
  const nuevo = cambiar(pedido) || pedido;
  await escribir(join(carpetaPedido(id), 'pedido.json'), JSON.stringify(nuevo, null, 2));
  return nuevo;
}

export async function listarPedidos() {
  let ids = [];
  try { ids = await readdir(join(raiz(), 'pedidos')); } catch { return []; }
  const pedidos = (await Promise.all(ids.filter(idValido).map(leerPedido))).filter(Boolean);
  return pedidos.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
}

// `nombre` ya viene comprobado contra la lista de archivos admitidos (pedidos.js)
export async function guardarArchivo(id, nombre, bytes) {
  const carpeta = join(carpetaPedido(id), 'archivos');
  await mkdir(carpeta, { recursive: true });
  await escribir(join(carpeta, nombre), bytes);
}

export async function leerArchivo(id, nombre) {
  try {
    return await readFile(join(carpetaPedido(id), 'archivos', nombre));
  } catch {
    return null;
  }
}

// ---------- Datos sueltos del servidor ----------
export async function leerDato(nombre) {
  try { return (await readFile(join(raiz(), nombre), 'utf8')).trim(); } catch { return ''; }
}

export async function guardarDato(nombre, valor) {
  await mkdir(raiz(), { recursive: true });
  await escribir(join(raiz(), nombre), valor);
}

let cuentaCorreos = 0;
export async function guardarCorreo(texto) {
  const carpeta = join(raiz(), 'correos');
  await mkdir(carpeta, { recursive: true });
  const nombre = `${new Date().toISOString().replace(/[:.]/g, '-')}-${++cuentaCorreos}.txt`;
  await escribir(join(carpeta, nombre), texto);
  return nombre;
}
