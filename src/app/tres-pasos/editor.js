// Editor libre de arrastrar y soltar para la portada y los pliegos de páginas.
//
// Modelo de elemento (serializable a JSON):
//   { id, tipo, x, y, w, h?, rot, z, grupo?, bloqueado?, oculto?, ...props }
//   x, y  centro del elemento, en fracción 0..1 del ANCHO y del ALTO de la superficie
//   w, h  ancho y alto en fracción del ANCHO de la superficie (se pintan en cqw)
//   tam   tamaño de letra en fracción del ANCHO de la superficie
//   tipo  'forma' | 'texto' | 'versiculo' | 'modulo' | 'imagen'
//   Un versículo lleva además `version` (src/contenido/biblia-versiones.json) y `pasaje` ('PSA.23.1-3')
// Props opcionales de aspecto: opacidad, vx, vy (voltear), color2 + ang (degradado),
// borde { g, color }, sombra, radio; en texto: familia, peso, interlinea, espaciado.
// Los colores se guardan como ficha ('tono0'…'tono4', 'fondo', 'acento', 'tinta',
// 'papel', 'oro', 'auto') o como #hex, y se resuelven con la paleta activa al pintar.

// Las plantillas, los versículos, las paletas, las tipografías y las formas están en
// src/contenido/. Para añadir más, mira src/contenido/LEEME.md.
import datosPaletas from '../../contenido/paletas.json';
import datosTipografias from '../../contenido/tipografias.json';
import datosVersiculos from '../../contenido/versiculos.json';
import calendario from '../../contenido/calendario-2027.json';
import datosFormas from '../../contenido/formas/formas.json';
import { crearPartes } from './partes.js';
import { procesarImagenUsuario } from './imagenes.js';
import { leerTodosArtesAvanzados } from '../avanzado/traspaso.js';
import { materia } from './materia.js';
import { disenoLlevaOro } from '../../comun/materiales.js';
import { OBRAS, arteLlego, sustitutaArte, urlArte, urlArteCanvas, creditoObra, artesDe, LADO_ARTE } from '../../comun/arte.js';
import { KITS, FAMILIAS_KIT, elementosKit, miniKit, esFondoKit } from './piezas-kit.js';
import { FAMILIA_TODAS, familiaDe, familiasCon, llano, coincide } from './catalogo.js';
import { ideasContraportada, olivoPara } from './contraportada.js';
import { entreComillas } from '../../comun/biblia.js';

const archivosPlantilla = import.meta.glob('../../contenido/plantillas/*.json', { eager: true, import: 'default' });
const archivosForma = import.meta.glob('../../contenido/formas/*.svg', { query: '?raw', import: 'default', eager: true });

const TINTA = '#151517';
const PAPEL = '#fbf9f4';
const ORO = 'linear-gradient(118deg, #a8771f 0%, #d2a03a 26%, #fff2be 50%, #dcae45 72%, #946618 100%)';
const ORO_PLANO = '#c9993a';
const PLIEGOS = ['paginas', 'mes', 'dia', 'notas'];
// Las dos tapas miden igual y llevan el mismo material; las páginas van de a dos, en pliegos
const TAPAS = ['portada', 'contraportada'];
const esTapa = (s) => TAPAS.includes(s);
const SUPERFICIES = [...TAPAS, ...PLIEGOS];
const NOMBRE_SUP = { portada: 'Portada', contraportada: 'Contraportada', paginas: 'Semana', mes: 'Mes', dia: 'Día', notas: 'Notas' };
const prop = (s) => (esTapa(s) ? 148 / 210 : 296 / 210);
const margen = (s) => (esTapa(s) ? 0.07 : 0.03);
const anchoMM = (s) => (esTapa(s) ? 148 : 296);
const HPL = 210 / 296;

// ---------- Lectura del contenido ----------
// Cada entrada se revisa al cargar. La que está mal formada no se carga: se avisa en la
// consola y el editor sigue con las demás.
const hayTexto = (v) => typeof v === 'string' && v.trim() !== '';
const hayNumero = (v) => typeof v === 'number' && Number.isFinite(v);
const hayObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const avisoContenido = (donde, motivo) => console.warn(`[contenido] ${donde}: ${motivo}. No se carga.`);
const entradas = (datos, archivo) => {
  if (Array.isArray(datos)) return datos;
  avisoContenido(archivo, 'tiene que ser una lista');
  return [];
};
const cual = (x, i) => (hayObjeto(x) && hayTexto(x.id) ? `«${x.id}»` : `n.º ${i + 1}`);
const archivoDe = (ruta) => ruta.slice(ruta.lastIndexOf('/') + 1);
// Orden de plantillas y formas: por `orden` y, si coincide o falta, por nombre
const numOrden = (x) => (hayNumero(x.orden) ? x.orden : Infinity);
const porOrden = (a, b) => (numOrden(a) - numOrden(b)) || String(a.nombre).localeCompare(String(b.nombre), 'es');

// ---------- Paletas (src/contenido/paletas.json) ----------
function falloPaleta(p) {
  if (!hayObjeto(p)) return 'no es un objeto';
  if (!hayTexto(p.id)) return 'le falta id';
  if (!hayTexto(p.nombre)) return 'le falta nombre';
  if (!esHex(p.fondo) || !esHex(p.acento)) return 'fondo y acento tienen que ser colores #rrggbb';
  if (!Array.isArray(p.tonos) || p.tonos.length !== 5 || !p.tonos.every(esHex)) return 'tonos tiene que ser una lista de cinco colores #rrggbb';
  return '';
}

export const PALETAS = {};
entradas(datosPaletas, 'paletas.json').forEach((p, i) => {
  const fallo = falloPaleta(p) || (Object.hasOwn(PALETAS, p.id) ? 'su id está repetido' : '');
  if (fallo) { avisoContenido(`paletas.json, paleta ${cual(p, i)}`, fallo); return; }
  PALETAS[p.id] = { fondo: p.fondo, tonos: p.tonos.slice(), acento: p.acento };
});
// Paleta a la que se recurre cuando falta la que se pide
const PALETA_BASE = PALETAS.alba || Object.values(PALETAS)[0];

const clonar = (x) => JSON.parse(JSON.stringify(x));
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let cuenta = 0;
const uid = () => 'e' + Date.now().toString(36) + (cuenta++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

// ---------- Formas (src/contenido/formas/) ----------
// formas.json lista las formas con su nombre, grupo y orden. Las que llevan dibujo lo tienen
// en <id>.svg. Las «libres» (rectángulos, marcos y tramas) no llevan dibujo: se pintan con CSS.

// De un archivo .svg se usan el viewBox y lo que hay dentro de <svg>…</svg>
function leerSvg(texto) {
  const m = /<svg\b([^>]*)>([\s\S]*)<\/svg\s*>/i.exec(typeof texto === 'string' ? texto : '');
  const caja = m && /\bviewBox\s*=\s*["']([^"']*)["']/i.exec(m[1]);
  const n = caja ? caja[1].trim().split(/[\s,]+/).map(Number) : [];
  if (n.length !== 4 || !n.every(Number.isFinite) || n[2] <= 0 || n[3] <= 0 || !m[2].trim()) return null;
  return { vb: n.join(' '), ar: n[2] / n[3], c: m[2].trim() };
}

function leerFormas(datos, archivos) {
  const svg = {};
  for (const [ruta, texto] of Object.entries(archivos)) svg[archivoDe(ruta).replace(/\.svg$/, '')] = texto;
  const vistas = new Set();
  const nombradas = new Set();
  const buenas = [];
  entradas(datos, 'formas/formas.json').forEach((f, i) => {
    if (hayObjeto(f) && hayTexto(f.id)) nombradas.add(f.id);
    let fallo = !hayObjeto(f) ? 'no es un objeto'
      : !hayTexto(f.id) ? 'le falta id'
        : !hayTexto(f.nombre) ? 'le falta nombre'
          : !hayTexto(f.grupo) ? 'le falta grupo'
            : vistas.has(f.id) ? 'su id está repetido' : '';
    let forma = null;
    if (!fallo) {
      const { id, nombre, grupo, orden, ...resto } = f;
      if (f.libre) {
        if (hayNumero(f.w) && hayNumero(f.h)) forma = { g: grupo, nombre, ...resto };
        else fallo = 'es libre y le faltan w o h';
      } else if (!Object.hasOwn(svg, id)) {
        fallo = `falta el archivo formas/${id}.svg`;
      } else {
        const dibujo = leerSvg(svg[id]);
        if (dibujo) forma = { g: grupo, nombre, ...dibujo, ...(f.calada === true ? { calada: true } : {}) };
        else fallo = `formas/${id}.svg no tiene un <svg> con viewBox y contenido`;
      }
    }
    if (fallo) { avisoContenido(`formas/formas.json, forma ${cual(f, i)}`, fallo); return; }
    vistas.add(f.id);
    buenas.push({ id: f.id, nombre: f.nombre, orden: f.orden, forma });
  });
  for (const id of Object.keys(svg)) if (!nombradas.has(id)) avisoContenido(`formas/${id}.svg`, 'no tiene entrada en formas/formas.json');
  return Object.fromEntries(buenas.sort(porOrden).map((x) => [x.id, x.forma]));
}

export const FORMAS = leerFormas(datosFormas, archivosForma);
// Los grupos salen en el orden en que aparece su primera forma
const GRUPOS_FORMA = [...new Set(Object.values(FORMAS).map((f) => f.g))];
// Forma con la que se pinta un elemento que nombra una forma que ya no existe
const FORMA_BASE = FORMAS.circulo && !FORMAS.circulo.libre ? 'circulo' : Object.keys(FORMAS).find((k) => !FORMAS[k].libre);

const svgForma = (f) => {
  const [, , w, h] = f.vb.split(' ').map(Number);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f.vb}" width="${w * 8}" height="${h * 8}" preserveAspectRatio="none">${f.c}</svg>`;
};
const mascaras = new Map();
const mascara = (id) => {
  if (!mascaras.has(id)) mascaras.set(id, `url("data:image/svg+xml,${encodeURIComponent(svgForma(FORMAS[id]))}")`);
  return mascaras.get(id);
};

// ---------- Tipografía ----------
const PILA_ARCHIVO = '"Archivo", system-ui, sans-serif';
export const ESTILOS = {
  'ancha-negra': { nombre: 'Ancha negra', peso: 850, ancho: 122, tr: -0.035, alto: 1.03 },
  'ancha-fina': { nombre: 'Ancha fina', peso: 250, ancho: 122, tr: -0.02, alto: 1.08 },
  normal: { nombre: 'Normal', peso: 500, ancho: 100, tr: -0.01, alto: 1.22 },
  'estrecha-negra': { nombre: 'Estrecha negra', peso: 850, ancho: 64, tr: -0.005, alto: 1.02 },
  'estrecha-fina': { nombre: 'Estrecha fina', peso: 250, ancho: 64, tr: 0.005, alto: 1.06 },
  contorno: { nombre: 'Contorno', peso: 850, ancho: 118, tr: -0.02, alto: 1.03, contorno: true }
};

// Familias que el cliente puede elegir (src/contenido/tipografias.json).
// Se piden a Google Fonts solo cuando se usan.
const NOMBRE_PESO = { fino: 'Fino', normal: 'Normal', negro: 'Negro' };

function falloFamilia(f) {
  if (!hayObjeto(f)) return 'no es un objeto';
  if (!hayTexto(f.id)) return 'le falta id';
  if (!hayTexto(f.nombre)) return 'le falta nombre';
  if (!hayTexto(f.pila)) return 'le falta pila';
  if (f.id === 'archivo') return '';
  if (f.google != null && !hayTexto(f.google)) return 'google tiene que ser un texto';
  if (!hayObjeto(f.pesos) || !hayNumero(f.pesos.normal)) return 'le falta pesos.normal';
  if (!Object.entries(f.pesos).every(([k, v]) => Object.hasOwn(NOMBRE_PESO, k) && hayNumero(v))) return 'pesos solo admite fino, normal y negro, cada uno con un número';
  return '';
}

const familias = {};
entradas(datosTipografias, 'tipografias.json').forEach((f, i) => {
  const fallo = falloFamilia(f) || (Object.hasOwn(familias, f.id) ? 'su id está repetido' : '');
  if (fallo) { avisoContenido(`tipografias.json, tipografía ${cual(f, i)}`, fallo); return; }
  const { id, ...resto } = f;
  familias[id] = resto;
});
// «archivo» es la letra del sitio y el editor cuenta con ella: si no está en el archivo, se repone
export const FAMILIAS = familias.archivo ? familias : { archivo: { nombre: 'Archivo', pila: PILA_ARCHIVO }, ...familias };

const fuentes = new Map();
const alCargarFuente = new Set();
const anchos = new Map();

function cargarFamilia(id) {
  const fam = FAMILIAS[id];
  if (!fam || !(fam.google || fam.propia) || fuentes.has(id) || typeof document === 'undefined') return;
  fuentes.set(id, 'pedida');
  // Las letras propias ya están declaradas en src/estilos/letras.css: solo hay que bajarlas
  if (fam.propia && document.fonts && document.fonts.load) {
    document.fonts.load(`500 24px "${fam.nombre}"`).then((caras) => { if (caras.length) finFamilia(id); else pedirAGoogle(id, fam); }, () => pedirAGoogle(id, fam));
    return;
  }
  pedirAGoogle(id, fam);
}

