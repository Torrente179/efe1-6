// Reglas de un pedido: qué datos se aceptan, qué archivos (fijos, activos de imagen a 300 ppp
// y artes por sección del modo avanzado), cálculo autoritativo de importe según materiales y
// avisos de pago con desglose completo.
//
// El precio lo pone siempre el servidor y sale de lo que se va a fabricar: los materiales y el
// diseño ya saneado que está guardado en el almacén. Del navegador no se acepta ni el importe ni
// si la portada lleva lámina dorada, y que una portada venga del modo avanzado solo cuenta si
// su archivo está de verdad en el almacén. El importe se recalcula al recibir el diseño, al
// cerrar el pedido para pagar y otra vez al confirmar el pago.

import tienda from '../contenido/tienda.json' with { type: 'json' };
import departamentos from '../contenido/departamentos.json' with { type: 'json' };
import {
  crearPedido,
  leerPedido,
  actualizarPedido,
  guardarArchivo,
  leerArchivo,
  estadoArchivo,
  urlSubidaDirecta,
  comprobarArchivoDirecto,
  fijarArchivoDirecto,
  descartarEntrada
} from './almacen.js';
import { nuevoId, nuevaFicha, iguales, resumen } from './seguridad.js';
import { enviarCorreo } from './correo.js';
import { correoPedidos } from './entorno.js';
import { sanearDiseno } from '../comun/sanear-diseno.js';
import {
  normalizarMateriales,
  calcularGeometria,
  calcularImporte,
  disenoLlevaOro,
  infoMateriales
} from '../comun/materiales.js';

const MB = 1024 * 1024;
const empieza = (bytes, firma) => bytes && bytes.byteLength >= firma.length && firma.every((v, i) => bytes[i] === v);

