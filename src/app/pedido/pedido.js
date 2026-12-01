// Página de pedido: enseña el diseño que se congeló al pulsar «Pedir esta agenda», pide los
// datos de entrega, crea el pedido en el servidor, sube los archivos del diseño y lleva al pago.

import { leerPedidoLocal } from '../avanzado/traspaso.js';

const $ = (s) => document.querySelector(s);
const formulario = $('#pd-form');
const aviso = $('#pd-aviso');
const estado = $('#pd-estado');
const enviar = $('#pd-enviar');

function avisar(titulo, texto) {
  aviso.replaceChildren();
  const fuerte = document.createElement('strong');
  fuerte.textContent = titulo;
  aviso.append(fuerte, ` ${texto}`);
  aviso.hidden = false;
}

export function dinero(importe) {
  if (!importe || importe.total == null) return null;
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: importe.moneda, maximumFractionDigits: 0 }).format(importe.total);
}

// ---------- Resumen del diseño ----------
async function pintarPortada(pedido) {
  const caja = $('#pd-portada');
  const imagen = (blob, clase) => {
    const img = document.createElement('img');
    img.className = clase;
    img.alt = '';
    img.src = URL.createObjectURL(blob);
    caja.append(img);
  };
  if (pedido.portada.origen === 'avanzado' && pedido.portada.imagen instanceof Blob) {
    imagen(pedido.portada.imagen, 'pd-entera');
    return;
  }
  if (pedido.portada.fondo instanceof Blob) imagen(pedido.portada.fondo, 'pd-fondo');
  // Los elementos de la portada se pintan con el mismo código que la mesa de trabajo
  try {
    const { pintarElementos } = await import('../tres-pasos/editor.js');
    pintarElementos(caja, pedido.modelo.portada || [], pedido.contexto);
  } catch (e) {
    console.warn('No se pudieron pintar los elementos de la portada', e);
  }
}

function pintarResumen(pedido, tienda) {
  $('#pd-agenda').textContent = pedido.nombre ? `Agenda 2027 de ${pedido.nombre}` : 'Agenda 2027';
  const v = $('#pd-versiculo');
  if (pedido.versiculo) {
    v.textContent = pedido.versiculo.cita;
    const texto = document.createElement('small');
    texto.textContent = `«${pedido.versiculo.texto}»`;
    v.append(texto);
  } else {
    v.textContent = 'Sin versículo';
  }
  const n = pedido.estado.fechas.length;
  $('#pd-fechas').textContent = n === 0 ? 'Sin fechas marcadas' : n === 1 ? '1 fecha marcada' : `${n} fechas marcadas`;
  $('#pd-codigo').textContent = pedido.codigo || '—';
  const total = $('#pd-total');
  const precio = dinero(tienda && tienda.importe);
  total.textContent = precio || 'Precio por definir';
  if (precio && tienda.importe.envioIncluido) {
    const envio = document.createElement('small');
    envio.textContent = `Envío incluido a toda ${tienda.pais || 'Colombia'}`;
    total.append(envio);
  }
}

// ---------- Archivos del diseño ----------
const bytesDeBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function archivosDe(pedido) {
  // diseno.json lleva todo lo necesario para rehacer la agenda; las imágenes grandes van aparte
  const { portada, ...resto } = pedido;
  const diseno = { ...resto, portada: { origen: portada.origen, elementos: portada.elementos || null } };
  const lista = [['diseno.json', new Blob([JSON.stringify(diseno)], { type: 'application/json' })]];
  if (portada.origen === 'avanzado') {
    if (portada.pdf instanceof Blob) lista.push(['portada.pdf', portada.pdf]);
    if (portada.imagen instanceof Blob) lista.push(['portada.png', portada.imagen]);
    if (typeof portada.documento === 'string') lista.push(['portada.designcraft', new Blob([bytesDeBase64(portada.documento)])]);
  } else if (portada.fondo instanceof Blob) {
    lista.push(['portada-fondo.jpg', portada.fondo]);
  }
  return lista;
}

// ---------- Envío ----------
function mostrarErrores(errores) {
  for (const p of formulario.querySelectorAll('[data-error]')) {
    const texto = errores[p.dataset.error] || '';
    p.textContent = texto;
    const campo = p.dataset.error === 'consentimiento' ? $('#f-acepto') : formulario.elements[p.dataset.error];
    if (campo) campo.setAttribute('aria-invalid', String(!!texto));
  }
  const primero = formulario.querySelector('[aria-invalid="true"]');
  if (primero) primero.focus();
}