function finFamilia(id) {
  fuentes.set(id, 'lista');
  avisarFuente(id);
}
// Olvida lo medido con esa letra y repinta lo que la usa
function avisarFuente(id) {
  for (const k of [...anchos.keys()]) if (k.startsWith(id + '|')) anchos.delete(k);
  for (const f of [...alCargarFuente]) { try { f(id); } catch { /* un oyente roto no detiene a los demás */ } }
}
// El aviso de la hoja de estilos puede llegar antes que la letra: el ancho quedaba medido con la letra
// de repuesto y el nombre saltaba a dos líneas. Cuando termina de bajar una letra que ya se midió, se
// mide otra vez.
if (typeof document !== 'undefined' && document.fonts && document.fonts.addEventListener) {
  document.fonts.addEventListener('loadingdone', (ev) => {
    const nombres = new Set([...(ev.fontfaces || [])].map((f) => f.family.replace(/["']/g, '')));
    for (const [id, f] of Object.entries(FAMILIAS)) {
      if (nombres.has(f.nombre) && fuentes.get(id) === 'lista' && [...anchos.keys()].some((k) => k.startsWith(id + '|'))) avisarFuente(id);
    }
  });
}

// La cursiva es la de la propia letra (Google la da con el eje `ital`); sin ella no se finge inclinando
const conCursiva = (fam) => !!(fam && /[:,]ital\b/.test(fam.google || ''));

function pedirAGoogle(id, fam) {
  if (!fam.google) { fuentes.set(id, 'fallo'); return; }
  const enlace = document.createElement('link');
  enlace.rel = 'stylesheet';
  enlace.href = `https://fonts.googleapis.com/css2?family=${fam.google}&display=swap`;
  const fin = () => finFamilia(id);
  enlace.addEventListener('load', () => {
    // Las familias con cursiva traen dos dibujos: se esperan los dos
    const caras = [`500 24px "${fam.nombre}"`, ...(conCursiva(fam) ? [`italic 500 24px "${fam.nombre}"`] : [])];
    if (document.fonts && document.fonts.load) Promise.all(caras.map((c) => document.fonts.load(c))).then(fin, fin); else fin();
  });
  enlace.addEventListener('error', () => fuentes.set(id, 'fallo'));
  document.head.append(enlace);
}

// Un texto de plantilla puede traer el peso como número (100–1000) y el ancho de la letra (font-stretch)
const pesoNumero = (el) => (typeof el.peso === 'number' && el.peso >= 100 && el.peso <= 1000 ? el.peso : 0);
const anchoNumero = (el) => (typeof el.ancho === 'number' && el.ancho >= 25 && el.ancho <= 200 ? el.ancho : 0);

function tipografia(el) {
  const fam = el.familia && el.familia !== 'archivo' ? FAMILIAS[el.familia] : null;
  if (!fam) {
    const e = ESTILOS[el.estilo] || ESTILOS.normal;
    return { id: 'archivo', nombre: e.nombre, pila: PILA_ARCHIVO, peso: pesoNumero(el) || e.peso, ancho: anchoNumero(el) || e.ancho, tr: e.tr, alto: e.alto, contorno: !!e.contorno };
  }
  const peso = pesoNumero(el) || fam.pesos[el.peso] || fam.pesos.normal || Object.values(fam.pesos)[0];
  return { id: el.familia, nombre: fam.nombre, pila: fam.pila, peso, ancho: anchoNumero(el) || 100, tr: fam.tr || 0, alto: fam.alto || 1.1, contorno: false, cursiva: el.cursiva === true && conCursiva(fam) };
}

// Tamaño óptico: algunas letras (Fraunces, Bodoni Moda, Literata…) cambian de dibujo, y de ancho, según
// el tamaño al que se pintan. Se fija el que tendrán impresas (148 mm = 559 px; un pliego, el doble): así
// una portada se ve igual en la miniatura, en la mesa y en papel, y lo que cabe en una cabe en todas.
const PX_PORTADA = (148 / 25.4) * 96;
const ejesOpticos = new Map();
function ejeOptico(id) {
  if (!ejesOpticos.has(id)) {
    const [, familia, valores] = /^([^:]+):?(.*)$/.exec((FAMILIAS[id] && FAMILIAS[id].google) || '') || [];
    const [ejes, rangos] = (valores || '').split('@');
    const i = familia && rangos ? ejes.split(',').indexOf('opsz') : -1;
    const r = i < 0 ? null : (rangos.split(',')[i] || '').split('..').map(Number);
    ejesOpticos.set(id, r && r.length === 2 && r.every(Number.isFinite) ? r : null);
  }
  return ejesOpticos.get(id);
}
function optico(id, tam, pliego) {
  const eje = ejeOptico(id);
  return eje ? Math.round(limitar(tam * PX_PORTADA * (pliego ? 2 : 1), eje[0], eje[1])) : 0;
}

// Versículos sueltos (src/contenido/versiculos.json, Reina-Valera 1909 con ortografía actual): los usan el
// módulo «Versículo del mes» y las ideas de la contraportada. La pestaña «Biblia» tiene la Biblia entera
export const VERSICULOS = entradas(datosVersiculos, 'versiculos.json').filter((v, i) => {
  const fallo = !hayObjeto(v) ? 'no es un objeto' : !hayTexto(v.ref) ? 'le falta ref' : !hayTexto(v.texto) ? 'le falta texto' : '';
  if (fallo) avisoContenido(`versiculos.json, versículo n.º ${i + 1}`, fallo);
  return !fallo;
}).map((v) => ({ ref: v.ref, texto: v.texto }));
// El módulo de versículo de las páginas cambia cada mes: calendario-2027.json da la referencia de
// cada mes y el texto sale de esta lista. Sin fecha (la muestra del editor) enseña el de enero.
const VERSICULO_VACIO = VERSICULOS[0] || { ref: '', texto: '' };
const VERSICULOS_MES = Array.from({ length: 12 }, (_, m) => {
  const ref = (calendario.versiculosPorMes || [])[m];
  const v = VERSICULOS.find((x) => x.ref === ref);
  if (ref && !v) avisoContenido('calendario-2027.json', `el versículo de ${m + 1} (${ref}) no está en versiculos.json`);
  return v || VERSICULO_VACIO;
});
const versiculoDelMes = (f) => VERSICULOS_MES[f && Number.isInteger(f.mes) ? f.mes : 0];

// Festivos de Colombia y fechas cristianas: su nombre va bajo el día en las columnas de la semana
// y el número del festivo va en rojo en la semana y en la rejilla del mes
const FESTIVOS = new Map((calendario.festivos || []).map((x) => [x.fecha, x.nombre]));
const FECHAS_CRISTIANAS = new Map((calendario.fechasCristianas || []).map((x) => [x.fecha, x.nombre]));

// ---------- Módulos de página ----------
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Fechas: en el editor las páginas enseñan una muestra (enero de 2027, semana del 4 al 10). Al
// componer la agenda para imprenta el contexto trae `fecha` = { anio, mes (0-11), lunes?: 'aaaa-mm-dd',
// marcas?: [{ fecha, texto }], clave } y cada página se rellena con su mes o su semana de verdad.
const aFecha = (iso) => { const [a, m, d] = String(iso).split('-').map(Number); return new Date(a, m - 1, d); };
const aIso = (f) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
const masDias = (f, n) => new Date(f.getFullYear(), f.getMonth(), f.getDate() + n);
const marcaDe = (f, dia) => (f && Array.isArray(f.marcas) ? f.marcas.find((m) => m.fecha === aIso(dia)) : null) || null;

// Número de semana según ISO 8601: la semana 1 es la del primer jueves del año
export function semanaIso(lunes) {
  const jueves = masDias(lunes, 3);
  const cuatro = new Date(jueves.getFullYear(), 0, 4);
  const primerLunes = masDias(cuatro, -((cuatro.getDay() + 6) % 7));
  return 1 + Math.round((lunes - primerLunes) / 604800000);
}

function etiquetaSemana(f) {
  const lunes = aFecha(f.lunes);
  const domingo = masDias(lunes, 6);
  const rango = lunes.getMonth() === domingo.getMonth()
    ? `del ${lunes.getDate()} al ${domingo.getDate()}`
    : `del ${lunes.getDate()} ${MESES_CORTOS[lunes.getMonth()]} al ${domingo.getDate()} ${MESES_CORTOS[domingo.getMonth()]}`;
  return `Semana ${semanaIso(lunes)} · ${rango}`;
}

// Los textos de muestra de las páginas se cambian por los de la fecha; un texto que el cliente
// reescribió se queda como lo dejó
function textoFechado(texto, f) {
  if (texto === 'Enero') return MESES[f.mes];
  if (texto === '2027') return String(f.anio);
  if (texto === 'Enero 2027') return `${MESES[f.mes]} ${f.anio}`;
  if (f.lunes && texto === 'Semana 1 · del 4 al 10') return etiquetaSemana(f);
  if (f.lunes && texto === 'Enero 2027 · semana 1') return `${MESES[f.mes]} ${f.anio} · semana ${semanaIso(aFecha(f.lunes))}`;
  return texto;
}

const columnas = (desde, hasta, corto, f) => {
  const lunes = f && f.lunes ? aFecha(f.lunes) : null;
  let h = '';
  for (let i = desde; i <= hasta; i++) {
    const dia = lunes ? masDias(lunes, i) : null;
    const marca = dia ? marcaDe(f, dia) : null;
    const clave = dia ? aIso(dia) : '';
    const festivo = FESTIVOS.get(clave);
    const fiesta = festivo || FECHAS_CRISTIANAS.get(clave);
    h += `<div class="ed-col"><div class="ed-dia"><b${festivo ? ' class="ed-festivo"' : ''}>${dia ? dia.getDate() : 4 + i}</b><span>${corto ? DIAS[i].slice(0, 3) : DIAS[i]}</span></div>`
      + (fiesta ? `<div class="ed-fiesta${festivo ? ' ed-festivo' : ''}">${esc(fiesta)}</div>` : '')
      + `${marca ? `<div class="ed-marca">${esc(marca.texto)}</div>` : ''}<div class="ed-reng"></div></div>`;
  }
  return `<div class="ed-cols">${h}</div>`;
};
const titulo = (t) => `<div class="ed-mod-t">${t}</div>`;
const filas = (hU, cabecera, cada) => Math.max(1, Math.floor((hU - cabecera) / cada));

export const MODULOS = {
  semana: { g: 'Semana', nombre: 'Semana', w: 0.44, h: 0.36, pintar: (hU, wU, f) => columnas(0, 6, true, f) },
  'lun-mie': { g: 'Semana', nombre: 'Lunes a miércoles', w: 0.44, h: 0.39, pintar: (hU, wU, f) => columnas(0, 2, false, f) },
  'jue-dom': { g: 'Semana', nombre: 'Jueves a domingo', w: 0.44, h: 0.39, pintar: (hU, wU, f) => columnas(3, 6, false, f) },
  habitos: {
    g: 'Semana', nombre: 'Hábitos', w: 0.44, h: 0.19,
    pintar: (hU) => titulo('Hábitos') + '<div class="ed-habitos"><div class="ed-hab-cab"><span></span>' + 'LMXJVSD'.split('').map((d) => `<b>${d}</b>`).join('') + '</div>'
      + ('<div class="ed-hab-fila"><span></span>' + '<i></i>'.repeat(7) + '</div>').repeat(filas(hU, 5.2, 2.5)) + '</div>'
  },
  'mes-rejilla': {
    g: 'Mes', nombre: 'Rejilla del mes', w: 0.44, h: 0.52,
    pintar: (hU, wU, f) => {
      const anio = f ? f.anio : 2027;
      const mes = f ? f.mes : 0;
      const hueco = (new Date(anio, mes, 1).getDay() + 6) % 7;
      const dias = new Date(anio, mes + 1, 0).getDate();
      const celdas = hueco + dias > 35 ? 42 : 35;
      let h = `<div class="ed-mes"${celdas === 42 ? ' data-filas="6"' : ''}>` + DIAS.map((d) => `<b>${d.slice(0, 3)}</b>`).join('');
      for (let i = 0; i < celdas; i++) {
        const n = i - hueco + 1;
        const vale = n >= 1 && n <= dias;
        const dia = new Date(anio, mes, n);
        const clases = vale ? [marcaDe(f, dia) ? 'ed-marcado' : '', FESTIVOS.has(aIso(dia)) ? 'ed-festivo' : ''].filter(Boolean).join(' ') : '';
        h += `<i${clases ? ` class="${clases}"` : ''}>${vale ? n : ''}</i>`;
      }
      return h + '</div>';
    }
  },
  'mes-fechas': {
    g: 'Mes', nombre: 'Fechas del mes', w: 0.21, h: 0.27,
    // Con fecha, las primeras filas llevan las fechas que el cliente marcó en ese mes
    pintar: (hU, wU, f) => {
      const total = filas(hU, 2.8, 2.5);
      const prefijo = f ? `${f.anio}-${String(f.mes + 1).padStart(2, '0')}-` : '';
      const marcas = f && Array.isArray(f.marcas) ? f.marcas.filter((m) => m.fecha.startsWith(prefijo)).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, total) : [];
      const llenas = marcas.map((m) => `<i class="ed-fecha"><b>${Number(m.fecha.slice(8))}</b><span>${esc(m.texto)}</span></i>`).join('');
      return titulo('Fechas del mes') + '<div class="ed-lista">' + llenas + '<i class="ed-fecha"></i>'.repeat(Math.max(0, total - marcas.length)) + '</div>';
    }
  },
  'mes-metas': { g: 'Mes', nombre: 'Metas del mes', w: 0.21, h: 0.27, pintar: (hU) => titulo('Metas del mes') + '<div class="ed-lista">' + '<i class="ed-casilla"></i>'.repeat(filas(hU, 2.8, 2.5)) + '</div>' },
  'dia-horario': {
    g: 'Día', nombre: 'Horario del día', w: 0.24, h: 0.55,
    pintar: () => titulo('Horario') + '<div class="ed-horas">' + Array.from({ length: 16 }, (_, i) => `<div><span>${6 + i}:00</span></div>`).join('') + '</div>'
  },
  prioridades: { g: 'Día', nombre: 'Prioridades', w: 0.21, h: 0.19, pintar: (hU) => titulo('Prioridades') + '<div class="ed-lista">' + '<i class="ed-casilla"></i>'.repeat(filas(hU, 2.8, 2.5)) + '</div>' },
  oracion: { g: 'Día', nombre: 'Oración', w: 0.21, h: 0.19, pintar: () => titulo('Oración') + '<div class="ed-reng"></div>' },
  gratitud: { g: 'Día', nombre: 'Gratitud', w: 0.21, h: 0.19, pintar: () => titulo('Gratitud') + '<div class="ed-reng"></div>' },
  'notas-renglones': { g: 'Notas', nombre: 'Notas con renglones', w: 0.21, h: 0.25, pintar: () => titulo('Notas') + '<div class="ed-reng"></div>' },
  'notas-puntos': { g: 'Notas', nombre: 'Notas con puntos', w: 0.21, h: 0.25, pintar: () => titulo('Notas') + '<div class="ed-punt"></div>' },
  'notas-cuadricula': { g: 'Notas', nombre: 'Notas con cuadrícula', w: 0.21, h: 0.25, pintar: () => titulo('Notas') + '<div class="ed-cuad"></div>' },
  sermon: {
    g: 'Notas', nombre: 'Notas del sermón', w: 0.44, h: 0.25,
    pintar: () => titulo('Notas del sermón') + '<div class="ed-campos"><span>Pasaje</span><span>Predica</span><span>Fecha</span></div><div class="ed-reng"></div>'
  },
  'versiculo-semana': {
    g: 'Notas', nombre: 'Versículo del mes', w: 0.21, h: 0.19,
    pintar: (hU, wU, f) => {
      const v = versiculoDelMes(f);
      return titulo('Versículo del mes') + `<div class="ed-vers"><p>${esc(v.texto)}</p><span>${esc(v.ref)}</span></div>`;
    }
  }
};
const GRUPOS_MODULO = ['Semana', 'Mes', 'Día', 'Notas'];

// ---------- Contenido inicial ----------
export function inicialesPortada() {
  return [
    { id: 'placa-caja', tipo: 'forma', forma: 'caja', grupo: 'placa', x: 0.38, y: 0.8872, w: 0.62, h: 0.18, rot: 0, z: 0, color: 'fondo', radio: 0.012 },
    { id: 'placa-nombre', tipo: 'texto', grupo: 'placa', ligado: 'nombre', ajustar: true, x: 0.382, y: 0.8682, w: 0.54, rot: 0, z: 1, texto: 'Tu nombre', estilo: 'ancha-negra', tam: 0.056, mayus: true, alin: 'izq', color: 'auto' },
    { id: 'placa-cita', tipo: 'texto', grupo: 'placa', ligado: 'cita', ajustar: true, x: 0.382, y: 0.914, w: 0.54, rot: 0, z: 2, texto: 'Agenda 2027', estilo: 'normal', tam: 0.031, mayus: false, alin: 'izq', color: 'auto' }
  ];
}

const yl = (v) => +(v / HPL).toFixed(4);
const txt = (id, x, yy, w, texto, estilo, tam, alin, extra) => ({ id, tipo: 'texto', x, y: yl(yy), w, rot: 0, z: 0, texto, estilo, tam, mayus: false, alin, color: 'tinta', ...extra });
const mod = (id, modulo, x, yy, w, h) => ({ id, tipo: 'modulo', modulo, x, y: yl(yy), w, h, rot: 0, z: 0 });
const numerados = (lista) => lista.map((e, i) => ({ ...e, z: i }));

export function inicialesPaginas() {
  return numerados([
    txt('pg-mes', 0.14, 0.048, 0.22, 'Enero 2027', 'ancha-negra', 0.022, 'izq'),
    txt('pg-sem', 0.37, 0.05, 0.2, 'Semana 1 · del 4 al 10', 'normal', 0.0105, 'der'),
    mod('pg-lm', 'lun-mie', 0.25, 0.27, 0.44, 0.38),
    mod('pg-pri', 'prioridades', 0.135, 0.582, 0.21, 0.196),
    mod('pg-ver', 'versiculo-semana', 0.365, 0.582, 0.21, 0.196),
    txt('pg-de', 0.86, 0.05, 0.22, 'Agenda', 'normal', 0.0105, 'der', { ligado: 'agenda' }),
    mod('pg-jd', 'jue-dom', 0.75, 0.27, 0.44, 0.38),
    mod('pg-ora', 'oracion', 0.635, 0.582, 0.21, 0.196),
    mod('pg-gra', 'gratitud', 0.865, 0.582, 0.21, 0.196)
  ]);
}

export function inicialesPliego(id) {
  if (id === 'mes') {
    return numerados([
      txt('ms-mes', 0.2, 0.05, 0.34, 'Enero', 'ancha-negra', 0.036, 'izq'),
      txt('ms-ano', 0.39, 0.053, 0.16, '2027', 'ancha-fina', 0.03, 'der'),
      mod('ms-rej', 'mes-rejilla', 0.25, 0.385, 0.44, 0.59),
      txt('ms-de', 0.86, 0.05, 0.22, 'Agenda', 'normal', 0.0105, 'der', { ligado: 'agenda' }),
      mod('ms-met', 'mes-metas', 0.635, 0.235, 0.21, 0.29),
      mod('ms-fec', 'mes-fechas', 0.865, 0.235, 0.21, 0.29),
      mod('ms-not', 'notas-renglones', 0.635, 0.545, 0.21, 0.27),
      mod('ms-ver', 'versiculo-semana', 0.865, 0.545, 0.21, 0.27)
    ]);
  }
  if (id === 'dia') {
    const pagina = (p, dx, num, dia) => [
      txt(p + '-num', dx + 0.075, 0.066, 0.1, String(num), 'ancha-negra', 0.068, 'izq'),
      txt(p + '-dia', dx + 0.235, 0.054, 0.2, dia, 'ancha-negra', 0.022, 'izq'),
      txt(p + '-mes', dx + 0.235, 0.081, 0.2, 'Enero 2027 · semana 1', 'normal', 0.0105, 'izq'),
      mod(p + '-hor', 'dia-horario', dx + 0.15, 0.405, 0.24, 0.55),
      mod(p + '-pri', 'prioridades', dx + 0.38, 0.215, 0.18, 0.17),
      mod(p + '-ora', 'oracion', dx + 0.38, 0.405, 0.18, 0.17),
      mod(p + '-gra', 'gratitud', dx + 0.38, 0.595, 0.18, 0.17)
    ];
    return numerados([...pagina('da', 0, 4, 'Lunes'), ...pagina('db', 0.5, 5, 'Martes')]);
  }
  if (id === 'notas') {
    return numerados([
      mod('nt-ren', 'notas-renglones', 0.25, 0.365, 0.44, 0.63),
      mod('nt-cua', 'notas-cuadricula', 0.75, 0.2, 0.44, 0.3),
      mod('nt-pun', 'notas-puntos', 0.75, 0.53, 0.44, 0.3),
      txt('nt-de', 0.86, 0.03, 0.22, 'Agenda', 'normal', 0.0095, 'der', { ligado: 'agenda' })
    ]);
  }
  return inicialesPaginas();
}

// ---------- Plantillas de portada (src/contenido/plantillas/) ----------
// Un archivo .json por plantilla: { id, nombre, orden, fondo, elementos }.
const TIPOS_ELEMENTO = ['forma', 'texto', 'versiculo', 'modulo', 'imagen', 'lienzo', 'letras'];

const elementoMalo = (lista) => lista.findIndex((e) => !hayObjeto(e) || !TIPOS_ELEMENTO.includes(e.tipo) || !hayNumero(e.x) || !hayNumero(e.y) || !hayNumero(e.w)
  || (e.tipo === 'imagen' && e.arte != null && !Object.hasOwn(OBRAS, e.arte)));

function falloPlantilla(p) {
  if (!hayObjeto(p)) return 'no es un objeto';
  if (!hayTexto(p.id)) return 'le falta id';
  if (!hayTexto(p.nombre)) return 'le falta nombre';
  if (!hayObjeto(p.fondo)) return 'le falta fondo';
  if (!Array.isArray(p.elementos)) return 'le falta elementos';
  const malo = elementoMalo(p.elementos);
  if (malo >= 0) return `el elemento n.º ${malo + 1} necesita tipo, x, y y w (y, si es una obra, que esté en arte/obras.json)`;
  if (p.variantes != null && !Array.isArray(p.variantes)) return 'variantes tiene que ser una lista';
  const mala = (p.variantes || []).findIndex((v) => !hayObjeto(v) || !Array.isArray(v.elementos) || elementoMalo(v.elementos) >= 0);
  return mala < 0 ? '' : `la variante n.º ${mala + 1} tiene un elemento mal escrito`;
}

function leerPlantillas(archivos) {
  const vistas = new Set();
  const buenas = [];
  for (const [ruta, p] of Object.entries(archivos)) {
    const fallo = falloPlantilla(p) || (vistas.has(p.id) ? `su id «${p.id}» ya lo usa otra plantilla` : '');
    if (fallo) { avisoContenido(`plantillas/${archivoDe(ruta)}`, fallo); continue; }
    vistas.add(p.id);
    buenas.push(p);
  }
  // Cada elemento recibe su id y su capa (z) según el lugar que ocupa en la lista
  const conId = (pref, lista) => lista.map((e, i) => ({ id: `${pref}-${i}`, z: i, ...e }));
  return buenas.sort(porOrden).map((p) => ({
    id: p.id, nombre: p.nombre, fondo: p.fondo,
    contra: p.contra || 'fondo', // color del lomo y la contratapa, como ficha de la paleta (materia.js)
    coleccion: hayTexto(p.coleccion) ? p.coleccion.trim() : '',
    credito: Array.isArray(p.credito) ? p.credito.filter(hayTexto) : [],
    elementos: conId(p.id, p.elementos),
    // Otras versiones de la misma portada (otra obra, otro encuadre, otros colores)
    variantes: (p.variantes || []).map((v, k) => ({ fondo: hayObjeto(v.fondo) ? v.fondo : p.fondo, elementos: conId(`${p.id}-v${k + 1}`, v.elementos) }))
  }));
}

export const PLANTILLAS = leerPlantillas(archivosPlantilla);

// Versión k de una plantilla: 0 es la propia, 1… sus variantes
const versionPlantilla = (P, k) => (k > 0 && P.variantes[k - 1]) || P;

// Plantillas agrupadas por colección, en el orden de su primera plantilla; las que no tienen colección, al final
function gruposPlantillas() {
  const grupos = [];
  for (const p of PLANTILLAS) {
    const g = p.coleccion || 'Básicas';
    let G = grupos.find((x) => x.g === g);
    if (!G) grupos.push((G = { g, ps: [] }));
    G.ps.push(p);
  }
  return grupos.sort((a, b) => (a.g === 'Básicas') - (b.g === 'Básicas'));
}

const ahorraDatos = () => !!(typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData);
// Baja, sin pintarlas, las obras de una versión de plantilla. La mesa las encuentra ya descargadas
function precargarObras(V, calidad) {
  if (ahorraDatos()) return Promise.resolve();
  return Promise.all(V.elementos.filter((e) => e.tipo === 'imagen' && e.arte && OBRAS[e.arte] && !(e.mosaico > 0))
    .map((e) => cargarArte(urlArte(e.arte, calidad === 'mesa' ? calidadMesa(e, OBRAS[e.arte], (e.w || 1) * 100, (e.h || e.w || 1) * 100) : calidad))));
}
/** Las miniaturas que se ven al abrir la mesa, de cuatro en cuatro para no estorbar a lo que ya se ve. */
export async function precargarBandeja(cuantas = 16) {
  const primeras = gruposPlantillas().flatMap((G) => G.ps).slice(0, cuantas);
  for (let i = 0; i < primeras.length; i += 4) await Promise.all(primeras.slice(i, i + 4).map((P) => precargarObras(P, 'mini')));
}

/** Por qué una lista de elementos no se puede pedir: 'pendiente' (foto de pago sin licencia), 'parque' u ''. */
export function avisoVenta(elementos) {
  const ids = artesDe(elementos).filter((a) => OBRAS[a]);
  if (ids.some((a) => OBRAS[a].licenciaPendiente)) return 'pendiente';
  return ids.some((a) => OBRAS[a].venta === false) ? 'parque' : '';
}

/** Líneas de crédito de una plantilla: cada obra que usa (autor, año, institución) y las que trae escritas. */
export function creditoPlantilla(P, k = 0) {
  if (!P) return [];
  const V = versionPlantilla(P, k);
  return [...artesDe(V.elementos).map((id) => creditoObra(OBRAS[id])).filter(Boolean), ...P.credito];
}

// Por lo que se encuentra una plantilla: su nombre, su colección, los textos que lleva y sus obras
const textosBusqueda = new Map();
function textoBusqueda(P) {
  if (!textosBusqueda.has(P.id)) {
    const partes = [P.nombre, P.coleccion];
    for (let k = 0; k <= P.variantes.length; k++) {
      partes.push(...creditoPlantilla(P, k), versionPlantilla(P, k).fondo.paleta);
      for (const e of versionPlantilla(P, k).elementos) if ((e.tipo === 'texto' || e.tipo === 'versiculo') && e.ligado !== 'nombre') partes.push(e.texto, e.ref);
    }
    textosBusqueda.set(P.id, llano([...new Set(partes.filter(Boolean))].join(' ')));
  }
  return textosBusqueda.get(P.id);
}

// ---------- Contexto y color ----------
function colorPlano(fondo, P) {
  if (!fondo || fondo.motivo !== 'liso') return null;
  const i = fondo.liso | 0;
  return i <= 0 ? P.fondo : P.tonos[Math.min(4, i - 1)];
}

function normalizar(c) {
  const dada = c && c.paleta;
  const p = dada || (c && c.fondo && PALETAS[c.fondo.paleta]) || PALETA_BASE;
  // Los colores acaban dentro de los estilos: solo valen escritos como #rrggbb
  const paleta = {
    fondo: esHex(p.fondo) ? p.fondo : PALETA_BASE.fondo,
    tonos: (Array.isArray(p.tonos) && p.tonos.length === 5 && p.tonos.every(esHex) ? p.tonos : PALETA_BASE.tonos).slice(),
    acento: esHex(p.acento) ? p.acento : PALETA_BASE.acento
  };
  const calidadArte = c && ['mini', 'pantalla', 'impresion', 'maestra'].includes(c.calidadArte) ? c.calidadArte : 'pantalla';
  // `sobre`: color liso que hay debajo cuando no sale del fondo de la portada (el de la contraportada)
  const sobre = c && esHex(c.sobre) ? c.sobre : null;
  return { paleta, nombre: String((c && c.nombre) || ''), cita: String((c && c.cita) || ''), sobre, base: sobre || colorPlano(c && c.fondo, paleta), fecha: (c && c.fecha) || null, pliego: !!(c && (c.pliego || c.fecha)), estampa: estampaValida(c && c.estampa), calidadArte };
}

// Estampado de una tapa de tela o cuero: { plano, degradado? }. Acaba dentro de los estilos,
// así que solo vale un #rrggbb y, si trae degradado, uno escrito con colores y porcentajes.
function estampaValida(e) {
  if (!e || !esHex(e.plano)) return null;
  const degradado = typeof e.degradado === 'string' && /^linear-gradient\(\d{1,3}deg(, #[0-9a-f]{6} \d{1,3}%)+\)$/i.test(e.degradado) ? e.degradado : null;
  return { plano: e.plano, degradado, seco: esHex(e.seco) ? e.seco : '' };
}

const firmaCtx = (c) => c.paleta.fondo + c.paleta.tonos.join('') + c.paleta.acento + '|' + c.nombre + '|' + c.cita + '|' + (c.base || '') + '|' + (c.fecha ? c.fecha.clave || JSON.stringify(c.fecha) : '') + '|' + (c.estampa ? c.estampa.plano + (c.estampa.degradado ? 'd' : '') + c.estampa.seco : '') + '|' + c.calidadArte;

function luz(hex) {
  const h = String(hex).replace('#', '');
  const n = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

// Una caja de color a sangre debajo de todo: es el color de la tapa (el que pone un kit o el que elige el cliente)
const cubreTodo = (e) => e.tipo === 'forma' && e.forma === 'caja' && !e.grupo && !e.rot && e.w >= 0.98 && e.h >= 210 / 148 - 0.02 && Math.abs(e.x - 0.5) < 0.03 && Math.abs(e.y - 0.5) < 0.03;

function autoDe(el, lista, ctx) {
  let base = ctx.base || ctx.paleta.fondo;
  if (lista && lista[0] && lista[0] !== el && cubreTodo(lista[0]) && !lista[0].color2) base = color(lista[0].color, ctx).plano;
  if (el.grupo && lista) {
    const caja = lista.find((e) => e.grupo === el.grupo && e.tipo === 'forma');
    if (caja) base = caja.color === 'oro' ? '#e9c46a' : color(caja.color, ctx).plano;
  }
  return luz(base) > 0.5 ? TINTA : '#f4f1ea';
}

// Devuelve { plano, degradado? } para una ficha de color
function color(v, ctx, auto) {
  if (ctx.estampa) return { plano: ctx.estampa.plano, degradado: ctx.estampa.degradado || undefined };
  const p = ctx.paleta;
  if (!v || v === 'tinta') return { plano: TINTA };
  if (v === 'auto') return { plano: auto || (luz(ctx.base || p.fondo) > 0.5 ? TINTA : '#f4f1ea') };
  if (v === 'papel') return { plano: PAPEL };
  if (v === 'fondo') return { plano: p.fondo };
  if (v === 'acento') return { plano: p.acento };
  if (v === 'oro') return { plano: ORO_PLANO, degradado: ORO };
  if (/^tono[0-4]$/.test(v)) return { plano: p.tonos[+v[4]] };
  return { plano: /^#[0-9a-f]{3,8}$/i.test(v) ? v : TINTA };
}

// Relleno CSS de un elemento: color, lámina o degradado de dos colores
function relleno(el, ctx, auto) {
  const a = color(el.color, ctx, auto);
  if (el.color2) return { plano: a.plano, css: `linear-gradient(${el.ang == null ? 180 : +el.ang}deg, ${a.plano}, ${color(el.color2, ctx).plano})`, mixto: true };
  return { plano: a.plano, css: a.degradado || a.plano, mixto: !!a.degradado };
}

function textoDe(el, ctx) {
  if (el.ligado === 'nombre') return ctx.nombre || 'Tu nombre';
  if (el.ligado === 'cita') return ctx.cita ? `Agenda 2027 · ${ctx.cita}` : 'Agenda 2027';
  if (el.ligado === 'agenda') return `Agenda de ${ctx.nombre || 'tu nombre'}`;
  const texto = el.texto == null ? '' : String(el.texto);
  return ctx.fecha ? textoFechado(texto, ctx.fecha) : texto;
}

// Ancho de un texto en em, para encoger o estirar el nombre. `ops` es su tamaño óptico, o 0
let medidor = null;
function anchoEm(texto, el, ops = 0) {
  const t = tipografia(el);
  const lista = document.fonts && document.fonts.check ? document.fonts.check(`${t.cursiva ? 'italic ' : ''}${t.peso} 20px ${t.pila.split(',')[0]}`) : true;
  const esp = el.espaciado || 0;
  const clave = [t.id, texto, t.peso, t.ancho, el.mayus ? 1 : 0, esp, lista ? 1 : 0, ops, t.cursiva ? 1 : 0].join('|');
  if (anchos.has(clave)) return anchos.get(clave);
  if (!medidor) {
    // Sin transición: con «reducir movimiento», base.css le da una a todo y aquí se leería la letra anterior
    medidor = document.createElement('span');
    medidor.setAttribute('aria-hidden', 'true');
    medidor.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:pre;font-size:100px;pointer-events:none;transition:none !important';
    document.body.append(medidor);
  }
  const s = medidor.style;
  s.fontFamily = t.pila;
  s.fontWeight = t.peso;
  s.fontStyle = t.cursiva ? 'italic' : 'normal';
  s.fontStretch = t.ancho + '%';
  s.letterSpacing = t.tr + esp + 'em';
  s.textTransform = el.mayus ? 'uppercase' : 'none';
  s.fontVariationSettings = ops ? `"opsz" ${ops}` : 'normal';
  let v = 0;
  for (const linea of String(texto).split('\n')) {
    medidor.textContent = linea;
    v = Math.max(v, medidor.getBoundingClientRect().width / 100);
  }
  anchos.set(clave, v);
  return v;
}

// Texto de un nodo editable sin pasar por text-transform (innerText lo aplicaría)
function leerTexto(nodo) {
  let s = '';
  nodo.childNodes.forEach((h, i) => {
    if (h.nodeType === 3) s += h.data;
    else if (h.nodeName === 'BR') s += '\n';
    else s += (i > 0 && !s.endsWith('\n') ? '\n' : '') + leerTexto(h);
  });
  return s;
}

// Las imágenes van como data URL dentro del modelo; aquí se les da una clave corta
// para no arrastrar cientos de KB en firmas y en el historial.
const almacenImg = new Map();
const clavesImg = new Map();
function claveImg(src) {
  let k = clavesImg.get(src);
  if (!k) { k = 'img' + (clavesImg.size + 1); clavesImg.set(src, k); almacenImg.set(k, src); }
  return k;
}
const empaquetar = (x) => JSON.stringify(x, (c, v) => (c === 'src' && typeof v === 'string' && v.startsWith('data:') ? '@' + claveImg(v) : v));
const desempaquetar = (t) => JSON.parse(t, (c, v) => (c === 'src' && typeof v === 'string' && v[0] === '@' ? almacenImg.get(v.slice(1)) || '' : v));
// La imagen entera tiene que ser una dirección data: en base64; nada más puede ir dentro de url("…")
const srcValido = (s) => typeof s === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);


// ---------- Obras de arte (src/contenido/arte/obras.json) ----------
// Una imagen con `arte` muestra una región (`recorte`, fracciones de la obra entera) que cubre la
// caja del elemento, encuadrada con `encuadre` como object-position. Se pinta como fondo del relleno:
// tamaño y posición se calculan en cqw a partir del tamaño en píxeles de la obra.
const MEZCLAS = ['multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'luminosity', 'color'];
const fraccion = (v, d) => (hayNumero(v) ? limitar(v, 0, 1) : d);
function recorteDe(r) {
  if (!Array.isArray(r) || r.length !== 4 || !r.every(hayNumero)) return [0, 0, 1, 1];
  const x = limitar(r[0], 0, 1);
  const y = limitar(r[1], 0, 1);
  return [x, y, limitar(r[2], 0.001, 1 - x) || 0.001, limitar(r[3], 0.001, 1 - y) || 0.001];
}
const encuadreDe = (e) => (Array.isArray(e) && e.length === 2 ? [fraccion(e[0], 0.5), fraccion(e[1], 0.5)] : [0.5, 0.5]);

// Tamaño y posición del fondo (en cqw) para que la región de la obra cubra una caja de W × H cqw
function geometriaArte(obra, recorte, encuadre, W, H) {
  const [IW, IH] = obra.px;
  const r = recorteDe(recorte);
  const [px, py] = encuadreDe(encuadre);
  const rw = r[2] * IW;
  const rh = r[3] * IH;
  const k = Math.max(W / rw, H / rh);
  const n = (v) => +v.toFixed(3);
  return {
    tam: `${n(IW * k)}cqw ${n(IH * k)}cqw`,
    pos: `${n((W - rw * k) * px - r[0] * IW * k)}cqw ${n((H - rh * k) * py - r[1] * IH * k)}cqw`
  };
}

// Recoloreado: mapa de degradado de lo oscuro a lo claro de la obra hacia una lista de colores.
// Cada filtro distinto se escribe una vez como <filter> SVG en el documento.
const filtrosArte = new Map();
const SVG_NS = 'http://www.w3.org/2000/svg';
function filtroRecolor(f) {
  if (!hayObjeto(f) || !Array.isArray(f.colores) || typeof document === 'undefined') return '';
  const cols = f.colores.filter(esHex).slice(0, 5);
  if (cols.length < 2) return '';
  const contraste = hayNumero(f.contraste) ? limitar(f.contraste, 0.2, 4) : 1;
  const clave = cols.join('') + '|' + contraste;
  if (filtrosArte.has(clave)) return filtrosArte.get(clave);
  let defs = document.getElementById('ed-filtros-arte');
  if (!defs) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    defs = document.createElementNS(SVG_NS, 'defs');
    defs.id = 'ed-filtros-arte';
    svg.append(defs);
    document.body.append(svg);
  }
  const id = 'ed-arte-f' + (filtrosArte.size + 1);
  const canal = (i) => cols.map((c) => (parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) / 255).toFixed(3)).join(' ');
  const b = (0.5 - 0.5 * contraste).toFixed(3);
  const filtro = document.createElementNS(SVG_NS, 'filter');
  filtro.id = id;
  filtro.setAttribute('color-interpolation-filters', 'sRGB');
  filtro.innerHTML = '<feColorMatrix values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0"/>'
    + `<feComponentTransfer><feFuncR type="linear" slope="${contraste}" intercept="${b}"/><feFuncG type="linear" slope="${contraste}" intercept="${b}"/><feFuncB type="linear" slope="${contraste}" intercept="${b}"/></feComponentTransfer>`
    + `<feComponentTransfer><feFuncR type="table" tableValues="${canal(0)}"/><feFuncG type="table" tableValues="${canal(1)}"/><feFuncB type="table" tableValues="${canal(2)}"/></feComponentTransfer>`;
  defs.append(filtro);
  filtrosArte.set(clave, `url(#${id})`);
  return filtrosArte.get(clave);
}

// Cadena de filtros de una obra: recoloreado y ajustes, en el orden de las portadas de muestra
const AJUSTES = [['brillo', 'brightness', 0, 3, ''], ['contraste', 'contrast', 0, 3, ''], ['gris', 'grayscale', 0, 1, ''], ['invertir', 'invert', 0, 1, ''],
  ['sepia', 'sepia', 0, 1, ''], ['tono', 'hue-rotate', -360, 360, 'deg'], ['saturacion', 'saturate', 0, 3, '']];
function filtroArte(el) {
  const partes = [];
  const r = filtroRecolor(el.filtro);
  if (r) partes.push(r);
  if (hayObjeto(el.ajustes)) for (const [k, css, a, b, u] of AJUSTES) if (hayNumero(el.ajustes[k])) partes.push(`${css}(${limitar(el.ajustes[k], a, b)}${u})`);
  return partes.join(' ');
}

// Un módulo que se repite (papel o tela): la región se recorta una vez en un canvas y se usa de tesela
const teselas = new Map();
function teselaArte(obra, recorte, calidad) {
  const clave = obra.id + '|' + recorteDe(recorte).join(',') + '|' + calidad;
  if (!teselas.has(clave)) {
    teselas.set(clave, new Promise((ok) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const r = recorteDe(recorte);
          const sx = r[0] * img.naturalWidth;
          const sy = r[1] * img.naturalHeight;
          const sw = r[2] * img.naturalWidth;
          const sh = r[3] * img.naturalHeight;
          const lado = Math.min(1, 1200 / Math.max(sw, sh));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(sw * lado));
          c.height = Math.max(1, Math.round(sh * lado));
          c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
          c.toBlob((b) => ok(b ? URL.createObjectURL(b) : ''), 'image/jpeg', 0.92);
        } catch { ok(''); }
      };
      img.onerror = () => {
        const otra = sustitutaArte(img.src);
        if (otra) img.src = `${otra}?cors=1`; else ok('');
      };
      img.src = urlArteCanvas(obra.id, calidad);
    }));
  }
  return teselas.get(clave);
}

// Imágenes de obra que el navegador ya tiene descargadas, las que se están pidiendo y las que no
// existen (la copia de impresión de una región solo está si se subió al almacén): esas no se vuelven
// a pedir, que cada repintado de la tapa (al escribir el nombre, por ejemplo) no sea otra petición
const artesCargadas = new Set();
const artesPedidas = new Map();
const artesFallidas = new Set();
// ¿Está ya en la memoria del navegador (precargada desde el HTML, o de otra vista)? Entonces se pinta
// directamente, sin pasar por la miniatura
function arteLista(url) {
  if (artesCargadas.has(url)) return true;
  if (artesFallidas.has(url) || artesPedidas.has(url)) return false;
  const img = new Image();
  img.src = url;
  if (!img.complete || !img.naturalWidth) { artesPedidas.set(url, esperarArte(url, img)); return false; }
  artesCargadas.add(url);
  return true;
}
const esperarArte = (url, img) => new Promise((ok) => {
  img.onload = () => { arteLlego(url); artesCargadas.add(url); artesPedidas.delete(url); ok(url); };
  img.onerror = () => {
    artesPedidas.delete(url);
    artesFallidas.add(url);
    // Lo que el Worker de R2 no tenga se pide por /arte. Se devuelve la dirección que sí cargó
    const otra = sustitutaArte(url);
    if (otra) cargarArte(otra).then(ok); else ok(false);
  };
});
function cargarArte(url) {
  if (artesCargadas.has(url)) return Promise.resolve(url);
  if (artesFallidas.has(url)) { const otra = sustitutaArte(url); return otra ? cargarArte(otra) : Promise.resolve(false); }
  if (!artesPedidas.has(url)) {
    const img = new Image();
    img.decoding = 'async';
    artesPedidas.set(url, esperarArte(url, img));
    img.src = url;
  }
  return artesPedidas.get(url);
}
// Copia que necesita una imagen en la mesa: la media (1400 px) si la región que se ve, con la portada a
// unos 560 px de ancho, cabe en ella; si es un detalle pequeño de la obra, la de pantalla (2400 px)
// Ancho (px CSS) con que se ve la portada en la mesa; el editor lo actualiza al medirla
let anchoMesa = 520;
function calidadMesa(el, obra, W, H) {
  const r = recorteDe(el.recorte);
  const [IW, IH] = obra.px;
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const lado = Math.max(IW, IH);
  const porAncho = ((W / 100) * anchoMesa * dpr / r[2]) * (lado / IW);
  const porAlto = ((H / 100) * anchoMesa * dpr / r[3]) * (lado / IH);
  // Hasta un 25 % de ampliación no se nota; más allá, la copia de pantalla
  return Math.max(porAncho, porAlto) <= LADO_ARTE.media * 1.25 ? 'media' : 'pantalla';
}

function pintarArte(n, r, el, ctx) {
  const obra = OBRAS[el.arte];
  const s = r.style;
  if (!obra) return;
  const W = el.w * 100;
  const H = (el.h != null ? el.h : el.w) * 100;
  if (hayNumero(el.mosaico) && el.mosaico > 0) {
    const rc = recorteDe(el.recorte);
    const tw = limitar(el.mosaico, 0.01, 2) * 100;
    const th = tw * ((rc[3] * obra.px[1]) / (rc[2] * obra.px[0]));
    s.backgroundSize = `${tw.toFixed(3)}cqw ${th.toFixed(3)}cqw`;
    s.backgroundRepeat = 'repeat';
    s.backgroundPosition = '0 0';
    const firma = n._firma;
    teselaArte(obra, el.recorte, ctx.calidadArte === 'mini' ? 'pantalla' : ctx.calidadArte).then((url) => {
      if (url && n._firma === firma) s.backgroundImage = `url("${url}")`;
    });
    return;
  }
  const ponerCompleta = (url) => {
    const g = geometriaArte(obra, el.recorte, el.encuadre, W, H);
    s.backgroundImage = `url("${url}")`;
    s.backgroundSize = g.tam;
    s.backgroundPosition = g.pos;
    s.backgroundRepeat = 'no-repeat';
  };
  // La copia de impresión es solo la región: se pinta como una obra entera de ese tamaño
  const ponerRegion = (url) => {
    const r = recorteDe(el.recorte);
    const g = geometriaArte({ px: [r[2] * obra.px[0], r[3] * obra.px[1]] }, null, el.encuadre, W, H);
    s.backgroundImage = `url("${url}")`;
    s.backgroundSize = g.tam;
    s.backgroundPosition = g.pos;
    s.backgroundRepeat = 'no-repeat';
  };
  const c = ctx.calidadArte;
  if (c === 'mini' || c === 'maestra') {
    const u = urlArte(obra.id, c);
    ponerCompleta(u);
    // Queda anotada (la mesa la usa mientras llega la buena) y, si no carga, se pone la sustituta
    const firma = n._firma;
    if (c === 'mini') cargarArte(u).then((bien) => { if (bien && bien !== u && n._firma === firma) ponerCompleta(bien); });
    return;
  }
  // En la mesa, la copia justa para lo que se ve; en «Tu agenda», la región a resolución de imprenta.
  // Mientras llega se ve la mejor copia que el navegador ya tiene (como mínimo, la miniatura de la bandeja).
  const objetivo = c === 'impresion' ? 'impresion' : calidadMesa(el, obra, W, H);
  const urlObjetivo = urlArte(obra.id, objetivo, el.recorte);
  const pintarObjetivo = (u) => (objetivo === 'impresion' ? ponerRegion(u) : ponerCompleta(u));
  if (arteLista(urlObjetivo)) pintarObjetivo(urlObjetivo);
  else {
    ponerCompleta(['pantalla', 'media', 'mini'].map((x) => urlArte(obra.id, x)).find((u) => artesCargadas.has(u)) || urlArte(obra.id, 'mini'));
    const firma = n._firma;
    // La media pesa la mitad o menos y llega mucho antes: se ve ya nítida mientras baja la definitiva
    const urlMedia = urlArte(obra.id, 'media');
    let lista = objetivo === 'media' || artesCargadas.has(urlArte(obra.id, 'pantalla')) || artesCargadas.has(urlMedia);
    if (!lista) cargarArte(urlMedia).then((bien) => { if (bien && !lista && n._firma === firma) ponerCompleta(bien); });
    cargarArte(urlObjetivo).then((bien) => {
      if (bien) lista = true;
      if (n._firma !== firma) return;
      if (bien) { pintarObjetivo(bien); return; }
      // Sin copia de impresión en el almacén, la de pantalla: la mejor que da el museo
      if (objetivo === 'impresion') {
        const urlPantalla = urlArte(obra.id, 'pantalla');
        cargarArte(urlPantalla).then((ok) => { if (ok && n._firma === firma) ponerCompleta(ok); });
      }
    });
  }
  // Si el cliente se queda en esta portada, la copia media se cambia por la de pantalla (para ampliar y para el libro)
  if (objetivo === 'media') {
    const firma = n._firma;
    const urlPantalla = urlArte(obra.id, 'pantalla');
    setTimeout(() => {
      if (n._firma !== firma || !n.isConnected) return;
      cargarArte(urlPantalla).then((bien) => { if (bien && n._firma === firma) ponerCompleta(bien); });
    }, 3000);
  }
}

// Texto relleno con una obra (background-clip: text)
function rellenoArteDe(el, ctx) {
  const ra = el.rellenoArte;
  if (!hayObjeto(ra) || !Object.hasOwn(OBRAS, ra.arte)) return '';
  const [px, py] = encuadreDe(ra.encuadre);
  const escala = hayNumero(ra.escala) ? limitar(ra.escala, 0.2, 8) : 1;
  return `url("${urlArte(ra.arte, ctx.calidadArte)}") ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}% / ${(escala * 100).toFixed(1)}% auto`;
}


// ---------- Portadas generadas (src/app/generativa/portadas/) ----------
// `lienzo`: dibujo generado en un canvas a partir de { motor, receta, semilla }.
// `letras`: el nombre del cliente armado letra por letra (DOM), con { motor, receta, semilla }.
// Los motores se cargan solo cuando una portada los usa. En imprenta se pintan a 300 ppp.
const modulosPortadas = import.meta.glob('../generativa/portadas/{registro,letras}.js');
const cargarPortadas = (nombre) => {
  const k = `../generativa/portadas/${nombre}.js`;
  return modulosPortadas[k] ? modulosPortadas[k]() : Promise.reject(new Error(`falta ${k}`));
};
const generandose = new Set();
/** Espera a que terminen los lienzos y las letras que se están pintando (la imprenta lo usa antes de imprimir). */
export async function esperarGenerados() {
  while (generandose.size) await Promise.allSettled([...generandose]);
}
// Píxeles por ancho completo de la superficie: miniatura, pantalla o imprenta (148 mm a 300 ppp ≈ 1750 px; 1800 con margen)
function pxPorAncho(n, el, ctx) {
  if (ctx.calidadArte === 'maestra' || ctx.calidadArte === 'impresion') return 1800;
  if (ctx.calidadArte === 'mini') return 300;
  const ancho = n.offsetWidth;     // sin contar el zoom ni la animación que lleve encima
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  return limitar(((ancho || 300) / Math.max(0.05, el.w)) * dpr, 600, 1600 / Math.max(1, (el.h || el.w) / 1));
}
// Las letras de Google que nombra una receta (o que un motor usa por defecto) se piden antes de pintar;
// al llegar, alCargarFuente repinta las capas
const FUENTES_MOTOR = { 'letra.ancho': ['anybody'], 'letra.apilada': ['anybody'], 'letra.sobreimpresion': ['big-shoulders-stencil'], 'letra.rejilla': ['tektur'], materia: ['syne'] };
function pedirFuentes(el) {
  const ids = new Set(FUENTES_MOTOR[el.motor] || []);
  const nombres = new Map(Object.entries(FAMILIAS).map(([k, f]) => [f.nombre.toLowerCase(), k]));
  const buscar = (v, nivel = 0) => {
    if (typeof v === 'string') { const k = nombres.get(v.replace(/["']/g, '').split(',')[0].trim().toLowerCase()); if (k) ids.add(k); }
    else if (v && typeof v === 'object' && nivel < 6) for (const x of Object.values(v)) buscar(x, nivel + 1);
  };
  buscar(el.receta);
  ids.forEach(cargarFamilia);
}
function generar(n, tarea) {
  const firma = n._firma;
  const p = new Promise((ok) => requestAnimationFrame(() => ok())).then(() => (n._firma === firma ? tarea() : null)).catch((e) => console.warn('[portadas]', e && e.message));
  generandose.add(p);
  p.finally(() => generandose.delete(p));
}
// En una receta, un objeto con `ligado: 'nombre'` (el texto grabado de una tapa de material) lleva el nombre del cliente
function recetaConNombre(v, nombre, nivel = 0) {
  if (Array.isArray(v)) return v.map((x) => recetaConNombre(x, nombre, nivel + 1));
  if (!hayObjeto(v) || nivel > 6) return v;
  const s = {};
  for (const [k, x] of Object.entries(v)) s[k] = recetaConNombre(x, nombre, nivel + 1);
  if (v.ligado === 'nombre') s.texto = v.mayus ? nombre.toLocaleUpperCase('es') : nombre;
  if (v.ligado === 'inicial') s.texto = [...nombre.trim()][0]?.toLocaleUpperCase('es') || '';
  return s;
}
// En una pieza generada (receta.transparente) el color que se elige en la mesa manda sobre el de la receta
const recetaPieza = (el, ctx) => (el.receta && el.receta.transparente && el.color ? { ...el.receta, color: color(el.color, ctx).plano } : el.receta || {});
function pintarLienzoEn(n, el, ctx) {
  pedirFuentes(el);
  let c = n.querySelector(':scope > canvas');
  if (!c) { c = document.createElement('canvas'); c.className = 'ed-lienzo'; n.append(c); }
  // Las piezas generadas (receta.transparente) dejan ver lo de debajo
  c.style.background = el.receta && el.receta.transparente ? 'transparent' : ctx.paleta.fondo;
  generar(n, async () => {
    const k = pxPorAncho(n, el, ctx);
    const anchoPx = Math.max(16, Math.round(el.w * k));
    const altoPx = Math.max(16, Math.round((el.h != null ? el.h : el.w) * k));
    const m = await cargarPortadas('registro');
    await m.pintarLienzo(c, { motor: el.motor, receta: recetaConNombre(recetaPieza(el, ctx), ctx.nombre || 'Tu nombre'), semilla: el.semilla >>> 0 }, { anchoPx, altoPx, urlArte: urlArteCanvas, calidadArte: ctx.calidadArte });
  });
}
function pintarLetrasEn(n, el, ctx) {
  pedirFuentes(el);
  let caja = n.querySelector(':scope > .ed-letras');
  if (!caja) { caja = document.createElement('div'); caja.className = 'ed-letras'; n.append(caja); }
  generar(n, async () => {
    const m = await cargarPortadas('letras');
    await m.pintarLetras(caja, { motor: el.motor, receta: el.receta || {}, semilla: el.semilla >>> 0 }, { nombre: ctx.nombre || 'Tu nombre', urlArte: urlArteCanvas, calidadArte: ctx.calidadArte });
  });
}

// ---------- Pintado de elementos (compartido por el editor y por pintarElementos) ----------
function nodoNuevo(el) {
  const n = document.createElement('div');
  n.className = 'ed-el ed-' + el.tipo;
  n.dataset.id = el.id;
  return n;
}

function colocar(n, el, i) {
  const s = n.style;
  s.left = el.x * 100 + '%';
  s.top = el.y * 100 + '%';
  s.width = el.w * 100 + 'cqw';
  s.height = el.h != null ? el.h * 100 + 'cqw' : '';
  s.transform = `translate(-50%, -50%) rotate(${el.rot || 0}deg)` + (el.vx || el.vy ? ` scale(${el.vx ? -1 : 1}, ${el.vy ? -1 : 1})` : '');
  s.opacity = el.opacidad != null && el.opacidad < 1 ? String(el.opacidad) : '';
  s.display = el.oculto ? 'none' : '';
  if (i != null) s.zIndex = String(i + 1);
}

// Cuánto se puede encoger un texto que tiene que caber en su línea
const MIN_AJUSTE = 0.3;
function vestirTexto(t, el, ctx, enEdicion, lista) {
  const f = tipografia(el);
  if (f.id !== 'archivo') cargarFamilia(f.id);
  const auto = el.color === 'auto' ? autoDe(el, lista, ctx) : null;
  const r = relleno(el, ctx, auto);
  const s = t.style;
  let tam = el.tam || 0.05;
  // Un texto con fecha puede ser más largo que su muestra («Septiembre 2027»): se encoge para caber
  const fechado = !!ctx.fecha && !el.ligado && textoDe(el, ctx) !== String(el.texto ?? '');
  if ((el.ajustar || fechado) && !enEdicion) {
    const base = tam;
    // El ancho depende del tamaño óptico y este del tamaño: con dos vueltas se queda quieto
    for (let vuelta = 0; vuelta < (ejeOptico(f.id) ? 3 : 1); vuelta++) {
      const natural = anchoEm(textoDe(el, ctx), el, optico(f.id, tam, ctx.pliego)) * base;
      if (el.ajustar === 'llenar' && natural > 0) tam = base * limitar(el.w / natural, el.ajMin || 0.3, el.ajMax || 2.2) * 0.985;
      else if (natural > el.w) tam = base * Math.max(MIN_AJUSTE, el.w / natural) * 0.985;
      else { tam = base; break; }
    }
  }
  const ops = optico(f.id, tam, ctx.pliego);
  s.fontFamily = f.pila;
  s.fontSize = tam * 100 + 'cqw';
  s.fontWeight = f.peso;
  s.fontStyle = f.cursiva ? 'italic' : '';
  s.fontStretch = f.ancho + '%';
  s.fontVariationSettings = ops ? `"opsz" ${ops}` : '';
  s.letterSpacing = f.tr + (el.espaciado || 0) + 'em';
  s.lineHeight = el.interlinea || f.alto;
  s.textAlign = el.alin === 'centro' ? 'center' : el.alin === 'der' ? 'right' : 'left';
  s.textTransform = el.mayus ? 'uppercase' : 'none';
  t.toggleAttribute('data-dorado', !!r.mixto && !el.color2);
  const conArte = !ctx.estampa ? rellenoArteDe(el, ctx) : '';
  // Un relleno recortado a la letra solo pinta dentro de su caja: se le da aire arriba y abajo para que
  // no corte tildes ni el rabo de la g o la j. El margen lo descuenta y nada cambia de sitio
  const recortada = !!conArte || (!f.contorno && r.mixto);
  // Los 2 px son para los textos diminutos (agenda pequeña en el celular), donde el redondeo se come la tilde
  s.padding = recortada ? 'calc(0.14em + 2px) 0 calc(0.3em + 2px)' : '';
  s.margin = recortada ? 'calc(-0.14em - 2px) 0 calc(-0.3em - 2px)' : '';
  s.background = '';
  s.webkitBackgroundClip = '';
  s.backgroundClip = '';
  s.webkitTextStroke = '';
  s.paintOrder = '';
  s.textShadow = hayObjeto(el.halo) && hayNumero(el.halo.r) ? `0 0 ${(limitar(el.halo.r, 0, 0.5) * 100).toFixed(3)}cqw ${color(el.halo.color, ctx).plano}` : '';
  if (conArte) {
    s.background = conArte;
    s.webkitBackgroundClip = 'text';
    s.backgroundClip = 'text';
    s.color = 'transparent';
  } else if (f.contorno) {
    s.color = 'transparent';
    s.webkitTextStroke = `0.022em ${r.plano}`;
  } else if (r.mixto) {
    s.background = r.css;
    s.webkitBackgroundClip = 'text';
    s.backgroundClip = 'text';
    s.color = 'transparent';
  } else {
    s.color = r.plano;
    if (el.borde && el.borde.g > 0) {
      s.webkitTextStroke = `${el.borde.g * 200}cqw ${color(el.borde.color, ctx).plano}`;
      s.paintOrder = 'stroke fill';
    }
  }
}

// En tapa estampada todo va en un solo color. Una forma maciza que quede debajo de un texto lo
// taparía: no se pinta. Vale para la placa de un grupo y para cualquier forma con un texto encima.
function formaMuda(el, lista, ctx) {
  if (!ctx.estampa || el.tipo !== 'forma' || !Array.isArray(lista)) return false;
  const f = FORMAS[el.forma];
  if (f && ((f.libre && f.clase) || f.calada)) return false; // marcos, tramas y láminas caladas: son trazo, no tapan
  const esTextoEl = (e) => e.tipo === 'texto' || e.tipo === 'versiculo';
  if (el.grupo && lista.some((e) => e.grupo === el.grupo && esTextoEl(e))) return true;
  if (cubreTodo(el)) return true; // el color de la tapa: en tela o cuero lo pone el material
  const i = lista.indexOf(el);
  const mx = el.w / 2;
  const my = ((el.h != null ? el.h : el.w) / 2) * (148 / 210);
  return lista.some((e, j) => {
    if (j <= i || !esTextoEl(e) || e.oculto) return false;
    const ty = Math.max(0.03, (e.tam || 0.04) * 1.4) * (148 / 210);
    return Math.abs(e.x - el.x) < mx + e.w / 2 && Math.abs(e.y - el.y) < my + ty;
  });
}

function contenido(n, el, ctx, u, lista) {
  // En tapa de tela o cuero, lo que lleva `seco` no toma la lámina: va grabado en el propio material
  const enSeco = !!(el.seco && ctx.estampa && ctx.estampa.seco);
  if (enSeco) ctx = { ...ctx, estampa: { plano: ctx.estampa.seco, degradado: null, seco: ctx.estampa.seco } };
  const auto = el.color === 'auto' ? autoDe(el, lista, ctx) : '';
  const muda = !enSeco && formaMuda(el, lista, ctx);
  const firma = JSON.stringify([el.tipo, el.forma, el.color, el.color2, el.ang, el.texto, el.estilo, el.familia, el.peso, el.cursiva, el.seco, el.tam, el.mayus, el.alin, el.ligado, el.ref, el.version, el.modulo,
    el.radio, el.w, el.h, el.ajustar, el.ajMin, el.ajMax, el.borde, el.sombra, el.interlinea, el.espaciado, el.mascara, el.trazo, el.src ? claveImg(el.src) : 0,
    el.arte, el.recorte, el.encuadre, el.ar, el.filtro, el.ajustes, el.mezcla, el.mosaico, el.ancho, el.halo, el.rellenoArte, el.motor, el.receta, el.semilla])
    + firmaCtx(ctx) + (u || '') + auto + (muda ? 'm' : '') + (fuentes.get(el.familia) || '');
  if (n._firma === firma) return;
  n._firma = firma;
  const filtros = [];
  const borde = el.borde && el.borde.g > 0 ? { g: el.borde.g * 100, c: color(el.borde.color, ctx).plano } : null;
  if (el.tipo === 'forma' || el.tipo === 'imagen') {
    let r = n.firstElementChild;
    if (!r) { r = document.createElement('i'); r.className = 'ed-relleno'; n.append(r); }
    const s = r.style;
    s.cssText = '';
    r.removeAttribute('data-clase');
    r.removeAttribute('data-oro');
    if (el.tipo === 'imagen') {
      if (el.arte && Object.hasOwn(OBRAS, el.arte)) pintarArte(n, r, el, ctx);
      else if (srcValido(el.src)) {
        s.backgroundImage = `url("${el.src}")`;
        s.backgroundColor = 'transparent';   // el gris de espera teñía lo que se transparenta (un logo, una sombra)
        // Foto del cliente reencuadrada: la región se mide con su proporción (`ar`), sin depender de la copia
        if (el.recorte && hayNumero(el.ar) && el.ar > 0) {
          const g = geometriaArte({ px: [el.ar * 1000, 1000] }, el.recorte, el.encuadre, el.w * 100, (el.h != null ? el.h : el.w) * 100);
          s.backgroundSize = g.tam;
          s.backgroundPosition = g.pos;
        }
      }
      // Sobre tela o cuero no se imprimen fotos: se ve apagada en la mesa, en el libro y en el pedido por igual
      if (ctx.estampa) s.filter = 'grayscale(1) opacity(0.16)';
      else if (el.filtro || el.ajustes) s.filter = filtroArte(el);
      const m = el.mascara || 'rect';
      s.borderRadius = m === 'circulo' ? '50%' : m === 'arco' ? '999cqw 999cqw 0 0' : m === 'redondo' ? (el.radio || 0.03) * 100 + 'cqw' : (el.radio || 0) * 100 + 'cqw';
      if (borde) s.boxShadow = `0 0 0 ${borde.g}cqw ${borde.c}`;
    } else {
      const f = FORMAS[el.forma] || FORMAS[FORMA_BASE] || { libre: true };
      const rl = relleno(el, ctx);
      if (muda) {
        s.background = 'transparent';
      } else if (f.libre && f.clase) {
        r.dataset.clase = f.clase;
        s.setProperty('--c', rl.plano);
        s.setProperty('--t', (el.trazo || f.trazo || 0.005) * 100 + 'cqw');
        if (el.color === 'oro' && !el.color2 && !enSeco) r.dataset.oro = '1';
      } else if (f.libre) {
        s.background = rl.css;
        r.toggleAttribute('data-dorado', rl.mixto && !el.color2);
        s.borderRadius = (el.radio || 0) * 100 + 'cqw';
        if (borde) s.boxShadow = `0 0 0 ${borde.g}cqw ${borde.c}`;
      } else {
        s.background = rl.css;
        r.toggleAttribute('data-dorado', rl.mixto && !el.color2);
        s.webkitMaskImage = s.maskImage = mascara(el.forma in FORMAS ? el.forma : FORMA_BASE);
        if (borde) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) filtros.push(`drop-shadow(${dx * borde.g}cqw ${dy * borde.g}cqw 0 ${borde.c})`);
      }
    }
  } else if (el.tipo === 'texto') {
    let t = n.firstElementChild;
    if (!t) { t = document.createElement('span'); t.className = 'ed-t'; n.append(t); }
    const editando = n.classList.contains('ed-editando');
    if (!editando) t.textContent = textoDe(el, ctx);
    vestirTexto(t, el, ctx, editando, lista);
  } else if (el.tipo === 'versiculo') {
    if (!n.firstElementChild) {
      const t = document.createElement('span');
      t.className = 'ed-t';
      const r = document.createElement('span');
      r.className = 'ed-ref';
      n.append(t, r);
    }
    const [t, r] = n.children;
    t.textContent = entreComillas(el);
    r.textContent = el.ref;
    vestirTexto(t, el, ctx, false, lista);
    vestirTexto(r, { ...el, familia: null, estilo: 'normal', mayus: false, tam: (el.tam || 0.04) * 0.52, interlinea: 0, espaciado: 0, borde: null }, ctx, false, lista);
    r.style.fontWeight = 600;
  } else if (el.tipo === 'lienzo') {
    pintarLienzoEn(n, el, ctx);
  } else if (el.tipo === 'letras') {
    pintarLetrasEn(n, el, ctx);
  } else if (el.tipo === 'modulo') {
    const m = MODULOS[el.modulo] || MODULOS['notas-renglones'];
    const escala = u || 1;
    n.innerHTML = `<div class="ed-mod">${m.pintar(((el.h || m.h) * 100) / escala, ((el.w || m.w) * 100) / escala, ctx.fecha)}</div>`;
  }
  if (el.sombra > 0) filtros.push(`drop-shadow(${el.sombra * 35}cqw ${el.sombra * 100}cqw ${el.sombra * 130}cqw rgba(40, 28, 8, 0.4))`);
  // El labio de abajo de lo grabado coge la luz (en la imagen que va al 3D, el relieve lo da el motor)
  if (enSeco && ctx.calidadArte !== 'impresion' && ctx.calidadArte !== 'maestra') filtros.push('drop-shadow(0 0.11cqw 0 rgba(255, 255, 255, 0.2))');
  n.style.filter = filtros.join(' ');
  n.style.mixBlendMode = MEZCLAS.includes(el.mezcla) && !ctx.estampa ? el.mezcla : '';
}

// La sombra de olivo de la contraportada (motor/mesa/olivo.py). Va dentro del diseño, como una foto del
// cliente, y solo se baja al abrir las ideas
let olivo = null;
let pidiendoOlivo = null;
const comoDatos = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  const b = await r.blob();
  return new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(b); });
};
function pedirOlivo() {
  pidiendoOlivo = pidiendoOlivo || Promise.all(['sombra', 'luz'].map((n) => comoDatos(`/atras/${n}.webp`)))
    .then(([sombra, luzDeVentana]) => { if (srcValido(sombra) && srcValido(luzDeVentana)) olivo = { sombra, luz: luzDeVentana }; })
    .catch(() => { pidiendoOlivo = null; });
  return pidiendoOlivo;
}

const capasVivas = new Set();
alCargarFuente.add((id) => {
  for (const capa of [...capasVivas]) {
    if (!capa.isConnected) { capasVivas.delete(capa); continue; }
    // Solo se repinta lo que lleva esa letra (los motores generados piden las suyas por su cuenta)
    if (capa._args && !(capa._args[0] || []).some((e) => e.familia === id || e.receta)) continue;
    capa._firma = null;
    if (capa._args) pintarElementos(capa.parentNode, capa._args[0], capa._args[1]);
  }
});

/**
 * Espera las letras que faltan y deja quietas las capas que hay dentro de `raiz`: ya no se repintan solas.
 * La necesita la imprenta, que retoca las capas ya pintadas: Chrome vuelve a avisar de las letras cada vez
 * que guarda un PDF y el repintado borraba esos retoques. Devuelve false si alguna letra no llegó.
 */
export async function fijarCapas(raiz, tope = 10000) {
  const limite = Date.now() + tope;
  const faltan = () => [...fuentes.values()].includes('pedida');
  while (faltan() && Date.now() < limite) await new Promise((r) => setTimeout(r, 60));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  for (const capa of [...capasVivas]) if (raiz.contains(capa)) capasVivas.delete(capa);
  return !faltan() && ![...fuentes.values()].includes('fallo') && ![...(document.fonts || [])].some((f) => f.status === 'error');
}

/**
 * Pinta una lista de elementos, sin interacción, dentro de `destino`
 * (cualquier contenedor de proporción 148:210 o 296:210 con position distinta de static).
 * Se puede llamar en cada cambio: si nada cambió, no toca el DOM.
 * `contexto` es { paleta, nombre, cita, fondo? } o una función que lo devuelve.
 */
export function pintarElementos(destino, elementos, contexto) {
  const ctx = normalizar(typeof contexto === 'function' ? contexto() : contexto);
  let capa = null;
  for (const h of destino.children) if (h.classList.contains('ed-capa')) capa = h;
  if (!capa) {
    capa = document.createElement('div');
    capa.className = 'ed-capa';
    destino.append(capa);
  }
  capasVivas.add(capa);
  capa._args = [elementos, contexto];
  const lista = elementos || [];
  const firma = empaquetar(lista) + firmaCtx(ctx) + [...fuentes.values()].join('') + (document.fonts && document.fonts.status === 'loaded' ? 1 : 0);
  if (capa._firma === firma) return capa;
  capa._firma = firma;
  capa.replaceChildren();
  lista.forEach((el, i) => {
    const n = nodoNuevo(el);
    colocar(n, el, i);
    contenido(n, el, ctx, 0, lista);
    capa.append(n);
  });
  return capa;
}

/**
 * Pinta un fondo { motivo, paleta, liso, lamina } en un canvas. Es el respaldo que usa el
 * editor cuando la página no le pasa `pintarFondo`: color plano, o el motor generativo si está.
 */
let motorFondo = null;
export async function pintarFondoRespaldo(canvas, fondo) {
  const f = fondo || {};
  const P = PALETAS[f.paleta] || PALETAS.arcilla || PALETA_BASE;
  const w = canvas.width || 296;
  const h = canvas.height || 420;
  const g = canvas.getContext('2d');
  const plano = (c) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = c; g.fillRect(0, 0, w, h); };
  if (!f.motivo || f.motivo === 'liso') { plano(colorPlano({ motivo: 'liso', liso: f.liso }, P)); return; }
  plano(P.fondo);
  try {
    motorFondo = motorFondo || import('../generativa/motivos.js');
    const m = await motorFondo;
    const L = new m.Lienzo(canvas);
    L.w = w; L.h = h; L.dpr = 1; L.liso = f.liso | 0;
    L.fijar({ motivo: f.motivo, paleta: f.paleta, clave: `plantilla|${f.motivo}|0`, lamina: f.lamina !== false }, true);
    L.pintar();
  } catch {
    const d = g.createLinearGradient(0, 0, 0, h);
    d.addColorStop(0, P.fondo); d.addColorStop(0.45, P.tonos[1]); d.addColorStop(0.75, P.tonos[3]); d.addColorStop(1, P.tonos[4]);
    g.fillStyle = d;
    g.fillRect(0, 0, w, h);
  }
}