const esPdf = (b) => empieza(b, [0x25, 0x50, 0x44, 0x46, 0x2d]);
const esPng = (b) => empieza(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const esJpeg = (b) => empieza(b, [0xff, 0xd8, 0xff]);
const esWebp = (b) =>
  Boolean(b && b.byteLength >= 12 && empieza(b, [0x52, 0x49, 0x46, 0x46]) && empieza(b.subarray(8, 12), [0x57, 0x45, 0x42, 0x50]));

const PATRON_ACTIVO_IMAGEN = /^activo-(img_[a-f0-9]{16,40})\.(jpg|png|webp)$/;
const PATRON_ARTE_AVANZADO = /^avanzado-(portada|paginas|mes|dia|notas|m(?:[0-9]|1[01]))\.(png|pdf|designcraft)$/;
const SHA256_BASE64 = /^[A-Za-z0-9+/]{43}=$/;
const SUPERFICIES = ['portada', 'paginas', 'mes', 'dia', 'notas'];

// Topes por pedido, para que una ficha no sirva para llenar el almacén
const MAX_ACTIVOS = 200;
export const MAX_ARCHIVOS_PEDIDO = 260;
export const MAX_BYTES_PEDIDO = 1536 * MB;
// Veces que un mismo pedido puede recibir su diseno.json
export const MAX_VECES_DISENO = 24;
// Archivos que valen como arte de imprenta de una portada hecha en el modo avanzado
const ARTES_DE_PORTADA = ['portada.pdf', 'avanzado-portada.pdf', 'portada.png', 'avanzado-portada.png'];

const ARCHIVOS_FIJOS = {
  'diseno.json': {
    tipo: 'application/json',
    max: 30 * MB,
    valido: (b) => {
      try {
        JSON.parse(new TextDecoder().decode(b));
        return true;
      } catch {
        return false;
      }
    }
  },
  'portada.pdf': { tipo: 'application/pdf', max: 30 * MB, valido: esPdf },
  'portada.png': { tipo: 'image/png', max: 15 * MB, valido: esPng },
  'portada-fondo.jpg': { tipo: 'image/jpeg', max: 15 * MB, valido: esJpeg },
  'portada.designcraft': { tipo: 'application/octet-stream', max: 40 * MB, valido: (b) => Boolean(b && b.byteLength > 0) }
};

export function reglaArchivo(nombre) {
  if (typeof nombre !== 'string' || !nombre) return null;
  if (Object.hasOwn(ARCHIVOS_FIJOS, nombre)) return ARCHIVOS_FIJOS[nombre];

  const mActivo = PATRON_ACTIVO_IMAGEN.exec(nombre);
  if (mActivo) {
    const ext = mActivo[2];
    if (ext === 'jpg') return { tipo: 'image/jpeg', max: 20 * MB, valido: esJpeg };
    if (ext === 'png') return { tipo: 'image/png', max: 20 * MB, valido: esPng };
    if (ext === 'webp') return { tipo: 'image/webp', max: 20 * MB, valido: esWebp };
  }

  const mAvanzado = PATRON_ARTE_AVANZADO.exec(nombre);
  if (mAvanzado) {
    const ext = mAvanzado[2];
    if (ext === 'png') return { tipo: 'image/png', max: 25 * MB, valido: esPng };
    if (ext === 'pdf') return { tipo: 'application/pdf', max: 35 * MB, valido: esPdf };
    if (ext === 'designcraft') {
      return { tipo: 'application/octet-stream', max: 40 * MB, valido: (b) => Boolean(b && b.byteLength > 0) };
    }
  }

  return null;
}

// Proxy compatible con `Object.hasOwn(ARCHIVOS, nombre)` y `ARCHIVOS[nombre]` en rutas existentes,
// manteniendo `Object.keys(ARCHIVOS)` con la lista base de archivos fijos.
export const ARCHIVOS = new Proxy(ARCHIVOS_FIJOS, {
  get(objetivo, prop) {
    if (typeof prop === 'string') {
      if (Object.hasOwn(objetivo, prop)) return objetivo[prop];
      const dinamica = reglaArchivo(prop);
      if (dinamica) return dinamica;
    }
    return Reflect.get(objetivo, prop);
  },
  has(objetivo, prop) {
    if (typeof prop === 'string' && reglaArchivo(prop)) return true;
    return Reflect.has(objetivo, prop);
  },
  getOwnPropertyDescriptor(objetivo, prop) {
    if (Object.hasOwn(objetivo, prop)) {
      return Reflect.getOwnPropertyDescriptor(objetivo, prop);
    }
    if (typeof prop === 'string') {
      const dinamica = reglaArchivo(prop);
      if (dinamica) {
        return { value: dinamica, writable: false, enumerable: true, configurable: true };
      }
    }
    return undefined;
  }
});

const limpio = (v, max) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

export function importe(materiales = null, llevaOro = false) {
  const mat = normalizarMateriales(materiales);
  return calcularImporte(mat, Boolean(llevaOro), tienda);
}

function construirFichaMateriales(materialesEntrada, llevaOro, lomoTexto = '') {
  const materiales = normalizarMateriales(materialesEntrada);
  const info = infoMateriales(materiales);
  const geo = calcularGeometria(materiales);
  return {
    materiales,
    resumenMateriales: info.resumenCorto,
    lomo: geo.tieneLomo ? limpio(lomoTexto, 60) : '',
    llevaOro: Boolean(llevaOro),
    geometria: {
      totalPaginas: geo.totalPaginas,
      hojas: geo.hojas,
      tacoMm: geo.tacoMm,
      lomoMm: geo.lomoMm,
      tieneLomo: geo.tieneLomo
    }
  };
}

// Devuelve los datos ya limpios y, por campo, lo que hay que corregir
export function validarPedido(cuerpo) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  const errores = {};
  const cliente = {
    nombre: limpio(c.cliente?.nombre, 80),
    correo: limpio(c.cliente?.correo, 120).toLowerCase(),
    celular: limpio(c.cliente?.celular, 24)
  };
  const envio = {
    departamento: limpio(c.envio?.departamento, 40),
    ciudad: limpio(c.envio?.ciudad, 80),
    direccion: limpio(c.envio?.direccion, 160),
    detalle: limpio(c.envio?.detalle, 120),
    notas: limpio(c.envio?.notas, 300)
  };
  if (cliente.nombre.length < 3) errores.nombre = 'Escribe tu nombre y apellido.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cliente.correo)) errores.correo = 'Revisa el correo: ahí te confirmamos el pedido.';
  const cifras = cliente.celular.replace(/\D/g, '');
  if (cifras.length < 7 || cifras.length > 15) errores.celular = 'Escribe un número de celular.';
  if (!departamentos.includes(envio.departamento)) errores.departamento = 'Elige el departamento.';
  if (envio.ciudad.length < 2) errores.ciudad = 'Escribe la ciudad o el municipio.';
  if (envio.direccion.length < 5) errores.direccion = 'Escribe la dirección de entrega.';
  if (c.consentimiento !== true) errores.consentimiento = 'Necesitamos tu autorización para usar estos datos en el pedido.';

  const d = c.diseno && typeof c.diseno === 'object' ? c.diseno : {};
  // Los materiales los elige el cliente; el precio que sale de ellos lo pone el servidor.
  // Aquí todavía no hay diseño: si la portada lleva lámina dorada se sabrá al recibirlo, así que
  // lo que diga el navegador (`llevaOro`) no se mira y solo cuenta el estampado de los materiales.
  const matCrudos = c.materiales || d.materiales || null;
  const llevaOro = disenoLlevaOro({ materiales: matCrudos }, { portadaAvanzadaVerificada: false });
  const fichaMat = construirFichaMateriales(matCrudos, llevaOro, d.lomo ?? c.lomo ?? '');

  const diseno = {
    codigo: limpio(d.codigo, 24),
    nombre: limpio(d.nombre, 24),
    versiculo: limpio(d.versiculo, 80),
    fechas: Math.max(0, Math.min(400, Number(d.fechas) | 0)),
    // Lo que dice el navegador queda aparte: `portada` solo pasa a 'avanzado' cuando el
    // servidor ve su archivo en el almacén (cerrarPedido)
    portadaDeclarada: d.portada === 'avanzado' ? 'avanzado' : 'mesa',
    portada: 'mesa',
    ...fichaMat
  };
  return { errores, cliente, envio, diseno };
}

