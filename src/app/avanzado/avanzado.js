// Modo avanzado: el motor de maquetación dentro de un marco y esta página dándole órdenes.
// · Antes de bajar los 95 MB del motor, en pantallas estrechas (< 820 px) o con poca memoria
//   (4 GB o menos), se pregunta.
// · Selector de sección: la portada (148 × 210 mm) o un pliego de interior (296 × 210 mm):
//   'paginas', 'mes', 'dia', 'notas' o un mes concreto, 'm0'…'m11'.
// · Portada: se reconstruye en el motor como objetos editables, con su fondo en una capa aparte.
// · Interior («Camino A»): el calendario del cliente va como imagen en la capa bloqueada
//   «Calendario (guía)», que no se imprime ni se exporta, y encima queda libre la capa «Diseño».
//   Lo que el cliente dibuje ahí se guarda como arte transparente a 300 ppp, con sangre, y la
//   imprenta lo pone en las páginas de esa sección debajo del calendario de verdad. Los
//   elementos que el pliego ya tiene en la mesa no se traen como objetos: se ven en la guía y
//   se siguen pintando desde la mesa, así no salen dos veces.
// · Las órdenes viajan por lotes ({ paca: 'lote', id, ordenes }): un solo mensaje por grupo.

import { medidasSeccion } from './pagina.js';
import {
  leerTraspaso,
  leerPortadaAvanzada,
  guardarPortadaAvanzada,
  leerArteAvanzado,
  guardarArteAvanzado,
  esSeccionAvanzada
} from './traspaso.js';
import { describirSuperficie, generarGuiaCalendarioBlob } from './describir.js';
import { elementosDePliego } from '../../comun/materiales.js';
import datosTipografias from '../../contenido/tipografias.json';

const carpeta = (v, porDefecto) => String(v || porDefecto).replace(/\/?$/, '/');
const BASE = carpeta(import.meta.env.PUBLIC_MOTOR_AVANZADO, '/motor-avanzado/');
const FUENTES = carpeta(import.meta.env.PUBLIC_FUENTES, '/fuentes/');
const ORIGEN_MOTOR = new URL(BASE, location.href).origin;
const CAPA_GUIA_NOMBRE = 'Calendario (guía)';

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
const selectorSeccion = document.getElementById('av-seccion');
const volver = document.getElementById('av-volver');
const usar = document.getElementById('av-usar');
const dialogoSalida = document.getElementById('av-salida');
const dialogoPreventivo = document.getElementById('av-preventivo');

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const decir = (texto) => { if (estado) estado.textContent = texto; };

function seccionInicialDeUrl() {
  const param = new URLSearchParams(location.search).get('seccion') || '';
  return esSeccionAvanzada(param) ? param : '';
}

let seccionActiva = seccionInicialDeUrl() || 'portada';
if (selectorSeccion) selectorSeccion.value = seccionActiva;

function mostrarAviso(texto) {
  marco.hidden = true;
  aviso.hidden = false;
  avisoTexto.textContent = texto;
  avance.hidden = true;
  decir('');
}

// ---------- Canal de órdenes e invocación por lotes ----------
let sec = 0;
const espera = new Map();
// null hasta que se comprueba si la página del motor entiende los lotes
let soportaLote = null;

