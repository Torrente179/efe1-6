// Modo avanzado: aloja el motor de maquetación (DesignCraft compilado a WebAssembly, con
// nuestro puente de órdenes) y reconstruye en él la portada que el cliente hizo en la mesa de
// trabajo: fondo, formas, imágenes y textos llegan como objetos editables sobre un A5 con sangre.
// «Usar esta portada» hace el camino de vuelta: guarda la imagen, el documento y el PDF de la
// portada terminada para que la mesa de trabajo y el pedido usen esa.
// El motor vive en una página aparte dentro de un <iframe>; se habla con él por postMessage,
// así funciona igual si mañana se aloja en otro dominio.

import { ANCHO_PT, ALTO_PT, SANGRE_PT, MARGEN_PT } from './pagina.js';
import { leerTraspaso, leerPortadaAvanzada, guardarPortadaAvanzada } from './traspaso.js';
import datosTipografias from '../../contenido/tipografias.json';

const carpeta = (v, porDefecto) => String(v || porDefecto).replace(/\/?$/, '/');
const BASE = carpeta(import.meta.env.PUBLIC_MOTOR_AVANZADO, '/motor-avanzado/');
const FUENTES = carpeta(import.meta.env.PUBLIC_FUENTES, '/fuentes/');
// Origen del motor: la portada solo se envía ahí y solo se atienden mensajes que vengan de ahí
const ORIGEN_MOTOR = new URL(BASE, location.href).origin;