export async function nuevoPedido({ cliente, envio, diseno }) {
  // La ficha se entrega al navegador del cliente y aquí solo queda su resumen: quien lea el
  // almacén no puede hacerse pasar por el cliente
  const ficha = nuevaFicha();
  const fichaMat = construirFichaMateriales(diseno?.materiales, diseno?.llevaOro, diseno?.lomo);
  // Importe provisional: el firme se calcula con el diseño guardado (aplicarDiseno)
  const imp = importe(fichaMat.materiales, fichaMat.llevaOro);

  // crearPedido no pisa un pedido que ya exista: si el número estaba cogido se prueba con otro
  let pedido = null;
  for (let intento = 0; intento < 6 && !pedido; intento++) {
    pedido = await crearPedido({
      id: nuevoId(),
      fichaResumen: resumen(ficha),
      estado: 'pendiente',
      creado: new Date().toISOString(),
      cerrado: null,
      pagado: null,
      cliente,
      envio,
      materiales: fichaMat.materiales,
      importe: imp,
      diseno: {
        ...diseno,
        ...fichaMat
      },
      archivos: [],
      pago: null
    });
  }
  if (!pedido) throw new Error('No se pudo reservar un número de pedido.');
  return { pedido, ficha };
}

export const autorizado = (pedido, ficha) =>
  !!pedido && typeof ficha === 'string' && ficha.length > 0 && iguales(resumen(ficha), pedido.fichaResumen);

// Lo que puede ver quien tiene la ficha del pedido
export const vistaCliente = (p) => ({
  id: p.id,
  estado: p.estado,
  creado: p.creado,
  cerrado: p.cerrado || null,
  pagado: p.pagado,
  importe: p.importe,
  // Con esto el navegador sabe qué le falta por enviar si retoma un pedido a medias
  archivos: (p.archivos || []).map((a) => ({ nombre: a.nombre, bytes: a.bytes, sha256: a.sha256 || '' })),
  materiales: p.materiales || p.diseno?.materiales || null,
  nombre: p.cliente.nombre,
  correo: p.cliente.correo,
  ciudad: p.envio.ciudad,
  diseno: {
    nombre: p.diseno.nombre,
    codigo: p.diseno.codigo,
    resumenMateriales: p.diseno.resumenMateriales || ''
  }
});

