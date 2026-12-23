// Página de pedido: enseña el diseño que se congeló al pulsar «Pedir esta agenda», pide los
// datos de entrega, crea el pedido en el servidor, envía los archivos del diseño (el diseño al
// servidor y lo pesado directamente al almacén), cierra el pedido y lleva al pago.

import { leerPedidoLocal, leerTodosArtesAvanzados } from '../avanzado/traspaso.js';
import { recolectarActivosDiseno, leerBlobMaestro, procesarImagenUsuario } from '../tres-pasos/imagenes.js';
import { normalizarMateriales, calcularImporte, disenoLlevaOro, infoMateriales } from '../../comun/materiales.js';
import { enviarArchivos, FalloEnvio, MENSAJES, avisoDeAlmacen } from './envio.js';
import { obrasSinVenta, esLicenciaPendiente } from '../../comun/venta.js';
import { muestraVersiculo, resumirCitas, versiculosDe } from '../../comun/biblia.js';

const $ = (s) => document.querySelector(s);
const formulario = $('#pd-form');
const aviso = $('#pd-aviso');
const estado = $('#pd-estado');
const enviar = $('#pd-enviar');
const envio = $('#pd-envio');
const barra = $('#pd-envio-barra');
const envioTexto = $('#pd-envio-texto');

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

const megas = (bytes) => `${(bytes / 1048576).toFixed(1).replace('.', ',')} MB`;

// ---------- Resumen del diseño ----------
// La contraportada solo se enseña si lleva algo: lisa, no cuenta nada que no diga la portada
async function pintarContraportada(pedido) {
  const elementos = Array.isArray(pedido.modelo.contraportada) ? pedido.modelo.contraportada.filter((e) => e && !e.oculto) : [];
  const caja = $('#pd-atras');
  if (!elementos.length) return;
  try {
    const { pintarElementos } = await import('../tres-pasos/editor.js');
    const ctx = pedido.contexto, p = ctx.paleta, f = String(pedido.contra || '');
    const suyo = /^#[0-9a-f]{6}$/i.test(f) ? f : f === 'fondo' ? p.fondo : f === 'acento' ? p.acento : p.tonos[/^tono[0-4]$/.test(f) ? Number(f[4]) : 4];
    const sobre = ctx.estampa ? ctx.estampa.base : suyo;
    caja.style.background = sobre;
    caja.hidden = false;
    pintarElementos(caja, elementos, { ...ctx, sobre });
  } catch (e) {
    caja.hidden = true;
    console.warn('No se pudo pintar la contraportada', e);
  }
}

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

// El total que se enseña antes de pedir sale de la misma cuenta que hace el servidor, con lo
// que este navegador sabe del diseño. El que vale es el del servidor: llega al cerrar el pedido.
function importeEstimado(pedido, tienda) {
  try {
    return calcularImporte(normalizarMateriales(pedido.materiales || pedido.estado?.materiales), disenoLlevaOro(pedido));
  } catch {
    return tienda && tienda.importe ? tienda.importe : null;
  }
}

function pintarTotal(importe, pais) {
  const total = $('#pd-total');
  const precio = dinero(importe);
  total.textContent = precio || 'Precio por definir';
  if (precio && importe.envioIncluido) {
    const nota = document.createElement('small');
    nota.textContent = `Envío incluido a toda ${pais || 'Colombia'}`;
    total.append(nota);
  }
}

// Con portada del modo avanzado, la de la mesa no va en la agenda
const versiculosDelPedido = (pedido) => versiculosDe(pedido.portada.origen === 'avanzado' ? { ...pedido.modelo, portada: null } : pedido.modelo, pedido.versiculo);

function pintarResumen(pedido, tienda, importe) {
  $('#pd-agenda').textContent = pedido.nombre ? `Agenda 2027 de ${pedido.nombre}` : 'Agenda 2027';
  const v = $('#pd-versiculo');
  const vs = versiculosDelPedido(pedido);
  v.textContent = resumirCitas(vs) || (vs.length ? 'Con versículo' : 'Sin versículo');
  if (vs.length === 1) {
    const texto = document.createElement('small');
    texto.textContent = muestraVersiculo(vs[0]);
    v.append(texto);
  }
  const n = pedido.estado.fechas.length;
  $('#pd-fechas').textContent = n === 0 ? 'Sin fechas marcadas' : n === 1 ? '1 fecha marcada' : `${n} fechas marcadas`;
  try {
    $('#pd-materiales').textContent = infoMateriales(pedido.materiales || pedido.estado?.materiales).resumenCorto;
  } catch {
    $('#pd-materiales').closest('div').hidden = true;
  }
  $('#pd-codigo').textContent = pedido.codigo || '—';
  pintarTotal(importe, tienda && tienda.pais);
}

