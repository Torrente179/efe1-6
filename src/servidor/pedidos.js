// Reglas de un pedido: qué datos se aceptan, qué archivos, cuánto cuesta y qué pasa al pagarlo.

import tienda from '../contenido/tienda.json';
import departamentos from '../contenido/departamentos.json';
import { crearPedido, leerPedido, actualizarPedido, guardarArchivo } from './almacen.js';
import { nuevoId, nuevaFicha, iguales, resumen } from './seguridad.js';
import { enviarCorreo } from './correo.js';
import { correoPedidos } from './entorno.js';
import { sanearDiseno } from '../comun/sanear-diseno.js';

const MB = 1024 * 1024;
const empieza = (bytes, firma) => firma.every((v, i) => bytes[i] === v);

// Archivos del diseño que acompañan a un pedido. No se acepta ningún otro nombre.
export const ARCHIVOS = {
  'diseno.json': { tipo: 'application/json', max: 30 * MB, valido: (b) => { try { JSON.parse(new TextDecoder().decode(b)); return true; } catch { return false; } } },
  'portada.pdf': { tipo: 'application/pdf', max: 30 * MB, valido: (b) => empieza(b, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  'portada.png': { tipo: 'image/png', max: 15 * MB, valido: (b) => empieza(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  'portada-fondo.jpg': { tipo: 'image/jpeg', max: 15 * MB, valido: (b) => empieza(b, [0xff, 0xd8, 0xff]) },
  'portada.designcraft': { tipo: 'application/octet-stream', max: 40 * MB, valido: (b) => b.byteLength > 0 }
};

const limpio = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function importe() {
  const precio = typeof tienda.precio === 'number' && tienda.precio > 0 ? Math.round(tienda.precio) : null;
  return { moneda: tienda.moneda || 'COP', total: precio, envioIncluido: !!tienda.envioIncluido };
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
  const diseno = {
    codigo: limpio(d.codigo, 24),
    nombre: limpio(d.nombre, 24),
    versiculo: limpio(d.versiculo, 80),
    fechas: Math.max(0, Math.min(400, Number(d.fechas) | 0)),
    portada: d.portada === 'avanzado' ? 'avanzado' : 'mesa'
  };
  return { errores, cliente, envio, diseno };
}

export async function nuevoPedido({ cliente, envio, diseno }) {
  let id = nuevoId();
  while (await leerPedido(id)) id = nuevoId();
  // La ficha se entrega al navegador del cliente y aquí solo queda su resumen: quien lea el
  // almacén no puede hacerse pasar por el cliente
  const ficha = nuevaFicha();
  const pedido = await crearPedido({
    id,
    fichaResumen: resumen(ficha),
    estado: 'pendiente',
    creado: new Date().toISOString(),
    pagado: null,
    cliente,
    envio,
    importe: importe(),
    diseno,
    archivos: [],
    pago: null
  });
  return { pedido, ficha };
}

export const autorizado = (pedido, ficha) => !!pedido && typeof ficha === 'string' && ficha.length > 0 && iguales(resumen(ficha), pedido.fichaResumen);

// Lo que puede ver quien tiene la ficha del pedido
export const vistaCliente = (p) => ({
  id: p.id,
  estado: p.estado,
  creado: p.creado,
  pagado: p.pagado,
  importe: p.importe,
  nombre: p.cliente.nombre,
  correo: p.cliente.correo,
  ciudad: p.envio.ciudad,
  diseno: { nombre: p.diseno.nombre, codigo: p.diseno.codigo }
});

export async function recibirArchivo(pedido, nombre, bytes) {
  const regla = Object.hasOwn(ARCHIVOS, nombre) ? ARCHIVOS[nombre] : null;
  if (!regla) return { error: 'archivo-no-admitido' };
  if (pedido.estado !== 'pendiente') return { error: 'pedido-cerrado' };
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > regla.max) return { error: 'tamano' };
  if (!regla.valido(bytes)) return { error: 'contenido' };
  // El diseño se guarda ya limpio: lo que no sea un dato que el editor sabe pintar no entra
  if (nombre === 'diseno.json') bytes = new TextEncoder().encode(JSON.stringify(sanearDiseno(JSON.parse(new TextDecoder().decode(bytes)))));
  await guardarArchivo(pedido.id, nombre, bytes);
  await actualizarPedido(pedido.id, (p) => {
    p.archivos = p.archivos.filter((a) => a.nombre !== nombre).concat({ nombre, tipo: regla.tipo, bytes: bytes.byteLength });
  });
  return { ok: true };
}

export function dinero(imp) {
  if (!imp || imp.total == null) return 'Sin precio todavía';
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: imp.moneda, maximumFractionDigits: 0 }).format(imp.total);
}

function direccionEnLineas(e) {
  return [[e.direccion, e.detalle].filter(Boolean).join(', '), `${e.ciudad}, ${e.departamento}`, e.notas ? `Indicaciones: ${e.notas}` : ''].filter(Boolean).join('\n');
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

  const avisos = [];
  avisos.push(enviarCorreo({
    para: pedido.cliente.correo,
    asunto: `Recibimos tu pedido ${pedido.id}`,
    texto: [
      `Hola, ${pedido.cliente.nombre}:`,
      '',
      `Recibimos tu pedido ${pedido.id} y el pago quedó registrado.`,
      '',
      `Agenda 2027${pedido.diseno.nombre ? ` de ${pedido.diseno.nombre}` : ''}`,
      ...(pedido.diseno.codigo ? [`Diseño ${pedido.diseno.codigo}`] : []),
      `Total: ${dinero(pedido.importe)}${pedido.importe.envioIncluido ? ' (envío incluido)' : ''}`,
      '',
      'La enviamos a:',
      direccionEnLineas(pedido.envio),
      '',
      'Ahora la imprimimos y la encuadernamos. Te escribimos a este correo cuando salga hacia tu dirección.'
    ].join('\n')
  }));
  if (correoPedidos()) {
    avisos.push(enviarCorreo({
      para: correoPedidos(),
      asunto: `Nuevo pedido ${pedido.id}`,
      texto: [
        `Pedido ${pedido.id}, pagado el ${pedido.pagado}.`,
        `Total: ${dinero(pedido.importe)}. Pago: ${pago?.proveedor || 'sin dato'}.`,
        '',
        `Cliente: ${pedido.cliente.nombre} · ${pedido.cliente.correo} · ${pedido.cliente.celular}`,
        direccionEnLineas(pedido.envio),
        '',
        `Diseño ${pedido.diseno.codigo}, portada hecha en ${pedido.diseno.portada === 'avanzado' ? 'el modo avanzado' : 'la mesa de trabajo'}.`,
        `Archivos: ${pedido.archivos.map((a) => a.nombre).join(', ') || 'ninguno'}.`,
        '',
        `Panel: ${origen}/panel#${pedido.id}`
      ].join('\n')
    }));
  }
  // Un fallo del correo no deshace el pago: queda anotado en el pedido
  const resultados = await Promise.allSettled(avisos);
  const fallidos = resultados.filter((r) => r.status === 'rejected').length;
  if (fallidos) await actualizarPedido(id, (p) => { p.avisosFallidos = fallidos; });
  return pedido;
}