// Lo que se le dice a quien envía cuando algo de lo de abajo no pasa: [estado HTTP, mensaje]
export const FALLOS = {
  'archivo-no-admitido': [400, 'Ese archivo no forma parte de un pedido.'],
  'archivo-no-esperado': [400, 'El diseño de este pedido no usa ese archivo.'],
  'diseno-por-servidor': [400, 'El diseño se envía al servidor, no al almacén.'],
  huella: [400, 'Falta el tamaño o la huella del archivo.'],
  'archivo-faltante': [404, 'Ese archivo todavía no ha llegado al almacén.'],
  'no-encontrado': [404, 'No encontramos ese pedido.'],
  'falta-diseno': [409, 'Antes de los archivos hay que enviar el diseño del pedido.'],
  'pedido-cerrado': [409, 'El pedido ya no admite cambios.'],
  distinto: [409, 'Lo que llegó al almacén no es el archivo anunciado. Hay que enviarlo de nuevo.'],
  'sin-diseno': [409, 'Al pedido le falta el diseño. Vuelve a hacerlo desde tu agenda.'],
  'diseno-alterado': [409, 'No se pudo comprobar el diseño guardado. Vuelve a hacer el pedido desde tu agenda.'],
  'faltan-archivos': [409, 'Faltan imágenes del diseño por enviar.'],
  importe: [409, 'El total del pedido no coincide con el del pago. Revísalo antes de pagar.'],
  tamano: [413, 'El archivo pesa demasiado.'],
  demasiados: [413, 'El pedido ya tiene todos los archivos que admite.'],
  contenido: [422, 'El archivo no tiene el formato esperado.']
};

// ---------- El diseño guardado manda ----------

// Qué archivos puede necesitar un diseño ya saneado: las imágenes que nombra por `assetId` y las
// secciones con arte del modo avanzado. Solo esos (y los fijos) se aceptan en el pedido.
function esperadosDe(diseno) {
  const activos = new Set();
  const obligatorios = new Set();
  const revisar = (lista) => {
    for (const el of Array.isArray(lista) ? lista : []) {
      if (!el || typeof el.assetId !== 'string') continue;
      activos.add(el.assetId);
      // Sin copia incrustada, la imagen solo existe como archivo: sin él no se puede imprimir
      if (!el.src) obligatorios.add(el.assetId);
    }
  };
  for (const s of SUPERFICIES) revisar(diseno.modelo?.[s]);
  for (const lista of Object.values(diseno.modelo?.retoques || {})) revisar(lista);
  const lista = [...activos].slice(0, MAX_ACTIVOS);
  return {
    activos: lista,
    obligatorios: lista.filter((id) => obligatorios.has(id)),
    artes: Object.keys(diseno.artesAvanzados || {})
  };
}

// ¿Forma parte este archivo de lo que el diseño del pedido necesita?
export function archivoEsperado(pedido, nombre) {
  if (Object.hasOwn(ARCHIVOS_FIJOS, nombre)) return true;
  const esperados = pedido?.esperados;
  if (!esperados) return false;
  const mActivo = PATRON_ACTIVO_IMAGEN.exec(nombre);
  if (mActivo) return esperados.activos.includes(mActivo[1]);
  const mArte = PATRON_ARTE_AVANZADO.exec(nombre);
  if (mArte) return esperados.artes.includes(mArte[1]);
  return false;
}

const declaraPortadaAvanzada = (diseno) => diseno?.portada?.origen === 'avanzado' || !!diseno?.artesAvanzados?.portada;

// La portada solo cuenta como hecha en el modo avanzado si, además de decirlo el diseño, su arte
// está apuntado en el pedido y sigue en el almacén tal como se apuntó. Que lo diga el navegador
// no basta: con eso solo se ahorraría la lámina dorada sin dejar de recibirla.
async function portadaAvanzadaVerificada(pedido, diseno) {
  if (!declaraPortadaAvanzada(diseno)) return false;
  for (const nombre of ARTES_DE_PORTADA) {
    const apuntado = (pedido.archivos || []).find((a) => a.nombre === nombre);
    if (apuntado && (await estadoArchivo(pedido.id, nombre, apuntado)) === 'ok') return true;
  }
  return false;
}

// Pone en el pedido lo que sale del diseño saneado: materiales, lomo, lámina dorada e importe
function aplicarDiseno(p, diseno, avanzadaVerificada) {
  const oro = disenoLlevaOro(diseno, { portadaAvanzadaVerificada: avanzadaVerificada === true });
  const fichaMat = construirFichaMateriales(diseno.materiales, oro, diseno.lomo || '');
  p.materiales = fichaMat.materiales;
  p.importe = importe(fichaMat.materiales, fichaMat.llevaOro);
  p.diseno = {
    ...p.diseno,
    ...fichaMat,
    contra: diseno.contra,
    portadaDeclarada: declaraPortadaAvanzada(diseno) ? 'avanzado' : 'mesa',
    portada: avanzadaVerificada === true ? 'avanzado' : 'mesa'
  };
  p.esperados = esperadosDe(diseno);
}

