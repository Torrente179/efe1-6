// Modo avanzado (Camino A multi-sección):
// · Aviso preventivo antes de bajar los 95 MB en pantallas estrechas (< 820px) o memoria <= 4 GB.
// · Selector de sección ('portada', 'paginas', 'mes', 'dia', 'notas', 'm0..m11').
// · Comunicación agrupada por lotes ({ paca: 'lote', id, ordenes }) con caída orden a orden.
// · En secciones interiores abre pliego 296 × 210 mm con 3 mm de sangre, capa bloqueada
//   "Calendario (guía)" (no imprimible) y capa libre "Diseño", exportando arte transparente a 300 ppp.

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
let soportaLote = true;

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

/**
 * Envía varias órdenes al motor WASM en un único viaje postMessage ({ paca: 'lote' }).
 * Si el iframe no soporta lotes, cae limpiamente a ejecutar orden por orden.
 */
async function ejecutarLote(ordenes) {
  if (!Array.isArray(ordenes) || ordenes.length === 0) return [];
  const normalizadas = ordenes.map((o) => ({
    metodo: o.metodo || 'engine.execute',
    parametros: o.metodo ? (o.parametros ?? {}) : { command: o.orden || o.command, params: o.parametros ?? o.params ?? {} },
    detenerSiFalla: !!o.detenerSiFalla
  }));

  if (soportaLote) {
    try {
      const r = await pedir({ paca: 'lote', ordenes: normalizadas }, null, `lote (${normalizadas.length})`, 30000);
      if (r && Array.isArray(r.resultados)) {
        return r.resultados;
      }
      soportaLote = false;
    } catch {
      soportaLote = false;
    }
  }

  const resultados = [];
  for (const o of normalizadas) {
    const res = await control(o.metodo, o.parametros);
    resultados.push(res);
    if ((!res || !res.ok) && o.detenerSiFalla) break;
  }
  return resultados;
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

// ---------- Montaje de portada A5 o pliego interior 296 × 210 mm ----------
let traspasoCache = null;
let nombreCliente = '';
let firmaBase = null;

async function prepararDatosSeccion(seccion, traspaso) {
  const med = medidasSeccion(seccion);
  if (med.esPortada) {
    if (traspaso && (!traspaso.seccion || traspaso.seccion === 'portada') && Array.isArray(traspaso.elementos)) {
      return { fondo: traspaso.fondo || null, elementos: traspaso.elementos, esGuia: false };
    }
    if (traspaso?.modelo?.portada) {
      const elementos = await describirSuperficie(traspaso.modelo.portada, traspaso.contexto || {}, { anchoMm: med.anchoMm, altoMm: med.altoMm });
      return { fondo: traspaso.fondo || null, elementos, esGuia: false };
    }
    return { fondo: null, elementos: [], esGuia: false };
  }

  // Sección interior: pliego 296 × 210 mm con capa guía del calendario real + objetos libres en "Diseño"
  const claveRetoque = /^m(?:[0-9]|1[01])$/.test(seccion) ? seccion : '';
  const listaPliego = traspaso?.modelo
    ? elementosDePliego(traspaso.modelo, med.superficie, claveRetoque)
    : null;
  const guiaBlob = await generarGuiaCalendarioBlob(seccion, listaPliego, {
    fechas: traspaso?.fechas || traspaso?.estado?.fechas || [],
    nombre: nombreCliente
  });
  const elementos = listaPliego
    ? await describirSuperficie(listaPliego, traspaso.contexto || {}, {
      anchoMm: med.anchoMm,
      altoMm: med.altoMm,
      omitirCalendario: true
    })
    : [];
  return { fondo: guiaBlob, elementos, esGuia: true };
}

async function montarDocumento(seccion, traspaso) {
  muestras = new Map();
  const med = medidasSeccion(seccion);
  const { fondo, elementos: crudos, esGuia } = await prepararDatosSeccion(seccion, traspaso);
  const elementos = (crudos || []).filter((e) => e && PONER[e.tipo]);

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
  await ejecutarLote([
    { orden: 'app.language', parametros: { lang: 'es' } },
    {
      orden: 'file.new',
      parametros: {
        width: med.anchoPt,
        height: med.altoPt,
        pages: 1,
        facingPages: false,
        margins: med.margenPt,
        bleed: med.sangrePt,
        title: tituloDoc
      },
      detenerSiFalla: true
    },
    { orden: 'edit.transparencyBlendSpace', parametros: { space: 'rgb' } }
  ]);

  await prepararMuestrasLote(colores);

  let hayFondoOGuia = false;
  if (fondo instanceof Blob) {
    try {
      const capas = (await control('document.inspect')).result.layers;
      const rectFondo = esGuia
        ? [0, 0, med.anchoPt, med.altoPt]
        : [-med.sangrePt, -med.sangrePt, med.anchoPt + med.sangrePt, med.altoPt + med.sangrePt];
      const f = await ejecutar('frame.create', { rect: rectFondo, content: 'graphic' });
      const b64 = await base64DeBlob(fondo);
      const nueva = await ejecutar('layer.new', { name: 'Diseño' });
      const ordenesCapas = [
        { orden: 'file.place', parametros: { base64: b64, name: esGuia ? 'calendario-guia.png' : 'fondo-portada.jpg', frame: f.id }, detenerSiFalla: true },
        { orden: 'object.fit', parametros: { mode: 'fillProportionally', ids: [f.id] } },
        {
          orden: 'layer.set',
          parametros: {
            id: capas[0].id,
            name: esGuia ? CAPA_GUIA_NOMBRE : 'Fondo',
            color: [150, 150, 150],
            locked: true,
            ...(esGuia ? { printable: false } : {})
          }
        }
      ];
      if (nueva && nueva.id != null) {
        ordenesCapas.push(
          { orden: 'layer.set', parametros: { id: nueva.id, color: [43, 155, 255] } },
          { orden: 'layer.activate', parametros: { id: nueva.id } }
        );
      }
      await ejecutarLote(ordenesCapas);
      hayFondoOGuia = true;
    } catch (e) {
      console.warn('No se pudo colocar la capa base o guía', e);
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
  return { titulo: tituloDoc, puestos, fallidos, fondo: hayFondoOGuia, esGuia, med };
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

async function abrirGuardada(seccion, guardada) {
  muestras = new Map();
  const med = medidasSeccion(seccion);
  await Promise.all((Array.isArray(guardada.familias) ? guardada.familias : []).map(cargarTipografia));
  await ejecutarLote([
    { orden: 'app.language', parametros: { lang: 'es' } },
    { orden: 'file.openBytes', parametros: { name: `avanzado-${seccion}.designcraft`, base64: guardada.documento }, detenerSiFalla: true }
  ]);
  await prepararVista();
  return { titulo: `${med.nombreCorto}${guardada.nombre ? ` · ${guardada.nombre}` : ''}`, continua: true, med };
}

// ---------- Exportación de arte transparente a 300 ppp + .designcraft + PDF ----------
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

async function decodificarImagenBase64(b64) {
  const blob = blobDeBase64(b64, 'image/png');
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, blob };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Extrae alfa exacto (Smith-Blinn sobre blanco/negro) cuando ui.render pinta el papel blanco debajo
async function renderizarInteriorTransparente300(med) {
  const rBlanco = await control('ui.render', { page: 0, scale: med.escala300, bleed: false });
  if (!rBlanco || !rBlanco.ok || !rBlanco.result?.pngBase64) {
    throw new Error('No se pudo renderizar el pliego.');
  }
  const { img: imgBlanco } = await decodificarImagenBase64(rBlanco.result.pngBase64);
  const w = imgBlanco.naturalWidth;
  const h = imgBlanco.naturalHeight;

  const lienzo = document.createElement('canvas');
  lienzo.width = w;
  lienzo.height = h;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imgBlanco, 0, 0);
  const dBlanco = ctx.getImageData(0, 0, w, h);
  const pW = dBlanco.data;

  // Si el motor ya devolvió píxeles transparentes, respetamos su canal alfa nativo
  for (let i = 3; i < pW.length; i += 64) {
    if (pW[i] < 250) {
      return blobDeBase64(rBlanco.result.pngBase64, 'image/png');
    }
  }

  // Segunda pasada sobre telón negro temporal al fondo para recuperar alfa exacto incluso en textos blancos y sombras
  let idCapaTelon = null;
  try {
    const capaTelon = await ejecutar('layer.new', { name: '__telon_alfa_paca__' });
    idCapaTelon = capaTelon?.id ?? null;
    if (idCapaTelon != null) {
      const todasCapas = (await control('document.inspect')).result?.layers || [];
      await ejecutar('layer.move', { id: idCapaTelon, to: Math.max(0, todasCapas.length - 1) }).catch(() => {});
      await ejecutar('layer.activate', { id: idCapaTelon });
      const swNegro = await muestra('#000000');
      const rectTelon = await ejecutar('frame.create', { rect: [-med.sangrePt, -med.sangrePt, med.anchoPt + med.sangrePt, med.altoPt + med.sangrePt], content: 'unassigned' });
      await ejecutar('object.fill', { ids: [rectTelon.id], swatch: swNegro }).catch(async () => {
        await ejecutar('selection.set', { ids: [rectTelon.id] });
        await ejecutar('swatch.apply', { name: swNegro, target: 'fill' });
      });
      await ejecutar('edit.deselectAll').catch(() => {});

      const rNegro = await control('ui.render', { page: 0, scale: med.escala300, bleed: false });
      if (rNegro && rNegro.ok && rNegro.result?.pngBase64) {
        const { img: imgNegro } = await decodificarImagenBase64(rNegro.result.pngBase64);
        const cNegro = document.createElement('canvas');
        cNegro.width = w;
        cNegro.height = h;
        const gN = cNegro.getContext('2d', { willReadFrequently: true });
        gN.drawImage(imgNegro, 0, 0);
        const pB = gN.getImageData(0, 0, w, h).data;

        for (let i = 0; i < pW.length; i += 4) {
          const dr = pW[i] - pB[i];
          const dg = pW[i + 1] - pB[i + 1];
          const db = pW[i + 2] - pB[i + 2];
          const a = limitar(Math.round(255 - (dr + dg + db) / 3), 0, 255);
          if (a <= 1) {
            pW[i] = 0; pW[i + 1] = 0; pW[i + 2] = 0; pW[i + 3] = 0;
          } else if (a < 255) {
            const inv = 255 / a;
            pW[i] = limitar(Math.round(pB[i] * inv), 0, 255);
            pW[i + 1] = limitar(Math.round(pB[i + 1] * inv), 0, 255);
            pW[i + 2] = limitar(Math.round(pB[i + 2] * inv), 0, 255);
            pW[i + 3] = a;
          } else {
            pW[i + 3] = 255;
          }
        }
        ctx.putImageData(dBlanco, 0, 0);
        return await new Promise((res) => lienzo.toBlob(res, 'image/png'));
      }
    }
  } catch (e) {
    console.warn('Respaldo de extracción de transparencia sobre papel blanco', e);
  } finally {
    if (idCapaTelon != null) {
      await ejecutar('layer.delete', { ids: [idCapaTelon] }).catch(async () => {
        await ejecutar('layer.delete', { id: idCapaTelon }).catch(() => {});
      });
    }
  }

  // Respaldo directo: volver transparente el papel blanco puro (#ffffff)
  for (let i = 0; i < pW.length; i += 4) {
    const minC = Math.min(pW[i], pW[i + 1], pW[i + 2]);
    if (minC >= 252) {
      pW[i + 3] = 0;
    } else if (minC >= 240) {
      pW[i + 3] = Math.round(((252 - minC) / 12) * 255);
    }
  }
  ctx.putImageData(dBlanco, 0, 0);
  return new Promise((res) => lienzo.toBlob(res, 'image/png'));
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
  let capaGuiaId = null;

  try {
    const doc0 = (await control('document.inspect')).result;
    const medida = doc0 && doc0.settings;
    if (!medida) throw new Error('No hay ningún documento abierto.');
    if (Math.abs(medida.pageWidth - med.anchoPt) > 0.8 || Math.abs(medida.pageHeight - med.altoPt) > 0.8) {
      throw new Error(`Esta sección tiene que medir ${med.anchoMm} × ${med.altoMm} mm. Cámbialo en Archivo › Ajustar documento.`);
    }

    // Serializamos primero el .designcraft con la guía visible pero no imprimible para poder retomar después
    const documento = await ejecutar('file.serialize');

    if (!med.esPortada && Array.isArray(doc0.layers)) {
      const guia = doc0.layers.find((l) => l.name === CAPA_GUIA_NOMBRE || /gu[ií]a/i.test(l.name || ''));
      if (guia) {
        capaGuiaId = guia.id;
        await ejecutar('layer.set', { id: capaGuiaId, visible: false, printable: false });
      }
    }

    let imagenBlob;
    if (med.esPortada) {
      const imagen = await control('ui.render', { page: 0, scale: med.escala300, bleed: false });
      if (!imagen || !imagen.ok) throw new Error('No se pudo pintar la portada.');
      imagenBlob = blobDeBase64(imagen.result.pngBase64, 'image/png');
    } else {
      imagenBlob = await renderizarInteriorTransparente300(med);
    }

    let pdf = null;
    try {
      const r = await ejecutar('file.exportPdf', { pages: '1', bleed: true });
      if (r && r.base64) pdf = blobDeBase64(r.base64, 'application/pdf');
    } catch (e) {
      console.warn('No se pudo generar el PDF de la sección', e);
    }

    if (capaGuiaId != null) {
      await ejecutar('layer.set', { id: capaGuiaId, visible: true, locked: true, printable: false }).catch(() => {});
    }

    let familias = [];
    try { familias = [...new Set((await ejecutar('font.list')).map((f) => f.family))].filter((f) => TIPOGRAFIAS[f]); } catch {}

    const registro = {
      version: 1,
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
      fecha: Date.now()
    };

    if (med.esPortada) {
      await guardarPortadaAvanzada(registro);
    } else {
      await guardarArteAvanzado(seccionActiva, registro);
    }

    firmaBase = huella(documento.base64);
    usar.disabled = false;
    decir(`${med.nombreCorto} guardada en tu agenda (300 ppp)`);
    if (volverAMesa) irALaMesa();
    return true;
  } catch (e) {
    if (capaGuiaId != null) {
      await ejecutar('layer.set', { id: capaGuiaId, visible: true, locked: true, printable: false }).catch(() => {});
    }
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
      resumen = await abrirGuardada(seccionActiva, guardada);
      decir(`${resumen.titulo} · sigues donde lo dejaste`);
    } else {
      resumen = await montarDocumento(seccionActiva, traspasoCache && !traspasoCache.continuar ? traspasoCache : traspasoCache);
      const partes = [resumen.titulo, `${med.anchoMm} × ${med.altoMm} mm (+3 mm sangre)`];
      if (resumen.puestos) partes.push(`${resumen.puestos} ${resumen.puestos === 1 ? 'objeto editable' : 'objetos editables'}`);
      if (resumen.fondo) partes.push(resumen.esGuia ? 'guía de calendario bloqueada' : 'fondo en su capa');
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