function pedir(mensaje, transferir, que, esperaMs = 60000) {
  return new Promise((resolver, rechazar) => {
    const id = ++sec;
    const reloj = setTimeout(() => { espera.delete(id); rechazar(new Error(`El motor no respondió a «${que}»`)); }, esperaMs);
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

// Una página del motor anterior a los lotes no contesta a un mensaje que no conoce. Se
// pregunta una vez con un lote vacío, que contesta al momento, en vez de descubrirlo esperando
// a que venza un lote de verdad.
async function probarLote() {
  try {
    const r = await pedir({ paca: 'lote', ordenes: [] }, null, 'lote de prueba', 2500);
    soportaLote = !!(r && Array.isArray(r.resultados));
  } catch {
    soportaLote = false;
  }
}

/**
 * Envía varias órdenes al motor en un solo mensaje ({ paca: 'lote' }) y devuelve la respuesta
 * de cada una, en orden: [{ ok, result } | { ok: false, error }]. Cada orden es
 * { orden, parametros } (una orden del motor) o { metodo, parametros } (un método de control).
 * Con `detenerSiFalla`, si esa orden falla no se ejecutan las siguientes y la lista sale más corta.
 * Si la página del motor no entiende los lotes, las órdenes van de una en una.
 * Un lote que no contesta se da por fallido: no se repite, porque el motor puede haberlo
 * ejecutado y repetirlo duplicaría los objetos.
 */
async function ejecutarLote(ordenes) {
  if (!Array.isArray(ordenes) || ordenes.length === 0) return [];
  const normalizadas = ordenes.map((o) => ({
    metodo: o.metodo || 'engine.execute',
    parametros: o.metodo ? (o.parametros ?? {}) : { command: o.orden, params: o.parametros ?? {} },
    detenerSiFalla: !!o.detenerSiFalla
  }));
  if (soportaLote === null) await probarLote();
  if (soportaLote) {
    const r = await pedir({ paca: 'lote', ordenes: normalizadas }, null, `lote de ${normalizadas.length} órdenes`);
    if (!r || !Array.isArray(r.resultados)) throw new Error('El motor no devolvió el resultado del lote');
    return r.resultados;
  }
  const resultados = [];
  for (const o of normalizadas) {
    const res = await control(o.metodo, o.parametros);
    resultados.push(res);
    if ((!res || !res.ok) && o.detenerSiFalla) break;
  }
  return resultados;
}

// La respuesta de una orden de un lote, o un error que dice cuál falló
function exigir(resultados, i, que) {
  const r = resultados[i];
  if (!r || !r.ok) throw new Error(`${que}: ${r ? r.error : 'no se ejecutó'}`);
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
    if (!iniciado) decir(p < 1 ? `Descargando motor de maquetación… ${Math.round(p * 100)} %` : 'Abriendo el motor de maquetación…');
  } else if (d.paca === 'respuesta') {
    const p = espera.get(d.id);
    if (p) { espera.delete(d.id); clearTimeout(p.reloj); p.resolver(d.respuesta); }
  }
});

// ---------- Tipografías y muestras ----------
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

function estiloDe(t) {
  const f = TIPOGRAFIAS[t.familia];
  if (f && f.instancias) return f.instancias[t.peso] || 'Regular';
  if (!f || !f.ejes) return 'Regular';
  const valor = { wght: t.peso, wdth: t.ancho, opsz: t.tam, SOFT: 0, WONK: 0 };
  const ejes = Object.entries(f.ejes).map(([eje, [min, max]]) => `${eje}:${+limitar(valor[eje] ?? min, min, max).toFixed(2)}`);
  return `Regular {${ejes.join(',')}}`;
}

let muestras = new Map();

async function prepararMuestrasLote(coloresHex) {
  const nuevos = [...new Set(coloresHex.filter(Boolean).map((c) => c.toLowerCase()))].filter((c) => !muestras.has(c));
  if (nuevos.length === 0) return;
  const res = await ejecutarLote(nuevos.map((c) => ({ orden: 'swatch.create', parametros: { color: c } })));
  nuevos.forEach((c, i) => {
    const ok = res[i] && res[i].ok && res[i].result && res[i].result.name;
    if (ok) muestras.set(c, res[i].result.name);
  });
}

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

// ---------- Construcción de objetos agrupando órdenes en lotes ----------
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
    a.stroke = await muestra(t.contorno.color);
    a.strokeWeight = t.contorno.detras ? +(t.contorno.grosor / 2).toFixed(3) : t.contorno.grosor;
    a.strokeBehindFill = !!t.contorno.detras;
  }
  return a;
}

async function ordenesAcabados(ids, d) {
  const ordenes = [];
  if (d.vx) ordenes.push({ orden: 'transform.flip', parametros: { axis: 'horizontal', ids } });
  if (d.vy) ordenes.push({ orden: 'transform.flip', parametros: { axis: 'vertical', ids } });
  if (d.rot) ordenes.push({ orden: 'transform.rotate', parametros: { angle: -d.rot, ids } });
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
  if (efectos.opacity != null || efectos.effects) {
    ordenes.push({ orden: 'object.effects', parametros: { ids, ...efectos } });
  }
  return ordenes;
}