const pesoTotal = (archivos, salvo = '') => (archivos || []).reduce((n, a) => n + (a.nombre === salvo ? 0 : Number(a.bytes) || 0), 0);

function cabeEnElPedido(pedido, nombre, bytes) {
  const yaEsta = (pedido.archivos || []).some((a) => a.nombre === nombre);
  if (!yaEsta && (pedido.archivos || []).length >= MAX_ARCHIVOS_PEDIDO) return false;
  return pesoTotal(pedido.archivos, nombre) + bytes <= MAX_BYTES_PEDIDO;
}

const apuntar = (archivos, nuevos) => {
  const nombres = new Set(nuevos.map((a) => a.nombre));
  return (archivos || []).filter((a) => !nombres.has(a.nombre)).concat(nuevos);
};

// Archivo que llega entero al servidor (PUT /api/pedidos/<id>/archivos/<nombre>)
export async function recibirArchivo(pedido, nombre, bytes) {
  const regla = reglaArchivo(nombre);
  if (!regla) return { error: 'archivo-no-admitido' };
  if (pedido.estado !== 'pendiente' || pedido.cerrado) return { error: 'pedido-cerrado' };
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > regla.max) return { error: 'tamano' };
  if (!regla.valido(bytes)) return { error: 'contenido' };
  if (nombre !== 'diseno.json') {
    if (!pedido.esperados) return { error: 'falta-diseno' };
    if (!archivoEsperado(pedido, nombre)) return { error: 'archivo-no-esperado' };
  }
  if (!cabeEnElPedido(pedido, nombre, bytes.byteLength)) return { error: 'demasiados' };
  // El diseño se puede corregir y volver a enviar, pero no sin fin: cada envío cambia qué archivos se esperan
  if (nombre === 'diseno.json' && (Number(pedido.vecesDiseno) || 0) >= MAX_VECES_DISENO) return { error: 'demasiados' };

  let disenoSaneado = null;
  // diseno.json siempre pasa por sanearDiseno en el servidor: lo que se guarda es lo saneado
  if (nombre === 'diseno.json') {
    const crudo = JSON.parse(new TextDecoder().decode(bytes));
    disenoSaneado = sanearDiseno(crudo);
    // Un diseño sin materiales propios se fabrica con los que se eligieron al crear el pedido
    const trae = (o) => !!o && typeof o === 'object' && !!o.materiales && typeof o.materiales === 'object';
    if (!trae(crudo) && !trae(crudo?.estado)) disenoSaneado.materiales = normalizarMateriales(pedido.materiales);
    bytes = new TextEncoder().encode(JSON.stringify(disenoSaneado));
  }

  const fijado = await guardarArchivo(pedido.id, nombre, bytes, regla.tipo);
  // Al llegar el diseño todavía no suele estar el arte de la portada: se mira lo ya apuntado
  const avanzada = disenoSaneado ? await portadaAvanzadaVerificada(pedido, disenoSaneado) : false;
  let cerrado = false;
  await actualizarPedido(pedido.id, (p) => {
    cerrado = p.estado !== 'pendiente' || !!p.cerrado;
    if (cerrado) return;
    p.archivos = apuntar(p.archivos, [{ nombre, tipo: regla.tipo, ...fijado }]);
    if (disenoSaneado) { aplicarDiseno(p, disenoSaneado, avanzada); p.vecesDiseno = (Number(p.vecesDiseno) || 0) + 1; }
  });
  if (cerrado) return { error: 'pedido-cerrado' };
  return { ok: true, bytes: bytes.byteLength };
}

// ---------- Subida directa al almacén ----------
// El navegador pide una URL por archivo diciendo su tamaño y su huella SHA-256; la URL solo
// sirve para subir exactamente eso. Después confirma, y el servidor comprueba lo subido y lo
// pasa a los archivos firmes del pedido.

