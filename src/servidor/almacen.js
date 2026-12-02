// Almacén dual transparente de pedidos y archivos:
// - Si Cloudflare R2 está configurado (r2Activo() y PACA_ALMACEN !== 'disco'), persiste en:
//     r2://<bucket>/<prefijo>/pedidos/<id>/pedido.json
//     r2://<bucket>/<prefijo>/pedidos/<id>/archivos/<nombre>
//     r2://<bucket>/<prefijo>/correos/<fecha>-<n>.txt
//     r2://<bucket>/<prefijo>/datos/<nombre>
// - En caso contrario, cae limpiamente a la carpeta local .datos/ en disco.

import { mkdir, readFile, writeFile, readdir, rename } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { almacenForzadoDisco, carpetaDatos, configR2 } from './entorno.js';
import {
  r2Activo,
  firmarUrlR2,
  r2Guardar,
  r2LeerBytes,
  r2LeerTexto,
  r2Cabeza,
  r2ListarClaves
} from './r2.js';

const ID = /^PA-[A-Z0-9]{8}$/;
const NOMBRE_ARCHIVO_SEGURO = /^[A-Za-z0-9._-]{1,120}$/;

const usarR2 = () => r2Activo() && !almacenForzadoDisco();
const raiz = () => resolve(process.cwd(), carpetaDatos());

export const idValido = (id) => typeof id === 'string' && ID.test(id);

function exigirId(id) {
  if (!idValido(id)) throw new Error('Identificador de pedido no válido');
  return id;
}

function exigirNombre(nombre) {
  const texto = String(nombre ?? '');
  if (!NOMBRE_ARCHIVO_SEGURO.test(texto) || texto.includes('..')) {
    throw new Error('Nombre de archivo no válido');
  }
  return texto;
}

const carpetaPedido = (id) => join(raiz(), 'pedidos', exigirId(id));

function prefijoR2() {
  return configR2().prefijo || 'paca';
}

const clavePedidoR2 = (id) => `${prefijoR2()}/pedidos/${exigirId(id)}/pedido.json`;
const claveArchivoR2 = (id, nombre) => `${prefijoR2()}/pedidos/${exigirId(id)}/archivos/${exigirNombre(nombre)}`;
const claveDatoR2 = (nombre) => `${prefijoR2()}/datos/${exigirNombre(nombre)}`;
const claveCorreoR2 = (nombre) => `${prefijoR2()}/correos/${exigirNombre(nombre)}`;