async function ponerTexto(d) {
  const esVersiculo = d.tipo === 'versiculo';
  const texto = esVersiculo ? `${d.texto}\n${d.cita.texto}` : d.texto;
  const f = await ejecutar('frame.create', { rect: rectDe(d), content: 'text', text: texto, caret: false });
  const lote = [
    { orden: 'selection.set', parametros: { ids: [f.id] } },
    { orden: 'type.char', parametros: { attrs: await caracter(d) } },
    { orden: 'type.para', parametros: { attrs: { align: ALIN[d.alin] || 'left', hyphenate: false, composer: 'singleLine' } } }
  ];
  if (esVersiculo) {
    const cod = new TextEncoder();
    const desde = cod.encode(`${d.texto}\n`).length;
    lote.push(
      { orden: 'text.select', parametros: { story: f.story, anchor: desde, focus: desde + cod.encode(d.cita.texto).length } },
      { orden: 'type.char', parametros: { attrs: await caracter(d.cita) } },
      { orden: 'type.para', parametros: { attrs: { spaceBefore: d.separacion } } },
      { orden: 'text.exitToFrame', parametros: {} }
    );
  }
  const unaPieza = d.sinPartir && !esVersiculo;
  lote.push({
    orden: 'object.textFrameOptions',
    parametros: {
      ids: [f.id],
      autoSize: unaPieza ? 'heightAndWidth' : 'heightOnly',
      autoSizeReference: unaPieza ? ANCLA[d.alin] || 'leftCenter' : 'center',
      noLineBreaks: unaPieza
    }
  });
  lote.push(...(await ordenesAcabados([f.id], d)));
  await ejecutarLote(lote);
}

async function ponerForma(d) {
  const r = await ejecutar('edit.pasteSvg', { svg: d.svg, at: [d.cx, d.cy] });
  const lote = [];
  if (d.degradado && r.ids.length === 1) {
    const g = d.degradado;
    lote.push({
      orden: 'object.gradient',
      parametros: { kind: 'linear', stops: [{ location: 0, color: g.de }, { location: 100, color: g.a }], angle: g.angulo, ids: r.ids }
    });
  }
  lote.push(...(await ordenesAcabados(r.ids, { opacidad: d.opacidad, sombra: d.sombra })));
  if (lote.length) await ejecutarLote(lote);
}

async function ponerImagen(d) {
  const img = await imagenParaMotor(d.src);
  const f = await ejecutar('frame.create', { rect: rectDe(d), shape: d.mascara === 'circulo' ? 'ellipse' : 'rectangle', content: 'graphic' });
  const ids = [f.id];
  const lote = [
    { orden: 'file.place', parametros: { base64: img.base64, name: img.nombre, frame: f.id }, detenerSiFalla: true },
    { orden: 'object.fit', parametros: { mode: 'fillProportionally', ids } }
  ];
  if (d.mascara === 'arco') {
    const arco = { shape: 'rounded', size: +(d.an / 2).toFixed(2) };
    lote.push({ orden: 'object.cornerOptions', parametros: { ids, shape: 'rounded', size: arco.size, corners: [arco, arco, { shape: 'none', size: 0 }, { shape: 'none', size: 0 }] } });
  } else if (d.mascara !== 'circulo' && d.radio > 0) {
    lote.push({ orden: 'object.cornerOptions', parametros: { ids, shape: 'rounded', size: d.radio } });
  }
  if (d.borde) lote.push({ orden: 'object.stroke', parametros: { ids, swatch: await muestra(d.borde.color), weight: d.borde.grosor, align: 'outside' } });
  lote.push(...(await ordenesAcabados(ids, d)));
  await ejecutarLote(lote);
}

const PONER = { texto: ponerTexto, versiculo: ponerTexto, forma: ponerForma, imagen: ponerImagen };

// ---------- Montaje: la portada o un pliego de interior ----------
let traspasoCache = null;
let nombreCliente = '';
let firmaBase = null;
const ALMACEN_MESA = 'paca-tres-pasos-v2';
const esMes = (seccion) => /^m(?:[0-9]|1[01])$/.test(seccion);

// El diseño de las páginas del cliente, para dibujar la guía: el que viaja en el traspaso o,
// si no viene, el que la mesa de trabajo guarda en este navegador
function modeloDelCliente(traspaso) {
  if (traspaso && traspaso.modelo && typeof traspaso.modelo === 'object') return traspaso.modelo;
  try {
    const m = JSON.parse(localStorage.getItem(ALMACEN_MESA) || 'null');
    return m && typeof m === 'object' ? m : null;
  } catch {
    return null;
  }
}

async function elementosDePortada(traspaso) {
  if (traspaso && (!traspaso.seccion || traspaso.seccion === 'portada') && Array.isArray(traspaso.elementos)) return traspaso.elementos;
  if (traspaso && traspaso.modelo && Array.isArray(traspaso.modelo.portada)) return describirSuperficie(traspaso.modelo.portada, traspaso.contexto || {});
  return [];
}

// La imagen del calendario de una sección de interior, con el pliego del cliente y sus fechas
function guiaDeSeccion(seccion, traspaso) {
  const med = medidasSeccion(seccion);
  const modelo = modeloDelCliente(traspaso);
  const lista = modelo ? elementosDePliego(modelo, med.superficie, esMes(seccion) ? seccion : '') : null;
  return generarGuiaCalendarioBlob(seccion, lista, {
    fechas: (traspaso && (traspaso.fechas || (traspaso.estado && traspaso.estado.fechas))) || [],
    nombre: nombreCliente,
    paleta: traspaso && traspaso.contexto ? traspaso.contexto.paleta : null
  });
}