function revisarSubida(pedido, item) {
  const nombre = typeof item === 'string' ? item : String(item?.nombre || '');
  if (!nombre) return { error: 'archivo-no-admitido', nombre };
  if (nombre === 'diseno.json') return { error: 'diseno-por-servidor', nombre };
  const regla = reglaArchivo(nombre);
  if (!regla) return { error: 'archivo-no-admitido', nombre };
  if (!archivoEsperado(pedido, nombre)) return { error: 'archivo-no-esperado', nombre };
  const bytes = Number(item?.bytes);
  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > regla.max) return { error: 'tamano', nombre };
  const sha256 = String(item?.sha256 || '');
  if (!SHA256_BASE64.test(sha256)) return { error: 'huella', nombre };
  return { nombre, regla, bytes, sha256 };
}

export async function pedirSubida(pedido, items) {
  if (pedido.estado !== 'pendiente' || pedido.cerrado) return { error: 'pedido-cerrado' };
  if (!pedido.esperados) return { error: 'falta-diseno' };
  const pedidas = [];
  const vistos = new Set();
  let peso = 0;
  for (const item of items) {
    const r = revisarSubida(pedido, item);
    if (r.error) return r;
    if (vistos.has(r.nombre)) continue;
    vistos.add(r.nombre);
    peso += r.bytes;
    if (!cabeEnElPedido(pedido, r.nombre, peso)) return { error: 'demasiados', nombre: r.nombre };
    pedidas.push(r);
  }
  // Cada URL que se entrega cuenta contra los topes del pedido, se confirme o no la subida: así la
  // zona de entrada no puede llenarse pidiendo URL sin confirmar o cambiando de diseño para
  // estrenar nombres. Se apunta el mayor tamaño pedido para cada nombre en toda la vida del pedido.
  let fallo = null;
  await actualizarPedido(pedido.id, (p) => {
    if (p.estado !== 'pendiente' || p.cerrado) { fallo = { error: 'pedido-cerrado' }; return; }
    const emitidas = { ...(p.emitidas || {}) };
    for (const r of pedidas) emitidas[r.nombre] = Math.max(Number(emitidas[r.nombre]) || 0, r.bytes);
    const nombres = Object.keys(emitidas);
    const total = nombres.reduce((n, k) => n + emitidas[k], 0);
    if (nombres.length > MAX_ARCHIVOS_PEDIDO || total > MAX_BYTES_PEDIDO) {
      fallo = { error: 'demasiados', nombre: pedidas.length ? pedidas[pedidas.length - 1].nombre : '' };
      return;
    }
    p.emitidas = emitidas;
  });
  if (fallo) return fallo;
  const urls = pedidas.map((r) => {
    const subida = urlSubidaDirecta(pedido.id, r.nombre, { tipo: r.regla.tipo, bytes: r.bytes, sha256: r.sha256 });
    return { nombre: r.nombre, tipo: r.regla.tipo, bytes: r.bytes, metodo: 'PUT', ...subida };
  });
  return { urls };
}

export async function confirmarSubida(pedido, items) {
  if (pedido.estado !== 'pendiente' || pedido.cerrado) return { error: 'pedido-cerrado' };
  if (!pedido.esperados) return { error: 'falta-diseno' };
  const revisados = [];
  const vistos = new Set();
  for (const item of items) {
    const r = revisarSubida(pedido, item);
    if (r.error) return r;
    if (!vistos.has(r.nombre)) { vistos.add(r.nombre); revisados.push(r); }
  }

  const confirmados = [];
  for (const { nombre, regla, bytes, sha256 } of revisados) {
    const info = await comprobarArchivoDirecto(pedido.id, nombre);
    if (!info) {
      // Sin nada en la entrada: vale si ese mismo contenido ya estaba confirmado
      const ya = (pedido.archivos || []).find((a) => a.nombre === nombre);
      if (ya && ya.bytes === bytes && ya.sha256 === sha256) { confirmados.push(ya); continue; }
      return { error: 'archivo-faltante', nombre };
    }
    // R2 solo guarda la huella SHA-256 si la comprobó al recibir el archivo: tiene que estar y
    // ser la que el navegador dice haber subido
    if (info.bytes !== bytes || !info.sha256 || info.sha256 !== sha256) {
      await descartarEntrada(pedido.id, nombre);
      return { error: 'distinto', nombre };
    }
    if (!regla.valido(info.cabecera)) {
      await descartarEntrada(pedido.id, nombre);
      return { error: 'contenido', nombre };
    }
    if (!cabeEnElPedido({ archivos: apuntar(pedido.archivos, confirmados) }, nombre, bytes)) return { error: 'demasiados', nombre };
    const fijado = await fijarArchivoDirecto(pedido.id, nombre, { etag: info.etag, tipo: regla.tipo, sha256: info.sha256 });
    confirmados.push({ nombre, tipo: regla.tipo, ...fijado });
  }

  let cerrado = false;
  const actualizado = await actualizarPedido(pedido.id, (p) => {
    cerrado = p.estado !== 'pendiente' || !!p.cerrado;
    if (!cerrado) p.archivos = apuntar(p.archivos, confirmados);
  });
  if (!actualizado || cerrado) return { error: 'pedido-cerrado' };
  return { confirmados: confirmados.map((a) => ({ nombre: a.nombre, tipo: a.tipo, bytes: a.bytes })), pedido: actualizado };
}