// Escribe en un archivo temporal y lo renombra en disco para evitar escrituras truncadas
async function escribirDisco(ruta, contenido) {
  const temporal = `${ruta}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  await writeFile(temporal, contenido);
  await rename(temporal, ruta);
}

// Cola por pedido para serializar lecturas-modificaciones-escrituras concurrentes en el mismo proceso
const colasPedido = new Map();
function encolarPedido(id, tarea) {
  const previa = colasPedido.get(id) || Promise.resolve();
  const actual = previa.catch(() => {}).then(tarea);
  colasPedido.set(id, actual);
  actual.finally(() => {
    if (colasPedido.get(id) === actual) colasPedido.delete(id);
  });
  return actual;
}

export async function crearPedido(pedido) {
  exigirId(pedido.id);
  const texto = JSON.stringify(pedido, null, 2);
  if (usarR2()) {
    await r2Guardar(clavePedidoR2(pedido.id), texto, 'application/json; charset=utf-8');
    return pedido;
  }
  const carpeta = carpetaPedido(pedido.id);
  await mkdir(join(carpeta, 'archivos'), { recursive: true });
  await escribirDisco(join(carpeta, 'pedido.json'), texto);
  return pedido;
}

export async function leerPedido(id) {
  if (!idValido(id)) return null;
  if (usarR2()) {
    try {
      const texto = await r2LeerTexto(clavePedidoR2(id));
      return texto ? JSON.parse(texto) : null;
    } catch {
      return null;
    }
  }
  try {
    return JSON.parse(await readFile(join(carpetaPedido(id), 'pedido.json'), 'utf8'));
  } catch {
    return null;
  }
}

export function actualizarPedido(id, cambiar) {
  if (!idValido(id)) return Promise.resolve(null);
  return encolarPedido(id, async () => {
    const pedido = await leerPedido(id);
    if (!pedido) return null;
    const nuevo = cambiar(pedido) || pedido;
    const texto = JSON.stringify(nuevo, null, 2);
    if (usarR2()) {
      await r2Guardar(clavePedidoR2(id), texto, 'application/json; charset=utf-8');
    } else {
      await escribirDisco(join(carpetaPedido(id), 'pedido.json'), texto);
    }
    return nuevo;
  });
}

export async function listarPedidos() {
  if (usarR2()) {
    const base = `${prefijoR2()}/pedidos/`;
    let claves = [];
    try {
      claves = await r2ListarClaves(base);
    } catch {
      return [];
    }
    const ids = new Set();
    for (const clave of claves) {
      if (!clave.startsWith(base) || !clave.endsWith('/pedido.json')) continue;
      const resto = clave.slice(base.length);
      const id = resto.split('/')[0];
      if (idValido(id)) ids.add(id);
    }
    const pedidos = (await Promise.all([...ids].map(leerPedido))).filter(Boolean);
    return pedidos.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
  }

  let ids = [];
  try {
    ids = await readdir(join(raiz(), 'pedidos'));
  } catch {
    return [];
  }
  const pedidos = (await Promise.all(ids.filter(idValido).map(leerPedido))).filter(Boolean);
  return pedidos.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
}

// `nombre` ya viene comprobado contra las reglas de archivos admitidos (pedidos.js)
export async function guardarArchivo(id, nombre, bytes, tipo = 'application/octet-stream') {
  if (usarR2()) {
    await r2Guardar(claveArchivoR2(id, nombre), bytes, tipo);
    return;
  }
  const carpeta = join(carpetaPedido(id), 'archivos');
  await mkdir(carpeta, { recursive: true });
  await escribirDisco(join(carpeta, exigirNombre(nombre)), bytes);
}

export async function leerArchivo(id, nombre) {
  if (!idValido(id)) return null;
  let limpio;
  try {
    limpio = exigirNombre(nombre);
  } catch {
    return null;
  }
  if (usarR2()) {
    try {
      return await r2LeerBytes(claveArchivoR2(id, limpio));
    } catch {
      return null;
    }
  }
  try {
    return await readFile(join(carpetaPedido(id), 'archivos', limpio));
  } catch {
    return null;
  }
}

// ---------- Subida directa pre-firmada a Cloudflare R2 ----------
export function subidaDirectaDisponible() {
  return usarR2();
}

export function urlSubidaDirecta(id, nombre, _tipo = 'application/octet-stream') {
  if (!usarR2()) return null;
  // Se firma únicamente el host para admitir PUT desde navegador o clientes HTTP con cualquier
  // cabecera Content-Type válida sin fallar por diferencias menores de formato MIME.
  return firmarUrlR2({
    metodo: 'PUT',
    clave: claveArchivoR2(id, nombre),
    expiraSegundos: 900
  });
}

export async function comprobarArchivoDirecto(id, nombre) {
  if (!usarR2() || !idValido(id)) return null;
  let clave;
  try {
    clave = claveArchivoR2(id, nombre);
  } catch {
    return null;
  }
  const info = await r2Cabeza(clave);
  if (!info || info.bytes <= 0) return null;
  // Leemos solo los primeros 32 bytes para validar la firma mágica sin transferir el archivo entero
  const tope = Math.min(31, info.bytes - 1);
  const cabecera = await r2LeerBytes(clave, { rango: `bytes=0-${tope}` });
  return {
    bytes: info.bytes,
    tipo: info.tipo,
    etag: info.etag,
    cabecera: cabecera || new Uint8Array(0)
  };
}

// ---------- Datos sueltos del servidor ----------
export async function leerDato(nombre) {
  const limpio = exigirNombre(nombre);
  if (usarR2()) {
    try {
      return ((await r2LeerTexto(claveDatoR2(limpio))) || '').trim();
    } catch {
      return '';
    }
  }
  try {
    return (await readFile(join(raiz(), limpio), 'utf8')).trim();
  } catch {
    return '';
  }
}

export async function guardarDato(nombre, valor) {
  const limpio = exigirNombre(nombre);
  if (usarR2()) {
    await r2Guardar(claveDatoR2(limpio), String(valor), 'text/plain; charset=utf-8');
    return;
  }
  await mkdir(raiz(), { recursive: true });
  await escribirDisco(join(raiz(), limpio), String(valor));
}

let cuentaCorreos = 0;
export async function guardarCorreo(texto) {
  const nombre = `${new Date().toISOString().replace(/[:.]/g, '-')}-${++cuentaCorreos}.txt`;
  if (usarR2()) {
    await r2Guardar(claveCorreoR2(nombre), String(texto), 'text/plain; charset=utf-8');
    return nombre;
  }
  const carpeta = join(raiz(), 'correos');
  await mkdir(carpeta, { recursive: true });
  await escribirDisco(join(carpeta, nombre), String(texto));
  return nombre;
}
