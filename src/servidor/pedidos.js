// Reglas de un pedido: qué datos se aceptan, qué archivos (fijos, activos de imagen a 300 ppp
// y artes por sección del modo avanzado), cálculo autoritativo de importe según materiales y
// avisos de pago con desglose completo.

import tienda from '../contenido/tienda.json';
import departamentos from '../contenido/departamentos.json';
import { crearPedido, leerPedido, actualizarPedido, guardarArchivo } from './almacen.js';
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

const PATRON_ACTIVO_IMAGEN = /^activo-img_[a-f0-9]{16,40}\.(jpg|png|webp)$/;
const PATRON_ARTE_AVANZADO = /^avanzado-(portada|paginas|mes|dia|notas|m(?:[0-9]|1[01]))\.(png|pdf|designcraft)$/;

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
    const ext = mActivo[1];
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
  const matCrudos = c.materiales || d.materiales || null;
  const llevaOro = typeof (c.llevaOro ?? d.llevaOro) === 'boolean'
    ? Boolean(c.llevaOro ?? d.llevaOro)
    : disenoLlevaOro({ ...d, materiales: matCrudos });
  const fichaMat = construirFichaMateriales(matCrudos, llevaOro, d.lomo ?? c.lomo ?? '');

  const diseno = {
    codigo: limpio(d.codigo, 24),
    nombre: limpio(d.nombre, 24),
    versiculo: limpio(d.versiculo, 80),
    fechas: Math.max(0, Math.min(400, Number(d.fechas) | 0)),
    portada: d.portada === 'avanzado' ? 'avanzado' : 'mesa',
    ...fichaMat
  };
  return { errores, cliente, envio, diseno };
}

export async function nuevoPedido({ cliente, envio, diseno }) {
  let id = nuevoId();
  while (await leerPedido(id)) id = nuevoId();
  // La ficha se entrega al navegador del cliente y aquí solo queda su resumen: quien lea el
  // almacén no puede hacerse pasar por el cliente
  const ficha = nuevaFicha();
  const fichaMat = construirFichaMateriales(diseno?.materiales, diseno?.llevaOro, diseno?.lomo);
  const imp = importe(fichaMat.materiales, fichaMat.llevaOro);

  const pedido = await crearPedido({
    id,
    fichaResumen: resumen(ficha),
    estado: 'pendiente',
    creado: new Date().toISOString(),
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
  return { pedido, ficha };
}

export const autorizado = (pedido, ficha) =>
  !!pedido && typeof ficha === 'string' && ficha.length > 0 && iguales(resumen(ficha), pedido.fichaResumen);

// Lo que puede ver quien tiene la ficha del pedido
export const vistaCliente = (p) => ({
  id: p.id,
  estado: p.estado,
  creado: p.creado,
  pagado: p.pagado,
  importe: p.importe,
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

export async function recibirArchivo(pedido, nombre, bytes) {
  const regla = reglaArchivo(nombre);
  if (!regla) return { error: 'archivo-no-admitido' };
  if (pedido.estado !== 'pendiente') return { error: 'pedido-cerrado' };
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > regla.max) return { error: 'tamano' };
  if (!regla.valido(bytes)) return { error: 'contenido' };

  let disenoSaneado = null;
  // diseno.json siempre pasa por sanearDiseno en el servidor y recalcula materiales e importe reales
  if (nombre === 'diseno.json') {
    disenoSaneado = sanearDiseno(JSON.parse(new TextDecoder().decode(bytes)));
    bytes = new TextEncoder().encode(JSON.stringify(disenoSaneado));
  }

  await guardarArchivo(pedido.id, nombre, bytes, regla.tipo);
  await actualizarPedido(pedido.id, (p) => {
    p.archivos = p.archivos
      .filter((a) => a.nombre !== nombre)
      .concat({ nombre, tipo: regla.tipo, bytes: bytes.byteLength });

    if (disenoSaneado) {
      const matFuente = disenoSaneado.materiales || p.materiales || p.diseno?.materiales;
      const oroReal = disenoLlevaOro({ ...disenoSaneado, materiales: matFuente });
      const lomoReal = disenoSaneado.modelo?.lomo || p.diseno?.lomo || '';
      const fichaMat = construirFichaMateriales(matFuente, oroReal, lomoReal);
      p.materiales = fichaMat.materiales;
      p.importe = importe(fichaMat.materiales, fichaMat.llevaOro);
      p.diseno = {
        ...p.diseno,
        ...fichaMat
      };
    }
  });
  return { ok: true };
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
export async function marcarPagado(id, pago, origen) {
  let cambio = false;
  const pedido = await actualizarPedido(id, (p) => {
    if (p.estado !== 'pendiente') return;
    p.estado = 'pagado';
    p.pagado = new Date().toISOString();
    p.pago = pago;
    cambio = true;
  });
  if (!pedido || !cambio) return pedido;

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
  return pedido;
}