const capasDelDocumento = async () => (await control('document.inspect')).result.layers;

// Un solo documento abierto a la vez. El motor abre cada documento en una pestaña y deja las
// anteriores; si se quedaran, el cliente podría volver a la de otra sección y «Usar en mi
// agenda» la guardaría en la sección equivocada. `file.close` cierra el activo sin preguntar:
// antes de llegar aquí ya se ha preguntado al cliente si tenía cambios sin pasar a su agenda.
async function cerrarDocumentos() {
  for (let i = 0; i < 12; i++) {
    const vista = (await control('ui.inspect')).result;
    if (!vista || !Array.isArray(vista.documents) || vista.documents.length === 0) return;
    const r = await control('engine.execute', { command: 'file.close', params: {} });
    if (!r || !r.ok) return;
  }
}

/**
 * Deja la guía del calendario en su capa, al fondo, bloqueada y sin imprimir, y la capa de
 * trabajo activa. Sirve para un documento recién creado y para uno guardado: en ese caso quita
 * la guía que traía y pone la de ahora, por si el cliente cambió sus páginas en la mesa.
 * Las capas llegan de arriba abajo: la primera es la que queda encima.
 */
async function ponerGuia(med, guiaBlob) {
  if (!(guiaBlob instanceof Blob)) return false;
  for (const vieja of (await capasDelDocumento()).filter((l) => l.name === CAPA_GUIA_NOMBRE)) {
    await ejecutarLote([
      { orden: 'layer.set', parametros: { id: vieja.id, locked: false } },
      { orden: 'layer.delete', parametros: { id: vieja.id } }
    ]);
  }
  const guia = await ejecutar('layer.new', { name: CAPA_GUIA_NOMBRE });
  const capas = await capasDelDocumento();
  const deTrabajo = capas.find((l) => l.id !== guia.id && l.name !== CAPA_GUIA_NOMBRE);
  await ejecutarLote([
    { orden: 'layer.move', parametros: { id: guia.id, to: capas.length - 1 } },
    { orden: 'layer.activate', parametros: { id: guia.id } }
  ]);
  const marcoGuia = await ejecutar('frame.create', { rect: [0, 0, med.anchoPt, med.altoPt], content: 'graphic' });
  const res = await ejecutarLote([
    { orden: 'file.place', parametros: { base64: await base64DeBlob(guiaBlob), name: 'calendario-guia.png', frame: marcoGuia.id }, detenerSiFalla: true },
    { orden: 'object.fit', parametros: { mode: 'fillProportionally', ids: [marcoGuia.id] } },
    { orden: 'layer.set', parametros: { id: guia.id, color: [150, 150, 150], locked: true, printable: false } },
    ...(deTrabajo ? [{ orden: 'layer.activate', parametros: { id: deTrabajo.id } }] : [])
  ]);
  exigir(res, 0, 'file.place');
  return true;
}