// ---------- Cierre e importe firme ----------

// Lee el diseño guardado (comprobando que es el que se apuntó), mira en el almacén si la portada
// del modo avanzado existe y devuelve lo necesario para poner el importe firme.
async function revisarDisenoGuardado(pedido) {
  const apuntado = (pedido.archivos || []).find((a) => a.nombre === 'diseno.json');
  if (!apuntado) return { error: 'sin-diseno' };
  const bytes = await leerArchivo(pedido.id, 'diseno.json', apuntado);
  if (!bytes) return { error: 'diseno-alterado' };
  let diseno;
  try {
    diseno = sanearDiseno(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return { error: 'diseno-alterado' };
  }
  const esperados = esperadosDe(diseno);
  const faltan = esperados.obligatorios.filter(
    (id) => !(pedido.archivos || []).some((a) => PATRON_ACTIVO_IMAGEN.exec(a.nombre)?.[1] === id)
  );
  if (faltan.length) return { error: 'faltan-archivos', faltan: faltan.length };
  return { diseno, avanzada: await portadaAvanzadaVerificada(pedido, diseno) };
}

// Cierra el pedido para pagarlo: desde aquí no admite más archivos y su importe es el que sale
// del diseño guardado. Llamarlo otra vez vuelve a hacer la cuenta y no cambia nada más.
export async function cerrarPedido(id) {
  const pedido = await leerPedido(id);
  if (!pedido) return { error: 'no-encontrado' };
  if (pedido.estado !== 'pendiente') return { pedido };
  const r = await revisarDisenoGuardado(pedido);
  if (r.error) return { ...r, pedido };
  const cerrado = await actualizarPedido(id, (p) => {
    if (p.estado !== 'pendiente') return;
    aplicarDiseno(p, r.diseno, r.avanzada);
    p.cerrado = p.cerrado || new Date().toISOString();
  });
  return cerrado ? { pedido: cerrado } : { error: 'no-encontrado' };
}

export function dinero(imp) {
  if (!imp || imp.total == null) return 'Sin precio todavía';
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: imp.moneda || 'COP',
    maximumFractionDigits: 0
  }).format(imp.total);
}