// ---------- Archivos del diseño ----------
const bytesDeBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// diseno.json viaja al servidor en una sola petición, y en el sitio publicado las funciones no
// admiten cuerpos de más de 4,5 MB. Por eso lleva solo datos: cada imagen va en su archivo.
const MAX_DISENO_BYTES = 3.5 * 1048576;

function blobDeImagenIncrustada(src) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(src);
  if (!m) return null;
  try { return new Blob([bytesDeBase64(src.slice(m[0].length))], { type: m[1] }); } catch { return null; }
}

// Todas las listas de elementos de un modelo: las superficies y los retoques por mes y por semana
function listasDe(modelo) {
  const retoques = modelo.retoques && typeof modelo.retoques === 'object' && !Array.isArray(modelo.retoques) ? Object.values(modelo.retoques) : [];
  return [modelo.portada, modelo.contraportada, modelo.paginas, modelo.mes, modelo.dia, modelo.notas, ...retoques].filter(Array.isArray);
}

// Reúne todo lo que hay que enviar: diseno.json (el primero) y los archivos pesados.
//   faltan     imágenes cuyo original ya no está en este navegador
//   demasiado  bytes de diseno.json si pasa del tope (0 si cabe)
async function prepararArchivos(pedido) {
  const { portada, ...resto } = pedido;
  const pesados = [];
  if (portada.origen === 'avanzado') {
    if (portada.pdf instanceof Blob) pesados.push({ nombre: 'portada.pdf', blob: portada.pdf });
    if (portada.imagen instanceof Blob) pesados.push({ nombre: 'portada.png', blob: portada.imagen });
    if (typeof portada.documento === 'string' && portada.documento) pesados.push({ nombre: 'portada.designcraft', blob: new Blob([bytesDeBase64(portada.documento)]) });
  } else if (portada.fondo instanceof Blob) {
    pesados.push({ nombre: 'portada-fondo.jpg', blob: portada.fondo });
  }

  // El modelo que se envía es una copia: el diseño guardado en este navegador no se toca
  const modelo = JSON.parse(JSON.stringify(pedido.modelo));
  const imagenes = listasDe(modelo).flat().filter((el) => el && el.tipo === 'imagen');

  // Imágenes de antes de que cada foto tuviera su archivo: van incrustadas en el diseño. Se
  // pasan a archivo aquí; si alguna no se deja, se queda como estaba.
  for (const el of imagenes) {
    if (el.assetId || typeof el.src !== 'string') continue;
    const incrustada = blobDeImagenIncrustada(el.src);
    if (!incrustada) continue;
    try {
      el.assetId = (await procesarImagenUsuario(incrustada)).assetId;
    } catch (e) {
      console.warn('No se pudo pasar a archivo una imagen incrustada del diseño', e);
    }
  }

  // Imágenes del cliente a 300 ppp, guardadas en este navegador al colocarlas en la agenda
  const subidas = new Set();
  for (const assetId of recolectarActivosDiseno({ modelo })) {
    const maestra = await leerBlobMaestro(assetId).catch(() => null);
    if (maestra && maestra.blob instanceof Blob) {
      pesados.push({ nombre: maestra.nombreArchivo, blob: maestra.blob });
      subidas.add(assetId);
    }
  }
  // La imagen que sube como archivo no viaja además dentro del diseño (ni su copia ligera). La
  // que no tiene archivo ni copia no se puede imprimir.
  const sinOriginal = new Set();
  for (const el of imagenes) {
    if (!el.assetId) continue;
    if (subidas.has(el.assetId)) delete el.src;
    else if (!el.src) sinOriginal.add(el.assetId);
  }

  // Artes del modo avanzado para las páginas interiores (la portada ya va arriba)
  const artes = {};
  const guardados = await leerTodosArtesAvanzados().catch(() => ({}));
  for (const [seccion, arte] of Object.entries(guardados || {})) {
    if (seccion === 'portada' || !arte || typeof arte !== 'object') continue;
    const png = arte.png instanceof Blob ? arte.png : arte.imagen instanceof Blob ? arte.imagen : null;
    if (!png) continue;
    const tienePdf = arte.pdf instanceof Blob;
    const tieneDocumento = typeof arte.documento === 'string' && !!arte.documento;
    pesados.push({ nombre: `avanzado-${seccion}.png`, blob: png });
    if (tienePdf) pesados.push({ nombre: `avanzado-${seccion}.pdf`, blob: arte.pdf });
    if (tieneDocumento) pesados.push({ nombre: `avanzado-${seccion}.designcraft`, blob: new Blob([bytesDeBase64(arte.documento)]) });
    artes[seccion] = {
      activo: true,
      seccion,
      fecha: arte.fecha,
      anchoMm: arte.anchoMm,
      altoMm: arte.altoMm,
      sangreMm: arte.sangreMm,
      posicion: arte.posicion,
      tienePng: true,
      tienePdf,
      tieneDesigncraft: tieneDocumento,
      archivoPng: `avanzado-${seccion}.png`
    };
  }

  // diseno.json lleva todo lo necesario para rehacer la agenda; lo pesado va en archivos aparte.
  // De la portada solo dice de dónde sale: su descripción para el modo avanzado (con cada foto
  // incrustada) no la usa nadie fuera de este navegador.
  const diseno = { ...resto, modelo, portada: { origen: portada.origen }, artesAvanzados: artes };
  const json = new Blob([JSON.stringify(diseno)], { type: 'application/json' });
  return {
    archivos: [{ nombre: 'diseno.json', blob: json }, ...pesados],
    faltan: sinOriginal.size,
    demasiado: json.size > MAX_DISENO_BYTES ? json.size : 0
  };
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

// Devuelve { id, ficha, subidaDirecta } o null si hay datos por corregir
async function crearPedido(pedido) {
  const f = formulario.elements;
  const cuerpo = {
    cliente: { nombre: f.nombre.value, correo: f.correo.value, celular: f.celular.value },
    envio: { departamento: f.departamento.value, ciudad: f.ciudad.value, direccion: f.direccion.value, detalle: f.detalle.value, notas: f.notas.value },
    consentimiento: f.acepto.checked,
    // Lo que el pedido lleva de materiales lo vuelve a sacar el servidor del diseño que recibe
    materiales: pedido.materiales || null,
    diseno: {
      codigo: pedido.codigo,
      nombre: pedido.nombre,
      versiculo: resumirCitas(versiculosDelPedido(pedido)),
      fechas: pedido.estado.fechas.length,
      portada: pedido.portada.origen,
      lomo: typeof pedido.lomo === 'string' ? pedido.lomo : ''
    }
  };
  const r = await fetch('/api/pedidos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 422) { mostrarErrores(datos.errores || {}); return null; }
  if (!r.ok) throw new Error(datos.mensaje || 'No se pudo crear el pedido.');
  mostrarErrores({});
  return { id: datos.id, ficha: datos.ficha, subidaDirecta: !!datos.subidaDirecta };
}

function pintarAvance({ enviados, total, hechos, cuantos }) {
  envio.hidden = false;
  barra.max = Math.max(1, total);
  barra.value = enviados;
  const archivos = `${hechos} de ${cuantos} ${cuantos === 1 ? 'archivo' : 'archivos'}`;
  envioTexto.textContent = total > 1048576 ? `${archivos} · ${megas(enviados)} de ${megas(total)}` : archivos;
}

// Un fallo que ya le dice al cliente qué tiene que hacer: se enseña tal cual, sin «inténtalo de nuevo»
const yaDicho = (mensaje) => Object.assign(new Error(mensaje), { completo: true });

// Solo se va a una dirección de pago normal: una página de este sitio o una pasarela por https
function destinoDePago(url) {
  try {
    const u = new URL(url, location.href);
    return u.origin === location.origin || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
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
  let mostrado = importeEstimado(pedido, tienda);
  pintarResumen(pedido, tienda, mostrado);
  pintarPortada(pedido);
  pintarContraportada(pedido);
  // Obras que se pueden ver pero todavía no se venden: el pedido no sigue (el servidor también lo comprueba)
  const obrasBloqueadas = obrasSinVenta(listasDe(pedido.modelo));
  const sinVenta = obrasBloqueadas.length > 0;
  if (obrasBloqueadas.some(esLicenciaPendiente)) {
    avisar('Esta portada todavía no se puede pedir.', 'Usa una foto marcada como «vista previa · licencia pendiente»: es de pago y su licencia no se ha comprado. Vuelve a tu agenda y elige otra portada.');
  } else if (sinVenta) {
    avisar('Esta portada todavía no se puede pedir.', 'Usa una foto de un parque nacional, y esas aún no están a la venta. Vuelve a tu agenda y elige otra portada.');
  } else if (!tienda || !tienda.disponible) {
    avisar('Todavía no recibimos pedidos.', 'Tu diseño queda guardado en este navegador; cuando abramos los pedidos podrás terminarlo aquí.');
  } else if (tienda.subidaDirecta && tienda.subidaLista === false) {
    // El almacén está en R2 y su bucket no acepta subidas desde este sitio (o este sitio no
    // está entre los orígenes configurados): se sabe antes de pedir ningún dato. Lo arregla
    // quien administra el sitio (src/servidor/LEEME.md, «CORS del bucket»).
    console.error(avisoDeAlmacen(tienda));
    avisar('Ahora mismo no podemos recibir tu pedido.', MENSAJES.almacen);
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

    let preparado = null; // archivos del diseño, reunidos una vez
    let creado = null;    // pedido ya creado: un reintento sigue con el mismo, no crea otro
    let pago = '';        // adónde ir a pagar, cuando el pedido ya está cerrado

    // Devuelve false si el cliente tiene algo que corregir o confirmar antes de seguir
    async function tramitar() {
      if (pago) { location.href = pago; return true; }
      if (!preparado) {
        estado.textContent = 'Preparando tu diseño…';
        preparado = await prepararArchivos(pedido);
      }
      if (preparado.demasiado) {
        throw yaDicho(`El diseño de tu agenda pesa demasiado para enviarlo (${megas(preparado.demasiado)}; el máximo son ${megas(MAX_DISENO_BYTES)}). Suele deberse a imágenes guardadas dentro del propio diseño: vuelve a tu agenda, quítalas, colócalas de nuevo y repite el pedido.`);
      }
      if (preparado.faltan) {
        const n = preparado.faltan;
        throw yaDicho(`En este navegador ya no ${n === 1 ? 'está la imagen original de una foto' : `están las imágenes originales de ${n} fotos`} de tu agenda. Vuelve a tu agenda, ${n === 1 ? 'colócala' : 'colócalas'} otra vez y repite el pedido.`);
      }
      if (!creado) {
        estado.textContent = 'Creando tu pedido…';
        creado = await crearPedido(pedido);
        if (!creado) { estado.textContent = 'Revisa los datos marcados.'; return false; }
        // El pedido ya existe con estos datos: no se cambian a mitad del envío
        for (const campo of formulario.elements) if (campo !== enviar) campo.disabled = true;
      }
      estado.textContent = 'Enviando tu diseño…';
      await enviarArchivos({ id: creado.id, ficha: creado.ficha, archivos: preparado.archivos, directa: creado.subidaDirecta, alAvanzar: pintarAvance });

      estado.textContent = 'Comprobando tu pedido…';
      const r = await fetch(`/api/pedidos/${creado.id}/pago`, { method: 'POST', headers: { 'x-ficha': creado.ficha } });
      const cierre = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(cierre.mensaje || 'No se pudo preparar el pago.');
      if (cierre.estado === 'pagado') { location.href = `/pedido/gracias#pedido=${encodeURIComponent(creado.id)}&ficha=${encodeURIComponent(creado.ficha)}`; return true; }
      pago = destinoDePago(cierre.pago && cierre.pago.url);
      if (!pago) throw new Error('No se pudo preparar el pago.');
      // El total firme lo pone el servidor con el diseño que recibió. Si no es el que se
      // enseñaba aquí, se enseña el bueno y el cliente decide si sigue.
      if (cierre.importe && mostrado && cierre.importe.total !== mostrado.total) {
        mostrado = cierre.importe;
        pintarTotal(mostrado, tienda.pais);
        estado.textContent = `El total de tu pedido es ${dinero(mostrado)}. Pulsa «Ir a pagar» para continuar.`;
        return false;
      }
      estado.textContent = 'Abriendo el pago…';
      location.href = pago;
      return true;
    }

    formulario.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (enviar.disabled) return;
      enviar.disabled = true;
      envio.dataset.estado = 'enviando';
      try {
        if (await tramitar()) return;
        enviar.textContent = 'Ir a pagar';
        enviar.disabled = false;
      } catch (e) {
        if (e instanceof FalloEnvio) console.warn(`[pedido] No se pudo enviar ${e.nombre || 'un archivo'} (${e.causa})`);
        envio.dataset.estado = 'fallo';
        estado.textContent = e instanceof FalloEnvio || e.completo ? e.message : `${e.message}${/[.!?]$/.test(e.message) ? '' : '.'} Inténtalo de nuevo.`;
        // Con el pedido ya creado, el botón reintenta el envío de lo que falte
        enviar.textContent = creado ? 'Reintentar el envío' : 'Ir a pagar';
        enviar.disabled = false;
      }
    });
  }
}

window.__pedido = { pedido, tienda };