async function montarDocumento(seccion, traspaso) {
  muestras = new Map();
  const med = medidasSeccion(seccion);
  const fondo = med.esPortada && traspaso && traspaso.fondo instanceof Blob ? traspaso.fondo : null;
  // En el interior no se trae ningún elemento: el pliego de la mesa se ve en la guía
  const elementos = med.esPortada ? ((await elementosDePortada(traspaso)) || []).filter((e) => e && PONER[e.tipo]) : [];

  const familias = new Set();
  const colores = ['#281c08'];
  for (const e of elementos) {
    if (e.familia) familias.add(e.familia);
    if (e.color) colores.push(e.color);
    if (e.contorno?.color) colores.push(e.contorno.color);
    if (e.borde?.color) colores.push(e.borde.color);
    if (e.cita) {
      if (e.cita.familia) familias.add(e.cita.familia);
      if (e.cita.color) colores.push(e.cita.color);
    }
  }
  await Promise.all([...familias].map(cargarTipografia));

  const tituloDoc = nombreCliente ? `${med.nombreCorto} · ${nombreCliente}` : med.nombreCorto;
  await cerrarDocumentos();
  const creado = await ejecutarLote([
    { orden: 'app.language', parametros: { lang: 'es' } },
    {
      orden: 'file.new',
      parametros: { width: med.anchoPt, height: med.altoPt, pages: 1, facingPages: false, margins: med.margenPt, bleed: med.sangrePt, title: tituloDoc },
      detenerSiFalla: true
    },
    { orden: 'edit.transparencyBlendSpace', parametros: { space: 'rgb' } }
  ]);
  exigir(creado, 1, 'file.new');
  if (elementos.length) await prepararMuestrasLote(colores);

  let hayFondoOGuia = false;
  try {
    const [primera] = await capasDelDocumento();
    if (!med.esPortada) {
      // La capa con la que nace el documento es la de trabajo; la guía va en otra, al fondo
      await ejecutar('layer.set', { id: primera.id, name: 'Diseño', color: [43, 155, 255] });
      hayFondoOGuia = await ponerGuia(med, await guiaDeSeccion(seccion, traspaso));
    } else if (fondo) {
      // El fondo de la portada llega hasta la sangre, en su propia capa bloqueada
      const f = await ejecutar('frame.create', { rect: [-med.sangrePt, -med.sangrePt, med.anchoPt + med.sangrePt, med.altoPt + med.sangrePt], content: 'graphic' });
      const nueva = await ejecutar('layer.new', { name: 'Diseño' });
      const res = await ejecutarLote([
        { orden: 'file.place', parametros: { base64: await base64DeBlob(fondo), name: 'fondo-portada.jpg', frame: f.id }, detenerSiFalla: true },
        { orden: 'object.fit', parametros: { mode: 'fillProportionally', ids: [f.id] } },
        { orden: 'layer.set', parametros: { id: primera.id, name: 'Fondo', color: [150, 150, 150], locked: true } },
        { orden: 'layer.set', parametros: { id: nueva.id, color: [43, 155, 255] } },
        { orden: 'layer.activate', parametros: { id: nueva.id } }
      ]);
      exigir(res, 0, 'file.place');
      hayFondoOGuia = true;
    }
  } catch (e) {
    console.warn('No se pudo colocar el fondo o la guía', e);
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
  return { titulo: tituloDoc, puestos, fallidos, fondo: hayFondoOGuia, esGuia: !med.esPortada, med };
}

async function prepararVista() {
  try {
    const vista = (await control('ui.inspect')).result;
    const ordenes = [{ orden: 'edit.deselectAll', parametros: {} }];
    if (vista && vista.ui && vista.ui.frameEdges) ordenes.push({ orden: 'view.frameEdges', parametros: {} });
    ordenes.push({ orden: 'view.fitPage', parametros: {} });
    await ejecutarLote(ordenes);
  } catch {}
}

async function abrirGuardada(seccion, guardada, traspaso) {
  muestras = new Map();
  const med = medidasSeccion(seccion);
  await Promise.all((Array.isArray(guardada.familias) ? guardada.familias : []).map(cargarTipografia));
  await cerrarDocumentos();
  const abierto = await ejecutarLote([
    { orden: 'app.language', parametros: { lang: 'es' } },
    { orden: 'file.openBytes', parametros: { name: `avanzado-${seccion}.designcraft`, base64: guardada.documento }, detenerSiFalla: true }
  ]);
  exigir(abierto, 1, 'file.openBytes');
  // El calendario puede haber cambiado en la mesa desde que se guardó este documento
  if (!med.esPortada) {
    try { await ponerGuia(med, await guiaDeSeccion(seccion, traspaso)); } catch (e) { console.warn('No se pudo poner al día la guía del calendario', e); }
  }
  await prepararVista();
  return { titulo: `${med.nombreCorto}${guardada.nombre ? ` · ${guardada.nombre}` : ''}`, continua: true, med };
}

// ---------- Guardar: imagen a 300 ppp, documento del motor y PDF ----------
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

// La página pintada por el motor a 300 ppp, como píxeles. Con `sangre`, incluye la sangre.
async function pintarPagina(med, sangre) {
  const r = await control('ui.render', { page: 0, scale: med.escala300, bleed: sangre });
  if (!r || !r.ok || !r.result || !r.result.pngBase64) throw new Error('No se pudo pintar la página.');
  const url = URL.createObjectURL(blobDeBase64(r.result.pngBase64, 'image/png'));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const lienzo = document.createElement('canvas');
    lienzo.width = img.naturalWidth;
    lienzo.height = img.naturalHeight;
    const g = lienzo.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    return { lienzo, g, datos: g.getImageData(0, 0, lienzo.width, lienzo.height) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * El arte de un pliego de interior con fondo transparente, a 300 ppp y con su sangre.
 * El motor pinta siempre sobre papel blanco, así que la página se pinta dos veces: tal cual y
 * con un telón negro debajo de todo. De la diferencia entre las dos sale cuánto tapa cada
 * píxel (alfa) y su color. El telón va en una capa propia que se borra al acabar.
 * La guía del calendario no sale: su capa no es imprimible y el motor no la pinta.
 */
async function arteTransparente(med, capas) {
  const blanco = await pintarPagina(med, true);
  const pW = blanco.datos.data;
  const deTrabajo = capas.find((l) => l.name !== CAPA_GUIA_NOMBRE);
  let telon = null;
  let conTelon = null;
  try {
    telon = await ejecutar('layer.new', { name: 'Telón (temporal)' });
    const total = (await capasDelDocumento()).length;
    await ejecutarLote([
      { orden: 'layer.move', parametros: { id: telon.id, to: total - 1 } },
      { orden: 'layer.activate', parametros: { id: telon.id } }
    ]);
    const negro = await muestra('#000000');
    const s = med.sangrePt;
    const marcoTelon = await ejecutar('frame.create', { rect: [-s, -s, med.anchoPt + s, med.altoPt + s], content: 'unassigned' });
    const res = await ejecutarLote([
      { orden: 'object.fill', parametros: { ids: [marcoTelon.id], swatch: negro }, detenerSiFalla: true },
      { orden: 'edit.deselectAll', parametros: {} }
    ]);
    exigir(res, 0, 'object.fill');
    conTelon = await pintarPagina(med, true);
  } finally {
    if (telon) {
      await ejecutarLote([
        { orden: 'layer.delete', parametros: { id: telon.id } },
        ...(deTrabajo ? [{ orden: 'layer.activate', parametros: { id: deTrabajo.id } }] : [])
      ]).catch(() => {});
    }
  }
  const pB = conTelon.datos.data;
  if (pB.length !== pW.length) throw new Error('Las dos pasadas del arte no miden lo mismo.');
  for (let i = 0; i < pW.length; i += 4) {
    const a = limitar(Math.round(255 - (pW[i] - pB[i] + pW[i + 1] - pB[i + 1] + pW[i + 2] - pB[i + 2]) / 3), 0, 255);
    if (a <= 1) {
      pW[i] = 0; pW[i + 1] = 0; pW[i + 2] = 0; pW[i + 3] = 0;
    } else {
      const k = 255 / a;
      pW[i] = limitar(Math.round(pB[i] * k), 0, 255);
      pW[i + 1] = limitar(Math.round(pB[i + 1] * k), 0, 255);
      pW[i + 2] = limitar(Math.round(pB[i + 2] * k), 0, 255);
      pW[i + 3] = a;
    }
  }
  blanco.g.putImageData(blanco.datos, 0, 0);
  return new Promise((res) => blanco.lienzo.toBlob(res, 'image/png'));
}

function irALaMesa() {
  try { sessionStorage.setItem('paca-llegada', 'mesa'); } catch {}
  location.href = volver.href;
}

async function guardarSeccionActual({ volverAMesa = true } = {}) {
  if (usar.disabled) return false;
  usar.disabled = true;
  const med = medidasSeccion(seccionActiva);
  decir(`Guardando ${med.nombreCorto.toLowerCase()} a 300 ppp…`);

  try {
    const doc0 = (await control('document.inspect')).result;
    const medida = doc0 && doc0.settings;
    if (!medida) throw new Error('No hay ningún documento abierto.');
    if (Math.abs(medida.pageWidth - med.anchoPt) > 0.8 || Math.abs(medida.pageHeight - med.altoPt) > 0.8) {
      throw new Error(`Esta sección tiene que medir ${med.anchoMm} × ${med.altoMm} mm. Cámbialo en Archivo › Ajustar documento.`);
    }
    const capas = Array.isArray(doc0.layers) ? doc0.layers : [];

    // El documento se guarda con su guía, para seguir editándolo otro día
    const documento = await ejecutar('file.serialize');

    let imagenBlob;
    if (med.esPortada) {
      // La portada va entera, con su fondo, y sin sangre: es la imagen que enseña la mesa
      const imagen = await control('ui.render', { page: 0, scale: med.escala300, bleed: false });
      if (!imagen || !imagen.ok) throw new Error('No se pudo pintar la portada.');
      imagenBlob = blobDeBase64(imagen.result.pngBase64, 'image/png');
    } else {
      // Por si el cliente tocó la capa: la guía no se imprime ni sale en la imagen ni en el PDF
      const guia = capas.find((l) => l.name === CAPA_GUIA_NOMBRE);
      if (guia && guia.printable !== false) await ejecutar('layer.set', { id: guia.id, printable: false });
      imagenBlob = await arteTransparente(med, capas);
    }

    let pdf = null;
    try {
      const r = await ejecutar('file.exportPdf', { pages: '1', bleed: true });
      if (r && r.base64) pdf = blobDeBase64(r.base64, 'application/pdf');
    } catch (e) {
      console.warn('No se pudo generar el PDF de la sección', e);
    }

    let familias = [];
    try { familias = [...new Set((await ejecutar('font.list')).map((f) => f.family))].filter((f) => TIPOGRAFIAS[f]); } catch {}

    const registro = {
      version: 2,
      seccion: seccionActiva,
      imagen: imagenBlob,
      png: imagenBlob,
      documento: documento.base64,
      pdf,
      familias,
      nombre: nombreCliente,
      anchoMm: med.anchoMm,
      altoMm: med.altoMm,
      sangreMm: med.sangreMm,
      // La imagen de un pliego de interior incluye la sangre; la de la portada, no
      conSangre: !med.esPortada,
      ...(med.esPortada ? {} : { posicion: 'debajo' }),
      fecha: Date.now()
    };

    if (med.esPortada) {
      await guardarPortadaAvanzada(registro);
    } else {
      await guardarArteAvanzado(seccionActiva, registro);
    }

    // Sacar el arte pone y quita una capa: la referencia para «hay cambios» se toma después
    try { firmaBase = await firmaActual(); } catch { firmaBase = huella(documento.base64); }
    usar.disabled = false;
    decir(`${med.nombreCorto} guardada en tu agenda (300 ppp)`);
    if (volverAMesa) irALaMesa();
    return true;
  } catch (e) {
    console.warn('No se pudo guardar la sección avanzada', e);
    decir(/tiene que medir|^No hay/.test(e.message) ? e.message : 'No se pudo guardar en tu agenda. Inténtalo de nuevo.');
    usar.disabled = false;
    return false;
  }
}

usar.addEventListener('click', () => guardarSeccionActual({ volverAMesa: true }));

// ---------- Carga y cambio de sección ----------
async function cargarSeccionEnMotor(seccion, esArranque = false) {
  seccionActiva = esSeccionAvanzada(seccion) ? seccion : 'portada';
  if (selectorSeccion && selectorSeccion.value !== seccionActiva) selectorSeccion.value = seccionActiva;
  usar.disabled = true;
  const med = medidasSeccion(seccionActiva);
  decir(`Preparando ${med.nombreCorto.toLowerCase()}…`);

  try {
    const u = new URL(location.href);
    if (seccionActiva === 'portada') u.searchParams.delete('seccion');
    else u.searchParams.set('seccion', seccionActiva);
    history.replaceState(null, '', u);
  } catch {}

  let resumen = null;
  try {
    const guardada = seccionActiva === 'portada'
      ? await leerPortadaAvanzada()
      : await leerArteAvanzado(seccionActiva);

    const hayGuardada = !!guardada && typeof guardada.documento === 'string';
    const traspasoMismaSeccion = traspasoCache && (traspasoCache.seccion || 'portada') === seccionActiva;
    const seguir = hayGuardada && (
      !esArranque ||
      !traspasoMismaSeccion ||
      traspasoCache.continuar ||
      (guardada.fecha || 0) > (traspasoCache.fecha || 0)
    );

    if (seguir) {
      resumen = await abrirGuardada(seccionActiva, guardada, traspasoCache);
      decir(`${resumen.titulo} · sigues donde lo dejaste`);
    } else {
      resumen = await montarDocumento(seccionActiva, traspasoCache);
      const partes = [resumen.titulo, `${med.anchoMm} × ${med.altoMm} mm más ${med.sangreMm} mm de sangre`];
      if (resumen.puestos) partes.push(`${resumen.puestos} ${resumen.puestos === 1 ? 'objeto editable' : 'objetos editables'}`);
      if (resumen.fondo) partes.push(resumen.esGuia ? 'calendario de guía, bloqueado' : 'fondo en su capa');
      decir(partes.join(' · '));
    }
    try { firmaBase = await firmaActual(); } catch { firmaBase = null; }
    usar.disabled = false;
  } catch (e) {
    console.warn('No se pudo montar la sección en el motor', e);
    decir('El editor está listo. Puedes empezar con Archivo › Nuevo.');
    usar.disabled = false;
  }
  return resumen;
}

// Confirmación al salir o cambiar de sección con cambios sin guardar
let accionPendienteSalida = null;

async function hayCambiosSinGuardar() {
  if (!firmaBase) return false;
  try {
    const actual = await Promise.race([firmaActual(), new Promise((r) => setTimeout(() => r(firmaBase), 2500))]);
    return actual !== firmaBase;
  } catch {
    return false;
  }
}

function pedirConfirmacionSalida(accion) {
  accionPendienteSalida = accion;
  dialogoSalida.returnValue = '';
  if (typeof dialogoSalida.showModal === 'function') dialogoSalida.showModal();
}

volver.addEventListener('click', async (ev) => {
  if (!firmaBase) return;
  ev.preventDefault();
  if (await hayCambiosSinGuardar()) {
    pedirConfirmacionSalida({ tipo: 'volver' });
  } else {
    irALaMesa();
  }
});

selectorSeccion?.addEventListener('change', async () => {
  const destino = selectorSeccion.value;
  if (destino === seccionActiva) return;
  if (!iniciado) {
    seccionActiva = destino;
    return;
  }
  if (await hayCambiosSinGuardar()) {
    selectorSeccion.value = seccionActiva;
    pedirConfirmacionSalida({ tipo: 'seccion', destino });
  } else {
    await cargarSeccionEnMotor(destino, false);
  }
});

dialogoSalida?.addEventListener('close', async () => {
  const eleccion = dialogoSalida.returnValue;
  dialogoSalida.returnValue = '';
  const pendiente = accionPendienteSalida;
  accionPendienteSalida = null;
  if (!pendiente) return;

  if (eleccion === 'usar') {
    const volverMesa = pendiente.tipo === 'volver';
    const ok = await guardarSeccionActual({ volverAMesa: volverMesa });
    if (ok && pendiente.tipo === 'seccion') {
      await cargarSeccionEnMotor(pendiente.destino, false);
    }
  } else if (eleccion === 'salir') {
    if (pendiente.tipo === 'volver') irALaMesa();
    else if (pendiente.tipo === 'seccion') await cargarSeccionEnMotor(pendiente.destino, false);
  }
});

// ---------- Arranque y aviso preventivo de 95 MB ----------
let iniciado = false;
let alTerminar;
const terminado = new Promise((r) => { alTerminar = r; });

async function alEstarLista() {
  if (iniciado) return;
  iniciado = true;
  avance.hidden = true;

  try {
    traspasoCache = await leerTraspaso();
    if (traspasoCache && typeof traspasoCache.volver === 'string') {
      try {
        const u = new URL(traspasoCache.volver, location.href);
        if (u.origin === location.origin) volver.href = u.href;
      } catch {}
    }
    if (!seccionInicialDeUrl() && traspasoCache && esSeccionAvanzada(traspasoCache.seccion)) {
      seccionActiva = traspasoCache.seccion;
    }
    nombreCliente = (traspasoCache && traspasoCache.nombre) || '';
  } catch {}

  const resumen = await cargarSeccionEnMotor(seccionActiva, true);
  alTerminar(resumen);
}

async function disponible() {
  try {
    const r = await fetch(BASE + 'index.html', { method: 'HEAD' });
    return r.ok;
  } catch {
    return false;
  }
}

function requiereAvisoPreventivo() {
  const params = new URLSearchParams(location.search);
  if (params.get('forzar') === '1') return false;
  try {
    if (sessionStorage.getItem('paca-avanzado-confirmado') === '1') return false;
  } catch {}
  const pantallaEstrecha = window.innerWidth < 820;
  const pocaMemoria = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
  return pantallaEstrecha || pocaMemoria;
}

async function arrancarMotor() {
  decir('Cargando el motor de maquetación…');
  if (await disponible()) {
    marco.src = BASE + 'index.html';
  } else {
    mostrarAviso('El motor de maquetación todavía no está alojado en este sitio. La mesa de trabajo sigue disponible con todas sus herramientas.');
  }
}

if (requiereAvisoPreventivo() && dialogoPreventivo && typeof dialogoPreventivo.showModal === 'function') {
  decir('Esperando confirmación para descargar el motor (95 MB)…');
  dialogoPreventivo.returnValue = '';
  dialogoPreventivo.showModal();
  dialogoPreventivo.addEventListener('close', () => {
    const respuesta = dialogoPreventivo.returnValue;
    dialogoPreventivo.returnValue = '';
    if (respuesta === 'continuar') {
      try { sessionStorage.setItem('paca-avanzado-confirmado', '1'); } catch {}
      arrancarMotor();
    } else {
      irALaMesa();
    }
  }, { once: true });
} else {
  arrancarMotor();
}

// Ganchos para pruebas automatizadas
window.__avanzado = {
  control,
  ejecutar,
  ejecutarLote,
  terminado,
  usarPortada: () => guardarSeccionActual({ volverAMesa: true }),
  guardarSeccionActual,
  cambiarSeccion: (s) => cargarSeccionEnMotor(s, false),
  firmaActual
};