// Reduce una imagen del usuario a una data URL de lado mayor ≤ 1400 px y unos 350 KB
async function reducirImagen(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const conAlfa = /png|webp|gif|svg/.test(archivo.type);
    let lado = 1400;
    let salida = '';
    for (let intento = 0; intento < 7; intento++) {
      // Un SVG sin medidas propias no dice su tamaño: se dibuja en un cuadrado. Siempre se guarda como
      // imagen de píxeles, nunca como SVG: así nada de lo que traiga dentro llega al diseño.
      const anchoNat = img.naturalWidth || 1200;
      const altoNat = img.naturalHeight || 1200;
      const k = Math.min(/svg/.test(archivo.type) ? Infinity : 1, lado / Math.max(anchoNat, altoNat));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(anchoNat * k));
      c.height = Math.max(1, Math.round(altoNat * k));
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      let transparente = false;
      if (conAlfa) {
        const m = document.createElement('canvas');
        m.width = 24; m.height = 24;
        const gm = m.getContext('2d');
        gm.drawImage(c, 0, 0, 24, 24);
        const d = gm.getImageData(0, 0, 24, 24).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { transparente = true; break; }
      }
      if (transparente) {
        salida = c.toDataURL('image/webp', 0.86);
        if (!salida.startsWith('data:image/webp')) salida = c.toDataURL('image/png');
      } else {
        salida = c.toDataURL('image/jpeg', intento < 2 ? 0.84 : 0.74);
      }
      if (salida.length <= 470000) break;
      lado = Math.round(lado * 0.75);
    }
    return { src: salida, ar: (img.naturalWidth || 1) / (img.naturalHeight || 1) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- Iconos ----------
const ICONOS = {
  voltear: '<path d="M12 4.5v15" stroke-dasharray="2 2.4"/><path d="M9 6.5H6A1.5 1.5 0 0 0 4.5 8v8A1.5 1.5 0 0 0 6 17.5h3"/><path d="M15 6.5h3A1.5 1.5 0 0 1 19.5 8v5M17.3 11.2l2.2 2.2 2.2-2.2"/>',
  deshacer: '<path d="M7 8h6.5a4.5 4.5 0 0 1 0 9H9"/><path d="M10 5 7 8l3 3"/>',
  rehacer: '<path d="M17 8h-6.5a4.5 4.5 0 0 0 0 9H15"/><path d="m14 5 3 3-3 3"/>',
  frente: '<rect x="9" y="9" width="10" height="10" rx="1.6" fill="currentColor"/><path d="M5 14.5V6.6A1.6 1.6 0 0 1 6.6 5h7.9"/>',
  atras: '<rect x="5" y="5" width="10" height="10" rx="1.6"/><path d="M19 9.5v7.9a1.6 1.6 0 0 1-1.6 1.6H9.5" stroke-dasharray="2.2 2.6"/>',
  duplicar: '<rect x="8.5" y="8.5" width="10.5" height="10.5" rx="2"/><path d="M5 15.5V7a2 2 0 0 1 2-2h8.5"/>',
  borrar: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5M13.5 10.5v5"/>',
  candado: '<rect x="6" y="11" width="12" height="8" rx="2"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11"/>',
  abierto: '<rect x="6" y="11" width="12" height="8" rx="2"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 6.7-1.4"/>',
  agrupar: '<rect x="4.5" y="4.5" width="9" height="9" rx="1.6"/><rect x="10.5" y="10.5" width="9" height="9" rx="1.6"/>',
  desagrupar: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
  izq: '<path d="M5 7h14M5 12h9M5 17h12"/>',
  centro: '<path d="M5 7h14M7.5 12h9M6 17h12"/>',
  der: '<path d="M5 7h14M10 12h9M7 17h12"/>',
  menos: '<path d="M6 12h12"/>',
  mas: '<path d="M6 12h12M12 6v12"/>',
  ajustes: '<path d="M5 8h9M18 8h1M5 16h1M10 16h9"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>',
  cerrar: '<path d="m7 7 10 10M17 7 7 17"/>',
  puntos: '<circle cx="6.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="17.5" cy="12" r="1.3" fill="currentColor"/>',
  ayuda: '<circle cx="12" cy="12" r="8"/><path d="M9.8 9.6a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.9-1.1 1.8"/><path d="M12 16.4v.1"/>',
  mascara: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/><circle cx="12" cy="12" r="4.5"/>',
  subir: '<path d="M12 16V5M8 9l4-4 4 4M5 19h14"/>',
  ojo: '<path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.6"/>',
  'ojo-no': '<path d="M4 4l16 16M9.5 6.4A9.6 9.6 0 0 1 12 6c5.7 0 9 6 9 6a15 15 0 0 1-3 3.6M6.2 8.2A15 15 0 0 0 3 12s3.3 6 9 6c1 0 1.9-.2 2.7-.4"/>',
  asa: '<circle cx="9" cy="7" r="1.1" fill="currentColor"/><circle cx="15" cy="7" r="1.1" fill="currentColor"/><circle cx="9" cy="12" r="1.1" fill="currentColor"/><circle cx="15" cy="12" r="1.1" fill="currentColor"/><circle cx="9" cy="17" r="1.1" fill="currentColor"/><circle cx="15" cy="17" r="1.1" fill="currentColor"/>',
  'a-izq': '<path d="M5 4v16"/><rect x="8" y="7" width="10" height="4" rx="1"/><rect x="8" y="13" width="6" height="4" rx="1"/>',
  'a-centro': '<path d="M12 4v16"/><rect x="6" y="7" width="12" height="4" rx="1"/><rect x="8.5" y="13" width="7" height="4" rx="1"/>',
  'a-der': '<path d="M19 4v16"/><rect x="6" y="7" width="10" height="4" rx="1"/><rect x="10" y="13" width="6" height="4" rx="1"/>',
  'a-arriba': '<path d="M4 5h16"/><rect x="7" y="8" width="4" height="10" rx="1"/><rect x="13" y="8" width="4" height="6" rx="1"/>',
  'a-medio': '<path d="M4 12h16"/><rect x="7" y="6" width="4" height="12" rx="1"/><rect x="13" y="8.5" width="4" height="7" rx="1"/>',
  'a-abajo': '<path d="M4 19h16"/><rect x="7" y="6" width="4" height="10" rx="1"/><rect x="13" y="10" width="4" height="6" rx="1"/>',
  // Herramientas de la bandeja
  't-plantillas': '<path d="M7 4h10.5a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8.8 4v16"/><path d="M12 8.5h4M12 11.5h2.5"/>',
  't-ideas': '<path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 7 4Z"/><path d="M15.7 4v16"/><path d="M10.5 8.2c.4 2.2 1.1 2.9 3.3 3.3-2.2.4-2.9 1.1-3.3 3.3-.4-2.2-1.1-2.9-3.3-3.3 2.2-.4 2.9-1.1 3.3-3.3Z"/>',
  't-formas': '<circle cx="8.6" cy="8.6" r="4.6"/><rect x="11.5" y="11.5" width="8.5" height="8.5" rx="1.5"/>',
  't-piezas': '<path d="M12 3.8c1.9 2.5 1.9 5 0 7.5-1.9-2.5-1.9-5 0-7.5ZM12 20.2c1.9-2.5 1.9-5 0-7.5-1.9 2.5-1.9 5 0 7.5ZM3.8 12c2.5-1.9 5-1.9 7.5 0-2.5 1.9-5 1.9-7.5 0ZM20.2 12c-2.5-1.9-5-1.9-7.5 0 2.5 1.9 5 1.9 7.5 0Z"/>',
  't-texto': '<path d="M5.5 7.5V5h13v2.5M12 5v14M9.2 19h5.6"/>',
  't-biblia': '<path d="M12 7c-1.8-1.5-4.3-2-8-2v12.5c3.7 0 6.2.5 8 2 1.8-1.5 4.3-2 8-2V5c-3.7 0-6.2.5-8 2ZM12 7v12.5"/>',
  't-imagenes': '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4.5 17 4.7-4 3 2.5L16 11.5l4 4"/>',
  't-x-fondo': '<path d="M12 4.2c3.3 3.7 5.3 6.5 5.3 9.3a5.3 5.3 0 0 1-10.6 0c0-2.8 2-5.6 5.3-9.3Z"/><path d="M9.5 14a2.6 2.6 0 0 0 2.2 2.5"/>',
  't-x-fechas': '<rect x="4.5" y="5.5" width="15" height="14" rx="2"/><path d="M4.5 10h15M8.5 3.8v3.2M15.5 3.8v3.2"/><circle cx="12" cy="14.6" r="1.5" fill="currentColor"/>',
  't-modulos': '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/><path d="M4.5 9.5h15M11 9.5v10"/>',
  't-x-materia': '<path d="M5 6.5 12 3.5l7 3-7 3-7-3ZM5 12l7 3 7-3M5 17.2l7 3 7-3"/>',
  buscar: '<circle cx="10.8" cy="10.8" r="5.3"/><path d="m15 15 4 4"/>',
  'd-h': '<path d="M5 4v16M19 4v16"/><rect x="9.5" y="7" width="5" height="10" rx="1"/>',
  'd-v': '<path d="M4 5h16M4 19h16"/><rect x="7" y="9.5" width="10" height="5" rx="1"/>',
  'v-h': '<path d="M12 4v16" stroke-dasharray="2 2.4"/><path d="M9 7 4 12l5 5zM15 7l5 5-5 5z"/>',
  'v-v': '<path d="M4 12h16" stroke-dasharray="2 2.4"/><path d="M7 9l5-5 5 5zM7 15l5 5 5-5z"/>'
};
const icono = (n) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;
const NOMBRES_COLOR = { tono0: 'Tono 1', tono1: 'Tono 2', tono2: 'Tono 3', tono3: 'Tono 4', tono4: 'Tono 5', fondo: 'Fondo', acento: 'Acento', tinta: 'Tinta', papel: 'Papel', oro: 'Lámina dorada' };
const PROPS_ESTILO = ['color', 'color2', 'ang', 'borde', 'sombra', 'opacidad'];
const PROPS_ESTILO_TEXTO = ['estilo', 'familia', 'peso', 'cursiva', 'mayus', 'alin', 'interlinea', 'espaciado'];

// ---------- Retoques por página ----------
// Un retoque es lo que el cliente añade a UNA página concreta (un mes o una semana) encima de la
// plantilla que se repite todo el año. Claves: 'm0'…'m11' para los meses, 's2027-01-04' (el lunes)
// para las semanas. Son las mismas que usa la imprenta al componer la agenda.
const ANIO_AGENDA = 2027;
const CLAVE_RETOQUE = /^(m([0-9]|1[01])|s\d{4}-\d{2}-\d{2})$/;
function lunesDelAnio(anio) {
  const uno = new Date(anio, 0, 1);
  let lunes = new Date(anio, 0, 1 - ((uno.getDay() + 6) % 7));
  const fin = new Date(anio, 11, 31);
  const salida = [];
  while (lunes <= fin) { salida.push(lunes); lunes = masDias(lunes, 7); }
  return salida;
}
function fechaDeRetoque(clave) {
  if (!CLAVE_RETOQUE.test(clave || '')) return null;
  if (clave[0] === 'm') return { anio: ANIO_AGENDA, mes: Number(clave.slice(1)), marcas: [], clave };
  const lunes = aFecha(clave.slice(1));
  return { anio: ANIO_AGENDA, mes: lunes.getFullYear() < ANIO_AGENDA ? 0 : lunes.getMonth(), lunes: clave.slice(1), marcas: [], clave };
}
function nombreRetoque(clave) {
  if (clave[0] === 'm') return MESES[Number(clave.slice(1))].toLowerCase();
  const lunes = aFecha(clave.slice(1));
  const domingo = masDias(lunes, 6);
  return `${lunes.getDate()}${lunes.getMonth() === domingo.getMonth() ? '' : ' de ' + MESES[lunes.getMonth()].toLowerCase()} al ${domingo.getDate()} de ${MESES[domingo.getMonth()].toLowerCase()}`;
}
function retoquesValidos(dato) {
  const salida = {};
  if (!hayObjeto(dato)) return salida;
  for (const [k, v] of Object.entries(dato)) if (CLAVE_RETOQUE.test(k) && Array.isArray(v) && v.length) salida[k] = clonar(v);
  return salida;
}

// ---------- Editor ----------
export function crearEditor(op) {
  const contenedor = op.contenedor;
  const leerCtx = op.contexto || (() => ({}));
  const pintarFondo = op.pintarFondo || pintarFondoRespaldo;

  const S = {
    sup: 'portada',
    pliego: 'paginas',
    datos: {
      portada: clonar((op.portada && op.portada.elementos) || inicialesPortada()),
      contraportada: clonar((op.contraportada && op.contraportada.elementos) || []),
      paginas: clonar((op.paginas && op.paginas.elementos) || inicialesPaginas())
    },
    sel: [], editando: null, hist: [], hi: -1, W: 0, H: 0, base: 0, pan: [0, 0],
    // zoom: el que se ve; zl: el que está escrito en la página (mientras se acerca, la diferencia la pone un transform)
    zoom: 1, zl: 1, hueco: [0, 0],
    pestana: { portada: 'plantillas', contraportada: 'ideas', pliego: 'modulos' },
    estrecho: false, portapapeles: null, estilo: null, vivo: true, ajustes: false,
    fondoPropio: { motivo: 'liso', paleta: 'arcilla', liso: 0, lamina: true },
    imagenes: [], espacio: false, saltando: false,
    // Bandeja de plantillas: familia y búsqueda activas, plantilla con las versiones a la vista y altura
    familia: FAMILIA_TODAS, busqueda: '', abierta: null, altura: 0,
    // Retoque abierto (clave) o null; retoques por clave; páginas donde se oculta la plantilla
    retoque: null, retoques: retoquesValidos(op.retoques),
    baseOculta: Object.fromEntries(Object.keys(hayObjeto(op.baseOculta) ? op.baseOculta : {}).filter((k) => CLAVE_RETOQUE.test(k)).map((k) => [k, true]))
  };
  // Portada que llega ya armada con una plantilla (la de inicio): su crédito se ve en la bandeja como
  // si se hubiera elegido allí (algunas obras piden el crédito por licencia)
  {
    const P = op.creditoInicial ? PLANTILLAS.find((x) => x.id === op.creditoInicial) : null;
    if (P) S.creditoPlantilla = { id: P.id, k: 0, nombre: P.nombre, lineas: creditoPlantilla(P, 0), sinVenta: false };
  }
  for (const p of ['mes', 'dia', 'notas']) S.datos[p] = clonar((op.pliegos && op.pliegos[p] && op.pliegos[p].elementos) || inicialesPliego(p));

  // El fondo es de la página si esta lo entrega; si no (o si no atiende alAplicarFondo), el editor pinta uno propio
  S.propio = !(op.portada && op.portada.fondo);
  // Portada hecha fuera del editor (modo avanzado), o null. Se declara aquí porque el contexto ya la consulta.
  let externa = null;
  const leerFondo = () => (op.fondoActual ? op.fondoActual() : (S.propio ? S.fondoPropio : null)) || null;
  const ctxVivo = () => {
    const c = { ...(leerCtx() || {}) };
    if (S.propio && !op.fondoActual) c.paleta = PALETAS[S.fondoPropio.paleta] || c.paleta;
    return normalizar({ ...c, pliego: !esTapa(S.sup), fondo: c.fondo || leerFondo(), sobre: S.sup === 'contraportada' ? fis.colorContra() : null, estampa: esTapa(S.sup) && !externa ? materia.estampa() : null, fecha: S.retoque ? fechaDeRetoque(S.retoque) : c.fecha });
  };
  let ctx = ctxVivo();

  const nodos = new Map();
  const limpiezas = [];
  const oir = (obj, tipo, fn, opc) => { obj.addEventListener(tipo, fn, opc); limpiezas.push(() => obj.removeEventListener(tipo, fn, opc)); };

  const raiz = document.createElement('div');
  raiz.className = 'ed-raiz';
  raiz.tabIndex = -1;
  raiz.setAttribute('data-teclas-propias', '');
  raiz.innerHTML = `
    <aside class="ed-bandeja" aria-label="Bandeja de elementos">
      <button type="button" class="ed-tirador" aria-expanded="true" aria-label="Recoger la bandeja"><i></i></button>
      <div class="ed-pestanas" role="tablist" aria-label="Herramientas"></div>
      <div class="ed-cuerpo">
        <div class="ed-catalogo" hidden>
          <label class="ed-buscar">${icono('buscar')}<input type="search" placeholder="Busca: palmas, azul, salmo" aria-label="Buscar plantillas" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
          <div class="ed-temas" role="group" aria-label="Familias de plantillas"></div>
        </div>
        <div class="ed-panel"></div>
      </div>
      <input class="ed-archivo" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" multiple hidden>
    </aside>
    <div class="ed-escenario">
      <div class="ed-barra-sup">
        <div class="ed-superficies" role="group" aria-label="Superficie">
          <button type="button" data-modo="portada" aria-pressed="true">Portada</button>
          <button type="button" data-modo="contraportada" aria-pressed="false" aria-label="Contraportada"><span class="ed-largo">Contraportada</span><span class="ed-corto">Atrás</span></button>
          <button type="button" data-modo="paginas" aria-pressed="false">Páginas</button>
        </div>
        <label class="ed-retoque" hidden><select aria-label="Qué páginas cambias"></select></label>
        <span class="ed-ayuda"></span>
        <span class="ed-retoque-nota" hidden></span>
        <div class="ed-historial">
          <button type="button" class="ed-bt" data-accion="deshacer" aria-label="Deshacer" title="Deshacer">${icono('deshacer')}</button>
          <button type="button" class="ed-bt" data-accion="rehacer" aria-label="Rehacer" title="Rehacer">${icono('rehacer')}</button>
          <button type="button" class="ed-bt" data-accion="ajustes" aria-label="Ajustes y capas" title="Ajustes y capas" aria-pressed="false">${icono('ajustes')}</button>
          <button type="button" class="ed-bt" data-accion="ayuda" aria-label="Ayuda y atajos" title="Ayuda y atajos" aria-pressed="false">${icono('ayuda')}</button>
        </div>
      </div>
      <div class="ed-mesa">
        <div class="ed-caja-sup">
          <div class="ed-superficie">
            <div class="ed-fondo"></div>
            <div class="ed-capa-el"></div>
            <div class="ed-pliegue" aria-hidden="true"></div>
          </div>
          <div class="ed-sobre">
            <div class="ed-guia ed-guia-v" hidden></div>
            <div class="ed-guia ed-guia-h" hidden></div>
            <div class="ed-lazo" hidden></div>
            <div class="ed-roce" hidden></div>
            <div class="ed-marco" hidden>
              <i class="ed-asa" data-asa="nw"></i><i class="ed-asa" data-asa="ne"></i><i class="ed-asa" data-asa="se"></i><i class="ed-asa" data-asa="sw"></i>
              <i class="ed-asa ed-lado" data-asa="n"></i><i class="ed-asa ed-lado" data-asa="e"></i><i class="ed-asa ed-lado" data-asa="s"></i><i class="ed-asa ed-lado" data-asa="w"></i>
              <i class="ed-tallo"></i><i class="ed-asa ed-giro" data-asa="giro"></i>
              <span class="ed-grados" hidden></span>
            </div>
          </div>
        </div>
        <button type="button" class="ed-voltear" data-dar-vuelta>${icono('voltear')}<span></span></button>
        <div class="ed-zoom" role="group" aria-label="Zoom">
          <button type="button" class="ed-bt" data-accion="zoom-menos" aria-label="Alejar" title="Alejar">${icono('menos')}</button>
          <button type="button" class="ed-bt ed-zoom-n" data-accion="zoom-ajustar" title="Ajustar a la mesa">100 %</button>
          <button type="button" class="ed-bt" data-accion="zoom-mas" aria-label="Acercar" title="Acercar">${icono('mas')}</button>
        </div>
      </div>
      <div class="ed-tira" hidden></div>
      <aside class="ed-cartela" aria-label="Crédito de la portada" hidden></aside>
      <div class="ed-contextual" hidden><div class="ed-fila-bt" role="toolbar" aria-label="Lo que has elegido"></div></div>
      <aside class="ed-ajustes" aria-label="Ajustes y capas" hidden></aside>
      <div class="ed-ficha-ayuda" hidden></div>
      <div class="ed-menu" role="menu" hidden></div>
      <div class="ed-quitar" hidden>Suelta aquí para quitar</div>
      <div class="ed-aviso" role="status" aria-live="polite"></div>
      <p class="ed-voz" role="status" aria-live="polite"></p>
    </div>`;
  contenedor.append(raiz);

  const q = (s) => raiz.querySelector(s);
  const pestanasEl = q('.ed-pestanas');
  const panel = q('.ed-panel');
  const catalogo = q('.ed-catalogo');
  const buscador = q('.ed-buscar input');
  const familiasEl = q('.ed-temas');
  const cartela = q('.ed-cartela');
  const archivo = q('.ed-archivo');
  const escenario = q('.ed-escenario');
  const mesa = q('.ed-mesa');
  const cajaSup = q('.ed-caja-sup');
  const superficieEl = q('.ed-superficie');
  const fondoEl = q('.ed-fondo');
  const capaEl = q('.ed-capa-el');
  const marco = q('.ed-marco');
  const grados = q('.ed-grados');
  const guiaV = q('.ed-guia-v');
  const guiaH = q('.ed-guia-h');
  const lazo = q('.ed-lazo');
  const roce = q('.ed-roce');
  const barra = q('.ed-contextual');
  const bandeja = q('.ed-bandeja');
  const tirador = q('.ed-tirador');
  const filaBarra = q('.ed-fila-bt');
  const tira = q('.ed-tira');
  // Medidas y capas se abre sobre la columna de materiales: la agenda no se mueve ni se encoge
  const panelAj = q('.ed-ajustes');
  raiz.append(panelAj);
  const fichaAyuda = q('.ed-ficha-ayuda');
  const menu = q('.ed-menu');
  const avisoEl = q('.ed-aviso');
  const voz = q('.ed-voz');
  const zonaFuera = q('.ed-quitar');
  const capaBase = document.createElement('div');
  capaBase.className = 'ed-base-retoque';
  capaBase.hidden = true;
  superficieEl.insertBefore(capaBase, capaEl);

  // Arte de sección hecho en el modo avanzado: una imagen con sangre que va debajo de la página.
  // Aquí solo se enseña; se cambia en el modo avanzado. Claves: 'paginas', 'mes', 'dia', 'notas', 'm0'…'m11'.
  const artes = new Map();
  const arteEl = document.createElement('img');
  arteEl.className = 'ed-arte-seccion';
  arteEl.alt = '';
  arteEl.hidden = true;
  arteEl.draggable = false;
  superficieEl.insertBefore(arteEl, capaBase);
  function pintarArteSeccion() {
    const clave = esTapa(S.sup) ? '' : (S.retoque && artes.has(S.retoque) ? S.retoque : S.sup);
    const a = clave ? artes.get(clave) : null;
    arteEl.hidden = !a;
    if (!a) { arteEl.removeAttribute('src'); return; }
    if (arteEl.getAttribute('src') !== a.url) arteEl.src = a.url;
    // La imagen trae la sangre: se saca hacia fuera para que el corte caiga en el borde de la página
    const sx = a.conSangre ? (a.sangreMm / 296) * 100 : 0;
    const sy = a.conSangre ? (a.sangreMm / 210) * 100 : 0;
    Object.assign(arteEl.style, { left: -sx + '%', top: -sy + '%', width: 100 + sx * 2 + '%', height: 100 + sy * 2 + '%' });
  }
  async function cargarArtes() {
    let todos = {};
    try { todos = await leerTodosArtesAvanzados(); } catch { /* sin almacén: no hay artes */ }
    if (!S.vivo) return;
    for (const a of artes.values()) URL.revokeObjectURL(a.url);
    artes.clear();
    for (const [seccion, r] of Object.entries(todos || {})) {
      const imagen = r && (r.imagen || r.png);
      if (seccion === 'portada' || !(imagen instanceof Blob)) continue;
      artes.set(seccion, { url: URL.createObjectURL(imagen), conSangre: r.conSangre !== false, sangreMm: Number(r.sangreMm) > 0 ? Number(r.sangreMm) : 3 });
    }
    pintarArteSeccion();
  }
  const retoqueEl = q('.ed-retoque');
  const retoqueSel = q('.ed-retoque select');
  const retoqueNota = q('.ed-retoque-nota');

  // La parte física: piezas tocables, bandeja de materiales y medidas (partes.js)
  let manos = null;      // gestos y cámara (mesa-manos.js), que llegan con la mesa
  let taller = null;     // color, letra, variaciones y ajustes (mesa-taller.js), que llegan con ella
  let reloj = 0;         // cambio hecho y todavía sin anotar en el historial
  // Con la portada hecha en el modo avanzado no cuentan los elementos de la portada de la mesa
  const llevaOro = () => disenoLlevaOro(externa
    ? { materiales: materia.materiales(), portada: { origen: 'avanzado' }, modelo: { portada: [], contraportada: S.datos.contraportada }, contexto: { fondo: null } }
    : { materiales: materia.materiales(), modelo: { portada: S.datos.portada, contraportada: S.datos.contraportada }, contexto: { fondo: leerFondo() } });
  const fis = crearPartes({
    raiz, escenario, mesa, cajaSup, superficieEl, barraSup: q('.ed-barra-sup'),
    superficie: () => S.sup,
    paleta: () => ctx.paleta,
    nombre: () => ctx.nombre,
    fondoLienzo: () => fondoEl.querySelector('canvas'),
    estrecho: () => S.estrecho,
    llevaOro,
    colores: () => (taller ? taller.colores() : null),
    abrirColor: (valor, ancla) => { if (taller) taller.abrir('color', { portada: valor, ancla }); },
    externa: () => !!externa,
    abrirPestana: (id) => { if (pestanas().some((p) => p.id === id)) { S.pestana[clavePestana()] = id; pintarBandeja(); } },
    irA: (s) => { cambiarSuperficie(s); enfocar(); },
    // Color liso de la portada, para su filo visto por detrás. '' si lleva un dibujo o una foto
    colorPortada: () => { const a = S.datos.portada[0]; const c = { ...ctx, estampa: null }; return a && cubreTodo(a) && !a.oculto && !a.color2 ? color(a.color, c).plano : colorPlano(leerFondo(), ctx.paleta) || ''; },
    alSeleccionar: () => { terminarEdicion(); if (S.sel.length) seleccionar([]); },
    alMedir: () => medir(),
    alCambiar: () => {
      ctx = ctxVivo();
      acordarOlivo();
      render();
      medir();
      refrescarIdeas();
      if (!S.saltando) anotar(450);
    }
  });
  // Un gesto se anota en el historial cuando se asienta, no mientras se mueve. Antes de deshacer, guardar o
  // cambiar de superficie se termina lo que esté en el aire y se anota lo que espere: si no, se perdería o
  // se retrocederían dos pasos
  function anotar(ms) {
    clearTimeout(reloj);
    if (ms > 0) reloj = setTimeout(anotarYa, ms); else { reloj = 1; anotarYa(); }
  }
  function anotarYa() { if (!reloj) return; clearTimeout(reloj); reloj = 0; if (S.vivo) confirmar(); }
  const asentar = () => { if (manos) manos.terminar(); anotarYa(); };
  const retroceder = (d) => {
    const dentro = raiz.contains(document.activeElement);
    asentar();
    saltar(S.hi + d, true);
    // Si el control que tenía el foco se rehízo, el teclado sigue en el editor
    if (dentro && !raiz.contains(document.activeElement)) enfocar();
  };

  // Portada externa: una imagen terminada fuera del editor (en el modo avanzado) ocupa el lugar
  // de la portada. Mientras está puesta, la superficie Portada no tiene herramientas: se ve la
  // imagen y, en la bandeja, una nota con las acciones que da la página.
  const imgExterna = document.createElement('img');
  imgExterna.className = 'ed-externa-img';
  imgExterna.alt = '';
  imgExterna.hidden = true;
  imgExterna.draggable = false;
  superficieEl.append(imgExterna);
  const notaExterna = document.createElement('div');
  notaExterna.className = 'ed-externa-nota';
  notaExterna.hidden = true;
  q('.ed-bandeja').append(notaExterna);
  const bloqueada = () => !!externa && S.sup === 'portada';

  // Fondo de la portada: el que entrega la página o un canvas propio
  let lienzoPropio = null;
  if (op.portada && op.portada.fondo) fondoEl.append(op.portada.fondo);
  const pintarSeguro = (canvas, fondo) => { try { Promise.resolve(pintarFondo(canvas, fondo)).catch(() => {}); } catch { /* sin fondo: queda el papel */ } };
  const pintarPropio = () => {
    if (!S.propio) return;
    if (!lienzoPropio) {
      lienzoPropio = document.createElement('canvas');
      lienzoPropio.width = 592; lienzoPropio.height = 840;
      fondoEl.append(lienzoPropio);
    }
    pintarSeguro(lienzoPropio, S.fondoPropio);
  };

  // ----- utilidades de estado -----
  // Con un retoque abierto se trabaja sobre su lista; la plantilla queda debajo, sin tocar
  const lista = () => (S.retoque ? (S.retoques[S.retoque] || (S.retoques[S.retoque] = [])) : S.datos[S.sup]);
  // Sustituye la lista en uso (la del retoque abierto o la de la superficie). Nunca S.datos[S.sup] a mano:
  // con un retoque abierto eso cambiaría la plantilla de todo el año por el contenido del retoque.
  const ponerLista = (nueva) => { if (S.retoque) S.retoques[S.retoque] = nueva; else S.datos[S.sup] = nueva; };
  const retoquesLimpios = () => Object.fromEntries(Object.entries(S.retoques).filter(([, v]) => v.length));
  const porId = (id) => lista().find((e) => e.id === id);
  const seleccion = () => S.sel.map(porId).filter(Boolean);
  const conColor = (el) => el.tipo !== 'modulo' && el.tipo !== 'imagen';
  const esTexto = (el) => el.tipo === 'texto' || el.tipo === 'versiculo';
  const esLibre = (el) => el.tipo === 'imagen' || el.tipo === 'modulo' || (el.tipo === 'forma' && FORMAS[el.forma] && FORMAS[el.forma].libre);
  const numerar = () => {
    for (const s of SUPERFICIES) S.datos[s].forEach((e, i) => { e.z = i; });
    for (const v of Object.values(S.retoques)) v.forEach((e, i) => { e.z = i; });
  };
  const enfocar = () => raiz.focus({ preventScroll: true });

  function nombreDe(el) {
    if (el.tipo === 'forma') return (FORMAS[el.forma] || {}).nombre || 'Forma';
    if (el.tipo === 'imagen') return 'Imagen';
    if (el.tipo === 'modulo') return (MODULOS[el.modulo] || {}).nombre || 'Módulo';
    if (el.tipo === 'versiculo') return el.ref;
    const t = textoDe(el, ctx).replace(/\s+/g, ' ').trim();
    return t.length > 22 ? t.slice(0, 21) + '…' : t || 'Texto';
  }

  function cajaPx(el) {
    const n = nodos.get(el.id);
    const wp = el.w * S.W;
    const hp = el.h != null ? el.h * S.W : n ? n.offsetHeight : 20;
    return { cx: el.x * S.W, cy: el.y * S.H, wp, hp, rot: ((el.rot || 0) * Math.PI) / 180 };
  }

  function aabb(el) {
    const c = cajaPx(el);
    const co = Math.abs(Math.cos(c.rot));
    const si = Math.abs(Math.sin(c.rot));
    const ex = (c.wp * co + c.hp * si) / 2;
    const ey = (c.wp * si + c.hp * co) / 2;
    return { x0: c.cx - ex, x1: c.cx + ex, y0: c.cy - ey, y1: c.cy + ey };
  }

  function aabbDe(els) {
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const e of els) {
      const a = aabb(e);
      b.x0 = Math.min(b.x0, a.x0); b.x1 = Math.max(b.x1, a.x1);
      b.y0 = Math.min(b.y0, a.y0); b.y1 = Math.max(b.y1, a.y1);
    }
    return b;
  }

  // Unidades de la selección: cada grupo cuenta como una
  function unidades(els) {
    const vistos = new Map();
    const u = [];
    for (const e of els) {
      if (e.grupo) {
        if (!vistos.has(e.grupo)) { const g = []; vistos.set(e.grupo, g); u.push(g); }
        vistos.get(e.grupo).push(e);
      } else u.push([e]);
    }
    return u;
  }

  // ----- historial -----
  function foto() {
    const s = {};
    for (const k of SUPERFICIES) s[k] = empaquetar(S.datos[k]);
    return { s, d: SUPERFICIES.map((k) => s[k]).join('\u0001'), f: JSON.stringify(leerFondo()), m: JSON.stringify(materia.leer()), r: empaquetar([retoquesLimpios(), S.baseOculta]) };
  }

  function avisar(previo, previoRetoques) {
    if (!op.alCambiar) return;
    for (const k of SUPERFICIES) {
      if (!previo || previo[k] !== empaquetar(S.datos[k])) op.alCambiar(k, clonar(S.datos[k]));
    }
    if (previoRetoques !== undefined && previoRetoques !== empaquetar([retoquesLimpios(), S.baseOculta])) {
      op.alCambiar('retoques', clonar(retoquesLimpios()));
      op.alCambiar('baseOculta', clonar(S.baseOculta));
    }
  }

  function confirmar(silencio) {
    numerar();
    const f = foto();
    const act = S.hist[S.hi];
    if (act && act.d === f.d && act.f === f.f && act.m === f.m && act.r === f.r) return false;
    S.hist.length = S.hi + 1;
    S.hist.push(f);
    if (S.hist.length > 80) S.hist.shift();
    S.hi = S.hist.length - 1;
    pintarHistorial();
    pintarTira();
    fis.pintarPrecio();
    if (!silencio) avisar(act ? act.s : null, act ? act.r : '');
    return true;
  }

  // Deshacer se ve: si solo cambió el sitio, el tamaño o el giro de unas pocas piezas, viajan hasta donde estaban
  const SITIO = new Set(['x', 'y', 'w', 'h', 'rot', 'tam', 'radio', 'trazo', 'sombra', 'borde', 'halo', 'z']);
  function loQueViaja(viejas) {
    const m = new Map();
    const nuevas = lista();
    if (viejas.length !== nuevas.length) return m;
    for (const v of viejas) {
      const n = porId(v.id);
      if (!n) return new Map();
      const claves = [...new Set([...Object.keys(v), ...Object.keys(n)])].filter((k) => v[k] !== n[k] && JSON.stringify(v[k]) !== JSON.stringify(n[k]));
      if (!claves.length) continue;
      if (claves.some((k) => !SITIO.has(k))) return new Map();
      const esc = v.w / n.w;
      const parejo = v.h == null || Math.abs(v.h / n.h / esc - 1) < 0.01;
      m.set(v.id, { x: v.x * S.W, y: v.y * S.H, esc: parejo && (v.tam == null || Math.abs(v.tam / n.tam / esc - 1) < 0.01) ? esc : 1, rot: v.rot || 0 });
    }
    return m.size > 12 ? new Map() : m;
  }

  function saltar(i, viendo) {
    if (i < 0 || i >= S.hist.length) return;
    terminarEdicion(true);
    const viejas = viendo && manos && !document.hidden ? lista() : null;
    const antes = foto();
    S.hi = i;
    const e = S.hist[i];
    for (const k of SUPERFICIES) S.datos[k] = desempaquetar(e.s[k]);
    if (e.r && e.r !== antes.r) {
      const [retoques, ocultas] = desempaquetar(e.r);
      S.retoques = retoquesValidos(retoques);
      S.baseOculta = hayObjeto(ocultas) ? ocultas : {};
      for (const n of nodos.values()) n.remove();
      nodos.clear();
    }
    if (e.f !== 'null' && e.f !== antes.f) {
      const f = JSON.parse(e.f);
      if (op.alAplicarFondo) { S.saltando = true; try { op.alAplicarFondo(f); } finally { S.saltando = false; } } else { S.fondoPropio = f; S.propio = true; pintarPropio(); }
    }
    if (e.m && e.m !== antes.m) { S.saltando = true; try { materia.reponer(JSON.parse(e.m), 'historial'); } finally { S.saltando = false; } }
    ctx = ctxVivo();
    S.sel = S.sel.filter((id) => porId(id));
    render();
    if (viejas) manos.viajar(loQueViaja(viejas));
    if (fis.seleccion() === 'tapa') fis.refrescar();
    pintarHistorial();
    pintarTira();
    fis.pintarPrecio();
    pintarRetoque();
    avisar(antes.s, antes.r);
  }

  function pintarHistorial() {
    q('[data-accion="deshacer"]').disabled = S.hi <= 0;
    q('[data-accion="rehacer"]').disabled = S.hi >= S.hist.length - 1;
  }

  // ----- vista previa -----
  // Lo que se está probando se pinta sobre las piezas y nunca entra en el diseño: guardar, deshacer o
  // encuadernar a mitad de una prueba da el diseño de verdad
  let prueba = null;     // { ids, fn }
  const copiaDe = (el) => { const c = { ...el }; for (const k of ['borde', 'halo', 'ajustes', 'filtro', 'receta', 'recorte', 'encuadre']) if (c[k] && typeof c[k] === 'object') c[k] = clonar(c[k]); return c; };
  function vestirPrueba() {
    const l = lista().map((el) => { if (!prueba.ids.has(el.id)) return el; const c = copiaDe(el); prueba.fn(c); return c; });
    l.forEach((el) => { const n = prueba.ids.has(el.id) && nodos.get(el.id); if (n) { colocar(n, el); contenido(n, el, ctx, 0, l); } });
    marco.classList.add('ed-probando');
  }
  function probar(ids, fn) {
    const otros = prueba ? [...prueba.ids].filter((id) => !ids.includes(id)) : [];
    prueba = ids.length ? { ids: new Set(ids), fn } : null;
    desvestir(otros);
    if (prueba) vestirPrueba(); else marco.classList.remove('ed-probando');
  }
  function desvestir(ids) { for (const id of ids) { const el = porId(id); const n = nodos.get(id); if (el && n) { colocar(n, el); contenido(n, el, ctx, 0, lista()); } } }
  // El color de la tapa: la caja a sangre que haya debajo de todo o, si el fondo es liso, el de la paleta.
  // Con un dibujo de fondo no hay un color que cambiar: null
  function tapa() {
    if (!esTapa(S.sup) || ctx.estampa || bloqueada()) return null;
    if (lista().some((el) => esASangre(el) && (el.tipo === 'imagen' || (el.tipo === 'lienzo' && !(el.receta && el.receta.transparente))))) return null;   // la tapa no se ve
    const primera = lista()[0];
    if (primera && cubreTodo(primera) && !primera.oculto) return primera.bloqueado || primera.color === 'oro' ? null : { id: primera.id, valor: primera.color };
    return ctx.base ? { id: null, valor: S.sup === 'contraportada' ? materia.contra() : ctx.base } : null;
  }
  let telon = null;
  function probarTapa(v) {
    const t = tapa();
    if (t && t.id) { probar([t.id], (c) => { c.color = v; }); return; }
    if (!telon) { telon = document.createElement('div'); telon.className = 'ed-telon'; }
    telon.style.background = v === 'oro' ? ORO : color(v, ctx).plano;
    if (!telon.isConnected) fondoEl.append(telon);
  }
  function ponerTapa(v, ms) {
    const t = tapa();
    if (telon) telon.remove();
    if (t && t.id) { cambiar([t.id], (c) => { c.color = v; }, ms); return; }
    // Atrás el color es el de la propia tapa, el mismo del lomo: no hace falta una pieza que la cubra
    if (S.sup === 'contraportada') { materia.fijar({ contra: v === 'tinta' || v === 'papel' ? color(v, ctx).plano : v }, 'mesa'); if (ms === 0) anotarYa(); return; }
    lista().unshift({ id: uid(), tipo: 'forma', forma: 'caja', x: 0.5, y: 0.5, w: 1, h: +(210 / 148).toFixed(4), rot: 0, z: 0, color: v });
    render();
    anotar(ms < 0 ? 400 : ms);
    if (fis.seleccion() === 'tapa') fis.refrescar();
  }
  function soltarPrueba() { if (telon) telon.remove(); if (!prueba) return; const { ids } = prueba; prueba = null; desvestir(ids); marco.classList.remove('ed-probando'); }
  // Cambio de verdad. `ms`: cuánto se espera a que venga otro para anotarlos juntos; -1, no se anota todavía
  function cambiar(ids, fn, ms = 0) {
    prueba = null;
    marco.classList.remove('ed-probando');
    if (manos) manos.motor.terminar();
    const els = ids.map(porId).filter((el) => el && !el.bloqueado);
    if (!els.length) return;
    els.forEach(fn);
    if (ms < 0) { recolocar(els); return; }
    render();
    anotar(ms);
    if (fis.seleccion() === 'tapa') fis.refrescar();   // sus colores de portada
  }

  // ----- pintado -----
  // Escribe el sitio de una pieza. Si está en el aire, lo que se ve no salta: sigue su viaje hasta aquí
  function poner(n, el, i) { colocar(n, el, i); if (manos) manos.rebasar(el); }
  function render() {
    if (S.sel.length && fis.seleccion()) fis.deseleccionar();
    pintarArteSeccion();
    const conBase = !!S.retoque && !S.baseOculta[S.retoque];
    capaBase.hidden = !conBase;
    if (conBase) pintarElementos(capaBase, S.datos[S.sup], ctx);
    const vistos = new Set();
    lista().forEach((el, i) => {
      let n = nodos.get(el.id);
      if (!n) {
        n = nodoNuevo(el);
        nodos.set(el.id, n);
        capaEl.append(n);
      }
      poner(n, el, i);
      contenido(n, el, ctx, 0, lista());
      n.classList.toggle('ed-bloqueado', !!el.bloqueado);
      vistos.add(el.id);
    });
    for (const [id, n] of nodos) if (!vistos.has(id)) { if (manos) manos.olvidar(id); n.remove(); nodos.delete(id); }
    if (prueba) vestirPrueba();
    superficieEl.classList.toggle('ed-con-sel', S.sel.length > 0);
    pintarMarco();
    pintarBarra();
    pintarAjustes();
    if (esTapa(S.sup) && creditoEscrito != null) revisarCredito();
  }

  function medir() {
    if (!S.vivo) return;
    const estrecho = raiz.clientWidth < 720;
    if (estrecho !== S.estrecho) {
      S.estrecho = estrecho;
      raiz.classList.toggle('ed-estrecho', estrecho);
      fis.ubicar(estrecho);
      if (!estrecho && S.recogida) recoger(false, true);
      S.altura = 0;
      if (S.bandejaLista) pintarBandeja();
      requestAnimationFrame(() => S.vivo && pintarBarra());
    }
    // Poco alto (un celular con las barras del navegador): la bandeja es más baja y se recoge al elegir
    S.bajo = estrecho && raiz.clientHeight < 640;
    raiz.classList.toggle('ed-bajo', S.bajo);
    const m = estrecho ? 12 : 30;
    const hueco = fis.reservas();
    // En pantalla estrecha el crédito tiene su propia línea: se pone antes de medir lo que queda para la mesa
    if (estrecho) { S.cartela = !cartela.dataset.vacia && esTapa(S.sup) && !bloqueada() ? 'pie' : ''; colocarCartela(); }
    const aw = mesa.clientWidth - m * 2 - hueco.lados * 2;
    let ah = mesa.clientHeight - m * 2 - (estrecho ? 0 : 8) - hueco.abajo;
    if (aw <= 0 || ah <= 0) return;
    const p = prop(S.sup);
    S.base = Math.max(40, Math.min(aw, ah * p));
    // La cartela del crédito va al lado de la agenda, que cede hasta un 10 % de su tamaño para hacerle
    // sitio. Donde ni así cabe (pantalla estrecha, agenda ampliada) pasa a una línea al pie
    S.cartela = !cartela.dataset.vacia && esTapa(S.sup) && !bloqueada() ? 'pie' : '';
    let lado = false;
    if (S.cartela && !estrecho) {
      const tope = mesa.clientWidth - 304;
      if (tope >= S.base * 0.9) { lado = true; S.base = Math.min(S.base, tope); }
    }
    if (lado && S.zoom <= 1) S.cartela = 'lado';
    // En pantalla estrecha tiene su propia línea, que ya está reservada. Ampliada, va sobre la mesa y la
    // agenda no se mueve por ella: el tamaño de partida es el mismo con cualquier zoom
    if (S.cartela === 'pie' && !estrecho) {
      colocarCartela();
      const pie = cartela.offsetHeight;
      raiz.style.setProperty('--pie', pie + 'px');
      if (!lado) {
        hueco.abajo += pie + 4;
        ah -= pie + 4;
        S.base = Math.max(40, Math.min(aw, ah * p));
      }
    }
    if (manos && (Math.abs(S.base * S.zoom - S.W) > 0.6 || S.zoom !== S.zl)) S.cambiaTam = true;
    S.zl = S.zoom;
    const w = S.base * S.zoom;
    S.W = Math.round(w);
    S.H = Math.round(w / p);
    // Ancho de la portada en pantalla: decide la copia de las obras. Si se amplía bastante (zoom),
    // se repintan para pedir la copia mayor
    anchoMesa = esTapa(S.sup) ? S.W : S.W / 2;
    if (anchoMesa > S.anchoPintado * 1.25) {
      S.anchoPintado = anchoMesa;
      for (const n of nodos.values()) n._firma = null;
      requestAnimationFrame(() => S.vivo && render());
    } else if (!S.anchoPintado) S.anchoPintado = anchoMesa;
    S.hueco = [aw, ah];
    const [mx, my] = limitesPan(S.zoom);
    S.pan = [limitar(S.pan[0], -mx, mx), limitar(S.pan[1], -my, my)];
    cajaSup.style.width = S.W + 'px';
    cajaSup.style.height = S.H + 'px';
    cajaSup.style.transform = S.pan[0] || S.pan[1] ? `translate(${S.pan[0]}px, ${S.pan[1]}px)` : '';
    cajaSup.style.marginBottom = hueco.abajo + 'px';
    raiz.style.setProperty('--z', S.zoom.toFixed(3));
    raiz.classList.toggle('ed-ampliada', S.zoom > 1);
    rotuloZoom();
    if (S.cambiaTam) { S.cambiaTam = false; manos.alMedir(); }
    pintarMarco();
    colocarBarra();
    fis.medir(S.W, S.H);
    colocarCartela();
    raiz.dispatchEvent(new CustomEvent('ed-medida'));   // la luz de la mesa sigue a la agenda (mesa-luz.js)
  }

  // Hasta dónde se puede mover la agenda ampliada
  function limitesPan(z) {
    if (z <= 1) return [0, 0];
    // Como poco, lo que hace falta para que cualquier punto de la agenda se quede bajo el puntero al acercar
    const w = S.base * z;
    const h = w / prop(S.sup);
    return [Math.max((w - S.base) / 2, (w - S.hueco[0]) / 2 + 60), Math.max((h - h / z) / 2, (h - S.hueco[1]) / 2 + 60)];
  }
  let zoomEscrito = '';
  function rotuloZoom() { const t = Math.round(S.zoom * 100) + ' %'; if (t !== zoomEscrito) { zoomEscrito = t; q('.ed-zoom-n').textContent = t; } }
  function irAZoom(z) {
    if (manos) { manos.irA(z); return; }
    S.zoom = limitar(z, 0.5, 6);
    if (S.zoom <= 1) S.pan = [0, 0];
    medir();
  }

  // Pantalla estrecha: la agenda cambia de tamaño cuando la bandeja o una ventana cambian de alto. Se
  // recoloca de una vez y se muestra yendo de donde estaba a donde queda, solo con transformaciones
  const viajes = new Set();
  const terminarViajes = () => { for (const v of [...viajes]) v.finish(); viajes.clear(); };
  function acomodar(cambio) {
    const quien = S.estrecho && !matchMedia('(prefers-reduced-motion: reduce)').matches
      ? [cajaSup, bandeja, barra, cartela, q('.ed-partes-lista'), q('.ed-zoom')].filter((n) => n && n.offsetWidth).map((n) => [n, n.getBoundingClientRect()]) : [];
    terminarViajes();
    if (cambio) cambio();
    medir();
    const pasos = quien.map(([n, a]) => {
      const b = n.getBoundingClientRect();
      return [n, a.left + a.width / 2 - b.left - b.width / 2, n === cajaSup ? a.top + a.height / 2 - b.top - b.height / 2 : a.top - b.top, n === cajaSup && b.width ? a.width / b.width : 1, b.width];
    });
    for (const [n, dx, dy, k, ancho] of pasos) {
      if (!ancho || Math.abs(dx) + Math.abs(dy) + Math.abs(k - 1) * 100 < 1) continue;
      const v = n.animate([{ translate: `${dx}px ${dy}px`, scale: String(k) }, { translate: '0 0', scale: '1' }], { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      viajes.add(v);
      v.onfinish = () => viajes.delete(v);
    }
  }
  function recoger(si, sinViaje) {
    const cambio = () => {
      S.recogida = si;
      bandeja.style.translate = '';
      raiz.classList.toggle('ed-recogida', si);
      q('.ed-cuerpo').inert = si;
      tirador.setAttribute('aria-expanded', String(!si));
      tirador.setAttribute('aria-label', si ? 'Abrir la bandeja' : 'Recoger la bandeja');
    };
    if (sinViaje) cambio(); else acomodar(cambio);
  }

  function pintarMarco() {
    const els = seleccion().filter((e) => !e.oculto);
    if (!els.length || !S.W) { marco.hidden = true; return; }
    marco.hidden = false;
    let cx; let cy; let wp; let hp; let rot = 0; let lados = '';
    if (els.length === 1) {
      const c = cajaPx(els[0]);
      ({ cx, cy, wp, hp } = c);
      rot = els[0].rot || 0;
      if (esTexto(els[0])) lados = 'x'; else if (esLibre(els[0])) lados = 'xy';
    } else {
      const b = aabbDe(els);
      cx = (b.x0 + b.x1) / 2; cy = (b.y0 + b.y1) / 2; wp = b.x1 - b.x0; hp = b.y1 - b.y0;
    }
    const s = marco.style;
    s.left = cx + 'px';
    s.top = cy + 'px';
    s.width = wp + 'px';
    s.height = hp + 'px';
    s.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
    marco.dataset.lados = lados;
    marco.classList.toggle('ed-fijo', els.every((e) => e.bloqueado) || !!S.editando);
    marco.classList.toggle('ed-chico', S.estrecho ? wp < 44 : wp < 44 || hp < 30);
    marco.classList.toggle('ed-fino', Math.min(wp, hp) < 44);
  }

  function rozar(el) {
    if (!el || S.editando || S.sel.includes(el.id) || !S.W) { roce.hidden = true; return; }
    const els = el.grupo ? lista().filter((e) => e.grupo === el.grupo) : [el];
    let cx; let cy; let wp; let hp; let rot = 0;
    if (els.length === 1) { const c = cajaPx(el); ({ cx, cy, wp, hp } = c); rot = el.rot || 0; } else {
      const b = aabbDe(els);
      cx = (b.x0 + b.x1) / 2; cy = (b.y0 + b.y1) / 2; wp = b.x1 - b.x0; hp = b.y1 - b.y0;
    }
    Object.assign(roce.style, { left: cx + 'px', top: cy + 'px', width: wp + 'px', height: hp + 'px', transform: `translate(-50%, -50%) rotate(${rot}deg)` });
    roce.hidden = false;
  }

  // ----- selección -----
  function seleccionar(ids) {
    S.sel = ids.filter((id) => porId(id));
    if (S.sel.length) fis.deseleccionar();
    superficieEl.classList.toggle('ed-con-sel', S.sel.length > 0);
    pintarMarco();
    pintarBarra();
    pintarAjustes();
  }

  const miembros = (el) => (el.grupo ? lista().filter((e) => e.grupo === el.grupo).map((e) => e.id) : [el.id]);

  // ----- gestos sencillos (capas, bandeja); los de la mesa están en mesa-manos.js -----
  function gesto(ev, alMover, alSoltar) {
    const mover = (e) => { if (e.pointerId === ev.pointerId) alMover(e); };
    const fin = (e) => {
      if (e.pointerId !== ev.pointerId) return;
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fin);
      window.removeEventListener('pointercancel', fin);
      alSoltar(e);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fin);
    window.addEventListener('pointercancel', fin);
  }

  // Líneas a las que se encaja una pieza: { v: sitio, peso: px que pierde frente a otra, nombre }. A igual
  // distancia ganan el centro y los márgenes de la tapa sobre los bordes de las demás piezas
  const margenPx = () => margen(S.sup) * S.W;
  function lineas(excluir, conRejilla) {
    const W = S.W;
    const H = S.H;
    const m = margenPx();
    const l = (v, peso, nombre = '') => ({ v, peso, nombre });
    const vx = [l(W / 2, 0, 'Centro'), l(m, 2, 'Margen'), l(W - m, 2, 'Margen'), l(0, 3), l(W, 3)];
    const hy = [l(H / 2, 0, 'Centro'), l(m, 2, 'Margen'), l(H - m, 2, 'Margen'), l(0, 3), l(H, 3)];
    if (!esTapa(S.sup)) {
      vx[0].nombre = '';
      vx.push(l(W / 4, 1, 'Centro'), l((3 * W) / 4, 1, 'Centro'), l(W / 2 - m, 1, 'Margen'), l(W / 2 + m, 1, 'Margen'));
      if (conRejilla) {
        const paso = (W / 2 - 2 * m) / 12;
        for (const p of [0, W / 2]) for (let k = 1; k < 12; k++) vx.push(l(p + m + k * paso, 3));
      }
    }
    for (const e of lista()) {
      if (excluir.has(e.id) || e.oculto || esASangre(e)) continue;
      const b = aabb(e);
      vx.push(l(b.x0, 5), l((b.x0 + b.x1) / 2, 4), l(b.x1, 5));
      hy.push(l(b.y0, 5), l((b.y0 + b.y1) / 2, 4), l(b.y1, 5));
    }
    return { vx, hy };
  }

  function recolocar(els) {
    for (const el of els) {
      const n = nodos.get(el.id);
      if (n) { poner(n, el); contenido(n, el, ctx, 0, lista()); }
    }
    pintarMarco();
    sincronizarAjustes();
  }

  // Escala y giro comunes a las asas y a los dos dedos: todo respecto a un punto fijo A, más un traslado
  function instantaneaDe(els) {
    return els.map((e) => ({ e, copia: clonar(e), px: e.x * S.W, py: e.y * S.H, w: e.w, h: e.h, tam: e.tam, radio: e.radio, trazo: e.trazo, sombra: e.sombra, borde: e.borde ? e.borde.g : 0, halo: e.halo ? e.halo.r : 0, rot: e.rot || 0 }));
  }
  function restaurar(ini) {
    for (const { e, copia } of ini) {
      for (const k of Object.keys(e)) if (!(k in copia)) delete e[k];
      Object.assign(e, clonar(copia));
    }
  }

  function transformar(ini, A, s, giro, mov = [0, 0]) {
    const r = (giro * Math.PI) / 180;
    const co = Math.cos(r);
    const si = Math.sin(r);
    for (const i of ini) {
      const dx = (i.px - A[0]) * s;
      const dy = (i.py - A[1]) * s;
      i.e.x = (A[0] + mov[0] + dx * co - dy * si) / S.W;
      i.e.y = (A[1] + mov[1] + dx * si + dy * co) / S.H;
      i.e.w = i.w * s;
      if (i.h != null) i.e.h = i.h * s;
      if (i.tam != null) i.e.tam = i.tam * s;
      if (i.radio) i.e.radio = i.radio * s;
      if (i.trazo) i.e.trazo = i.trazo * s;
      if (i.sombra) i.e.sombra = i.sombra * s;
      if (i.borde) i.e.borde.g = i.borde * s;
      if (i.halo) i.e.halo.r = i.halo * s;
      if (giro) i.e.rot = Math.round((((i.rot + giro + 540) % 360) - 180) * 10) / 10;
    }
  }

  // Cubre toda la tapa (o el pliego): se elige con un clic, pero no se arrastra. Es solo geometría: si se
  // encoge con un asa, queda suelta como cualquier otra pieza
  const esASangre = (el) => el.w >= 0.98 && (el.h != null ? el.h : 0) >= 1 / prop(S.sup) - 0.02 && Math.abs(el.x - 0.5) < 0.03 && Math.abs(el.y - 0.5) < 0.03 && !el.rot && !el.oculto;

  // La imagen entera de una foto u obra, para reencuadrarla: { ar, url, pxAncho } o null si no se puede
  const medidasFoto = new Map();
  function fotoDe(el) {
    if (el.tipo !== 'imagen' || ctx.estampa || el.mosaico > 0) return null;
    if (el.arte) {
      const obra = OBRAS[el.arte];
      if (!obra) return null;
      const url = ['pantalla', 'media', 'mini'].map((c) => urlArte(obra.id, c)).find((u) => artesCargadas.has(u)) || urlArte(obra.id, 'mini');
      return { ar: obra.px[0] / obra.px[1], url, pxAncho: obra.px[0] };
    }
    if (!srcValido(el.src)) return null;
    let ar = el.px && el.px[0] > 0 && el.px[1] > 0 ? el.px[0] / el.px[1] : el.ar || medidasFoto.get(el.src);
    if (!ar) {
      const im = S.imagenes.find((x) => x.src === el.src);
      if (im && im.ar) ar = im.ar;
      else {
        // Diseño guardado de antes: se mide la foto y sirve desde el siguiente gesto
        const img = new Image();
        img.onload = () => { if (img.naturalWidth) medidasFoto.set(el.src, img.naturalWidth / img.naturalHeight); };
        img.src = el.src;
        return null;
      }
    }
    return { ar, url: el.src, pxAncho: el.px ? el.px[0] : 0 };
  }

  // ----- avisos -----
  let relojAviso = 0;
  /** Aviso breve al pie de la mesa, con «Deshacer» si el cambio se puede arrepentir. */
  function avisoBreve(texto, conDeshacer, ms = 6000) {
    clearTimeout(relojAviso);
    avisoEl.innerHTML = `<div><span>${esc(texto)}</span>${conDeshacer ? '<button type="button" data-accion="aviso-deshacer">Deshacer</button>' : ''}</div>`;
    relojAviso = setTimeout(cerrarAviso, ms);
  }
  function cerrarAviso() { clearTimeout(relojAviso); avisoEl.innerHTML = ''; }
  let pistaDicha = '';
  function pista(texto) { if (pistaDicha === texto && avisoEl.firstChild) return; pistaDicha = texto; avisoBreve(texto, false, 2200); }
  const decir = (t) => { voz.textContent = ''; requestAnimationFrame(() => { voz.textContent = t; }); };

  // ----- gestos -----
  // La mano, la cámara y su física viven en mesa-manos.js. No hacen falta hasta que la mesa está a la vista,
  // así que no pesan en la primera página
  const importarManos = () => Promise.all([import('./mesa-manos.js'), import('./mesa-taller.js'), import('./mesa-fisica.js')]).then(([{ crearManos }, { crearTaller }, { reducido }]) => {
    if (!S.vivo || manos) return;
    manos = crearManos({
      S, raiz, escenario, mesa, cajaSup, superficieEl, capaEl, marco, grados, guiaV, guiaH, lazo, roce, nodos,
      lista, porId, seleccion, seleccionar, miembros, cajaPx, aabb, aabbDe, lineas, margenPx, esASangre, fotoDe,
      ctx: () => ctx, anchoMM: () => anchoMM(S.sup), bloqueada, limitesPan, rotuloZoom, medir, render, pintarMarco, recolocar,
      colocar, vestir: (el) => { const n = nodos.get(el.id); if (n) contenido(n, el, ctx, 0, lista()); },
      instantanea: instantaneaDe, transformar, restaurar, asentar, anotar, decir, pista, enfocar, terminarEdicion, cerrarMenu: () => cerrarMenu(), abrirMenu, abrir,
      antesDeMover() { roce.hidden = true; cerrarMenu(); if (taller) taller.cerrar(); anotarYa(); },
      alReposar() { pintarMarco(); if (S.sel.length) { pintarBarra(); sincronizarAjustes(); } anotarYa(); },
      colocarBarra,
      dejarCopia(els) {
        // Alt: el original se queda y la mano se lleva la copia
        const nuevos = copias(els, 0);
        nuevos.forEach((c, i) => { c.x = els[i].x; c.y = els[i].y; });
        lista().push(...nuevos);
        S.sel = nuevos.map((c) => c.id);
        render();
        return nuevos;
      },
      quitar(ids) {
        const fuera = new Set(ids);
        const quien = ids.length > 1 ? `${ids.length} piezas quitadas` : `${nombreCorto(porId(ids[0]))} fuera de la agenda`;
        ponerLista(lista().filter((x) => !fuera.has(x.id)));
        S.sel = [];
        render();
        anotar(0);
        avisoBreve(quien, true);
      },
      quitarParte(id) {
        asentar();
        materia.fijar({ materiales: { [id]: false } }, 'mesa');
        anotarYa();
        avisoBreve(id === 'cinta' ? 'Cinta quitada' : 'Elástico quitado', true);
      },
      zonaQuitar(els) {
        zonaFuera.hidden = false;
        zonaFuera.textContent = els.length > 1 ? `Suelta aquí para quitar ${els.length}` : 'Suelta aquí para quitar';
        const r = zonaFuera.getBoundingClientRect();
        return {
          contiene: (x, y) => y > r.top - 6 && y < r.bottom + 40 && x > r.left - 10 && x < r.right + 10,
          armar: (si) => zonaFuera.classList.toggle('ed-lista', si),
          quitar: () => { zonaFuera.hidden = true; zonaFuera.classList.remove('ed-lista'); }
        };
      },
      alClicFuera(enTapa, limpio) {
        const parte = S.sup === 'contraportada' ? 'contra' : 'tapa';
        if (enTapa && esTapa(S.sup) && limpio && fis.seleccion() !== parte) fis.seleccionar(parte); else fis.deseleccionar();
      },
      alCerrarEncuadre() { if (!S.vivo) return; pintarMarco(); pintarBarra(); }
    });
    if (S.zoom !== 1) medir();
    taller = crearTaller({
      S, raiz, escenario, barra, icono, nodos, lista, porId, seleccion, conColor, esTexto, esASangre, unidades, aabbDe, nombreDe, enfocar, decir, retroceder, anotar,
      probar, soltarPrueba, cambiar, copiaDe, tapa, probarTapa, ponerTapa, pintarElementos, cargarFamilia, tipografia, FAMILIAS, ESTILOS, FORMAS, NOMBRE_PESO, NOMBRES_COLOR, ORO, fichas, reducido,
      instantanea: instantaneaDe,
      superficie: () => superficieEl,
      prop: () => prop(S.sup),
      anchoMM: () => anchoMM(S.sup),
      anchoDe(els) { const b = aabbDe(els); return (b.x1 - b.x0) / S.W; },
      plano: (v) => { const c = color(v, { ...ctx, estampa: null }).plano; return esHex(c) ? c : TINTA; },
      textoDe: (el) => (el.tipo === 'versiculo' ? entreComillas(el) : textoDe(el, ctx)),
      // Ancho de un texto tal como se ve, en fracciones de la agenda
      anchoTexto: (el) => anchoEm(el.tipo === 'versiculo' ? '«La palabra»' : textoDe(el, ctx), el, optico(tipografia(el).id, el.tam || 0.05, ctx.pliego)) * (el.tam || 0.05),
      // Lo que hay justo debajo del centro de una pieza, si es un color liso; null si es una foto o un dibujo
      fondoBajo(el) {
        const l = lista();
        const k = S.W / S.H;
        for (let i = l.indexOf(el) - 1; i >= 0; i--) {
          const o = l[i];
          if (o.oculto || esTexto(o) || Math.abs(o.x - el.x) > o.w / 2 || Math.abs(o.y - el.y) > ((o.h != null ? o.h : o.w) / 2) * k) continue;
          if (o.tipo === 'forma' && FORMAS[o.forma] && !FORMAS[o.forma].libre) continue;   // un dibujo calado deja ver lo de abajo
          if (o.tipo === 'forma' && FORMAS[o.forma] && FORMAS[o.forma].clase) continue;
          if (o.tipo !== 'forma' || o.color2 || (o.opacidad != null && o.opacidad < 0.9)) return o.receta && o.receta.transparente ? ctx.base || null : null;
          return color(o.color, ctx).plano.toLowerCase();
        }
        return (ctx.base || (esTapa(S.sup) ? ctx.paleta.fondo : PAPEL)).toLowerCase();
      },
      ctxMuestra: () => ({ paleta: ctx.paleta, nombre: ctx.nombre, cita: ctx.cita, base: ctx.base, sobre: ctx.sobre, calidadArte: 'mini' }),
      precioOro() { if (llevaOro()) return ''; const d = materia.importe(true).total - materia.importe(false).total; return d > 0 ? '$' + d.toLocaleString('es-CO') : ''; },
      piezaEn(x, y, vale) {
        for (const n of document.elementsFromPoint(x, y)) { const p = n.closest && n.closest('.ed-capa-el .ed-el'); const el = p && capaEl.contains(p) ? porId(p.dataset.id) : null; if (el && vale(el)) return el; }
        return null;
      },
      escalar(ini, k) {
        if (!ini.centro) { const b = aabbDe(ini.map((i) => i.e)); ini.centro = ini.length > 1 ? [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] : [ini[0].px, ini[0].py]; }
        transformar(ini, ini.centro, k, 0);
        recolocar(ini.map((i) => i.e));
      },
      fijarCampo: aplicarCampo,
      alAjustar() { sincronizarAjustes(); pintarBarra(); },
      alCambiarSitio: (cambio) => acomodar(cambio)
    });
    pintarBarra();
  });
  importarManos().catch(() => setTimeout(() => { if (S.vivo && !manos) importarManos().catch(() => {}); }, 1500));
  const nombreCorto = (el) => { if (!el) return 'Pieza'; if (el.ligado === 'nombre') return 'Nombre'; return esTexto(el) ? `«${nombreDe(el)}»` : nombreDe(el); };

  // ----- crear, duplicar, borrar -----
  // En la contraportada el color de debajo puede ser cualquiera: lo que allí no se leería sale claro u oscuro, lo que contraste
  function queSeLea(els) {
    if (S.sup !== 'contraportada' || ctx.estampa) return;
    for (const e of els) if (e && conColor(e) && !e.color2 && !esASangre(e) && e.color !== 'oro' && Math.abs(luz(color(e.color, ctx).plano) - luz(ctx.base)) < (esTexto(e) ? 0.4 : 0.14)) e.color = 'auto';
  }
  function nuevoDesde(clase, clave, donde) {
    const pg = !esTapa(S.sup);
    const x = donde ? limitar(donde[0], 0.02, 0.98) : pg ? 0.75 : 0.5;
    const y = donde ? limitar(donde[1], 0.02, 0.98) : pg ? 0.5 : 0.42;
    const base = { id: uid(), x, y, rot: 0, z: lista().length };
    const k = pg ? 0.4 : 1;
    if (clase === 'forma') {
      const f = FORMAS[clave];
      if (!f) return null;
      if (f.libre) {
        const e = { ...base, tipo: 'forma', forma: clave, w: f.w * k, h: f.h * k, color: clave === 'caja' ? 'fondo' : 'tono3' };
        if (f.clase) { e.trazo = f.trazo * (pg ? 0.5 : 1); if (f.h > 1) { e.x = pg ? 0.75 : 0.5; e.y = 0.5; e.h = pg ? HPL - 0.06 : f.h; e.w = pg ? 0.44 : f.w; } } else e.radio = f.radio * k;
        return e;
      }
      const w = (pg ? 0.09 : 0.3) * (f.ar < 0.75 ? 0.6 : 1);
      return { ...base, tipo: 'forma', forma: clave, w, h: w / f.ar, color: 'tono3' };
    }
    if (clase === 'texto') {
      const kt = pg ? 0.34 : 1;
      if (clave === '2027') return { ...base, tipo: 'texto', texto: '2027', estilo: 'ancha-negra', tam: 0.27 * kt, w: 0.86 * kt, mayus: false, alin: 'centro', color: 'tinta' };
      if (clave === 'agenda') return { ...base, tipo: 'texto', ligado: 'agenda', texto: 'Agenda', estilo: 'normal', tam: 0.045 * kt, w: 0.72 * kt, mayus: false, alin: 'centro', color: 'tinta' };
      if (clave.startsWith('f:')) {
        const id = clave.slice(2);
        if (!FAMILIAS[id]) return null;
        return { ...base, tipo: 'texto', texto: 'Tu texto', estilo: 'normal', familia: id, peso: 'normal', tam: 0.09 * kt, w: 0.74 * kt, mayus: false, alin: 'centro', color: 'tinta' };
      }
      const e = ESTILOS[clave] ? clave : 'normal';
      const tam = (e === 'normal' ? 0.05 : e.startsWith('estrecha') ? 0.12 : 0.085) * kt;
      return { ...base, tipo: 'texto', texto: 'Tu texto', estilo: e, tam, w: 0.7 * kt, mayus: false, alin: 'centro', color: 'tinta' };
    }
    if (clase === 'versiculo') {
      const v = biblia && biblia.eleccion();   // lo que está subrayado en la pestaña «Biblia»
      if (!v) return null;
      return { ...base, tipo: 'versiculo', ...v, estilo: 'normal', familia: 'fraunces', peso: 'normal', tam: tamVersiculo(v.texto), w: pg ? 0.24 : 0.74, mayus: false, alin: 'centro', color: colorDeLectura() };
    }
    if (clase === 'modulo') {
      const m = MODULOS[clave];
      if (!m) return null;
      const km = pg ? 1 : 1.9;
      const w = Math.min(0.9, m.w * km);
      return { ...base, tipo: 'modulo', modulo: clave, w, h: m.h * km * (w / (m.w * km)) };
    }
    if (clase === 'imagen') {
      const im = S.imagenes[+clave];
      if (!im) return null;
      const w = pg ? 0.18 : 0.56;
      return { ...base, tipo: 'imagen', src: im.src, ...(im.assetId ? { assetId: im.assetId } : {}), ...(im.px ? { px: im.px } : {}), w, h: w / (im.ar || 1), mascara: 'rect' };
    }
    return null;
  }

  // En la portada, un versículo entra con el color de los otros textos pequeños, que ya se leen sobre ese fondo.
  // Si no hay, claro u oscuro según el color de la tapa. La lámina dorada no se pone sola: tiene precio
  function colorDeLectura() {
    if (!esTapa(S.sup)) return 'tinta';
    const otros = lista().filter((e) => esTexto(e) && !e.oculto && e.color !== 'oro' && !e.color2 && !e.grupo).sort((a, b) => (a.tam || 1) - (b.tam || 1));
    return S.sup === 'portada' && otros.length ? otros[0].color || 'tinta' : 'auto';
  }
  // Mapa del dibujo de la portada (tapa-clara.js): se prepara mientras se escoge el versículo
  let mapaPortada = { firma: '', mapa: null };
  const firmaMapa = () => (S.sup === 'portada' && !externa ? JSON.stringify([ctx.base, ctx.paleta, lista().filter((e) => !esTexto(e))]) : '');
  const mapaVigente = () => (mapaPortada.mapa && mapaPortada.firma === firmaMapa() ? mapaPortada.mapa : null);
  function prepararMapa() {
    const firma = firmaMapa();
    if (!firma || mapaPortada.firma === firma) return;
    const este = mapaPortada = { firma, mapa: null };
    import('./tapa-clara.js').then(({ mapaTapa }) => mapaTapa(clonar(lista()), {
      base: ctx.base || ctx.paleta.fondo, formas: FORMAS, plano: (v) => color(v, ctx).plano, urlArte: (id) => urlArteCanvas(id, 'mini'), nodoDe: (e) => nodos.get(e.id)
    })).then((m) => { este.mapa = m; }, () => {});
  }
  // Claro u oscuro, lo que contraste con lo que quedó debajo. Si el color que trae ya se lee, se respeta
  function letraSobre(el, mapa) {
    const c = cajaPx(el);
    const abajo = mapa((c.cx - c.wp / 2) / S.W, (c.cy - c.hp / 2) / S.H, (c.cx + c.wp / 2) / S.W, (c.cy + c.hp / 2) / S.H).luz;
    if (Math.abs(luz(color(el.color, ctx, autoDe(el, lista(), ctx)).plano) - abajo) >= 0.42) return;
    el.color = abajo > 0.5 ? 'tinta' : 'papel';
    render();
  }
  // Un versículo corto va grande y un pasaje largo, más pequeño, sin bajar de lo que se lee impreso (unos 7 puntos)
  function tamVersiculo(texto) {
    const k = Math.sqrt(140 / Math.max(40, texto.length));
    return esTapa(S.sup) ? limitar(0.042 * k, 0.0185, 0.056) : limitar(0.014 * k, 0.0088, 0.018);
  }
  // Lo subrayado en la Biblia ocupa el lugar del versículo elegido, con la letra y el color que ya tenía
  function cambiarVersiculo() {
    const el = versiculoElegido();
    const v = biblia && biblia.eleccion();
    if (!el || !v) return;
    const k = tamVersiculo(v.texto) / tamVersiculo(el.texto || '');
    Object.assign(el, v, { tam: limitar((el.tam || tamVersiculo(v.texto)) * k, esTapa(S.sup) ? 0.0185 : 0.0088, 0.2) });
    render();
    confirmar();
    avisoBreve(`Ahora dice ${v.ref}`, true, 4000);
    decir(`Versículo cambiado por ${v.ref}`);
  }

  // Un clic en la bandeja no dice dónde va la pieza. Se pone en el sitio más despejado y, entre iguales, en
  // el más cercano al de costumbre: así varios clics seguidos no dejan una pila en mitad de la tapa
  function despejar(nuevos, mapa) {
    const mias = new Set(nuevos.map((e) => e.id));
    const total = S.W * S.H;
    const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
    const estorbos = lista().filter((e) => !mias.has(e.id) && !e.oculto && !esASangre(e)).map((e) => ({ b: aabb(e), k: e.tipo === 'forma' ? 0.5 : 1 })).filter((x) => area(x.b) < total * 0.3);
    if (!estorbos.length && !mapa) return 0;
    const cuida = nuevos.length === 1 && nuevos[0].tipo === 'versiculo' ? 3 : 1;   // un versículo pisado no se lee
    const b = aabbDe(nuevos);
    const m = margenPx();
    const mio = Math.max(1, area(b));
    const [ex, ey] = [b.x0 < m || b.x1 > S.W - m ? [0] : null, b.y1 - b.y0 > S.H - 2 * m ? [0] : null];
    const pasos = (a, z, n) => Array.from({ length: n + 1 }, (_, i) => a + ((z - a) * i) / n);
    let mejor = null;
    for (const dy of ey || [0, ...pasos(m - b.y0, S.H - m - b.y1, 36)]) for (const dx of ex || [0, ...pasos(m - b.x0, S.W - m - b.x1, 8)]) {
      let coste = Math.hypot(dx / S.W, dy / S.H) * 0.35 + (dx ? 0.05 : 0);
      if (!esTapa(S.sup) && b.x0 + dx < S.W * 0.49 && b.x1 + dx > S.W * 0.51) coste += 1;   // a caballo del pliegue se lee mal
      if (mapa) coste += mapa((b.x0 + dx) / S.W, (b.y0 + dy) / S.H, (b.x1 + dx) / S.W, (b.y1 + dy) / S.H).dibujo * 1.8;
      let pisa = 0;
      for (const { b: o, k } of estorbos) pisa += (k * Math.max(0, Math.min(o.x1, b.x1 + dx) - Math.max(o.x0, b.x0 + dx)) * Math.max(0, Math.min(o.y1, b.y1 + dy) - Math.max(o.y0, b.y0 + dy))) / Math.min(mio, Math.max(1, area(o)));
      coste += pisa * cuida;
      if (!mejor || coste < mejor.coste - 1e-6) mejor = { coste, dx, dy, pisa };
    }
    if (!mejor || (!mejor.dx && !mejor.dy)) return mejor ? mejor.pisa : 0;
    for (const e of nuevos) { e.x += mejor.dx / S.W; e.y += mejor.dy / S.H; }
    recolocar(nuevos);
    colocarBarra();
    return mejor.pisa;
  }

  // Un versículo de tres líneas o más, ¿tiene alguna encima de un trazo del dibujo? Los cortos se quedan
  // grandes: caben arriba y unas estrellas detrás no estorban
  function tapaElDibujo(el, mapa) {
    const n = nodos.get(el.id);
    const lineas = [...n.children].map((t) => { const r = document.createRange(); r.selectNodeContents(t); return [...r.getClientRects()]; });
    if (lineas[0].length < 3) return false;
    const caja = n.getBoundingClientRect();
    const k = el.w / caja.width;   // de pantalla a fracción del ancho de la tapa
    const x = (px) => el.x + (px - caja.left - caja.width / 2) * k;
    const y = (py) => el.y + ((py - caja.top - caja.height / 2) * k * S.W) / S.H;
    return lineas.flat().some((l) => {
      const m = Math.ceil(l.width / (l.height * 1.5));
      return Array.from({ length: m }, (_, i) => mapa(x(l.left + (l.width * i) / m), y(l.top), x(l.left + (l.width * (i + 1)) / m), y(l.bottom)).dibujo).some((d) => d > 0.35);
    });
  }

  // El nombre y el año van una vez en la tapa. Un clic en otra versión de la bandeja viste el que ya está,
  // en su sitio; para tener dos, se arrastra
  const PROPS_TRAJE = ['familia', 'peso', 'estilo', 'mayus', 'espaciado', 'interlinea', 'tam', 'color', 'color2', 'ang', 'borde', 'sombra', 'halo', 'rellenoArte', 'ajustar', 'ajMin', 'ajMax'];
  function vestirElQueHay(nuevo) {
    if (!esTapa(S.sup) || nuevo.tipo !== 'texto') return null;
    const anio = (e) => e.tipo === 'texto' && !e.ligado && /^\d{4}$/.test((e.texto || '').trim());
    const igual = nuevo.ligado === 'nombre' ? (e) => e.tipo === 'texto' && e.ligado === 'nombre' : anio(nuevo) ? anio : null;
    const el = igual && (seleccion().find(igual) || lista().find((e) => igual(e) && !e.oculto && !e.bloqueado));
    if (!el) return null;
    // El tamaño del traje se ajusta al ancho que ya ocupa
    const k = Math.min(1, el.w / nuevo.w);
    for (const c of PROPS_TRAJE) if (nuevo[c] === undefined) delete el[c]; else el[c] = clonar(nuevo[c]);
    if (el.tam) el.tam *= k;
    S.sel = [el.id];
    render();
    anotar(0);
    avisoBreve(nuevo.ligado === 'nombre' ? 'Tu nombre cambió de letra' : 'El año cambió de letra', true, 4000);
    return el;
  }

  // Pieza de un kit: uno o varios elementos (agrupados). Un fondo va a sangre debajo de todo y
  // sustituye a los fondos a sangre que ya hubiera abajo (lienzo, obra o caja de color); cada vez
  // sale con otra semilla.
  function anadirKit(clave, donde) {
    terminarEdicion();
    const r = elementosKit(clave, { donde, pagina: !esTapa(S.sup), nombre: ctx.nombre, nuevoId: uid, proporcion: proporcionForma });
    if (!r) return null;
    if (!r.elementos.some((e) => e.grupo)) queSeLea(r.elementos);
    if (r.fondo) {
      const l = lista();
      let i = 0;
      while (i < l.length && esFondoKit(l[i])) i++;
      ponerLista([...r.elementos, ...l.slice(i)]);
    } else {
      const vestido = !donde && r.elementos.length === 1 ? vestirElQueHay(r.elementos[0]) : null;
      if (vestido) return vestido;
      lista().push(...r.elementos);
    }
    S.sel = r.elementos.map((e) => e.id);
    render();
    if (!donde && !r.fondo) despejar(r.elementos);
    for (const e of r.elementos) {
      const n = nodos.get(e.id);
      if (n) { n.classList.add('ed-entra'); setTimeout(() => n.classList.remove('ed-entra'), 520); }
    }
    confirmar();
    return r.elementos[0];
  }

  function anadir(clase, clave, donde) {
    if (clase === 'kit') return anadirKit(clave, donde);
    terminarEdicion();
    const el = nuevoDesde(clase, clave, donde);
    if (!el) return null;
    queSeLea([el]);
    lista().push(el);
    S.sel = [el.id];
    render();
    const mapa = clase === 'versiculo' ? mapaVigente() : null;
    if (!donde && !esASangre(el)) {
      const pisa = despejar([el], mapa);
      // Si ni moviéndolo deja de pisar otra pieza, se estrecha: un versículo se acomoda en más líneas
      if (clase === 'versiculo' && pisa > 0.02) {
        el.w *= 0.8;
        render();
        despejar([el], mapa);
      }
      // Y si lo que pisa es el dibujo de la portada, se achica un poco, dos veces como mucho
      for (let i = 0; mapa && i < 2 && tapaElDibujo(el, mapa); i++) {
        el.tam = Math.max(Math.min(el.tam, 0.0185), el.tam * 0.87);
        render();
        despejar([el], mapa);
      }
    }
    if (mapa && !ctx.estampa) letraSobre(el, mapa);   // en tela y cuero el color es el de la lámina
    const n = nodos.get(el.id);
    if (n) {
      n.classList.add('ed-entra');
      setTimeout(() => n.classList.remove('ed-entra'), 520);
    }
    confirmar();
    return el;
  }

  function anadirImagen(src, ar, donde, assetId, px) {
    if (!srcValido(src)) return null;
    let i = S.imagenes.findIndex((m) => m.src === src);
    if (i < 0) { S.imagenes.unshift({ src, ar: ar || 1, assetId: assetId || null, px: px || null }); i = 0; if (S.imagenes.length > 12) S.imagenes.length = 12; }
    else if (assetId && !S.imagenes[i].assetId) { S.imagenes[i].assetId = assetId; S.imagenes[i].px = px || null; }
    const el = anadir('imagen', String(i), donde);
    if (S.pestana[clavePestana()] === 'imagenes') pintarBandeja();
    return el;
  }

  // Un SVG es un dibujo sin tamaño fijo: se convierte en una imagen de 2400 px de lado mayor
  async function svgAImagen(archivo) {
    const url = URL.createObjectURL(archivo);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      const w0 = img.naturalWidth || 1200;
      const h0 = img.naturalHeight || 1200;
      const k = 2400 / Math.max(w0, h0);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w0 * k));
      c.height = Math.max(1, Math.round(h0 * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      return blob ? new File([blob], 'dibujo.png', { type: 'image/png' }) : archivo;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function subir(archivos, donde) {
    for (let a of archivos) {
      if (!/^image\//.test(a.type)) continue;
      try {
        if (/svg/.test(a.type)) a = await svgAImagen(a);
        // La copia ligera va en el diseño y se ve en pantalla; la maestra, a resolución de imprenta,
        // se guarda aparte en este navegador y viaja con el pedido por su assetId.
        const [r, maestra] = await Promise.all([reducirImagen(a), procesarImagenUsuario(a).catch(() => null)]);
        anadirImagen(r.src, r.ar, donde, maestra ? maestra.assetId : null, maestra ? [maestra.anchoPx, maestra.altoPx] : null);
      } catch { /* archivo ilegible: se ignora */ }
    }
  }

  // Otra foto en el mismo marco: conserva sitio, tamaño y forma; el encuadre empieza de nuevo
  async function cambiarFoto(id, a) {
    if (!a || !/^image\//.test(a.type)) return;
    try {
      if (/svg/.test(a.type)) a = await svgAImagen(a);
      const [r, maestra] = await Promise.all([reducirImagen(a), procesarImagenUsuario(a).catch(() => null)]);
      if (!srcValido(r.src)) return;
      cambiar([id], (el) => {
        el.src = r.src;
        for (const k of ['assetId', 'px', 'ar', 'recorte', 'encuadre']) delete el[k];
        if (maestra) { el.assetId = maestra.assetId; el.px = [maestra.anchoPx, maestra.altoPx]; }
        el.ar = +r.ar.toFixed(4);
      }, 0);
    } catch { /* archivo ilegible: se queda la de antes */ }
  }

  function copias(els, salto) {
    const grupos = new Map();
    return els.map((e) => {
      const c = clonar(e);
      c.id = uid();
      if (c.grupo) { if (!grupos.has(c.grupo)) grupos.set(c.grupo, 'g' + uid()); c.grupo = grupos.get(c.grupo); }
      c.x = limitar(c.x + salto, 0, 1);
      c.y = limitar(c.y + salto * (S.W / S.H || 1), 0, 1);
      delete c.bloqueado;
      return c;
    });
  }

  function duplicar() {
    const els = seleccion();
    if (!els.length) return;
    const nuevos = copias(els, 0.035);
    lista().push(...nuevos);
    S.sel = nuevos.map((e) => e.id);
    render();
    confirmar();
  }

  function borrar() {
    const ids = new Set(seleccion().filter((e) => !e.bloqueado).map((e) => e.id));
    if (!ids.size) return;
    ponerLista(lista().filter((e) => !ids.has(e.id)));
    S.sel = S.sel.filter((id) => !ids.has(id));
    render();
    confirmar();
  }

  function capa(alFrente) {
    const ids = new Set(S.sel);
    const dentro = lista().filter((e) => ids.has(e.id));
    const fuera = lista().filter((e) => !ids.has(e.id));
    ponerLista(alFrente ? [...fuera, ...dentro] : [...dentro, ...fuera]);
    render();
    confirmar();
  }

  function aplicar(fn, filtro) {
    const els = seleccion().filter((e) => !e.bloqueado && (!filtro || filtro(e)));
    if (!els.length) return;
    els.forEach(fn);
    render();
    confirmar();
  }

  function alinear(modo) {
    const els = seleccion().filter((e) => !e.bloqueado);
    if (!els.length) return;
    const us = unidades(els);
    const ref = us.length > 1 ? aabbDe(els) : { x0: 0, x1: S.W, y0: 0, y1: S.H };
    for (const u of us) {
      const b = aabbDe(u);
      let dx = 0;
      let dy = 0;
      if (modo === 'izq') dx = ref.x0 - b.x0;
      else if (modo === 'centro') dx = (ref.x0 + ref.x1) / 2 - (b.x0 + b.x1) / 2;
      else if (modo === 'der') dx = ref.x1 - b.x1;
      else if (modo === 'arriba') dy = ref.y0 - b.y0;
      else if (modo === 'medio') dy = (ref.y0 + ref.y1) / 2 - (b.y0 + b.y1) / 2;
      else if (modo === 'abajo') dy = ref.y1 - b.y1;
      for (const e of u) { e.x += dx / S.W; e.y += dy / S.H; }
    }
    render();
    confirmar();
  }

  function distribuir(eje) {
    const us = unidades(seleccion().filter((e) => !e.bloqueado)).map((u) => ({ u, b: aabbDe(u) }));
    if (us.length < 3) return;
    const k0 = eje === 'h' ? 'x0' : 'y0';
    const k1 = eje === 'h' ? 'x1' : 'y1';
    us.sort((a, b) => a.b[k0] + a.b[k1] - (b.b[k0] + b.b[k1]));
    const total = us[us.length - 1].b[k1] - us[0].b[k0];
    const ocupado = us.reduce((s, x) => s + (x.b[k1] - x.b[k0]), 0);
    const hueco = (total - ocupado) / (us.length - 1);
    let pos = us[0].b[k0];
    for (const x of us) {
      const d = pos - x.b[k0];
      for (const e of x.u) { if (eje === 'h') e.x += d / S.W; else e.y += d / S.H; }
      pos += x.b[k1] - x.b[k0] + hueco;
    }
    render();
    confirmar();
  }

  // ----- edición de texto -----
  function editar(id) {
    const el = porId(id);
    if (!el || el.tipo !== 'texto' || el.bloqueado) return;
    terminarEdicion();
    S.sel = [id];
    S.editando = id;
    const n = nodos.get(id);
    const t = n.firstElementChild;
    n.classList.add('ed-editando');
    t.textContent = textoDe(el, ctx);
    vestirTexto(t, el, ctx, true, lista());
    t.contentEditable = 'true';
    try { t.contentEditable = 'plaintext-only'; } catch { /* navegadores sin plaintext-only */ }
    t.spellcheck = false;
    t.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(t);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    pintarMarco();
    pintarBarra();
  }

  function terminarEdicion(cancelar) {
    const id = S.editando;
    if (!id) return;
    S.editando = null;
    const el = porId(id);
    const n = nodos.get(id);
    if (!n) return;
    const t = n.firstElementChild;
    const texto = leerTexto(t).replace(/ /g, ' ').replace(/\n+$/, '').slice(0, 240);
    t.contentEditable = 'false';
    t.blur();
    n.classList.remove('ed-editando');
    n._firma = null;
    if (el && !cancelar && texto !== textoDe(el, ctx)) {
      if (el.ligado === 'nombre' && op.alEditarLigado) {
        el.texto = texto;
        op.alEditarLigado('nombre', texto);
        ctx = ctxVivo();
      } else {
        const clave = el.ligado;
        delete el.ligado;
        el.texto = texto;
        if (clave && op.alEditarLigado) op.alEditarLigado(clave, texto);
      }
      if (!texto.trim()) {
        ponerLista(lista().filter((e) => e.id !== id));
        S.sel = [];
      }
      render();
      confirmar();
    } else {
      render();
    }
  }

  // ----- plantillas y fondo -----
  function aplicarPlantilla(id, k = 0) {
    const P = PLANTILLAS.find((p) => p.id === id);
    if (!P) return;
    const V = versionPlantilla(P, k);
    asentar();
    terminarEdicion();
    confirmar(true);
    const grupos = new Map();
    const sinVenta = avisoVenta(V.elementos);
    // El lomo y la contratapa siguen a la plantilla mientras nadie les haya elegido otro color
    const deAntes = PLANTILLAS.find((p) => p.id === S.creditoPlantilla?.id);
    if (['fondo', deAntes?.contra].includes(materia.contra())) materia.fijar({ contra: P.contra }, 'externa');
    S.creditoPlantilla = { id: P.id, k, nombre: P.nombre, lineas: creditoPlantilla(P, k), sinVenta };
    S.datos.portada = V.elementos.map((e, i) => {
      const c = clonar(e);
      c.id = uid();
      c.z = i;
      if (c.grupo) { if (!grupos.has(c.grupo)) grupos.set(c.grupo, 'g' + uid()); c.grupo = grupos.get(c.grupo); }
      return c;
    });
    S.sel = [];
    const f = { ...V.fondo };
    // Sobre tela o cuero no se imprimen fotos ni dibujos a color: una plantilla que los lleva pasa la tapa a mate
    if (materia.estampada() && V.elementos.some((e) => e.tipo === 'imagen' || e.tipo === 'lienzo')) materia.fijar({ materiales: { acabado: 'mate' } }, 'externa');
    if (op.alAplicarFondo) { S.saltando = true; try { op.alAplicarFondo(f); } finally { S.saltando = false; } } else { S.fondoPropio = f; S.propio = true; pintarPropio(); }
    ctx = ctxVivo();
    if (S.sup !== 'portada') cambiarSuperficie('portada'); else render();
    cajaSup.classList.remove('ed-cambia');
    void cajaSup.offsetWidth;
    cajaSup.classList.add('ed-cambia');
    confirmar();
    pintarCredito();
  }

  // Autor y obra de la plantilla elegida, en una cartela sobre la mesa. No se imprime en la agenda. El
  // crédito va entero, sin recortar: varias licencias piden la línea exacta
  // Sale de las obras que hay de verdad en la portada, no solo de la plantilla: así también lo lleva un
  // diseño guardado que se vuelve a abrir. Las licencias CC BY piden decir si la imagen se cambió
  function creditoVivo() {
    const atras = S.sup === 'contraportada';
    const els = S.datos[atras ? 'contraportada' : 'portada'].filter((e) => !e.oculto);
    const c = atras ? null : S.creditoPlantilla;
    const P = c && PLANTILLAS.find((p) => p.id === c.id);
    const lineas = [...new Set([...artesDe(els).map((id) => creditoObra(OBRAS[id])).filter(Boolean), ...((P && P.credito) || [])])];
    const cambiada = els.some((e) => e.arte && OBRAS[e.arte] && /^CC BY/i.test(OBRAS[e.arte].licencia || '') && (e.filtro || Object.keys(e.ajustes || {}).length > 0));
    return { id: c ? c.id : '', nombre: c ? c.nombre : atras ? 'Imagen de tu contraportada' : 'Imagen de tu portada', lineas, cambiada, sinVenta: avisoVenta(els) };
  }
  let creditoEscrito = null;
  function revisarCredito() { if (JSON.stringify(creditoVivo()) !== creditoEscrito) pintarCredito(); }
  function pintarCredito() {
    const c = creditoVivo();
    creditoEscrito = JSON.stringify(c);
    const vale = c.lineas.length > 0;
    cartela.dataset.vacia = vale ? '' : '1';
    cartela.innerHTML = vale ? `<b>${esc(tituloCartela(c.id) || c.nombre)}</b>` + c.lineas.map((l) => `<span>${esc(l)}</span>`).join('') + (c.cambiada ? '<span>Imagen adaptada</span>' : '')
      + (c.sinVenta === 'pendiente' ? '<span class="ed-sin-venta ed-pendiente">Vista previa · licencia pendiente: esta foto es de pago, su licencia no se ha comprado y no se puede pedir.</span>'
        : c.sinVenta ? '<span class="ed-sin-venta">Solo para ver: esta foto es de un parque nacional y todavía no se puede pedir.</span>' : '')
      + '<a class="ed-creditos" href="/creditos" target="_blank" rel="noopener">Créditos y licencias</a>' : '';
    medir();
    marcarPlantilla();
  }
  // Muchas plantillas se llaman como su formato («A sangre», «Con franja»): en la cartela dice más la colección
  const tituloCartela = (id) => { const P = PLANTILLAS.find((p) => p.id === id); return P && (P.coleccion && familiaDe(P.coleccion) !== 'efe' ? P.coleccion : P.nombre); };
  // Lo decide medir(), que es quien reparte el sitio
  function colocarCartela() {
    cartela.hidden = !S.cartela;
    raiz.classList.toggle('ed-con-pie', S.cartela === 'pie');
    cartela.classList.toggle('ed-cartela-pie', S.cartela === 'pie');
    cartela.style.width = S.cartela === 'lado' ? Math.min(184, Math.round((mesa.clientWidth - S.W) / 2 - 30)) + 'px' : '';
  }

  // ----- barra contextual -----
  const fichas = () => {
    const p = ctx.paleta;
    return [['tono0', p.tonos[0]], ['tono1', p.tonos[1]], ['tono2', p.tonos[2]], ['tono3', p.tonos[3]], ['tono4', p.tonos[4]],
      ['fondo', p.fondo], ['acento', p.acento], ['tinta', TINTA], ['papel', PAPEL], ['oro', ORO]];
  };
  const muestras = (atributo, actual, conNinguno) => (conNinguno ? `<button type="button" class="ed-color ed-ninguno" ${atributo}="" aria-label="Ninguno" title="Ninguno" aria-pressed="${!actual}"></button>` : '')
    + fichas().map(([k, v]) => `<button type="button" class="ed-color" ${atributo}="${k}" aria-label="${NOMBRES_COLOR[k]}" title="${NOMBRES_COLOR[k]}" aria-pressed="${k === actual}" style="background:${v}"></button>`).join('');

  // Puntos por pulgada con que saldría impresa una imagen a su tamaño actual (0 si no se sabe)
  function pppDe(el) {
    if (!Array.isArray(el.px) || !(el.px[0] > 0) || !(el.px[1] > 0)) return 0;
    const mm = anchoMM(S.sup);
    const anchoVisto = Math.max(el.w * mm, (el.h || el.w) * mm * (el.px[0] / el.px[1]));
    return Math.round(el.px[0] / (anchoVisto / 25.4));
  }

  // La barra dice qué se puede hacer con lo elegido, siete botones como mucho. Lo demás está en «Más»
  let barraEscrita = '';
  function pintarBarra() {
    const els = seleccion();
    if (biblia && raiz.classList.contains('ed-leyendo')) { biblia.refrescar(); prepararMapa(); }
    raiz.classList.toggle('ed-con-barra', els.length > 0 && S.W > 0);
    if (!els.length || !S.W) { barra.hidden = true; barraEscrita = ''; filaBarra.innerHTML = ''; if (taller) taller.refrescar(); return; }
    const bt = (accion, etiqueta, dentro, extra = '') => `<button type="button" class="ed-bt" data-accion="${accion}" aria-label="${etiqueta}" title="${etiqueta}" ${extra}>${dentro}</button>`;
    const bv = (tipo, etiqueta, dentro, extra = '') => `<button type="button" class="ed-bt ed-bt-texto" data-taller="${tipo}" aria-haspopup="dialog" aria-expanded="false" title="${etiqueta}" ${extra}>${dentro}</button>`;
    const p = [];
    if (manos && manos.encuadrando()) {
      p.push('<span class="ed-barra-nota">Arrastra la foto</span>', bt('foto-lejos', 'Alejar la foto', icono('menos')), bt('foto-cerca', 'Acercar la foto', icono('mas')), '<i class="ed-sep"></i>',
        '<button type="button" class="ed-bt ed-bt-texto" data-accion="foto-cancelar">Cancelar</button>', '<button type="button" class="ed-bt ed-bt-texto ed-bt-listo" data-accion="foto-lista">Listo</button>');
    } else if (els.every((e) => e.bloqueado)) {
      p.push('<button type="button" class="ed-bt ed-bt-texto" data-accion="bloquear">Desbloquear</button>', bt('mas', 'Más opciones', icono('puntos')));
    } else {
      const textos = els.every(esTexto);
      const fotos = els.every((e) => e.tipo === 'imagen');
      const varias = els.length > 1;
      const unGrupo = varias && !!els[0].grupo && els.every((e) => e.grupo === els[0].grupo);
      if (els.some(conColor) && !ctx.estampa) {
        const ref = els.find((e) => e.tipo === 'forma') || els.find(conColor);
        const c = relleno(ref, ctx, ref.color === 'auto' ? autoDe(ref, lista(), ctx) : null);
        p.push(`<button type="button" class="ed-bt" data-taller="color" aria-haspopup="dialog" aria-expanded="false" aria-label="Color" title="Color"><i class="ed-gota" style="background:${c.css}"></i></button>`);
      }
      if (textos) {
        const f = tipografia(els[0]);
        p.push(bv('letra', 'Tipo de letra', `<span class="ed-bt-corto">${f.id === 'archivo' ? f.nombre : FAMILIAS[f.id].nombre}</span>`));
        if (taller && !varias) p.push(bv('ajustar', 'Tamaño: desliza para cambiarlo', taller.letrero('tam', taller.valor('tam')), 'data-desliza="tam" aria-label="Tamaño"'));
      }
      if (fotos && !varias && !els[0].mosaico && !ctx.estampa) p.push('<button type="button" class="ed-bt ed-bt-texto" data-accion="encuadrar" title="Acomodar la foto en su marco">Encuadrar</button>');
      const mismo = !varias || textos || fotos;
      const vers = versiculoElegido();
      if (mismo && !(fotos && ctx.estampa) && els[0].tipo !== 'modulo' && !(vers && S.estrecho)) p.push(bv('variar', 'Otras versiones de esta pieza', 'Variar'));
      if (vers) p.push(`<button type="button" class="ed-bt ed-bt-libro" data-accion="biblia" aria-label="Cambiar el versículo o la versión" title="Cambiar el versículo o la versión">${icono('t-biblia')}</button>`);
      if (varias && !textos) p.push(bv('alinear', 'Alinear y repartir', 'Alinear'));
      // Los ajustes de un versículo, y en el celular los de cualquier texto, están en su tamaño y en «Más»
      if (mismo && !vers && !(textos && S.estrecho)) p.push(bv('ajustar', 'Sombra, contorno, luz, giro…', 'Ajustar'));
      const ppp = fotos && !varias ? pppDe(els[0]) : 0;
      if (ppp && ppp < 200) p.push(`<span class="ed-aviso-ppp" title="Impresa a este tamaño se verá borrosa. Hazla más pequeña o sube una foto más grande.">Poca resolución: ${ppp} ppp</span>`);
      p.push('<i class="ed-sep"></i>');
      if (varias) p.push(unGrupo ? bt('desagrupar', 'Desagrupar', icono('desagrupar')) : bt('agrupar', 'Agrupar', icono('agrupar')));
      else if (!textos && !esASangre(els[0])) p.push(bt('duplicar', 'Duplicar', icono('duplicar')));
      p.push(bt('borrar', 'Borrar', icono('borrar')), bt('mas', 'Más opciones', icono('puntos'), 'aria-haspopup="menu"'));
    }
    const h = p.join('');
    if (h !== barraEscrita) { barraEscrita = h; filaBarra.innerHTML = h; }
    barra.hidden = false;
    colocarBarra();
    if (taller) taller.refrescar();
  }

  function colocarBarra() {
    if (barra.hidden || !seleccion().length) return;
    if (S.estrecho) { barra.style.left = ''; barra.style.top = ''; return; }
    const b = aabbDe(seleccion());
    const rs = superficieEl.getBoundingClientRect();
    const re = escenario.getBoundingClientRect();
    const ancho = barra.offsetWidth;
    const alto = filaBarra.offsetHeight;
    const ox = rs.left - re.left;
    const oy = rs.top - re.top;
    // Por encima de la lista de partes, que vive al pie de la mesa
    const suelo = re.height - 62;
    let x = ox + (b.x0 + b.x1) / 2 - ancho / 2;
    let y = oy + b.y0 - alto - 46;
    if (y < 58) y = oy + b.y1 + 22;
    if (y + alto > suelo) y = Math.max(58, suelo - alto);
    x = limitar(x, 8, Math.max(8, re.width - ancho - 8));
    barra.style.left = Math.round(x) + 'px';
    barra.style.top = Math.round(y) + 'px';
    if (taller) taller.colocar();
  }

  // ----- panel de ajustes -----
  const seccion = (t, dentro) => `<section class="ed-aj-sec"><h4>${t}</h4>${dentro}</section>`;
  const campo = (id, etiqueta, valor, unidad, paso = 1) => `<label class="ed-campo"><span>${etiqueta}</span><input type="number" inputmode="decimal" data-campo="${id}" step="${paso}" value="${valor}"><i>${unidad}</i></label>`;
  const desl = (id, etiqueta, valor, min, max, sufijo = '') => `<label class="ed-desl"><span>${etiqueta}</span><input type="range" data-campo="${id}" min="${min}" max="${max}" step="1" value="${valor}"><output>${valor}${sufijo}</output></label>`;
  const btIcono = (atributo, valor, etiqueta, ic, extra = '') => `<button type="button" class="ed-bt" ${atributo}="${valor}" aria-label="${etiqueta}" title="${etiqueta}" ${extra}>${icono(ic)}</button>`;
  const mm = (v) => Math.round(v * 10) / 10;

  function valoresDe(el) {
    const A = anchoMM(S.sup);
    const v = { x: mm(el.x * A), y: mm(el.y * 210), w: mm(el.w * A), rot: Math.round(el.rot || 0) };
    v.h = mm((el.h != null ? el.h : (nodos.get(el.id) ? nodos.get(el.id).offsetHeight / (S.W || 1) : 0)) * A);
    return v;
  }

  function pintarAjustes() {
    q('.ed-historial [data-accion="ajustes"]').setAttribute('aria-pressed', String(S.ajustes));
    escenario.classList.toggle('ed-con-ajustes', S.ajustes);
    if (!S.ajustes) { panelAj.hidden = true; return; }
    if (panelAj.contains(document.activeElement) && document.activeElement.matches('input') && S.ajustando) return;
    const els = seleccion();
    const uno = els.length === 1 ? els[0] : null;
    let h = `<div class="ed-aj-cab"><b>Medidas y capas</b><button type="button" class="ed-bt" data-accion="ajustes" aria-label="Cerrar ajustes">${icono('cerrar')}</button></div><div class="ed-aj-cuerpo">`;
    if (els.length) {
      const e0 = els[0];
      if (uno) {
        const v = valoresDe(uno);
        h += seccion('Posición y tamaño', `<div class="ed-campos-aj">${campo('x', 'X', v.x, 'mm')}${campo('y', 'Y', v.y, 'mm')}${campo('w', 'Ancho', v.w, 'mm')}${esTexto(uno) ? '' : campo('h', 'Alto', v.h, 'mm')}${campo('rot', 'Giro', v.rot, '°')}</div>`);
      }
      h += seccion('Alinear y ordenar', `<div class="ed-fila-herr">${[['izq', 'a-izq', 'Alinear a la izquierda'], ['centro', 'a-centro', 'Centrar en horizontal'], ['der', 'a-der', 'Alinear a la derecha'], ['arriba', 'a-arriba', 'Alinear arriba'], ['medio', 'a-medio', 'Centrar en vertical'], ['abajo', 'a-abajo', 'Alinear abajo']].map(([k, ic, n]) => btIcono('data-alinear', k, n, ic)).join('')}</div>`
        + `<div class="ed-fila-herr">${btIcono('data-distribuir', 'h', 'Repartir en horizontal', 'd-h', unidades(els).length < 3 ? 'disabled' : '')}${btIcono('data-distribuir', 'v', 'Repartir en vertical', 'd-v', unidades(els).length < 3 ? 'disabled' : '')}<i class="ed-sep"></i>`
        + `${btIcono('data-accion', 'frente', 'Traer al frente', 'frente')}${btIcono('data-accion', 'atras', 'Enviar atrás', 'atras')}<i class="ed-sep"></i>${btIcono('data-voltear', 'h', 'Voltear en horizontal', 'v-h')}${btIcono('data-voltear', 'v', 'Voltear en vertical', 'v-v')}</div>`);
      let aspecto = desl('opacidad', 'Opacidad', Math.round((e0.opacidad == null ? 1 : e0.opacidad) * 100), 10, 100, ' %');
      const conRadio = els.some((e) => e.tipo === 'imagen' || (e.tipo === 'forma' && FORMAS[e.forma] && FORMAS[e.forma].libre && !FORMAS[e.forma].clase));
      if (conRadio) { const r0 = els.find((e) => e.tipo === 'imagen' || e.tipo === 'forma'); aspecto += desl('radio', 'Esquinas', Math.round(((r0.radio || 0) / (Math.min(r0.w, r0.h || r0.w) / 2 || 1)) * 100), 0, 100, ' %'); }
      if (els.some((e) => e.tipo !== 'modulo')) {
        aspecto += desl('sombra', 'Sombra', Math.round((e0.sombra || 0) * 1000), 0, 30);
        aspecto += desl('borde', 'Contorno', Math.round(((e0.borde && e0.borde.g) || 0) * 1000), 0, 20);
        if (e0.borde && e0.borde.g > 0) aspecto += `<div class="ed-colores ed-colores-aj">${muestras('data-borde-color', e0.borde.color || 'tinta')}</div>`;
      }
      if (els.some(conColor)) {
        aspecto += `<span class="ed-aj-rot">Degradado hacia</span><div class="ed-colores ed-colores-aj">${muestras('data-color2', e0.color2 || '', true)}</div>`;
        if (e0.color2) aspecto += desl('ang', 'Ángulo', Math.round(e0.ang == null ? 180 : e0.ang), 0, 360, '°');
      }
      h += seccion('Aspecto', aspecto);
      if (els.every(esTexto)) {
        const f = tipografia(e0);
        h += seccion('Texto', `<div class="ed-fila-herr">${btIcono('data-alin', 'izq', 'Alinear a la izquierda', 'izq', `aria-pressed="${(e0.alin || 'izq') === 'izq'}"`)}${btIcono('data-alin', 'centro', 'Centrar', 'centro', `aria-pressed="${e0.alin === 'centro'}"`)}${btIcono('data-alin', 'der', 'Alinear a la derecha', 'der', `aria-pressed="${e0.alin === 'der'}"`)}<i class="ed-sep"></i><button type="button" class="ed-bt" data-accion="mayus" aria-pressed="${!!e0.mayus}" aria-label="Mayúsculas" title="Mayúsculas"><b class="ed-aa">AA</b></button></div>`
          + desl('interlinea', 'Interlineado', Math.round((e0.interlinea || f.alto) * 100), 80, 220, ' %') + desl('espaciado', 'Espaciado', Math.round((e0.espaciado || 0) * 100), -10, 60));
      }
      h += `<div class="ed-fila-herr ed-aj-pie">${btIcono('data-accion', 'bloquear', e0.bloqueado ? 'Desbloquear' : 'Bloquear', e0.bloqueado ? 'candado' : 'abierto', `aria-pressed="${!!e0.bloqueado}"`)}${btIcono('data-accion', 'duplicar', 'Duplicar', 'duplicar')}${btIcono('data-accion', 'borrar', 'Borrar', 'borrar')}</div>`;
    } else {
      h += '<p class="ed-aj-nota">Selecciona un elemento para cambiar su posición, su aspecto y sus efectos.</p>';
    }
    h += seccion('Capas', '<div class="ed-capas">' + lista().slice().reverse().map((e) => `<div class="ed-capa-fila" data-capa="${e.id}" aria-selected="${S.sel.includes(e.id)}"><i class="ed-capa-asa" aria-hidden="true">${icono('asa')}</i><span class="ed-capa-n">${esc(nombreDe(e))}</span>`
      + `<button type="button" class="ed-bt" data-ojo="${e.id}" aria-label="${e.oculto ? 'Mostrar' : 'Ocultar'}" title="${e.oculto ? 'Mostrar' : 'Ocultar'}" aria-pressed="${!!e.oculto}">${icono(e.oculto ? 'ojo-no' : 'ojo')}</button>`
      + `<button type="button" class="ed-bt" data-cand="${e.id}" aria-label="${e.bloqueado ? 'Desbloquear' : 'Bloquear'}" title="${e.bloqueado ? 'Desbloquear' : 'Bloquear'}" aria-pressed="${!!e.bloqueado}">${icono(e.bloqueado ? 'candado' : 'abierto')}</button></div>`).join('') + '</div>');
    const arriba = panelAj.querySelector('.ed-aj-cuerpo') ? panelAj.querySelector('.ed-aj-cuerpo').scrollTop : 0;
    panelAj.innerHTML = h + '</div>';
    panelAj.hidden = false;
    panelAj.querySelector('.ed-aj-cuerpo').scrollTop = arriba;
  }

  // Tras un arrastre en la superficie, los campos numéricos siguen al elemento
  function sincronizarAjustes() {
    if (!S.ajustes || panelAj.hidden) return;
    const els = seleccion();
    if (els.length !== 1) return;
    const v = valoresDe(els[0]);
    for (const k of ['x', 'y', 'w', 'h', 'rot']) {
      const c = panelAj.querySelector(`[data-campo="${k}"]`);
      if (c && c !== document.activeElement) c.value = v[k];
    }
  }

  function aplicarCampo(c, valor) {
    const els = seleccion().filter((e) => !e.bloqueado);
    const A = anchoMM(S.sup);
    for (const e of els) {
      const f = e.tipo === 'forma' ? FORMAS[e.forma] : null;
      if (c === 'x') e.x = valor / A;
      else if (c === 'y') e.y = valor / 210;
      else if (c === 'w') { const w = Math.max(0.01, valor / A); if (f && !f.libre) e.h = w / f.ar; else if (e.tam != null && !esTexto(e)) e.tam *= w / e.w; e.w = w; }
      else if (c === 'h' && e.h != null) { const hh = Math.max(0.004, valor / A); if (f && !f.libre) e.w = hh * f.ar; e.h = hh; }
      else if (c === 'rot') e.rot = ((((+valor || 0) + 540) % 360) - 180);
      else if (c === 'opacidad') { if (valor >= 100) delete e.opacidad; else e.opacidad = valor / 100; }
      else if (c === 'radio' && (e.tipo === 'imagen' || (f && f.libre && !f.clase))) { e.radio = (valor / 100) * (Math.min(e.w, e.h || e.w) / 2); if (e.tipo === 'imagen' && e.mascara !== 'rect' && e.mascara !== 'redondo') e.mascara = 'rect'; }
      else if (c === 'sombra' && e.tipo !== 'modulo') { if (valor <= 0) delete e.sombra; else e.sombra = valor / 1000; }
      else if (c === 'borde' && e.tipo !== 'modulo') { if (valor <= 0) delete e.borde; else e.borde = { g: valor / 1000, color: (e.borde && e.borde.color) || 'tinta' }; }
      else if (c === 'ang') e.ang = valor;
      else if (c === 'trazo' && e.tipo === 'forma') e.trazo = valor / 1000;
      else if (/^(brillo|contraste|saturacion)$/.test(c) && e.tipo === 'imagen') {
        const a = { ...(e.ajustes || {}) };
        if (Math.abs(valor - 100) < 0.5) delete a[c]; else a[c] = valor / 100;
        if (Object.keys(a).length) e.ajustes = a; else delete e.ajustes;
      }
      else if (c === 'interlinea' && esTexto(e)) e.interlinea = valor / 100;
      else if (c === 'espaciado' && esTexto(e)) { if (!valor) delete e.espaciado; else e.espaciado = valor / 100; }
    }
    for (const e of els) { const n = nodos.get(e.id); if (n) { colocar(n, e); contenido(n, e, ctx, 0, lista()); } }
    pintarMarco();
  }

  oir(panelAj, 'input', (ev) => {
    const c = ev.target.closest('[data-campo]');
    if (!c) return;
    const v = parseFloat(c.value);
    if (Number.isNaN(v)) return;
    S.ajustando = true;
    aplicarCampo(c.dataset.campo, v);
    const out = c.parentNode.querySelector('output');
    if (out) out.textContent = c.value + (out.textContent.replace(/^-?[\d.,]+/, ''));
  });
  oir(panelAj, 'change', (ev) => {
    const c = ev.target.closest('[data-campo]');
    if (!c) return;
    S.ajustando = false;
    confirmar();
    if (c.type === 'range') { pintarAjustes(); pintarBarra(); }
  });
  oir(panelAj, 'keydown', (ev) => { if (ev.target.matches('input')) { ev.stopPropagation(); if (ev.key === 'Enter') ev.target.blur(); } });

  // Capas: clic para seleccionar y arrastre para reordenar
  oir(panelAj, 'pointerdown', (ev) => {
    const fila = ev.target.closest('.ed-capa-fila');
    if (!fila || ev.target.closest('button') || ev.button > 0) return;
    ev.preventDefault();
    const todas = [...panelAj.querySelectorAll('.ed-capa-fila')];
    const i0 = todas.indexOf(fila);
    const alto = fila.offsetHeight + 2;
    const y0 = ev.clientY;
    let destino = i0;
    let movido = false;
    gesto(ev, (e) => {
      const dy = e.clientY - y0;
      if (!movido && Math.abs(dy) < 4) return;
      movido = true;
      fila.classList.add('ed-capa-viaja');
      destino = limitar(Math.round(i0 + dy / alto), 0, todas.length - 1);
      fila.style.transform = `translateY(${dy}px)`;
      todas.forEach((f, i) => { if (f !== fila) f.style.transform = i0 < destino && i > i0 && i <= destino ? `translateY(${-alto}px)` : i0 > destino && i < i0 && i >= destino ? `translateY(${alto}px)` : ''; });
    }, () => {
      const id = fila.dataset.capa;
      if (!movido) {
        const el = porId(id);
        if (el) seleccionar(ev.shiftKey ? [...new Set([...S.sel, ...miembros(el)])] : miembros(el));
        enfocar();
        return;
      }
      const orden = lista().slice().reverse();
      const [m] = orden.splice(i0, 1);
      orden.splice(destino, 0, m);
      ponerLista(orden.reverse());
      render();
      confirmar();
    });
  });

  // ----- menú contextual -----
  function abrirMenu(x, y) {
    const els = seleccion();
    if (!els.length) return;
    const bloqueados = els.every((e) => e.bloqueado);
    const it = (accion, texto, atajo = '', extra = '') => `<button type="button" role="menuitem" data-accion="${accion}" ${extra}><span>${texto}</span><kbd>${atajo}</kbd></button>`;
    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
    const cliente = els.length === 1 && els[0].tipo === 'imagen' && !els[0].arte;
    menu.innerHTML = (bloqueados ? '' : it('duplicar', 'Duplicar', mod + 'D') + (cliente ? it('cambiar-foto', 'Cambiar la foto') : '') + (versiculoElegido() ? it('biblia', 'Cambiar versículo o versión') + (S.estrecho ? it('taller-variar', 'Variar') : '') : '') + ((S.estrecho && els.every(esTexto)) || versiculoElegido() ? it('taller-ajustar', 'Ajustar') : '') + it('copiar-estilo', 'Copiar estilo') + it('pegar-estilo', 'Pegar estilo', '', S.estilo ? '' : 'disabled')
      + '<i></i>' + it('frente', 'Traer al frente') + it('atras', 'Enviar atrás') + '<i></i>')
      + it('bloquear', bloqueados ? 'Desbloquear' : 'Bloquear') + (bloqueados ? '' : it('borrar', 'Borrar', 'Supr')) + '<i></i>' + it('ajustes', 'Medidas y capas');
    menu.hidden = false;
    const re = escenario.getBoundingClientRect();
    menu.style.left = limitar(x - re.left, 6, re.width - menu.offsetWidth - 6) + 'px';
    menu.style.top = limitar(y - re.top, 6, re.height - menu.offsetHeight - 6) + 'px';
  }
  const cerrarMenu = () => { menu.hidden = true; };

  oir(capaEl, 'contextmenu', (ev) => {
    const n = ev.target.closest('.ed-el');
    if (!n || S.editando) return;
    ev.preventDefault();
    const el = porId(n.dataset.id);
    if (!el) return;
    if (!S.sel.includes(el.id)) seleccionar(miembros(el));
    abrirMenu(ev.clientX, ev.clientY);
  });

  // ----- ayuda -----
  function pintarAyuda() {
    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
    fichaAyuda.innerHTML = `<div class="ed-aj-cab"><b>Ayuda</b><button type="button" class="ed-bt" data-accion="ayuda" aria-label="Cerrar ayuda">${icono('cerrar')}</button></div>
      <ol class="ed-consejos">${(S.estrecho
        ? ['Toca una pieza para elegirla y arrástrala. Con dos dedos la agrandas y la giras a la vez.', 'Doble toque en un texto para escribir. En una foto, para acomodarla dentro de su marco.', '«Variar» propone otras versiones: desliza el dedo por ellas y se prueban en tu portada. El tamaño también se desliza.', 'Con un color puedes salir de la ventana y soltarlo sobre cualquier pieza.', 'Para quitar una pieza, arrástrala hasta la zona de abajo.']
        : ['Arrastra cualquier cosa de la bandeja a la agenda, o haz clic para añadirla. Si lanzas una pieza hacia una guía, encaja sola.', 'Doble clic en un texto para escribir. En una foto, para acomodarla dentro de su marco.', '«Variar» propone otras versiones: pasa por encima y se prueban en tu portada. El tamaño se cambia deslizando sobre su número.', 'Con un color puedes salir de la ventana y soltarlo sobre cualquier pieza, la tapa o la cinta.', 'Para quitar una pieza, arrástrala fuera de la agenda.']).map((t) => `<li>${t}</li>`).join('')}</ol>
      <dl class="ed-atajos">${[[`${mod} Z`, 'Deshacer'], [`${mod} Mayús Z`, 'Rehacer'], [`${mod} D`, 'Duplicar'], [`${mod} C / V`, 'Copiar y pegar'], [`${mod} G`, 'Agrupar'], ['V', 'Ver variaciones'], ['Intro', 'Escribir o acomodar la foto'], ['Supr', 'Borrar'], ['Flechas', 'Mover (con Mayús, más)'], ['Tab', 'Elemento siguiente'], ['Esc', 'Quitar la selección'], [`${mod} + rueda`, 'Acercar y alejar'], ['Espacio + arrastrar', 'Mover la mesa'], ['Clic derecho', 'Menú del elemento']].map(([k, t]) => `<div><dt>${k}</dt><dd>${t}</dd></div>`).join('')}</dl>`;
  }

  // ----- acciones -----
  function accion(nombre) {
    switch (nombre) {
      case 'deshacer': retroceder(-1); break;
      case 'rehacer': retroceder(1); break;
      case 'encuadrar': encuadrar(seleccion()[0]); break;
      case 'foto-cerca': manos.acercarEncuadre(1.15); break;
      case 'foto-lejos': manos.acercarEncuadre(1 / 1.15); break;
      case 'foto-lista': manos.cerrarEncuadre(); break;
      case 'foto-cancelar': manos.cerrarEncuadre(true); break;
      case 'mas': { const b = filaBarra.querySelector('[data-accion="mas"]').getBoundingClientRect(); abrirMenu(b.left, b.bottom + 6); break; }
      case 'cambiar-foto': S.cambiaFoto = S.sel[0]; archivo.click(); break;
      case 'biblia': abrirBiblia(versiculoElegido()); break;
      case 'taller-variar': if (taller) taller.abrir('variar', { foco: true }); break;
      case 'taller-ajustar': if (taller) taller.abrir('ajustar', { foco: true }); break;
      case 'menor': aplicar((e) => { e.tam = Math.max(0.008, e.tam / 1.12); }, esTexto); break;
      case 'mayor': aplicar((e) => { e.tam = Math.min(0.6, e.tam * 1.12); }, esTexto); break;
      case 'mayus': aplicar((e) => { e.mayus = !e.mayus; }, esTexto); break;
      case 'frente': capa(true); break;
      case 'atras': capa(false); break;
      case 'duplicar': duplicar(); break;
      case 'agrupar': { const g = 'g' + uid(); seleccion().forEach((e) => { e.grupo = g; }); render(); confirmar(); break; }
      case 'desagrupar': seleccion().forEach((e) => { delete e.grupo; }); render(); confirmar(); break;
      case 'bloquear': {
        const todos = seleccion().every((e) => e.bloqueado);
        seleccion().forEach((e) => { if (todos) delete e.bloqueado; else e.bloqueado = true; });
        render();
        confirmar();
        break;
      }
      case 'borrar': borrar(); break;
      case 'retoque-base':
        if (S.retoque) { if (S.baseOculta[S.retoque]) delete S.baseOculta[S.retoque]; else S.baseOculta[S.retoque] = true; render(); pintarRetoque(); confirmar(); }
        break;
      case 'retoque-quitar':
        if (S.retoque) { delete S.retoques[S.retoque]; delete S.baseOculta[S.retoque]; cambiarRetoque(null); confirmar(); }
        break;
      case 'copiar-estilo': {
        const e = seleccion()[0];
        if (e) { S.estilo = { texto: esTexto(e) }; for (const k of [...PROPS_ESTILO, ...(esTexto(e) ? PROPS_ESTILO_TEXTO : [])]) S.estilo[k] = e[k] === undefined ? null : clonar(e[k]); }
        break;
      }
      case 'pegar-estilo':
        if (S.estilo) aplicar((e) => {
          for (const k of [...PROPS_ESTILO, ...(S.estilo.texto && esTexto(e) ? PROPS_ESTILO_TEXTO : [])]) {
            if (k === 'color' && !conColor(e)) continue;
            if (S.estilo[k] == null) delete e[k]; else e[k] = clonar(S.estilo[k]);
          }
        }, (e) => e.tipo !== 'modulo');
        break;
      case 'ajustes': S.ajustes = !S.ajustes; if (S.ajustes) { fichaAyuda.hidden = true; q('.ed-historial [data-accion="ayuda"]').setAttribute('aria-pressed', 'false'); } pintarAjustes(); break;
      case 'ayuda': {
        const abrir = fichaAyuda.hidden;
        if (abrir) pintarAyuda();
        fichaAyuda.hidden = !abrir;
        q('.ed-historial [data-accion="ayuda"]').setAttribute('aria-pressed', String(abrir));
        break;
      }
      case 'zoom-mas': irAZoom(S.zoom * 1.25); break;
      case 'zoom-menos': irAZoom(S.zoom / 1.25); break;
      case 'zoom-ajustar': irAZoom(1); break;
      case 'aviso-deshacer': cerrarAviso(); retroceder(-1); break;
      case 'subir': archivo.click(); break;
      case 'ver-todas': buscador.value = ''; S.busqueda = ''; elegirFamilia(FAMILIA_TODAS); break;
      default:
    }
  }

  const volverFoco = (ev) => { if (!S.editando && ev.detail > 0) enfocar(); };

  oir(raiz, 'click', (ev) => {
    const t = ev.target;
    const de = (sel) => { const n = t.closest(sel); return n && raiz.contains(n) ? n : null; };
    let n;
    if (!menu.hidden && !menu.contains(t)) cerrarMenu();
    if ((n = de('[data-alinear]'))) alinear(n.dataset.alinear);
    else if ((n = de('[data-distribuir]'))) distribuir(n.dataset.distribuir);
    else if ((n = de('[data-voltear]'))) aplicar((e) => { const k = n.dataset.voltear === 'h' ? 'vx' : 'vy'; if (e[k]) delete e[k]; else e[k] = true; }, (e) => !esTexto(e));
    else if ((n = de('[data-alin]'))) aplicar((e) => { e.alin = n.dataset.alin; }, esTexto);
    else if ((n = de('[data-borde-color]'))) aplicar((e) => { if (e.borde) e.borde.color = n.dataset.bordeColor; }, (e) => !!e.borde);
    else if ((n = de('[data-color2]'))) aplicar((e) => { if (n.dataset.color2) e.color2 = n.dataset.color2; else { delete e.color2; delete e.ang; } }, conColor);
    else if ((n = de('[data-ojo]'))) { const e = porId(n.dataset.ojo); if (e) { if (e.oculto) delete e.oculto; else e.oculto = true; render(); confirmar(); } }
    else if ((n = de('[data-cand]'))) { const e = porId(n.dataset.cand); if (e) { if (e.bloqueado) delete e.bloqueado; else e.bloqueado = true; render(); confirmar(); } }
    else if ((n = de('[data-version]'))) aplicarPlantilla(n.dataset.version, +n.dataset.k || 0);
    else if ((n = de('[data-plantilla]'))) { aplicarPlantilla(n.dataset.plantilla, +n.dataset.k || 0); abrirVersiones(n.dataset.plantilla); marcarPlantilla(); }
    else if ((n = de('[data-pliego]'))) cambiarSuperficie(n.dataset.pliego);
    else if (de('[data-dar-vuelta]')) cambiarSuperficie(S.sup === 'portada' ? 'contraportada' : 'portada');
    else if ((n = de('[data-modo]'))) cambiarSuperficie(esTapa(n.dataset.modo) ? n.dataset.modo : S.pliego);
    else if ((n = de('[data-accion]'))) { const estaba = !menu.hidden && menu.contains(n); accion(n.dataset.accion); if (estaba) cerrarMenu(); }
    else return;
    volverFoco(ev);
  });

  oir(archivo, 'change', () => {
    const quien = S.cambiaFoto;
    const atras = S.fotoAtras;
    S.cambiaFoto = S.fotoAtras = null;
    if (atras) fotoAtras(archivo.files[0]); else if (quien && porId(quien)) cambiarFoto(quien, archivo.files[0]); else subir([...archivo.files]);
    archivo.value = '';
  });
  oir(archivo, 'cancel', () => { S.cambiaFoto = S.fotoAtras = null; });

  // Soltar archivos de imagen sobre la mesa
  oir(mesa, 'dragover', (ev) => { if (!bloqueada() && ev.dataTransfer && [...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); superficieEl.classList.add('ed-diana'); } });
  oir(mesa, 'dragleave', () => superficieEl.classList.remove('ed-diana'));
  oir(mesa, 'drop', (ev) => {
    if (bloqueada() || !ev.dataTransfer || !ev.dataTransfer.files.length) return;
    ev.preventDefault();
    superficieEl.classList.remove('ed-diana');
    const r = superficieEl.getBoundingClientRect();
    subir([...ev.dataTransfer.files], [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height]);
  });

  // Un clic en la barra no quita el foco del texto que se está escribiendo
  oir(barra, 'pointerdown', (ev) => { if (S.editando) ev.preventDefault(); });

  // ----- punteros sobre la superficie -----
  oir(capaEl, 'pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.buttons) return;
    const n = ev.target.closest('.ed-el');
    rozar(n ? porId(n.dataset.id) : null);
  });
  oir(capaEl, 'pointerleave', () => rozar(null));

  function abrir(el) {
    if (el.tipo === 'texto') editar(el.id);
    else if (el.tipo === 'imagen' && !el.bloqueado) encuadrar(el);
    else {
      seleccionar([el.id]);
      if (versiculoElegido()) abrirBiblia(el);
    }
  }
  // Acomodar la foto dentro de su marco: la mano la mueve, la rueda o dos dedos la acercan
  function encuadrar(el) {
    if (!manos || !el || el.tipo !== 'imagen') return;
    asentar();
    if (S.sel.length !== 1 || S.sel[0] !== el.id) seleccionar([el.id]);
    if (taller) taller.cerrar();
    if (!manos.encuadrar(porId(el.id))) return;
    pintarBarra();
    enfocar();
    decir('Acomoda la foto con las flechas, más y menos. Intro termina');
  }

  // ----- teclado -----
  oir(raiz, 'keydown', (ev) => {
    if (bloqueada()) return;
    if (S.editando) {
      if (ev.key === 'Escape') { ev.preventDefault(); terminarEdicion(); enfocar(); }
      ev.stopPropagation();
      return;
    }
    const t = ev.target;
    const mod = ev.ctrlKey || ev.metaKey;
    if (t !== raiz && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const k = ev.key;
    const hay = S.sel.length > 0;
    let hecho = true;
    if (k === 'Escape' && !menu.hidden) cerrarMenu();
    else if (manos && manos.encuadrando() && !mod) {
      const d = ev.shiftKey ? 0.05 : 0.01;
      if (k === 'Enter') manos.cerrarEncuadre();
      else if (k === 'Escape') manos.cerrarEncuadre(true);
      else if (k.startsWith('Arrow')) manos.moverEncuadre(k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0);
      else if (k === '+' || k === '=') manos.acercarEncuadre(1.05);
      else if (k === '-') manos.acercarEncuadre(1 / 1.05);
      else hecho = false;
    } else if (k === 'Escape' && taller && taller.abierto()) taller.cerrar(true);
    else if (k === ' ' && t === raiz) { S.espacio = true; raiz.classList.add('ed-mano'); }
    else if (k === 'Tab' && t === raiz && !mod) {
      const us = unidades(lista().filter((e) => !e.oculto));
      const i = us.findIndex((u) => u.some((e) => S.sel.includes(e.id)));
      const j = i < 0 ? (ev.shiftKey ? us.length - 1 : 0) : i + (ev.shiftKey ? -1 : 1);
      if (j < 0 || j >= us.length) { if (hay) seleccionar([]); hecho = false; } else seleccionar(us[j].map((e) => e.id));
    } else if (mod && (k === 'z' || k === 'Z')) retroceder(ev.shiftKey ? 1 : -1);
    else if (mod && (k === 'y' || k === 'Y')) retroceder(1);
    else if (mod && (k === 'd' || k === 'D') && hay) duplicar();
    else if (mod && (k === 'a' || k === 'A')) seleccionar(lista().filter((e) => !e.oculto).map((e) => e.id));
    else if (mod && (k === 'c' || k === 'C') && hay) S.portapapeles = clonar(seleccion());
    else if (mod && (k === 'v' || k === 'V') && S.portapapeles) {
      const nuevos = copias(S.portapapeles, 0.035);
      lista().push(...nuevos);
      S.sel = nuevos.map((e) => e.id);
      S.portapapeles = clonar(nuevos);
      render();
      confirmar();
    } else if (mod && (k === 'g' || k === 'G') && hay) accion(ev.shiftKey ? 'desagrupar' : 'agrupar');
    else if (mod && (k === '0')) accion('zoom-ajustar');
    else if (mod && (k === '+' || k === '=')) irAZoom(S.zoom * 1.25);
    else if (mod && k === '-') irAZoom(S.zoom / 1.25);
    else if ((k === 'Delete' || k === 'Backspace') && hay) borrar();
    else if (k === 'Escape' && hay) seleccionar([]);
    else if (k === 'Escape' && fis.seleccion()) fis.deseleccionar();
    else if (k === 'Enter' && (t === raiz || !t.closest('button, a, [role="slider"]')) && S.sel.length === 1 && /^(texto|imagen|versiculo)$/.test(porId(S.sel[0]).tipo)) abrir(porId(S.sel[0]));
    else if ((k === 'v' || k === 'V') && !mod && !ev.altKey && hay && taller) taller.abrir('variar', { foco: true });
    else if (k.startsWith('Arrow') && hay) {
      // 0,6 mm por toque; con Mayús, 3 mm. Los toques seguidos se deshacen de una vez
      const d = (ev.shiftKey ? 3 : 0.6) / anchoMM(S.sup);
      const dx = k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0;
      const dy = (k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0) * (S.W / S.H);
      const els = seleccion().filter((e) => !e.bloqueado && !esASangre(e));
      if (manos) manos.motor.terminar();
      for (const e of els) { e.x = limitar(e.x + dx, -0.2, 1.2); e.y = limitar(e.y + dy, -0.2, 1.2); }
      if (els.length) { recolocar(els); colocarBarra(); anotar(500); }
    } else hecho = false;
    if (hecho) ev.preventDefault();
    // Dentro del editor las teclas son del editor: no llegan a los atajos de la página
    if (hecho || k.length === 1 || k.startsWith('Arrow') || k.startsWith('Page') || k === 'Home' || k === 'End' || k === 'Enter') ev.stopPropagation();
  });
  oir(raiz, 'keyup', (ev) => { if (ev.key === ' ') { S.espacio = false; raiz.classList.remove('ed-mano'); } });
  oir(raiz, 'blur', () => { S.espacio = false; raiz.classList.remove('ed-mano'); });

  oir(capaEl, 'input', () => { if (S.editando) pintarMarco(); });
  oir(capaEl, 'focusout', (ev) => {
    if (!S.editando) return;
    const a = ev.relatedTarget;
    if (a && (barra.contains(a) || panelAj.contains(a))) return;
    setTimeout(() => { const n = nodos.get(S.editando); if (S.editando && (!n || document.activeElement !== n.firstElementChild)) terminarEdicion(); }, 0);
  });

  // ----- bandeja -----
  const clavePestana = () => (esTapa(S.sup) ? S.sup : 'pliego');
  function pestanas() {
    const extra = (op.pestanas || []).map((p) => ({ id: 'x-' + p.id, titulo: p.titulo, contenido: p.contenido }));
    const fisico = S.estrecho ? [{ id: 'x-materia', titulo: 'Materiales', contenido: fis.nodoPanel }] : [];
    if (S.sup === 'contraportada') return [{ id: 'ideas', titulo: 'Ideas' }, { id: 'texto', titulo: 'Texto' }, { id: 'biblia', titulo: 'Biblia' }, { id: 'imagenes', titulo: 'Imágenes' }, { id: 'formas', titulo: 'Formas' }, { id: 'piezas', titulo: 'Piezas' }, ...fisico];
    return S.sup === 'portada'
      ? [{ id: 'plantillas', titulo: 'Plantillas' }, { id: 'formas', titulo: 'Formas' }, { id: 'piezas', titulo: 'Piezas' }, { id: 'texto', titulo: 'Texto' }, { id: 'biblia', titulo: 'Biblia' }, { id: 'imagenes', titulo: 'Imágenes' }, ...extra, ...fisico]
      : [{ id: 'modulos', titulo: 'Módulos' }, { id: 'texto', titulo: 'Texto' }, { id: 'biblia', titulo: 'Biblia' }, { id: 'formas', titulo: 'Formas' }, { id: 'piezas', titulo: 'Piezas' }, { id: 'imagenes', titulo: 'Imágenes' }, ...fisico];
  }

  const miniForma = (k, f) => (f.libre
    ? (f.clase ? `<i class="ed-relleno ed-mini-clase" data-clase="${f.clase}" style="--c:currentColor;--t:${f.clase === 'rayas' ? 3 : f.clase === 'trama' ? 2 : 1.5}px"></i>` : `<i class="ed-mini-libre ed-mini-${k}"></i>`)
    : `<svg viewBox="${f.vb}">${f.c}</svg>`);

  function pintarBandeja() {
    const ps = pestanas();
    const cp = clavePestana();
    if (!ps.some((p) => p.id === S.pestana[cp])) S.pestana[cp] = ps[0].id;
    pestanasEl.innerHTML = ps.map((p) => `<button type="button" role="tab" data-pestana="${p.id}" aria-selected="${p.id === S.pestana[cp]}" title="${p.titulo}">${icono(ICONOS['t-' + p.id] ? 't-' + p.id : 't-piezas')}<span>${p.titulo}</span></button>`).join('');
    const actual = ps.find((p) => p.id === S.pestana[cp]);
    // En pantalla estrecha las herramientas van en una fila que se desliza: la elegida queda a la vista
    if (S.estrecho) { const b = pestanasEl.querySelector('[aria-selected="true"]'); pestanasEl.scrollLeft = b.offsetLeft - (pestanasEl.clientWidth - b.offsetWidth) / 2; }
    panel.className = 'ed-panel ed-panel-' + (actual.contenido ? 'extra' : actual.id);
    const enPlantillas = actual.id === 'plantillas';
    catalogo.hidden = !enPlantillas;
    raiz.classList.toggle('ed-leyendo', actual.id === 'biblia');
    if (actual.id === 'biblia') { ponerBiblia(); return; }
    if (actual.contenido) { panel.replaceChildren(actual.contenido); panel.scrollTop = panel.scrollLeft = 0; return; }
    let h = '';
    if (enPlantillas) {
      h = htmlPlantillas();
    } else if (actual.id === 'ideas') {
      h = htmlIdeas();
    } else if (actual.id === 'formas') {
      h = GRUPOS_FORMA.map((g) => `<h4 class="ed-rotulo">${g}</h4>` + Object.entries(FORMAS).filter(([, f]) => f.g === g)
        .map(([k, f]) => `<button type="button" class="ed-item ed-item-forma" data-clase="forma" data-clave="${k}" aria-label="${f.nombre}" title="${f.nombre}">${miniForma(k, f)}</button>`).join('')).join('');
    } else if (actual.id === 'texto') {
      Object.keys(FAMILIAS).forEach(cargarFamilia);
      h = '<button type="button" class="ed-item ed-item-num" data-clase="texto" data-clave="2027" aria-label="Año 2027 en números grandes"><span>2027</span></button>'
        + Object.entries(ESTILOS).map(([k, e]) => `<button type="button" class="ed-item ed-item-texto" data-clase="texto" data-clave="${k}"><span style="font-weight:${e.peso};font-stretch:${e.ancho}%;letter-spacing:${e.tr}em;${e.contorno ? '-webkit-text-stroke:1px var(--tinta, #151517);color:transparent;' : ''}">${e.nombre}</span></button>`).join('')
        + `<button type="button" class="ed-item ed-item-texto ed-item-ligado" data-clase="texto" data-clave="agenda"><span>Agenda de ${esc(ctx.nombre || 'tu nombre')}</span></button>`
        + '<h4 class="ed-rotulo">Otras letras</h4>'
        + Object.entries(FAMILIAS).filter(([k]) => k !== 'archivo').map(([k, f]) => `<button type="button" class="ed-item ed-item-texto" data-clase="texto" data-clave="f:${k}"><span style="font-family:${f.pila.replace(/"/g, "'")};font-weight:${f.pesos.normal}">${f.nombre}</span></button>`).join('');
    } else if (actual.id === 'piezas') {
      h = htmlPiezas();
    } else if (actual.id === 'modulos') {
      h = GRUPOS_MODULO.map((g) => `<h4 class="ed-rotulo">${g}</h4>` + Object.entries(MODULOS).filter(([, m]) => m.g === g).map(([k, m]) => {
        const alto = Math.min(0.9, m.h / m.w);
        return `<button type="button" class="ed-item ed-item-mod" data-clase="modulo" data-clave="${k}"><span class="ed-mini" style="aspect-ratio:1 / ${alto.toFixed(3)}"><span class="ed-el ed-modulo" style="width:100cqw;height:${(alto * 100).toFixed(1)}cqw;--ed-u:4.6cqw"><span class="ed-mod">${m.pintar((alto * 100) / 4.6, 100 / 4.6)}</span></span></span><em>${m.nombre}</em></button>`;
      }).join('')).join('');
    } else if (actual.id === 'imagenes') {
      h = `<button type="button" class="ed-subir" data-accion="subir">${icono('subir')}<span>Subir imagen</span></button><p class="ed-nota-img">También puedes soltar un archivo sobre la ${esTapa(S.sup) ? S.sup : 'página'}. La imagen se queda en tu navegador.</p>`
        + S.imagenes.map((m, i) => `<button type="button" class="ed-item ed-item-img" data-clase="imagen" data-clave="${i}" aria-label="Imagen ${i + 1}" style="background-image:url('${m.src}')"></button>`).join('');
    }
    panel.innerHTML = h;
    panel.scrollTop = panel.scrollLeft = 0;
    if (enPlantillas) {
      pintarFamilias();
      orillasFamilias();
      filtrarPlantillas();
      if (S.abierta) abrirVersiones(S.abierta);
      marcarPlantilla();
      pintarMinisPlantilla();
      // Al volver de otra herramienta, la lista sigue donde estaba
      panel[S.estrecho ? 'scrollLeft' : 'scrollTop'] = S.altura;
    }
    if (actual.id === 'piezas') pintarMinisKit();
    if (actual.id === 'ideas') pintarMinisIdeas();
  }

  // ----- pestaña «Biblia» (biblia.js) -----
  // Se carga al abrirla. El versículo elegido en la agenda se puede cambiar por otro o pasar a otra versión
  let biblia = null;
  let trayendoBiblia = null;
  const versiculoElegido = () => { const els = seleccion(); return els.length === 1 && els[0].tipo === 'versiculo' && !els[0].bloqueado ? els[0] : null; };
  function ponerBiblia() {
    if (biblia) {
      if (biblia.nodo.parentNode !== panel) panel.replaceChildren(biblia.nodo);
      biblia.refrescar();
      prepararMapa();
      return;
    }
    panel.innerHTML = '<div class="bib"><div class="bib-hoja"><div class="bib-espera"></div></div></div>';
    cargarFamilia('fraunces');
    trayendoBiblia ||= import('./biblia.js').then(({ crearBiblia }) => {
      if (!S.vivo) return;
      biblia = crearBiblia({
        icono, decir,
        cita: ctx.cita,
        lugar: () => (esTapa(S.sup) ? 'la ' + S.sup : 'la página'),
        elegido: versiculoElegido,
        fueArrastre: () => { const si = arrastroBandeja; arrastroBandeja = false; return si; },
        cambiar() { cambiarVersiculo(); enfocar(); if (S.estrecho) recoger(true); }
      });
      if (raiz.classList.contains('ed-leyendo')) ponerBiblia();
    }).catch(() => {
      trayendoBiblia = null;
      if (S.vivo && raiz.classList.contains('ed-leyendo')) panel.innerHTML = '<p class="bib-aviso">La Biblia no se pudo abrir. Revisa la conexión y toca «Biblia» otra vez.</p>';
    });
    return trayendoBiblia;
  }
  async function abrirBiblia(el) {
    S.pestana[clavePestana()] = 'biblia';
    pintarBandeja();
    if (S.estrecho && S.recogida) recoger(false);
    if (!biblia) await trayendoBiblia;
    if (biblia && el && S.vivo) biblia.abrir(el);
  }

  // ----- pestaña «Ideas» de la contraportada (contraportada.js) -----
  const anchoIdea = (t, el) => anchoEm(t, el, optico(tipografia(el).id, el.tam, ctx.pliego));
  const ideas = () => ideasContraportada({ paleta: ctx.paleta, base: ctx.base || ctx.paleta.fondo, nombre: ctx.nombre, cita: ctx.cita, estampada: !!ctx.estampa, portada: externa ? [] : S.datos.portada, luz, ancho: anchoIdea, olivo });
  const COLORES_ATRAS = ['tono0', 'tono1', 'tono2', 'tono3', 'tono4', 'fondo', 'acento', 'papel'];
  let ideasEscritas = '';
  const firmaIdeas = () => JSON.stringify([ctx.paleta, ctx.base, ctx.nombre, ctx.cita, ctx.estampa, S.estrecho, !!externa, fuentes.get('fraunces'), ideas().map((x) => x.id)]);
  function htmlIdeas() {
    ideasEscritas = firmaIdeas();
    const t = tapa();
    const actual = t ? color(t.valor, { ...ctx, estampa: null }).plano.toLowerCase() : '';
    const vistos = new Set();
    const puntos = COLORES_ATRAS.filter((k) => { const h = color(k, { ...ctx, estampa: null }).plano.toLowerCase(); if (vistos.has(h)) return false; vistos.add(h); return true; });
    const suyo = actual && !vistos.has(actual) ? [actual] : [];
    const colores = t ? `<div class="ed-atras-color" role="group" aria-label="Color de la contraportada"><h4 class="ed-rotulo">Color</h4><div>${[...suyo, ...puntos].map((k) => { const h = color(k, { ...ctx, estampa: null }).plano.toLowerCase(); return `<button type="button" class="ed-color" data-atras-color="${k}" aria-label="${NOMBRES_COLOR[k] || k}" title="${NOMBRES_COLOR[k] || k}" aria-pressed="${h === actual}" style="background:${h}"></button>`; }).join('')}<button type="button" class="ed-atras-otro" data-atras-otro aria-haspopup="dialog"><i></i>Otro</button></div></div>` : '';
    return colores + '<h4 class="ed-rotulo ed-atras-t">Para empezar</h4>'
      + ideas().map((x) => `<button type="button" class="ed-idea" data-idea="${x.id}" title="${esc(x.nombre)}"><span class="ed-idea-tapa${x.foto ? ' ed-idea-foto' : ''}" data-idea-mini="${x.id}">${x.foto ? icono('subir') : ''}</span><em>${esc(x.nombre)}</em></button>`).join('');
  }
  function pintarMinisIdeas() {
    if (!olivo) pedirOlivo().then(() => { if (S.vivo) refrescarIdeas(); });
    const lista2 = ideas();
    for (const m of panel.querySelectorAll('[data-idea-mini]')) {
      const x = lista2.find((i) => i.id === m.dataset.ideaMini);
      m.style.background = ctx.estampa ? 'var(--fis-tapa)' : ctx.base;
      if (x && !x.foto) pintarElementos(m, x.elementos, { ...ctx, calidadArte: 'mini' });
    }
  }
  function refrescarIdeas() { if (panel.classList.contains('ed-panel-ideas') && ideasEscritas !== firmaIdeas()) { const y = [panel.scrollTop, panel.scrollLeft]; panel.innerHTML = htmlIdeas(); pintarMinisIdeas(); [panel.scrollTop, panel.scrollLeft] = y; } }
  // «A la sombra» es una sombra en tapa clara y un sol de ventana en tapa oscura: si cambia el color, cambia sola
  function acordarOlivo() {
    if (!olivo) return;
    const src = olivoPara(olivo, luz(fis.colorContra()));
    for (const e of S.datos.contraportada) if (e.src !== src && (e.src === olivo.sombra || e.src === olivo.luz)) e.src = src;
  }
  // Una idea pone la contraportada entera. Desde ahí todo se mueve y se cambia como cualquier pieza
  function ponerIdea(id) {
    const x = ideas().find((i) => i.id === id);
    if (!x) return;
    if (x.foto) { S.fotoAtras = true; archivo.click(); return; }
    asentar();
    terminarEdicion();
    const habia = lista().length > 0;
    const grupos = new Map();
    ponerLista(x.elementos.map((e, i) => {
      const c = { ...clonar(e), id: uid(), z: i };
      if (c.grupo) { if (!grupos.has(c.grupo)) grupos.set(c.grupo, 'g' + uid()); c.grupo = grupos.get(c.grupo); }
      return c;
    }));
    S.sel = [];
    render();
    for (const e of lista()) { const n = nodos.get(e.id); if (n) { n.classList.add('ed-entra'); setTimeout(() => n.classList.remove('ed-entra'), 520); } }
    if (confirmar() && habia) avisoBreve(x.elementos.length ? 'Contraportada cambiada' : 'Contraportada en blanco', true);
    decir(`${x.nombre}, puesta en la contraportada`);
  }
  // Una foto a sangre, debajo de lo que ya haya. Sustituye a la que hubiera
  async function fotoAtras(a) {
    if (!a || !/^image\//.test(a.type)) return;
    try {
      if (/svg/.test(a.type)) a = await svgAImagen(a);
      const [r, maestra] = await Promise.all([reducirImagen(a), procesarImagenUsuario(a).catch(() => null)]);
      if (!S.vivo || !srcValido(r.src)) return;
      if (S.sup !== 'contraportada') cambiarSuperficie('contraportada');
      asentar();
      const el = { id: uid(), tipo: 'imagen', src: r.src, ...(maestra ? { assetId: maestra.assetId, px: [maestra.anchoPx, maestra.altoPx] } : {}), ar: +r.ar.toFixed(4), mascara: 'rect', x: 0.5, y: 0.5, w: 1, h: +(210 / 148).toFixed(4), rot: 0, z: 0 };
      ponerLista([el, ...lista().filter((e) => !(e.tipo === 'imagen' && esASangre(e)))]);
      S.sel = [el.id];
      render();
      confirmar();
      decir('Foto puesta en la contraportada');
    } catch { avisoBreve('Esa imagen no se pudo abrir', false); }
  }
  oir(panel, 'click', (ev) => {
    const b = ev.target.closest('[data-idea], [data-atras-color], [data-atras-otro]');
    if (!b) return;
    if (b.dataset.idea) ponerIdea(b.dataset.idea);
    else if (b.dataset.atrasColor) { const v = b.dataset.atrasColor; ponerTapa(v, 0); const n = panel.querySelector(`[data-atras-color="${v}"]`); if (n) n.focus({ preventScroll: true }); return; }
    else { if (taller) taller.abrir('color', { portada: '@tapa', ancla: b }); return; }
    if (ev.detail > 0) enfocar();
    if (S.bajo && !S.recogida && !b.dataset.atrasColor) recoger(true);
  });

  // ----- pestaña «Plantillas»: colecciones, búsqueda y versiones -----
  const miniPlantilla = (id, k) => `<span class="ed-mini-plantilla" data-mini="${id}" data-k="${k}"><canvas width="296" height="420"></canvas></span>`;
  function htmlPlantillas() {
    const item = (p) => {
      const autores = creditoPlantilla(p).join(' · ');
      const n = p.variantes.length + 1;
      return `<div class="ed-plantilla" data-caja="${p.id}"><button type="button" class="ed-item ed-item-plantilla" data-plantilla="${p.id}" data-k="0" aria-pressed="false" aria-label="Plantilla ${esc(p.nombre)}${n > 1 ? `, ${n} versiones` : ''}${autores ? '. ' + esc(autores) : ''}">`
        + `<span class="ed-tomo"><i class="ed-tomo-hojas"></i>${miniPlantilla(p.id, 0)}</span><span class="ed-pie-plantilla"><em>${esc(p.nombre)}</em>${n > 1 ? `<small>${n} versiones</small>` : ''}</span></button></div>`;
    };
    return gruposPlantillas().map((G) => `<section class="ed-grupo" data-tema="${familiaDe(G.g)}"><h4 class="ed-rotulo"><span>${esc(G.g)}</span><small></small></h4><div class="ed-rejilla">${G.ps.map(item).join('')}</div></section>`).join('')
      + '<p class="ed-sin-resultado" hidden></p>';
  }
  function pintarFamilias() {
    const lista2 = [{ id: FAMILIA_TODAS, nombre: 'Todas' }, ...familiasCon(gruposPlantillas().map((G) => G.g))];
    familiasEl.innerHTML = lista2.map((f) => `<button type="button" data-familia-plantilla="${f.id}" aria-pressed="${f.id === S.familia}">${esc(f.nombre)}</button>`).join('');
  }
  // Esconde lo que no toca. No rehace la lista: las miniaturas ya pintadas se quedan
  function filtrarPlantillas() {
    let total = 0;
    for (const grupo of panel.querySelectorAll('.ed-grupo')) {
      const enFamilia = S.familia === FAMILIA_TODAS || grupo.dataset.tema === S.familia;
      let n = 0;
      for (const caja of grupo.querySelectorAll('.ed-plantilla')) {
        const P = PLANTILLAS.find((p) => p.id === caja.dataset.caja);
        const va = enFamilia && !!P && (!S.busqueda || coincide(textoBusqueda(P), S.busqueda));
        caja.hidden = !va;
        if (va) n += 1;
      }
      grupo.hidden = !n;
      grupo.querySelector('.ed-rotulo small').textContent = n;
      total += n;
    }
    const tira2 = panel.querySelector('.ed-versiones');
    if (tira2 && tira2.previousElementSibling && tira2.previousElementSibling.hidden) cerrarVersiones();
    const nada = panel.querySelector('.ed-sin-resultado');
    nada.hidden = total > 0;
    if (!total) nada.innerHTML = `No hay plantillas con «${esc(S.busqueda)}»${S.familia === FAMILIA_TODAS ? '' : ' en esta familia'}. <button type="button" data-accion="ver-todas">Ver todas</button>`;
    for (const b of familiasEl.children) b.setAttribute('aria-pressed', String(b.dataset.familiaPlantilla === S.familia));
  }
  function elegirFamilia(id) {
    S.familia = id;
    filtrarPlantillas();
    panel.scrollTop = panel.scrollLeft = 0;
    const b = familiasEl.querySelector('[aria-pressed="true"]');
    if (b) familiasEl.scrollTo({ left: b.offsetLeft - (familiasEl.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  }
  // Las versiones de una plantilla se abren en una tira bajo su fila, con cada portada a la vista
  function cerrarVersiones() {
    const t = panel.querySelector('.ed-versiones');
    if (t) t.remove();
    S.abierta = null;
  }
  function abrirVersiones(id) {
    const P = PLANTILLAS.find((p) => p.id === id);
    const caja = panel.querySelector(`.ed-plantilla[data-caja="${id}"]`);
    if (S.abierta === id && panel.querySelector('.ed-versiones')) return;
    cerrarVersiones();
    if (!P || !caja || !P.variantes.length || S.estrecho && caja.hidden) return;
    S.abierta = id;
    const t = document.createElement('div');
    t.className = 'ed-versiones';
    t.setAttribute('role', 'group');
    t.setAttribute('aria-label', `Versiones de ${P.nombre}`);
    t.innerHTML = [P, ...P.variantes].map((_, k) => `<button type="button" class="ed-version" data-version="${P.id}" data-k="${k}" aria-label="Versión ${k + 1}" aria-pressed="false">${miniPlantilla(P.id, k)}</button>`).join('');
    caja.after(t);
    t.querySelectorAll('[data-mini]').forEach((m) => colaMinis.add(m));
    pintarCola();
    // Si la tira queda fuera de la bandeja, la lista corre lo justo para que se vea con su plantilla
    const suave = { behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' };
    const p = panel.getBoundingClientRect(), a = caja.getBoundingClientRect(), z = t.getBoundingClientRect();
    if (S.estrecho) { if (z.right > p.right) panel.scrollBy({ left: Math.min(z.right - p.right + 14, a.left - p.left - 14), ...suave }); }
    else if (z.bottom > p.bottom) panel.scrollBy({ top: Math.min(z.bottom - p.bottom + 16, a.top - p.top - 46), ...suave });
  }
  // La plantilla que está sobre la mesa queda señalada en la lista, con la versión elegida
  function marcarPlantilla() {
    const c = S.creditoPlantilla;
    for (const b of panel.querySelectorAll('[data-plantilla]')) {
      const es = !!c && b.dataset.plantilla === c.id;
      b.setAttribute('aria-pressed', String(es));
      const k = es ? c.k || 0 : 0;
      if (+b.dataset.k !== k) {
        const mini = b.querySelector('[data-mini]');
        b.dataset.k = mini.dataset.k = String(k);
        pintarMini(mini);
      }
    }
    for (const b of panel.querySelectorAll('.ed-version')) b.setAttribute('aria-pressed', String(!!c && b.dataset.version === c.id && +b.dataset.k === (c.k || 0)));
  }
  let esperaBusqueda = 0;
  oir(buscador, 'input', () => {
    clearTimeout(esperaBusqueda);
    esperaBusqueda = setTimeout(() => { S.busqueda = buscador.value.trim(); if (S.vivo && !catalogo.hidden) { filtrarPlantillas(); panel.scrollTop = panel.scrollLeft = 0; } }, 90);
  });
  // Lo que se escribe en el buscador no son atajos de la mesa
  oir(catalogo, 'keydown', (ev) => {
    if (ev.key === 'Escape' && buscador.value) { buscador.value = ''; S.busqueda = ''; filtrarPlantillas(); }
    ev.stopPropagation();
  });
  oir(familiasEl, 'click', (ev) => {
    const b = ev.target.closest('[data-familia-plantilla]');
    if (b) elegirFamilia(b.dataset.familiaPlantilla);
  });
  // Con ratón, la rueda mueve la fila de familias hacia los lados
  oir(familiasEl, 'wheel', (ev) => {
    if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX) || familiasEl.scrollWidth <= familiasEl.clientWidth) return;
    familiasEl.scrollLeft += ev.deltaY;
    ev.preventDefault();
  }, { passive: false });
  const orillasFamilias = () => {
    const resto = familiasEl.scrollWidth - familiasEl.clientWidth - familiasEl.scrollLeft;
    familiasEl.dataset.orillas = (familiasEl.scrollLeft > 4 ? 'i' : '') + (resto > 4 ? 'd' : '');
  };
  oir(familiasEl, 'scroll', orillasFamilias, { passive: true });
  oir(panel, 'scroll', () => { if (!catalogo.hidden) S.altura = S.estrecho ? panel.scrollLeft : panel.scrollTop; }, { passive: true });

  // Las miniaturas se pintan cuando entran en la bandeja visible: con muchas colecciones, pintarlas
  // todas de golpe pediría decenas de imágenes que nadie ha visto todavía
  let vigiaMinis = null;
  let vigiaObras = null; // las siguientes solo se bajan: al desplazarse ya están
  function pintarMini(mini) {
    const P = PLANTILLAS.find((p) => p.id === mini.dataset.mini);
    if (!P) return;
    const V = versionPlantilla(P, +mini.dataset.k || 0);
    pintarSeguro(mini.querySelector('canvas'), V.fondo);
    pintarElementos(mini, V.elementos, { paleta: PALETAS[V.fondo.paleta], nombre: ctx.nombre, cita: ctx.cita, fondo: V.fondo, calidadArte: 'mini' });
  }
  // Por turnos y sin parar la página: algunas portadas se dibujan con pincel y tardan. Si mientras espera
  // su turno la plantilla deja de verse (otra familia, otra búsqueda), vuelve a la vigía
  const colaMinis = new Set();
  // Las casillas que no se ven no se pintan (content-visibility): se vigila la casilla, no lo de dentro
  const cajaMini = (m) => m.closest('.ed-plantilla') || m;
  const miniDe = (n) => (n.dataset.mini ? n : n.querySelector('[data-mini]'));
  let turnoMinis = 0;
  function pintarCola() {
    if (turnoMinis || !colaMinis.size) return;
    turnoMinis = setTimeout(() => {
      turnoMinis = 0;
      const t = performance.now();
      for (const mini of colaMinis) {
        colaMinis.delete(mini);
        if (!S.vivo || !mini.isConnected) continue;
        if (!cajaMini(mini).offsetParent) { vigiaMinis.observe(cajaMini(mini)); continue; }
        pintarMini(mini);
        if (performance.now() - t > 7) break;
      }
      pintarCola();
    }, 0);
  }
  function pintarMinisPlantilla() {
    if (vigiaMinis) vigiaMinis.disconnect();
    colaMinis.clear();
    const minis = [...panel.querySelectorAll('[data-mini]')];
    if (typeof IntersectionObserver === 'undefined') { minis.forEach(pintarMini); return; }
    vigiaMinis = new IntersectionObserver((vistas) => {
      for (const v of vistas) if (v.isIntersecting) { vigiaMinis.unobserve(v.target); colaMinis.add(miniDe(v.target)); }
      pintarCola();
    }, { root: panel, rootMargin: '300px' });
    minis.forEach((m) => vigiaMinis.observe(cajaMini(m)));
    if (vigiaObras) vigiaObras.disconnect();
    vigiaObras = new IntersectionObserver((vistas) => {
      for (const v of vistas) if (v.isIntersecting) {
        vigiaObras.unobserve(v.target);
        const { mini, k } = miniDe(v.target).dataset;
        const P = PLANTILLAS.find((p) => p.id === mini);
        if (P) precargarObras(versionPlantilla(P, +k || 0), 'mini');
      }
    }, { root: panel, rootMargin: '1800px' });
    minis.forEach((m) => vigiaObras.observe(cajaMini(m)));
  }

  // ----- pestaña «Piezas»: kits para armar por partes (piezas-kit.js, src/contenido/kits.json) -----
  const proporcionForma = (f) => (FORMAS[f] && FORMAS[f].ar) || 1;
  const NOMBRE_SECCION = { fondos: 'Fondos', piezas: 'Piezas', textos: 'Textos' };
  function htmlPiezas() {
    const pg = !esTapa(S.sup);
    FAMILIAS_KIT.forEach(cargarFamilia);
    return KITS.map((kit) => Object.keys(NOMBRE_SECCION).map((sec) => {
      const items = kit[sec].filter((p) => !(pg && p.soloPortada));
      if (!items.length) return '';
      return `<h4 class="ed-rotulo">${esc(kit.nombre)} · ${NOMBRE_SECCION[sec]}</h4>` + items.map((p) => {
        const e = p.elementos[0];
        const a = `data-clase="kit" data-clave="${esc(`${kit.id}/${sec}/${p.id}`)}" aria-label="${esc(p.nombre)}" title="${esc(p.nombre)}"`;
        const tinta = esHex(e.color) ? ` style="color:${e.color}"` : '';
        if (sec === 'textos') {
          const f = FAMILIAS[e.familia];
          const muestra = e.ligado === 'nombre' ? ctx.nombre || 'Tu nombre' : String(e.texto).split('\n')[0];
          return `<button type="button" class="ed-item ed-item-texto" ${a}><span${e.ligado === 'nombre' ? ' data-kit-nombre' : ''} style="${f ? `font-family:${f.pila.replace(/"/g, "'")};font-weight:${f.pesos.normal}` : ''}">${esc(muestra)}</span></button>`;
        }
        // Una forma sola se enseña con su dibujo, como en «Formas»; lo demás se pinta en pequeño
        if (p.elementos.length === 1 && e.tipo === 'forma' && FORMAS[e.forma]) return `<button type="button" class="ed-item ed-item-forma" ${a}${tinta}>${miniForma(e.forma, FORMAS[e.forma])}</button>`;
        return `<button type="button" class="ed-item ed-item-forma" ${a}><span class="ed-mini-kit${sec === 'fondos' ? ' ed-mini-kit-fondo' : ''}" data-kit-mini="${esc(`${kit.id}/${sec}/${p.id}`)}"></span></button>`;
      }).join('');
    }).join('')).join('');
  }
  // Las miniaturas (lienzos, obras) se pintan al entrar en la bandeja visible, como las de plantillas
  let vigiaKit = null;
  function pintarMiniKit(m) {
    const els = miniKit(m.dataset.kitMini, proporcionForma);
    if (els) pintarElementos(m, els, { paleta: ctx.paleta, nombre: ctx.nombre, cita: ctx.cita, calidadArte: 'mini' });
  }
  function pintarMinisKit() {
    if (vigiaKit) vigiaKit.disconnect();
    const minis = [...panel.querySelectorAll('[data-kit-mini]')];
    if (typeof IntersectionObserver === 'undefined') { minis.forEach(pintarMiniKit); return; }
    vigiaKit = new IntersectionObserver((vistas) => {
      for (const v of vistas) if (v.isIntersecting) { vigiaKit.unobserve(v.target); pintarMiniKit(v.target); }
    }, { root: panel, rootMargin: '300px' });
    minis.forEach((m) => vigiaKit.observe(m));
  }

  oir(pestanasEl, 'click', (ev) => {
    const b = ev.target.closest('[data-pestana]');
    if (!b) return;
    // En pantalla estrecha, tocar la herramienta que ya está abierta recoge la bandeja; cualquiera la abre
    const abierta = b.getAttribute('aria-selected') === 'true';
    if (S.estrecho && abierta) { recoger(!S.recogida); return; }
    S.pestana[clavePestana()] = b.dataset.pestana;
    pintarBandeja();
    if (S.estrecho && S.recogida) recoger(false);
  });

  // El tirador de la bandeja: sigue al dedo y se decide por el impulso o por la mitad del recorrido
  let tiron = null;
  oir(tirador, 'pointerdown', (ev) => {
    if (!S.estrecho || tiron) return;
    terminarViajes();
    tirador.setPointerCapture(ev.pointerId);
    const largo = q('.ed-cuerpo').offsetHeight;
    tiron = { id: ev.pointerId, y0: ev.clientY, y: ev.clientY, t: ev.timeStamp, v: 0, largo, movido: false };
  });
  oir(tirador, 'pointermove', (ev) => {
    if (!tiron || ev.pointerId !== tiron.id) return;
    const dt = ev.timeStamp - tiron.t;
    if (dt > 0) tiron.v = tiron.v * 0.4 + ((ev.clientY - tiron.y) / dt) * 0.6;
    tiron.y = ev.clientY;
    tiron.t = ev.timeStamp;
    if (Math.abs(tiron.y - tiron.y0) > 5) tiron.movido = true;
    if (tiron.movido) bandeja.style.translate = `0 ${limitar(tiron.y - tiron.y0, S.recogida ? -tiron.largo : 0, S.recogida ? 0 : tiron.largo)}px`;
  });
  const soltarTirador = (ev) => {
    if (!tiron || ev.pointerId !== tiron.id) return;
    const t = tiron;
    tiron = null;
    if (!t.movido) return;
    sinToque = performance.now();
    const corrido = t.y - t.y0;
    const pasa = Math.abs(t.v) > 0.35 ? (S.recogida ? t.v < 0 : t.v > 0) : Math.abs(corrido) > t.largo / 2 && (S.recogida ? corrido < 0 : corrido > 0);
    recoger(ev.type !== 'pointercancel' && pasa ? !S.recogida : S.recogida);
  };
  let sinToque = -1e4;
  oir(tirador, 'pointerup', soltarTirador);
  oir(tirador, 'pointercancel', soltarTirador);
  oir(tirador, 'click', () => { if (performance.now() - sinToque > 350) recoger(!S.recogida); });

  // Si al tocar la agenda algo se acomoda, el clic de ese toque puede caer en un botón que no se tocó
  const BOTON = 'button, a, input, [data-parte]';
  let dedoEnAgenda = false;
  oir(raiz, 'pointerdown', (ev) => { dedoEnAgenda = ev.pointerType === 'touch' && mesa.contains(ev.target) && !ev.target.closest(BOTON); }, true);
  oir(raiz, 'click', (ev) => { if (dedoEnAgenda && ev.detail > 0 && ev.target.closest(BOTON)) { ev.stopPropagation(); ev.preventDefault(); } }, true);

  // La primera vez que se toca una pieza la bandeja se recoge, para que la agenda crezca. Espera a que no
  // haya un segundo toque, que es escribir, y no vuelve a hacerlo sola
  let esperaRecoger = 0;
  oir(raiz, 'pointerdown', () => { clearTimeout(esperaRecoger); terminarViajes(); }, true);
  oir(mesa, 'pointerup', () => {
    if (!S.estrecho || S.recogida || (S.recogioSola && !S.bajo && !raiz.classList.contains('ed-leyendo'))) return;
    esperaRecoger = setTimeout(() => {
      if (!S.vivo || !S.estrecho || S.recogida || S.editando || !seleccion().length || (manos && manos.ocupada())) return;
      S.recogioSola = true;
      recoger(true);
    }, 400);
  });

  // Arrastrar desde la bandeja: con ratón o lápiz al instante; con el dedo, tras una pulsación larga
  let arrastroBandeja = false;
  let tactil = null;
  function arrastreDesde(it, ev, yaActivo) {
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let fantasma = null;
    const crear = (e) => {
      arrastroBandeja = true;
      terminarEdicion();
      const deBiblia = it.dataset.clave === '@';
      if (deBiblia) biblia.subrayar(it);   // también se arrastra un versículo sin haberlo tocado antes
      fantasma = deBiblia ? biblia.fantasma() : it.cloneNode(true);
      fantasma.classList.add('ed-fantasma');
      if (!deBiblia) {
        const r = it.getBoundingClientRect();
        fantasma.style.width = r.width + 'px';
        fantasma.style.height = r.height + 'px';
      }
      document.body.append(fantasma);
      raiz.classList.add('ed-soltando');
      fantasma.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%) rotate(-3deg)`;
    };
    if (yaActivo) crear(ev);
    gesto(ev, (e) => {
      if (!fantasma) {
        if (Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
        crear(e);
      }
      fantasma.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%) rotate(-3deg)`;
      const r = superficieEl.getBoundingClientRect();
      superficieEl.classList.toggle('ed-diana', e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom);
    }, (e) => {
      raiz.classList.remove('ed-soltando');
      superficieEl.classList.remove('ed-diana');
      tactil = null;
      if (!fantasma) return;
      fantasma.remove();
      const r = superficieEl.getBoundingClientRect();
      if (e.type !== 'pointercancel' && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) {
        anadir(it.dataset.clase, it.dataset.clave, [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
        enfocar();
      }
    });
  }

  oir(panel, 'pointerdown', (ev) => {
    const it = ev.target.closest('.ed-item[data-clase], .bib-v');
    arrastroBandeja = false;
    if (!it || ev.button > 0 || (ev.pointerType === 'touch' && it.getAttribute('aria-pressed') === 'false')) return;
    if (ev.pointerType !== 'touch') { ev.preventDefault(); arrastreDesde(it, ev, false); return; }
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const id = ev.pointerId;
    let ultimo = ev;
    const seguir = (e) => { if (e.pointerId !== id) return; ultimo = e; if (Math.hypot(e.clientX - x0, e.clientY - y0) > 9) quitar(); };
    const reloj = setTimeout(() => {
      quitar();
      tactil = { id };
      if (navigator.vibrate) { try { navigator.vibrate(8); } catch { /* sin vibración */ } }
      arrastreDesde(it, ultimo, true);
    }, 400);
    function quitar() { clearTimeout(reloj); window.removeEventListener('pointermove', seguir); window.removeEventListener('pointerup', quitar); window.removeEventListener('pointercancel', quitar); }
    window.addEventListener('pointermove', seguir);
    window.addEventListener('pointerup', quitar);
    window.addEventListener('pointercancel', quitar);
  });
  // Al señalar una plantilla (o apoyar el dedo) se baja su portada: al soltar ya suele estar
  const adelantar = (ev) => {
    const b = ev.target.closest('[data-plantilla],[data-version]');
    const P = b && PLANTILLAS.find((p) => p.id === (b.dataset.plantilla || b.dataset.version));
    if (P) precargarObras(versionPlantilla(P, +b.dataset.k || 0), 'mesa');
  };
  oir(panel, 'pointerover', adelantar);
  oir(panel, 'pointerdown', adelantar);
  oir(panel, 'touchmove', (ev) => { if (tactil && ev.cancelable) ev.preventDefault(); }, { passive: false });
  oir(panel, 'contextmenu', (ev) => { if (ev.target.closest('.ed-item, .bib-v')) ev.preventDefault(); });

  oir(panel, 'click', (ev) => {
    const it = ev.target.closest('.ed-item[data-clase]');
    if (!it) return;
    if (arrastroBandeja) { arrastroBandeja = false; return; }
    anadir(it.dataset.clase, it.dataset.clave);
    if (ev.detail > 0) enfocar();
    if ((S.bajo || (S.estrecho && it.dataset.clave === '@')) && !S.recogida) recoger(true);
  });

  // ----- superficies y tira de pliegos -----
  function pintarTira() {
    tira.hidden = esTapa(S.sup);
    if (tira.hidden) return;
    if (!tira.firstChild) {
      tira.innerHTML = PLIEGOS.map((p) => `<button type="button" class="ed-mini-pliego" data-pliego="${p}"><span class="ed-mini-hoja" data-hoja="${p}"></span><em>${NOMBRE_SUP[p]}</em></button>`).join('');
    }
    for (const b of tira.children) {
      b.setAttribute('aria-pressed', String(b.dataset.pliego === S.sup));
      pintarElementos(b.firstElementChild, S.datos[b.dataset.pliego], { ...ctx, fecha: null });
    }
  }

  function cambiarSuperficie(s) {
    if (!SUPERFICIES.includes(s) || s === S.sup) return;
    asentar();
    terminarEdicion();
    if (S.retoque && S.retoques[S.retoque] && !S.retoques[S.retoque].length) delete S.retoques[S.retoque];
    S.retoque = null;
    const anterior = S.sup;
    S.sup = s;
    if (!esTapa(s)) S.pliego = s;
    S.sel = [];
    S.zoom = 1;
    S.pan = [0, 0];
    for (const n of nodos.values()) n.remove();
    nodos.clear();
    const vuelta = esTapa(s) && esTapa(anterior);
    marcarSuperficie();
    cajaSup.classList.remove('ed-cambia');
    void cajaSup.offsetWidth;
    cajaSup.classList.add('ed-cambia');
    ctx = ctxVivo();
    fis.refrescar();
    pintarTira();
    medir();
    render();
    pintarBandeja();
    pintarRetoque();
    // De una tapa a la otra la agenda da la vuelta sobre la mesa
    if (vuelta && cajaSup.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cajaSup.classList.remove('ed-cambia');
      const lado = s === 'contraportada' ? 1 : -1;
      cajaSup.animate([
        { transform: `perspective(1600px) rotateY(${88 * lado}deg)`, filter: 'brightness(0.8)' },
        { transform: `perspective(1600px) rotateY(${-5 * lado}deg)`, filter: 'brightness(1.02)', offset: 0.72 },
        { transform: 'perspective(1600px) rotateY(0deg)', filter: 'brightness(1)' }
      ], { duration: 460, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' });
    }
  }
  function marcarSuperficie() {
    raiz.dataset.superficie = esTapa(S.sup) ? 'portada' : 'paginas';
    if (S.sup === 'contraportada') raiz.dataset.cara = 'atras'; else delete raiz.dataset.cara;
    raiz.classList.toggle('ed-externa', bloqueada());
    raiz.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === (esTapa(S.sup) ? S.sup : 'paginas'))));
    const v = q('.ed-voltear');
    v.hidden = !esTapa(S.sup);
    v.querySelector('span').textContent = S.sup === 'portada' ? 'Atrás' : 'Portada';
    v.setAttribute('aria-label', S.sup === 'portada' ? 'Atrás: ver la contraportada' : 'Portada: volver a la portada');
  }

  // ----- retoques por página -----
  const admiteRetoque = () => S.sup === 'mes' || S.sup === 'paginas';
  function pintarRetoque() {
    retoqueEl.hidden = !admiteRetoque();
    q('.ed-ayuda').hidden = admiteRetoque();
    retoqueNota.hidden = !S.retoque;
    if (!admiteRetoque()) return;
    const marca = (k) => ((S.retoques[k] && S.retoques[k].length) || S.baseOculta[k] ? ' •' : '');
    let h;
    if (S.sup === 'mes') {
      h = '<option value="">Todos los meses</option>' + MESES.map((m, i) => `<option value="m${i}">Solo ${m.toLowerCase()}${marca('m' + i)}</option>`).join('');
    } else {
      const grupos = MESES.map(() => []);
      for (const lunes of lunesDelAnio(ANIO_AGENDA)) grupos[lunes.getFullYear() < ANIO_AGENDA ? 0 : lunes.getMonth()].push('s' + aIso(lunes));
      h = '<option value="">Todas las semanas</option>' + grupos.map((g, i) => `<optgroup label="${MESES[i]}">${g.map((k) => `<option value="${k}">Solo ${nombreRetoque(k)}${marca(k)}</option>`).join('')}</optgroup>`).join('');
    }
    retoqueSel.innerHTML = h;
    retoqueSel.value = S.retoque || '';
    if (S.retoque) {
      const oculta = !!S.baseOculta[S.retoque];
      retoqueNota.innerHTML = `<span>Lo que añadas sale solo en ${S.sup === 'mes' ? esc(nombreRetoque(S.retoque)) : 'esa semana'}.</span>`
        + `<button type="button" data-accion="retoque-base" aria-pressed="${oculta}">${oculta ? 'Mostrar la plantilla' : 'Ocultar la plantilla'}</button>`
        + '<button type="button" data-accion="retoque-quitar">Quitar el retoque</button>';
    }
  }
  function cambiarRetoque(clave) {
    const nueva = CLAVE_RETOQUE.test(clave || '') && admiteRetoque() && (clave[0] === 'm') === (S.sup === 'mes') ? clave : null;
    if (nueva === S.retoque) { pintarRetoque(); return; }
    terminarEdicion();
    if (S.retoque && S.retoques[S.retoque] && !S.retoques[S.retoque].length) delete S.retoques[S.retoque];
    S.retoque = nueva;
    S.sel = [];
    for (const n of nodos.values()) n.remove();
    nodos.clear();
    ctx = ctxVivo();
    render();
    pintarRetoque();
  }
  oir(retoqueSel, 'change', () => { cambiarRetoque(retoqueSel.value); enfocar(); });

  // ----- portada externa -----
  function pintarExterna() {
    raiz.classList.toggle('ed-externa', bloqueada());
    imgExterna.hidden = !externa;
    notaExterna.hidden = !externa;
    medir();
    if (!externa) { imgExterna.removeAttribute('src'); notaExterna.replaceChildren(); return; }
    if (imgExterna.getAttribute('src') !== externa.imagen) imgExterna.src = externa.imagen;
    imgExterna.alt = externa.titulo || 'Portada';
    const titulo = document.createElement('h4');
    titulo.textContent = externa.titulo || '';
    const texto = document.createElement('p');
    texto.textContent = externa.texto || '';
    const fila = document.createElement('div');
    fila.className = 'ed-externa-acciones';
    for (const a of externa.acciones || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.externa = a.id;
      b.textContent = a.texto;
      if (a.principal) b.className = 'ed-externa-principal';
      fila.append(b);
    }
    notaExterna.replaceChildren(titulo, texto, fila);
  }
  oir(notaExterna, 'click', (ev) => {
    const b = ev.target.closest('[data-externa]');
    if (b && externa && typeof externa.alElegir === 'function') externa.alElegir(b.dataset.externa);
  });

  // ----- arranque -----
  marcarSuperficie();
  const ro = new ResizeObserver(() => medir());
  ro.observe(mesa);
  ro.observe(raiz);
  const alFuente = () => {
    if (!S.vivo) return;
    for (const n of nodos.values()) n._firma = null;
    render();
  };
  alCargarFuente.add(alFuente);
  pintarPropio();
  medir();
  pintarBandeja();
  S.bandejaLista = true;
  pintarCredito();
  render();
  confirmar(true);
  cargarArtes();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { anchos.clear(); alFuente(); });

  return {
    fijar(superficie, elementos) {
      if (!SUPERFICIES.includes(superficie)) return;
      const nuevo = clonar(elementos || []);
      if (empaquetar(nuevo) === empaquetar(S.datos[superficie])) return;
      terminarEdicion(true);
      S.datos[superficie] = nuevo;
      if (superficie === S.sup) { S.sel = S.sel.filter((id) => porId(id)); render(); }
      confirmar(true);
    },
    refrescar() {
      ctx = ctxVivo();
      acordarOlivo();
      for (const n of nodos.values()) if (n.dataset.id !== S.editando) n._firma = null;
      render();
      fis.refrescar();
      pintarTira();
      const p = S.pestana[clavePestana()];
      if (p === 'ideas') refrescarIdeas(); else if (p === 'texto') pintarBandeja(); else if (p === 'plantillas' && S.sup === 'portada') pintarMinisPlantilla();
      else if (p === 'piezas') panel.querySelectorAll('[data-kit-nombre]').forEach((s) => { s.textContent = ctx.nombre || 'Tu nombre'; });
      if (!S.saltando && S.hist[S.hi] && JSON.stringify(leerFondo()) !== S.hist[S.hi].f) confirmar(true);
    },
    superficie: cambiarSuperficie,
    /**
     * Pone una portada hecha fuera del editor, o la quita con null:
     * { imagen: url, titulo, texto, acciones: [{ id, texto, principal }], alElegir(id) }.
     * Los elementos de la portada del editor se conservan debajo, sin tocar.
     */
    portadaExterna(datos) {
      externa = datos && typeof datos.imagen === 'string' ? datos : null;
      if (externa) {
        terminarEdicion();
        S.sel = [];
        if (S.ajustes) accion('ajustes');
        // Una portada hecha fuera es una imagen impresa: no puede ir sobre tela ni cuero
        if (materia.estampada()) materia.fijar({ materiales: { acabado: 'mate' } }, 'externa');
      }
      pintarExterna();
      ctx = ctxVivo();
      render();
      fis.refrescar();
    },
    aplicarPlantilla,
    /** Plantilla cuyo crédito se ve en la bandeja (id o null), y la que lo pone o lo quita. */
    creditoId: () => (S.creditoPlantilla ? S.creditoPlantilla.id : null),
    credito(id) {
      const P = id ? PLANTILLAS.find((x) => x.id === id) : null;
      S.creditoPlantilla = P ? { id: P.id, k: 0, nombre: P.nombre, lineas: creditoPlantilla(P, 0), sinVenta: avisoVenta(P.elementos) } : null;
      pintarCredito();
    },
    deshacer: () => retroceder(-1),
    rehacer: () => retroceder(1),
    /** Olvida el historial: lo que hay ahora pasa a ser el punto de partida (al empezar un diseño nuevo). */
    olvidarHistorial() { asentar(); S.hist = [foto()]; S.hi = 0; pintarHistorial(); },
    seleccionar: (ids) => seleccionar(ids || []),
    anadir,
    anadirImagen,
    zoom(z) { asentar(); S.zoom = limitar(z || 1, 0.5, 6); if (S.zoom <= 1) S.pan = [0, 0]; medir(); },
    ajustes(abierto) { if (!!abierto !== S.ajustes) accion('ajustes'); },
    estado: () => {
      const e = { superficie: S.sup, seleccion: S.sel.slice(), ancho: S.W, alto: S.H, zoom: S.zoom, fondo: leerFondo(), retoque: S.retoque, retoques: clonar(retoquesLimpios()), baseOculta: { ...S.baseOculta } };
      for (const k of SUPERFICIES) e[k] = clonar(S.datos[k]);
      return e;
    },
    /** Quita todos los retoques por página (al empezar un diseño nuevo). Avisa por alCambiar. */
    vaciarRetoques() {
      if (!Object.keys(retoquesLimpios()).length && !Object.keys(S.baseOculta).length && !S.retoque) return;
      terminarEdicion(true);
      S.retoques = {};
      S.baseOculta = {};
      if (S.retoque) cambiarRetoque(null); else { render(); pintarRetoque(); }
      confirmar();
    },
    /** Vuelve a leer los artes de sección guardados por el modo avanzado. */
    recargarArtes: cargarArtes,
    /** Abre el retoque de una página ('m0'…'m11' en Mes, 's2027-01-04' en Semana) o lo cierra con null. */
    retoque: cambiarRetoque,
    /** La parte física de la mesa: seleccionar('lomo'), deseleccionar(), seleccion(), medidas. */
    partes: fis,
    destruir() {
      S.vivo = false;
      clearTimeout(reloj);
      clearTimeout(relojAviso);
      clearTimeout(esperaRecoger);
      if (manos) manos.destruir();
      if (taller) taller.destruir();
      for (const a of artes.values()) URL.revokeObjectURL(a.url);
      fis.destruir();
      ro.disconnect();
      alCargarFuente.delete(alFuente);
      limpiezas.forEach((f) => f());
      raiz.remove();
    }
  };
}
