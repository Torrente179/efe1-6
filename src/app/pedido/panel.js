// Panel privado: lista de pedidos y, de cada uno, sus datos y los archivos para la imprenta.
// Todo lo que escribió un cliente se pone con textContent, nunca como HTML.
import { dinero } from './comun.js';

const $ = (s) => document.querySelector(s);
const estado = $('#pn-estado');
const entrada = $('#pn-entrada');
const lista = $('#pn-lista');
const filas = $('#pn-filas');
const detalle = $('#pn-detalle');
const salir = $('#pn-salir');

const el = (etiqueta, texto, atributos = {}) => {
  const n = document.createElement(etiqueta);
  if (texto != null) n.textContent = texto;
  for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v);
  return n;
};
const fecha = (iso) => (iso ? new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—');
const peso = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const NOMBRES = {
  'diseno.json': 'Diseño completo (datos)',
  'portada.pdf': 'Portada para imprenta (PDF con sangre)',
  'portada.png': 'Portada (imagen)',
  'portada.designcraft': 'Portada (documento del modo avanzado)',
  'portada-fondo.jpg': 'Fondo de la portada a 300 ppp'
};
const SECCIONES = { portada: 'Portada', paginas: 'Semana', mes: 'Mes', dia: 'Día', notas: 'Notas' };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const CLASES = { png: 'imagen', pdf: 'PDF', designcraft: 'documento del modo avanzado' };

// Nombre legible de un archivo del pedido
function rotulo(nombre) {
  if (NOMBRES[nombre]) return NOMBRES[nombre];
  const imagen = /^activo-img_([a-f0-9]{6})[a-f0-9]*\.(jpg|png|webp)$/.exec(nombre);
  if (imagen) return `Imagen del cliente a 300 ppp (${imagen[1]}, ${imagen[2].toUpperCase()})`;
  const arte = /^avanzado-(portada|paginas|mes|dia|notas|m(\d+))\.(png|pdf|designcraft)$/.exec(nombre);
  if (arte) return `Arte del modo avanzado · ${arte[2] != null ? MESES[Number(arte[2])] : SECCIONES[arte[1]]} (${CLASES[arte[3]]})`;
  return nombre;
}

const ESTADOS = {
  falta: 'No está en el almacén',
  alterado: 'No coincide con lo que se apuntó en el pedido',
  'sin-comprobar': 'No se pudo comprobar en el almacén'
};

// Llegó un pago y el pedido no se pudo dar por pagado: qué pasó, para mirarlo a mano
const MOTIVOS_REVISION = {
  'sin-diseno': 'al pedido le falta el diseño',
  'faltan-archivos': 'al pedido le faltan archivos del diseño',
  'diseno-alterado': 'el diseño guardado no es el que se apuntó'
};
function notaDeRevision(p) {
  if (!p.revisar) return '';
  const cobrado = p.revisar.cobrado == null ? 'un pago' : `un pago de ${dinero({ ...p.importe, total: p.revisar.cobrado })}`;
  if (p.revisar.motivo === 'importe') return `Revisar: llegó ${cobrado} y el total es ${dinero({ ...p.importe, total: p.revisar.debido })}.`;
  return `Revisar: llegó ${cobrado} y el pedido no se pudo dar por pagado: ${MOTIVOS_REVISION[p.revisar.motivo] || p.revisar.motivo}.`;
}

// Lista de archivos tal como están en el almacén, con su enlace de descarga
async function listarArchivos(p, caja) {
  const ul = el('ul');
  caja.append(ul);
  const r = await api(`/api/panel/pedidos/${p.id}/archivos`);
  if (r.estado === 401) { mostrarEntrada('La sesión caducó. Entra de nuevo.'); return; }
  // Si el almacén no responde, queda al menos lo apuntado en el pedido
  const lista = r.ok
    ? r.datos.archivos
    : p.archivos.map((a) => ({ nombre: a.nombre, bytes: a.bytes, estado: 'sin-comprobar', descarga: `/api/panel/pedidos/${p.id}/archivos/${a.nombre}` }));
  for (const a of lista) {
    const li = el('li');
    if (a.estado === 'ok' || a.estado === 'sin-comprobar') {
      li.append(el('a', rotulo(a.nombre), { href: a.descarga, download: '', rel: 'noreferrer' }), ` · ${peso(a.bytes)}`);
    } else {
      li.append(rotulo(a.nombre), ` · ${peso(a.bytes)}`);
    }
    if (ESTADOS[a.estado]) li.append(' · ', el('span', ESTADOS[a.estado], { class: 'pn-ojo' }));
    li.append(el('br'), el('small', a.nombre));
    ul.append(li);
  }
  if (!lista.length) ul.append(el('li', 'Este pedido no tiene archivos.'));
  if (r.ok) {
    const origen = r.datos.almacen === 'r2' ? 'Las descargas salen directamente del almacén (Cloudflare R2), con un enlace que caduca al minuto.' : 'Los archivos están en el disco de este servidor.';
    caja.append(el('p', origen, { class: 'pn-nota' }));
    const sueltos = r.datos.sinApuntar || [];
    if (sueltos.length) {
      const total = sueltos.reduce((n, a) => n + a.bytes, 0);
      caja.append(el('p', `En el almacén hay ${sueltos.length} ${sueltos.length === 1 ? 'archivo más que no llegó a confirmarse' : 'archivos más que no llegaron a confirmarse'} (${peso(total)}). No ${sueltos.length === 1 ? 'forma' : 'forman'} parte del pedido.`, { class: 'pn-nota' }));
    }
  }
}

async function api(ruta, opciones) {
  const r = await fetch(ruta, opciones);
  const datos = await r.json().catch(() => ({}));
  return { ok: r.ok, estado: r.status, datos };
}

function mostrarEntrada(mensaje) {
  entrada.hidden = false;
  lista.hidden = true;
  detalle.hidden = true;
  salir.hidden = true;
  estado.textContent = mensaje;
}

async function abrirPedido(id) {
  const r = await api(`/api/panel/pedidos/${id}`);
  if (r.estado === 401) { mostrarEntrada('La sesión caducó. Entra de nuevo.'); return; }
  if (!r.ok) { estado.textContent = r.datos.mensaje || 'No se pudo abrir el pedido.'; return; }
  const p = r.datos;
  for (const f of filas.children) f.setAttribute('aria-selected', String(f.dataset.id === id));
  const bloque = (titulo, ...lineas) => {
    const d = el('div');
    d.append(el('h3', titulo));
    for (const l of lineas.filter(Boolean)) d.append(el('p', l));
    return d;
  };
  const archivos = el('div');
  archivos.append(el('h3', 'Archivos'));
  const enAlmacen = el('div');
  archivos.append(enAlmacen);
  // Las páginas interiores y la portada de la mesa se convierten en PDF en la página de imprenta
  if (p.archivos.some((a) => a.nombre === 'diseno.json')) {
    const imprenta = el('p');
    imprenta.style.marginTop = '12px';
    imprenta.append(el('a', 'Preparar los PDF de imprenta', { href: `/panel/imprenta#${p.id}` }));
    archivos.append(imprenta);
  }
  detalle.replaceChildren(
    el('h2', `Pedido ${p.id}`),
    bloque(
      'Estado',
      p.estado === 'pagado' ? `Pagado el ${fecha(p.pagado)}` : 'Pendiente de pago',
      `Creado el ${fecha(p.creado)}`,
      `Total: ${dinero(p.importe)}`,
      p.pago ? `Pago: ${p.pago.proveedor} · ${p.pago.referencia}` : '',
      // Un pago que no cuadra con el total no marca el pedido como pagado: hay que mirarlo a mano
      notaDeRevision(p)
    ),
    bloque('Cliente', p.cliente.nombre, p.cliente.correo, p.cliente.celular),
    bloque('Entrega', [p.envio.direccion, p.envio.detalle].filter(Boolean).join(', '), `${p.envio.ciudad}, ${p.envio.departamento}`, p.envio.notas ? `Indicaciones: ${p.envio.notas}` : ''),
    bloque(
      'Agenda',
      p.diseno.nombre ? `Agenda 2027 de ${p.diseno.nombre}` : 'Agenda 2027',
      p.diseno.versiculo || 'Sin versículo',
      `Diseño ${p.diseno.codigo || '—'}`,
      `Portada hecha en ${p.diseno.portada === 'avanzado' ? 'el modo avanzado' : 'la mesa de trabajo'}`,
      // El cliente dijo «modo avanzado» pero su archivo no llegó: se fabrica y se cobra como portada de la mesa
      p.diseno.portadaDeclarada === 'avanzado' && p.diseno.portada !== 'avanzado' ? 'El diseño decía venir del modo avanzado, pero su archivo de portada no está en el pedido.' : '',
      `${p.diseno.fechas} fechas marcadas`,
      p.diseno.resumenMateriales ? `Materiales: ${p.diseno.resumenMateriales}` : '',
      p.diseno.lomo ? `Texto del lomo: «${p.diseno.lomo}»` : '',
      p.diseno.llevaOro ? 'Lleva lámina dorada en la portada' : ''
    ),
    archivos
  );
  detalle.hidden = false;
  history.replaceState(null, '', `#${p.id}`);
  await listarArchivos(p, enAlmacen);
}

async function cargar() {
  const r = await api('/api/panel/pedidos');
  if (r.estado === 401) { mostrarEntrada('Escribe la clave para ver los pedidos.'); return; }
  if (!r.ok) { estado.textContent = r.datos.mensaje || 'No se pudieron leer los pedidos.'; return; }
  entrada.hidden = true;
  salir.hidden = false;
  lista.hidden = false;
  const pedidos = r.datos.pedidos;
  const pagados = pedidos.filter((p) => p.estado === 'pagado').length;
  estado.textContent = pedidos.length ? `${pedidos.length} ${pedidos.length === 1 ? 'pedido' : 'pedidos'}, ${pagados} ${pagados === 1 ? 'pagado' : 'pagados'}.` : 'Todavía no hay pedidos.';
  filas.replaceChildren(...pedidos.map((p) => {
    const tr = el('tr', null, { 'data-id': p.id });
    const boton = el('button', p.id, { type: 'button' });
    const c1 = el('td'); c1.append(boton);
    const c3 = el('td'); c3.append(el('span', p.estado === 'pagado' ? 'Pagado' : p.revisar ? 'Revisar pago' : 'Pendiente', { class: 'pn-estado', 'data-estado': p.estado }));
    tr.append(c1, el('td', fecha(p.creado)), c3, el('td', p.cliente), el('td', `${p.ciudad}, ${p.departamento}`), el('td', dinero(p.importe)), el('td', p.portada === 'avanzado' ? 'Modo avanzado' : 'Mesa'));
    return tr;
  }));
  const pedido = location.hash.slice(1);
  if (/^PA-[A-Z0-9]{8}$/.test(pedido)) abrirPedido(pedido);
}

filas.addEventListener('click', (ev) => {
  const tr = ev.target.closest('tr[data-id]');
  if (tr) abrirPedido(tr.dataset.id);
});

entrada.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const campo = $('#pn-clave');
  estado.textContent = 'Comprobando…';
  const r = await api('/api/panel/sesion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: campo.value }) });
  campo.value = '';
  if (!r.ok) { estado.textContent = r.datos.mensaje || 'No se pudo entrar.'; return; }
  cargar();
});

salir.addEventListener('click', async () => {
  await api('/api/panel/sesion', { method: 'DELETE' });
  filas.replaceChildren();
  mostrarEntrada('Has salido del panel.');
});

const sesion = await api('/api/panel/sesion');
if (!sesion.ok || !sesion.datos.activo) {
  estado.textContent = 'El panel no está configurado en este sitio.';
} else if (sesion.datos.dentro) {
  cargar();
} else {
  mostrarEntrada('Escribe la clave para ver los pedidos.');
}