async function enviarPedido(pedido) {
  const f = formulario.elements;
  const cuerpo = {
    cliente: { nombre: f.nombre.value, correo: f.correo.value, celular: f.celular.value },
    envio: { departamento: f.departamento.value, ciudad: f.ciudad.value, direccion: f.direccion.value, detalle: f.detalle.value, notas: f.notas.value },
    consentimiento: f.acepto.checked,
    diseno: {
      codigo: pedido.codigo,
      nombre: pedido.nombre,
      versiculo: pedido.versiculo ? pedido.versiculo.cita : '',
      fechas: pedido.estado.fechas.length,
      portada: pedido.portada.origen
    }
  };
  const r = await fetch('/api/pedidos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 422) { mostrarErrores(datos.errores || {}); return null; }
  if (!r.ok) throw new Error(datos.mensaje || 'No se pudo crear el pedido.');
  mostrarErrores({});

  const archivos = archivosDe(pedido);
  for (let i = 0; i < archivos.length; i++) {
    const [nombre, blob] = archivos[i];
    estado.textContent = `Enviando tu diseño… ${i + 1} de ${archivos.length}`;
    const subida = await fetch(`/api/pedidos/${datos.id}/archivos/${nombre}`, { method: 'PUT', headers: { 'x-ficha': datos.ficha, 'Content-Type': 'application/octet-stream' }, body: blob });
    if (!subida.ok) {
      const fallo = await subida.json().catch(() => ({}));
      throw new Error(fallo.mensaje || 'No se pudo enviar el diseño.');
    }
  }
  return datos;
}

// ---------- Arranque ----------
const [pedido, tienda] = await Promise.all([
  leerPedidoLocal().catch(() => null),
  fetch('/api/tienda').then((r) => (r.ok ? r.json() : null)).catch(() => null)
]);

if (pedido && typeof pedido.volver === 'string') {
  try { const u = new URL(pedido.volver, location.href); if (u.origin === location.origin) $('#pd-volver').href = u.href; } catch {}
}

if (!pedido || !pedido.portada || !pedido.estado || !pedido.modelo) {
  $('#pd').classList.add('uno');
  document.querySelector('.pd > section').hidden = true;
  avisar('No hay ninguna agenda preparada.', 'Diseña la tuya y pulsa «Pedir esta agenda» en el último paso.');
} else {
  pintarResumen(pedido, tienda);
  pintarPortada(pedido);
  if (!tienda || !tienda.disponible) {
    avisar('Todavía no recibimos pedidos.', 'Tu diseño queda guardado en este navegador; cuando abramos los pedidos podrás terminarlo aquí.');
  } else {
    formulario.hidden = false;
    if (tienda.prueba) avisar('Modo de prueba.', 'El pago es simulado: no se cobra nada y el pedido no se fabrica.');
    // Solo se enlaza una dirección web normal (https o una página de este sitio)
    let politica = null;
    try { politica = tienda.politicaDatos ? new URL(tienda.politicaDatos, location.href) : null; } catch {}
    if (politica && (politica.protocol === 'https:' || politica.origin === location.origin)) {
      const enlace = document.createElement('a');
      enlace.href = politica.href;
      enlace.textContent = 'Política de tratamiento de datos';
      $('#pd-acepto-texto').append(' ', enlace, '.');
    }
    // El aviso de un campo se quita en cuanto el cliente lo corrige
    const alCorregir = (ev) => {
      const campo = ev.target;
      if (!campo.name) return;
      const clave = campo.name === 'acepto' ? 'consentimiento' : campo.name;
      const p = formulario.querySelector(`[data-error="${clave}"]`);
      if (p && p.textContent) { p.textContent = ''; campo.setAttribute('aria-invalid', 'false'); }
    };
    formulario.addEventListener('input', alCorregir);
    formulario.addEventListener('change', alCorregir);
    formulario.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (enviar.disabled) return;
      enviar.disabled = true;
      estado.textContent = 'Creando tu pedido…';
      try {
        const creado = await enviarPedido(pedido);
        if (!creado) { estado.textContent = 'Revisa los datos marcados.'; enviar.disabled = false; return; }
        estado.textContent = 'Abriendo el pago…';
        location.href = creado.pago.url;
      } catch (e) {
        estado.textContent = `${e.message} Inténtalo de nuevo.`;
        enviar.disabled = false;
      }
    });
  }
}

window.__pedido = { pedido, tienda };