function direccionEnLineas(e) {
  return [
    [e.direccion, e.detalle].filter(Boolean).join(', '),
    `${e.ciudad}, ${e.departamento}`,
    e.notas ? `Indicaciones: ${e.notas}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

function resumenMaterialesYDesgloseEnLineas(pedido) {
  const mat = normalizarMateriales(pedido.materiales || pedido.diseno?.materiales);
  const info = infoMateriales(mat);
  const geo = pedido.diseno?.geometria || calcularGeometria(mat);
  const imp = pedido.importe || importe(mat, pedido.diseno?.llevaOro);
  const moneda = imp?.moneda || 'COP';
  const lineas = [
    `Materiales: ${pedido.diseno?.resumenMateriales || info.resumenCorto}`,
    `Geometría: ${geo.totalPaginas} páginas · lomo ${geo.lomoMm} mm (taco ${geo.tacoMm} mm)`
  ];
  if (pedido.diseno?.lomo) {
    lineas.push(`Texto en el lomo: «${pedido.diseno.lomo}»`);
  }
  if (imp && typeof imp.base === 'number') {
    lineas.push(`Base (${info.encuadernacionObj.nombre}): ${dinero({ moneda, total: imp.base })}`);
    for (const sup of Array.isArray(imp.suplementos) ? imp.suplementos : []) {
      lineas.push(`  + ${sup.nombre}: ${dinero({ moneda, total: sup.valor })}`);
    }
  }
  lineas.push(`Total: ${dinero(imp)}${imp?.envioIncluido ? ' (envío incluido)' : ''}`);
  return lineas.join('\n');
}

// Marca el pedido como pagado y avisa por correo al cliente y al negocio. Si ya estaba pagado
// no hace nada: un aviso de pago repetido no manda correos dos veces.
//
// Antes vuelve a calcular el importe con el diseño guardado. `pago.importe` es lo que la pasarela
// dice haber cobrado: si no es ese importe, el pedido no se da por pagado y queda marcado para
// revisarlo a mano. Devuelve { pedido } o { error, pedido }.
export async function marcarPagado(id, pago, origen) {
  const cierre = await cerrarPedido(id);
  if (cierre.error) return cierre;
  if (cierre.pedido.estado !== 'pendiente') return { pedido: cierre.pedido };
  const debido = cierre.pedido.importe?.total ?? null;
  const cobrado = pago?.importe == null ? null : Number(pago.importe);
  if (cobrado != null && cobrado !== debido) {
    const revisado = await actualizarPedido(id, (p) => {
      if (p.estado !== 'pendiente') return;
      p.revisar = { motivo: 'importe', debido, cobrado, pago, fecha: new Date().toISOString() };
    });
    return { error: 'importe', debido, cobrado, pedido: revisado || cierre.pedido };
  }

  let cambio = false;
  const pedido = await actualizarPedido(id, (p) => {
    cambio = false;
    // Si el importe cambió desde la cuenta de arriba, no es el pedido que se cobró
    if (p.estado !== 'pendiente' || (p.importe?.total ?? null) !== debido) return;
    p.estado = 'pagado';
    p.pagado = new Date().toISOString();
    p.pago = pago;
    delete p.revisar;
    cambio = true;
  });
  if (!pedido) return { error: 'no-encontrado' };
  if (!cambio) return pedido.estado === 'pagado' ? { pedido } : { error: 'importe', debido, cobrado, pedido };

  const fichaTexto = resumenMaterialesYDesgloseEnLineas(pedido);
  const avisos = [];
  avisos.push(
    enviarCorreo({
      para: pedido.cliente.correo,
      asunto: `Recibimos tu pedido ${pedido.id}`,
      texto: [
        `Hola, ${pedido.cliente.nombre}:`,
        '',
        `Recibimos tu pedido ${pedido.id} y el pago quedó registrado.`,
        '',
        `Agenda 2027${pedido.diseno.nombre ? ` de ${pedido.diseno.nombre}` : ''}`,
        ...(pedido.diseno.codigo ? [`Diseño ${pedido.diseno.codigo}`] : []),
        fichaTexto,
        '',
        'La enviamos a:',
        direccionEnLineas(pedido.envio),
        '',
        'Ahora la imprimimos y la encuadernamos. Te escribimos a este correo cuando salga hacia tu dirección.'
      ].join('\n')
    })
  );
  if (correoPedidos()) {
    avisos.push(
      enviarCorreo({
        para: correoPedidos(),
        asunto: `Nuevo pedido ${pedido.id}`,
        texto: [
          `Pedido ${pedido.id}, pagado el ${pedido.pagado}.`,
          `Pago: ${pago?.proveedor || 'sin dato'} (${pago?.referencia || 'sin referencia'}).`,
          '',
          fichaTexto,
          '',
          `Cliente: ${pedido.cliente.nombre} · ${pedido.cliente.correo} · ${pedido.cliente.celular}`,
          direccionEnLineas(pedido.envio),
          '',
          `Diseño ${pedido.diseno.codigo}, portada hecha en ${pedido.diseno.portada === 'avanzado' ? 'el modo avanzado' : 'la mesa de trabajo'}.`,
          `Archivos (${pedido.archivos.length}): ${pedido.archivos.map((a) => a.nombre).join(', ') || 'ninguno'}.`,
          '',
          `Panel: ${origen}/panel#${pedido.id}`
        ].join('\n')
      })
    );
  }
  // Un fallo del correo no deshace el pago: queda anotado en el pedido
  const resultados = await Promise.allSettled(avisos);
  const fallidos = resultados.filter((r) => r.status === 'rejected').length;
  if (fallidos) await actualizarPedido(id, (p) => { p.avisosFallidos = fallidos; });
  return { pedido };
}
