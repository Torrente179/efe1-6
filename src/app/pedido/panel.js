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
  const ul = el('ul');
  for (const a of p.archivos) {
    const li = el('li');
    li.append(el('a', NOMBRES[a.nombre] || a.nombre, { href: `/api/panel/pedidos/${p.id}/archivos/${a.nombre}`, download: '' }), ` · ${peso(a.bytes)}`);
    ul.append(li);
  }
  if (!p.archivos.length) ul.append(el('li', 'Este pedido no tiene archivos.'));
  archivos.append(ul);
  // Las páginas interiores y la portada de la mesa se convierten en PDF en la página de imprenta
  if (p.archivos.some((a) => a.nombre === 'diseno.json')) {
    const imprenta = el('p');
    imprenta.style.marginTop = '12px';
    imprenta.append(el('a', 'Preparar los PDF de imprenta', { href: `/panel/imprenta#${p.id}` }));
    archivos.append(imprenta);
  }
  detalle.replaceChildren(
    el('h2', `Pedido ${p.id}`),
    bloque('Estado', p.estado === 'pagado' ? `Pagado el ${fecha(p.pagado)}` : 'Pendiente de pago', `Creado el ${fecha(p.creado)}`, `Total: ${dinero(p.importe)}`, p.pago ? `Pago: ${p.pago.proveedor} · ${p.pago.referencia}` : ''),
    bloque('Cliente', p.cliente.nombre, p.cliente.correo, p.cliente.celular),
    bloque('Entrega', [p.envio.direccion, p.envio.detalle].filter(Boolean).join(', '), `${p.envio.ciudad}, ${p.envio.departamento}`, p.envio.notas ? `Indicaciones: ${p.envio.notas}` : ''),
    bloque('Agenda', p.diseno.nombre ? `Agenda 2027 de ${p.diseno.nombre}` : 'Agenda 2027', p.diseno.versiculo || 'Sin versículo', `Diseño ${p.diseno.codigo || '—'}`, `Portada hecha en ${p.diseno.portada === 'avanzado' ? 'el modo avanzado' : 'la mesa de trabajo'}`, `${p.diseno.fechas} fechas marcadas`),
    archivos
  );
  detalle.hidden = false;
  history.replaceState(null, '', `#${p.id}`);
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
    const c3 = el('td'); c3.append(el('span', p.estado === 'pagado' ? 'Pagado' : 'Pendiente', { class: 'pn-estado', 'data-estado': p.estado }));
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