// Tipografías de la mesa de trabajo (src/contenido/tipografias.json): familia tal como la nombra
// CSS → archivo de la letra en /fuentes/, ejes variables (mín., máx.) e instancias con nombre
const TIPOGRAFIAS = {};
for (const f of Array.isArray(datosTipografias) ? datosTipografias : []) {
  const familia = f && typeof f.pila === 'string' ? f.pila.split(',')[0].trim().replace(/^["']|["']$/g, '') : '';
  if (familia && f.motor && typeof f.motor.fuente === 'string') {
    TIPOGRAFIAS[familia] = { archivo: f.motor.fuente, ejes: f.motor.ejes || null, instancias: f.motor.instancias || null };
  }
}

const marco = document.getElementById('av-motor');
const estado = document.getElementById('av-estado');
const avance = document.getElementById('av-avance');
const aviso = document.getElementById('av-aviso');
const avisoTexto = document.getElementById('av-aviso-texto');
const volver = document.getElementById('av-volver');
const usar = document.getElementById('av-usar');
const dialogo = document.getElementById('av-salida');

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const decir = (texto) => { estado.textContent = texto; };

function mostrarAviso(texto) {
  marco.hidden = true;
  aviso.hidden = false;
  avisoTexto.textContent = texto;
  avance.hidden = true;
  decir('');
}

// ---------- Canal de órdenes ----------
let sec = 0;
const espera = new Map();

function pedir(mensaje, transferir, que) {
  return new Promise((resolver, rechazar) => {
    const id = ++sec;
    const reloj = setTimeout(() => { espera.delete(id); rechazar(new Error(`El motor no respondió a «${que}»`)); }, 60000);
    espera.set(id, { resolver, reloj });
    marco.contentWindow.postMessage({ ...mensaje, id }, ORIGEN_MOTOR, transferir || []);
  });
}

const control = (metodo, parametros = {}) => pedir({ paca: 'control', metodo, parametros }, null, metodo);

async function ejecutar(orden, parametros = {}) {
  const r = await control('engine.execute', { command: orden, params: parametros });
  if (!r || !r.ok) throw new Error(`${orden}: ${r ? r.error : 'sin respuesta'}`);
  return r.result;
}

window.addEventListener('message', (ev) => {
  if (ev.source !== marco.contentWindow || ev.origin !== ORIGEN_MOTOR) return;
  const d = ev.data;
  if (!d || typeof d !== 'object') return;
  if (d.paca === 'lista') alEstarLista();
  else if (d.paca === 'fallo') mostrarAviso(`El motor de maquetación no pudo arrancar en este navegador. ${d.detalle || ''}`);
  else if (d.paca === 'progreso') {
    const p = d.total > 0 ? limitar(d.recibido / d.total, 0, 1) : 0;
    avance.style.setProperty('--p', p.toFixed(4));
    if (!iniciado) decir(p < 1 ? `Descargando el motor de maquetación… ${Math.round(p * 100)} %` : 'Abriendo el motor de maquetación…');
  } else if (d.paca === 'respuesta') {
    const p = espera.get(d.id);
    if (p) { espera.delete(d.id); clearTimeout(p.reloj); p.resolver(d.respuesta); }
  }
});

// ---------- Tipografías ----------
const cargadas = new Set();

async function cargarTipografia(familia) {
  const f = TIPOGRAFIAS[familia];
  if (!f || cargadas.has(familia)) return;
  cargadas.add(familia);
  try {
    const r = await fetch(FUENTES + f.archivo);
    if (!r.ok) throw new Error(`${r.status}`);
    const bytes = await r.arrayBuffer();
    const resp = await pedir({ paca: 'fuente', bytes }, [bytes], `tipografía ${familia}`);
    if (!resp || !resp.ok) throw new Error(resp ? resp.error : 'sin respuesta');
  } catch (e) {
    console.warn(`No se pudo cargar la tipografía ${familia}`, e);
  }
}

// «Regular {wght:850,wdth:122}»: la instancia Regular con los ejes de este texto
function estiloDe(t) {
  const f = TIPOGRAFIAS[t.familia];
  if (f && f.instancias) return f.instancias[t.peso] || 'Regular';
  if (!f || !f.ejes) return 'Regular';
  const valor = { wght: t.peso, wdth: t.ancho, opsz: t.tam, SOFT: 0, WONK: 0 };
  const ejes = Object.entries(f.ejes).map(([eje, [min, max]]) => `${eje}:${+limitar(valor[eje] ?? min, min, max).toFixed(2)}`);
  return `Regular {${ejes.join(',')}}`;
}

// ---------- Colores ----------
const muestras = new Map();
async function muestra(hex) {
  if (!hex) return '[None]';
  const clave = hex.toLowerCase();
  if (!muestras.has(clave)) muestras.set(clave, (await ejecutar('swatch.create', { color: clave })).name);
  return muestras.get(clave);
}

// ---------- Imágenes ----------
function aBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function base64DeBlob(blob) {
  return aBase64(new Uint8Array(await blob.arrayBuffer()));
}

// El motor lee PNG y JPEG; lo demás (WebP, GIF) se pasa a PNG aquí
async function imagenParaMotor(src) {
  const m = /^data:image\/(png|jpeg);base64,/.exec(src);
  if (m) return { base64: src.slice(m[0].length), nombre: m[1] === 'png' ? 'imagen.png' : 'imagen.jpg' };
  const img = new Image();
  img.src = src;
  await img.decode();
  const lienzo = document.createElement('canvas');
  lienzo.width = img.naturalWidth;
  lienzo.height = img.naturalHeight;
  lienzo.getContext('2d').drawImage(img, 0, 0);
  const blob = await new Promise((r) => lienzo.toBlob(r, 'image/png'));
  return { base64: await base64DeBlob(blob), nombre: 'imagen.png' };
}

// ---------- Elementos de la portada ----------
const rectDe = (d) => [d.cx - d.an / 2, d.cy - d.al / 2, d.cx + d.an / 2, d.cy + d.al / 2];
const ALIN = { izq: 'left', centro: 'center', der: 'right' };
const ANCLA = { izq: 'leftCenter', centro: 'center', der: 'rightCenter' };

async function caracter(t) {
  const a = {
    size: t.tam,
    leading: { kind: 'points', value: t.interlinea },
    tracking: t.espaciado,
    capitalization: t.mayus ? 'allCaps' : 'normal',
    fill: await muestra(t.color)
  };
  if (TIPOGRAFIAS[t.familia]) {
    a.fontFamily = t.familia;
    a.fontStyle = estiloDe(t);
  }
  if (t.contorno) {
    // Detrás del relleno solo asoma la mitad del trazo, y el motor la dibuja entera por fuera
    a.stroke = await muestra(t.contorno.color);
    a.strokeWeight = t.contorno.detras ? +(t.contorno.grosor / 2).toFixed(3) : t.contorno.grosor;
    a.strokeBehindFill = !!t.contorno.detras;
  }
  return a;
}

// Volteo, giro, opacidad y sombra: lo mismo para cualquier objeto
async function acabados(ids, d) {
  if (d.vx) await ejecutar('transform.flip', { axis: 'horizontal', ids });
  if (d.vy) await ejecutar('transform.flip', { axis: 'vertical', ids });
  if (d.rot) await ejecutar('transform.rotate', { angle: -d.rot, ids });
  const efectos = {};
  if (d.opacidad < 1) efectos.opacity = d.opacidad;
  if (d.sombra) {
    const s = d.sombra;
    efectos.effects = {
      dropShadow: {
        on: true,
        color: await muestra('#281c08'),
        opacity: s.opacidad,
        distance: +Math.hypot(s.dx, s.dy).toFixed(2),
        angle: +((Math.atan2(s.dy, -s.dx) * 180) / Math.PI).toFixed(1),
        size: s.desenfoque
      }
    };
  }
  if (efectos.opacity != null || efectos.effects) await ejecutar('object.effects', { ids, ...efectos });
}

async function ponerTexto(d) {
  const esVersiculo = d.tipo === 'versiculo';
  const texto = esVersiculo ? `${d.texto}\n${d.cita.texto}` : d.texto;
  const f = await ejecutar('frame.create', { rect: rectDe(d), content: 'text', text: texto, caret: false });
  await ejecutar('selection.set', { ids: [f.id] });
  await ejecutar('type.char', { attrs: await caracter(d) });
  // Sin partir palabras y con saltos de línea uno a uno, como compone el navegador
  await ejecutar('type.para', { attrs: { align: ALIN[d.alin] || 'left', hyphenate: false, composer: 'singleLine' } });
  if (esVersiculo) {
    // La cita va en su propio párrafo, más pequeña (posiciones en bytes UTF-8)
    const cod = new TextEncoder();
    const desde = cod.encode(`${d.texto}\n`).length;
    await ejecutar('text.select', { story: f.story, anchor: desde, focus: desde + cod.encode(d.cita.texto).length });
    await ejecutar('type.char', { attrs: await caracter(d.cita) });
    await ejecutar('type.para', { attrs: { spaceBefore: d.separacion } });
    await ejecutar('text.exitToFrame');
  }
  // El marco se ciñe al texto y crece desde su ancla, como en la mesa de trabajo
  const unaPieza = d.sinPartir && !esVersiculo;
  await ejecutar('object.textFrameOptions', {
    ids: [f.id],
    autoSize: unaPieza ? 'heightAndWidth' : 'heightOnly',
    autoSizeReference: unaPieza ? ANCLA[d.alin] || 'leftCenter' : 'center',
    noLineBreaks: unaPieza
  });
  await acabados([f.id], d);
}

async function ponerForma(d) {
  const r = await ejecutar('edit.pasteSvg', { svg: d.svg, at: [d.cx, d.cy] });
  if (d.degradado && r.ids.length === 1) {
    const g = d.degradado;
    try {
      await ejecutar('object.gradient', { kind: 'linear', stops: [{ location: 0, color: g.de }, { location: 100, color: g.a }], angle: g.angulo, ids: r.ids });
    } catch (e) {
      console.warn('No se pudo aplicar el degradado', e);
    }
  }
  // El giro y el volteo ya van dentro del dibujo
  await acabados(r.ids, { opacidad: d.opacidad, sombra: d.sombra });
}

async function ponerImagen(d) {
  const img = await imagenParaMotor(d.src);
  const f = await ejecutar('frame.create', { rect: rectDe(d), shape: d.mascara === 'circulo' ? 'ellipse' : 'rectangle', content: 'graphic' });
  const ids = [f.id];
  await ejecutar('file.place', { base64: img.base64, name: img.nombre, frame: f.id });
  await ejecutar('object.fit', { mode: 'fillProportionally', ids });
  if (d.mascara === 'arco') {
    const arco = { shape: 'rounded', size: +(d.an / 2).toFixed(2) };
    await ejecutar('object.cornerOptions', { ids, shape: 'rounded', size: arco.size, corners: [arco, arco, { shape: 'none', size: 0 }, { shape: 'none', size: 0 }] });
  } else if (d.mascara !== 'circulo' && d.radio > 0) {
    await ejecutar('object.cornerOptions', { ids, shape: 'rounded', size: d.radio });
  }
  if (d.borde) await ejecutar('object.stroke', { ids, swatch: await muestra(d.borde.color), weight: d.borde.grosor, align: 'outside' });
  await acabados(ids, d);
}

const PONER = { texto: ponerTexto, versiculo: ponerTexto, forma: ponerForma, imagen: ponerImagen };

// ---------- Documento del cliente ----------
async function montarDocumento(diseno) {
  try { await ejecutar('app.language', { lang: 'es' }); } catch {}
  const elementos = (diseno && Array.isArray(diseno.elementos) ? diseno.elementos : []).filter((e) => e && PONER[e.tipo]);
  const familias = new Set();
  for (const e of elementos) {
    if (e.familia) familias.add(e.familia);
    if (e.cita && e.cita.familia) familias.add(e.cita.familia);
  }
  await Promise.all([...familias].map(cargarTipografia));

  const nombre = (diseno && diseno.nombre) || '';
  await ejecutar('file.new', {
    width: ANCHO_PT, height: ALTO_PT, pages: 1, facingPages: false,
    margins: MARGEN_PT, bleed: SANGRE_PT, title: nombre ? `Portada de ${nombre}` : 'Portada'
  });
  // El arte de la portada es RGB: las transparencias (sombras, opacidad) se funden también en RGB
  // para que los colores no cambien respecto a lo que se vio en la mesa de trabajo
  try { await ejecutar('edit.transparencyBlendSpace', { space: 'rgb' }); } catch {}
  if (!diseno) return { titulo: 'Documento A5 en blanco', puestos: 0, fallidos: 0, fondo: false };

  // El fondo va a sangre, en su propia capa y bloqueada para no moverlo sin querer
  let hayFondo = false;
  if (diseno.fondo instanceof Blob) {
    try {
      const capas = (await control('document.inspect')).result.layers;
      const f = await ejecutar('frame.create', { rect: [-SANGRE_PT, -SANGRE_PT, ANCHO_PT + SANGRE_PT, ALTO_PT + SANGRE_PT], content: 'graphic' });
      await ejecutar('file.place', { base64: await base64DeBlob(diseno.fondo), name: 'fondo-portada.jpg', frame: f.id });
      await ejecutar('object.fit', { mode: 'fillProportionally', ids: [f.id] });
      hayFondo = true;
      await ejecutar('layer.set', { id: capas[0].id, name: 'Fondo', color: [150, 150, 150], locked: true });
      const nueva = await ejecutar('layer.new', { name: 'Diseño' });
      if (nueva && nueva.id != null) {
        await ejecutar('layer.set', { id: nueva.id, color: [43, 155, 255] });
        await ejecutar('layer.activate', { id: nueva.id });
      }
    } catch (e) {
      console.warn('No se pudo colocar el fondo de la portada', e);
    }
  }

  let puestos = 0;
  let fallidos = 0;
  for (const e of elementos) {
    try {
      await PONER[e.tipo](e);
      puestos++;
    } catch (err) {
      fallidos++;
      console.warn(`No se pudo traer un elemento (${e.tipo})`, err);
    }
  }
  await prepararVista();
  return { titulo: nombre ? `Portada de ${nombre}` : 'Tu portada', puestos, fallidos, fondo: hayFondo };
}

async function prepararVista() {
  try { await ejecutar('edit.deselectAll'); } catch {}
  try {
    // Sin los bordes de ayuda de cada marco, la portada se ve como es; siguen en Ver › Bordes de marco
    const vista = (await control('ui.inspect')).result;
    if (vista && vista.ui && vista.ui.frameEdges) await ejecutar('view.frameEdges');
  } catch {}
  try { await ejecutar('view.fitPage'); } catch {}
}

// ---------- Seguir con la portada que ya se usó ----------
async function abrirGuardada(guardada) {
  try { await ejecutar('app.language', { lang: 'es' }); } catch {}
  await Promise.all((Array.isArray(guardada.familias) ? guardada.familias : []).map(cargarTipografia));
  await ejecutar('file.openBytes', { name: 'portada.designcraft', base64: guardada.documento });
  await prepararVista();
  return { titulo: guardada.nombre ? `Portada de ${guardada.nombre}` : 'Tu portada', continua: true };
}

// ---------- Camino de vuelta: usar esta portada ----------
let nombreCliente = '';
let firmaBase = null;   // el documento tal como llegó o como se usó por última vez

function blobDeBase64(base64, tipo) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

function huella(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ':' + texto.length;
}

const firmaActual = async () => huella((await ejecutar('file.serialize')).base64);

function irALaMesa() {
  try { sessionStorage.setItem('paca-llegada', 'mesa'); } catch {}
  location.href = volver.href;
}

async function usarPortada() {
  if (usar.disabled) return;
  usar.disabled = true;
  decir('Guardando tu portada…');
  try {
    // La agenda es A5: una portada de otra medida no encaja ni en pantalla ni en la imprenta
    const doc0 = (await control('document.inspect')).result;
    const medida = doc0 && doc0.settings;
    if (!medida) throw new Error('No hay ningún documento abierto.');
    if (Math.abs(medida.pageWidth - ANCHO_PT) > 0.6 || Math.abs(medida.pageHeight - ALTO_PT) > 0.6) {
      throw new Error('La portada tiene que medir 148 × 210 mm (A5). Cámbialo en Archivo › Ajustar documento.');
    }
    const imagen = await control('ui.render', { page: 0, scale: 3, bleed: false });
    if (!imagen || !imagen.ok) throw new Error('No se pudo pintar la portada.');
    const documento = await ejecutar('file.serialize');
    // PDF de la primera página con la sangre, para la imprenta
    let pdf = null;
    try {
      const r = await ejecutar('file.exportPdf', { pages: '1', bleed: true });
      if (r && r.base64) pdf = blobDeBase64(r.base64, 'application/pdf');
    } catch (e) {
      console.warn('No se pudo generar el PDF de la portada', e);
    }
    let familias = [];
    try { familias = [...new Set((await ejecutar('font.list')).map((f) => f.family))].filter((f) => TIPOGRAFIAS[f]); } catch {}
    await guardarPortadaAvanzada({
      version: 1,
      imagen: blobDeBase64(imagen.result.pngBase64, 'image/png'),
      documento: documento.base64,
      pdf,
      familias,
      nombre: nombreCliente,
      fecha: Date.now()
    });
    firmaBase = huella(documento.base64);
    irALaMesa();
  } catch (e) {
    console.warn('No se pudo usar la portada', e);
    decir(/^La portada tiene|^No hay/.test(e.message) ? e.message : 'No se pudo guardar la portada. Inténtalo de nuevo.');
    usar.disabled = false;
  }
}

usar.addEventListener('click', usarPortada);

// Al volver sin usar la portada: si el documento cambió, se pregunta antes de perderlo
volver.addEventListener('click', async (ev) => {
  if (!firmaBase) return;
  ev.preventDefault();
  let cambiada = false;
  try {
    const actual = await Promise.race([firmaActual(), new Promise((r) => setTimeout(() => r(firmaBase), 2500))]);
    cambiada = actual !== firmaBase;
  } catch {}
  if (cambiada && typeof dialogo.showModal === 'function') dialogo.showModal();
  else irALaMesa();
});

dialogo.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-salida]');
  if (!b) return;
  dialogo.close();
  if (b.dataset.salida === 'usar') usarPortada();
  else if (b.dataset.salida === 'salir') irALaMesa();
});

let iniciado = false;
let alTerminar;
const terminado = new Promise((r) => { alTerminar = r; });

async function alEstarLista() {
  if (iniciado) return;
  iniciado = true;
  avance.hidden = true;
  decir('Preparando tu portada…');
  let resumen = null;
  try {
    const [diseno, guardada] = await Promise.all([leerTraspaso(), leerPortadaAvanzada()]);
    if (diseno && typeof diseno.volver === 'string') {
      // Solo se vuelve a una página de este mismo sitio
      try { const u = new URL(diseno.volver, location.href); if (u.origin === location.origin) volver.href = u.href; } catch {}
    }
    nombreCliente = (diseno && diseno.nombre) || (guardada && guardada.nombre) || '';
    // Se sigue con la portada guardada si la mesa lo pide o si es más reciente que lo que
    // envió la mesa; si no, se reconstruye la portada de la mesa
    const hayGuardada = !!guardada && typeof guardada.documento === 'string';
    const seguir = hayGuardada && (!diseno || diseno.continuar || (guardada.fecha || 0) > (diseno.fecha || 0));
    if (seguir) {
      resumen = await abrirGuardada(guardada);
      decir(`${resumen.titulo} · sigues donde la dejaste`);
    } else {
      resumen = await montarDocumento(diseno && !diseno.continuar ? diseno : null);
      const partes = [resumen.titulo, 'A5 con 3 mm de sangre'];
      if (resumen.puestos) partes.push(`${resumen.puestos} ${resumen.puestos === 1 ? 'objeto editable' : 'objetos editables'}`);
      if (resumen.fondo) partes.push('fondo en su capa, bloqueada');
      if (resumen.fallidos) partes.push(`${resumen.fallidos} sin traer`);
      decir(partes.join(' · '));
    }
    try { firmaBase = await firmaActual(); } catch {}
    usar.disabled = false;
  } catch (e) {
    console.warn('No se pudo montar el documento del cliente', e);
    decir('El editor está listo. No se pudo traer tu portada: empieza con Archivo › Nuevo.');
    usar.disabled = false;
  }
  alTerminar(resumen);
}

// ---------- Arranque ----------
async function disponible() {
  try {
    const r = await fetch(BASE + 'index.html', { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}

if (await disponible()) {
  marco.src = BASE + 'index.html';
} else {
  mostrarAviso('El motor de maquetación todavía no está alojado en este sitio. La mesa de trabajo sigue disponible con todas sus herramientas.');
}

// Ganchos para pruebas
window.__avanzado = { control, ejecutar, terminado, usarPortada, firmaActual };
