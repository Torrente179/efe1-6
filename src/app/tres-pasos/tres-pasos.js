// Tu agenda en tres pasos y una mesa de trabajo libre.
// Une el motor de portadas (../generativa/motivos.js), el motor de hojas
// (papel-motor.js), el año (../anio/motor.js) y el editor (editor.js).
// Cada motor es opcional: si falta, la página sigue funcionando sin esa parte.
import { MOTIVOS, TODOS, PALETAS, Lienzo, codigo, luminancia, limitar, lerp } from '../generativa/motivos.js';
import { crearSonido } from './sonido.js';
import {
  guardarTraspaso, leerPortadaAvanzada, borrarPortadaAvanzada, guardarPedidoLocal,
  leerTodosArtesAvanzados, borrarArteAvanzado, SECCIONES_AVANZADO
} from '../avanzado/traspaso.js';
import { materia, mezclarHex } from './materia.js';
import { disenoLlevaOro, elementosDePliego } from '../../comun/materiales.js';
import { muestraVersiculo, resumirCitas, versiculosDe } from '../../comun/biblia.js';
import { componerAgenda } from '../imprenta/componer.js';
import ajustesAgenda from '../../contenido/agenda.json';
import DEMOS from '../../contenido/demos.json';
import datosInterior from '../../contenido/plantillas-interior.json';
import { crearVelo } from '../velo/nubes.js';
import { conAgenda3d } from '../agenda3d/puente.js';
import { crearNombreCielo } from './nombre-cielo.js';
import { PORTADA_INICIAL, MATERIA_INICIAL, NOMBRE_MUESTRA } from '../../comun/portada-inicial.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Velo de nubes entre pasos: las nubes se bajan cuando la página ya está quieta
const velo = crearVelo();
if (!reducido) {
  const precargar = () => (window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(() => velo.precargar(), { timeout: 4000 });
  if (document.readyState === 'complete') precargar(); else addEventListener('load', precargar, { once: true });
}
const fino = matchMedia('(hover: hover) and (pointer: fine)').matches;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MUESTRAS = [NOMBRE_MUESTRA, 'Mateo', 'Familia Rojas', 'Lucía', 'Daniel', 'Ester'];
const HOJA = { nombre: 0, demos: 1, mesa: 2, agenda: 3 };
const ALMACEN = 'paca-tres-pasos-v2';
const PLIEGOS = ['mes', 'dia', 'notas'];
const CON_LISTA = ['contraportada', 'paginas', ...PLIEGOS];   // lo que el modelo guarda además de la portada
const sonido = crearSonido();

const [mPapel, mAnio, mEditor] = await Promise.all([
  import('./papel-motor.js').catch(() => null),
  import('../anio/motor.js').catch(() => null),
  import('./editor.js').catch(() => null)
]);

// ---------- Estado ----------
// El nombre, el versículo, los colores y las fechas se guardan en dos sitios: en la dirección de
// la página, para recargar y compartir, y en este navegador. Si la dirección no trae nada, se
// recupera lo guardado: así quien vuelve al sitio encuentra todo junto a la portada y las páginas
// que dejó, que ya se guardaban aquí. Antes solo volvían la portada y las páginas, sobre el fondo
// de inicio.
const ALMACEN_ESTADO = 'paca-tres-pasos-estado-v1';
let estadoGuardado = '';
try { estadoGuardado = localStorage.getItem(ALMACEN_ESTADO) || ''; } catch {}
const hash = new URLSearchParams(location.hash.length > 1 ? location.hash.slice(1) : estadoGuardado);
// Un diseño que llega en la dirección (un enlace compartido) no pisa el guardado hasta que el
// visitante cambia algo. 'pendiente' = todavía no se sabe si es el suyo o uno ajeno.
let estadoAjeno = location.hash.length > 1 ? 'pendiente' : null;
// Portada con la que empieza quien llega por primera vez: una plantilla del catálogo (su fondo y
// sus elementos). Sin el editor, o si la plantilla no está, se vuelve al dibujo generado.
const plantillaInicial = mEditor?.PLANTILLAS?.find((P) => P.id === PORTADA_INICIAL) || null;
const fondoInicial = plantillaInicial && TODOS.some((m) => m.id === plantillaInicial.fondo?.motivo) ? plantillaInicial.fondo : null;
const motivoInicial = TODOS.find((m) => m.id === hash.get('m')) || (fondoInicial && TODOS.find((m) => m.id === fondoInicial.motivo)) || MOTIVOS[0];
const paletaInicial = () => (fondoInicial && PALETAS.some((p) => p.id === fondoInicial.paleta) ? fondoInicial.paleta : MOTIVOS[0].paleta);
const estado = {
  nombre: (hash.get('n') || '').slice(0, 24),
  motivo: motivoInicial.id,
  paleta: PALETAS.some((p) => p.id === hash.get('p')) ? hash.get('p') : hash.has('m') ? motivoInicial.paleta : paletaInicial(),
  variacion: Math.max(0, parseInt(hash.get('v'), 10) || 0),
  lamina: hash.get('l') !== '0',
  liso: limitar(parseInt(hash.get('c'), 10) || (!hash.has('m') && fondoInicial ? fondoInicial.liso | 0 : 0), 0, 5),
  // Fechas marcadas: [{ fecha: '2027-07-14', texto: 'Mi cumpleaños' }]
  fechas: hash.getAll('f')
    .map((v) => { const [fecha, ...resto] = v.split('~'); return { fecha, texto: (resto.join('~') || hash.get('t') || 'Día importante').slice(0, 28) }; })
    .filter((f) => /^2027-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(f.fecha))
    .slice(0, 12)
};
let paletaElegida = hash.has('p');
// Nombre de muestra mientras el visitante no ha escrito el suyo: el mismo que trae el HTML
let fantasma = estado.nombre ? '' : MUESTRAS[0];
let previa = null;
let activa = 0;
let progreso = 0;
let alcanzada = 0;
let iniciado = false;
// Portada terminada en el modo avanzado ({ url } de su imagen) cuando es la que lleva la agenda
let avanzada = null;
// Paso 2: agenda terminada elegida (id de src/contenido/demos.json) y el diseño que había antes
// de elegirla, para «Crear mi propio diseño»
const ALMACEN_DEMO = 'paca-demo-elegida';
let demoElegida = null;
try { const id = localStorage.getItem(ALMACEN_DEMO); if (DEMOS.some((D) => D.id === id)) demoElegida = id; } catch {}
let antesDeDemos = null;
// La copia de antes de las demos se guarda también en el navegador: si la página se cierra o se
// recarga mientras se mira una demo, al volver aparece el diseño propio y no la demo
const ALMACEN_ANTES = 'paca-antes-de-demos';
function fijarAntes(v) {
  antesDeDemos = v;
  try { if (v) localStorage.setItem(ALMACEN_ANTES, JSON.stringify(v)); else localStorage.removeItem(ALMACEN_ANTES); } catch {}
}

const hojas = $$('.hoja');
const entrada = $('#nombre');
const cielo = crearNombreCielo({ hoja: hojas[HOJA.nombre], entrada, reducido });

const motivoDe = (id) => TODOS.find((m) => m.id === id) || MOTIVOS[0];
const paletaDe = (id) => PALETAS.find((p) => p.id === id) || PALETAS[0];
const nombreActivo = () => (estado.nombre || fantasma).trim();
const clave = (id = estado.motivo) => `${nombreActivo().toLowerCase()}|${id}|${estado.variacion}`;
const tintaPara = (P) => (luminancia(P.c.fondo) > 0.5 ? '#151517' : '#f4f1ea');
const masOscuro = (P) => (luminancia(P.c.fondo) < luminancia(P.c.tonos[4]) ? P.hex.fondo : P.hex.tonos[4]);
const haloDe = (P) => (luminancia(P.c.fondo) > 0.5 ? P.hex.tonos[0] : P.hex.tonos[3]);

const colorMarca = (P, i = 0) => [P.hex.tonos[2], P.hex.tonos[3], P.hex.acento, P.hex.tonos[1]][i % 4];

function partesFecha(f) {
  const [, m, d] = f.split('-').map(Number);
  return { m, d };
}
const fechaLarga = (f) => { const { m, d } = partesFecha(f); return `${d} de ${MESES[m - 1]} de 2027`; };
const fechaCorta = (f) => { const { m, d } = partesFecha(f); return `${d} ${MESES[m - 1].slice(0, 3)}`; };

// Lo que se ve en una vista: en el paso 2, mientras se mira un versículo de la
// lista, el libro enseña ese versículo y su paleta antes de elegirlo.
// Con una vista (V) el contexto es el de una portada: si la tapa es de tela o cuero lleva además
// `estampa`, y todo el diseño se pinta en ese único color. Sin vista es el de las páginas
// interiores y el del editor, que no se estampan.
function contexto(V) {
  const mirando = V && V.tipo === 'versiculo' && previa;
  const M = motivoDe(mirando ? previa : estado.motivo);
  const P = mirando && !paletaElegida ? paletaDe(M.paleta) : paletaDe(estado.paleta);
  const ctx = {
    P,
    paleta: { fondo: P.hex.fondo, tonos: [...P.hex.tonos], acento: P.hex.acento },
    nombre: nombreActivo() || 'Tu nombre',
    cita: M.cita || '',
    fondo: { motivo: M.id, paleta: P.id, liso: estado.liso, lamina: estado.lamina }
  };
  if (V) ctx.estampa = materia.estampa();
  return ctx;
}

// ---------- Modelo del editor (portada y páginas) ----------
function leerModelo() {
  try {
    const m = JSON.parse(localStorage.getItem(ALMACEN) || 'null');
    if (m && Array.isArray(m.portada) && Array.isArray(m.paginas)) return m;
  } catch {}
  return null;
}
function guardarModelo() {
  try { localStorage.setItem(ALMACEN, JSON.stringify(modelo)); } catch {}
  materia.asegurar();
}
// Elementos de la portada inicial, con ids propios (las plantillas no los traen)
function portadaInicial() {
  if (!plantillaInicial) return mEditor.inicialesPortada();
  return plantillaInicial.elementos.map((e, i) => ({ ...JSON.parse(JSON.stringify(e)), id: `inicial-${i}`, z: i }));
}

// ¿Traía ya este navegador un diseño guardado? Quien llega por primera vez ve ya la primera demo
const modeloPrevio = !!leerModelo();
const modelo = mEditor
  ? (leerModelo() || { portada: portadaInicial(), paginas: mEditor.inicialesPaginas() })
  : { portada: null, paginas: null };
if (mEditor?.inicialesPliego) for (const id of PLIEGOS) if (!Array.isArray(modelo[id])) modelo[id] = mEditor.inicialesPliego(id);
// La contraportada empieza lisa, del color que lleve el lomo
if (!Array.isArray(modelo.contraportada)) modelo.contraportada = [];
// Retoques por página (lo que se añade a un mes o a una semana concretos) y páginas donde la
// plantilla común se oculta. Los escribe el editor y viajan con el modelo.
const esObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
if (!esObjeto(modelo.retoques)) modelo.retoques = {};
if (!esObjeto(modelo.baseOculta)) modelo.baseOculta = {};

// Pone el fondo de la portada en el estado sin repintar (para el arranque)
function ponerFondo(f) {
  if (!f) return;
  if (TODOS.some((m) => m.id === f.motivo)) estado.motivo = f.motivo;
  if (PALETAS.some((q) => q.id === f.paleta)) estado.paleta = f.paleta;
  if (f.liso != null) estado.liso = limitar(f.liso | 0, 0, 5);
  if (f.lamina != null) estado.lamina = !!f.lamina;
}

// Una demo que solo se estaba mirando no es el diseño de nadie: si la página se cerró en el paso 2,
// vuelve lo que había antes de mirarla (portada, páginas, fondo, materiales y crédito)
let creditoArranque;
let antesPendiente = null;
try { antesPendiente = JSON.parse(localStorage.getItem(ALMACEN_ANTES) || 'null'); } catch {}
if (mEditor && esObjeto(antesPendiente) && esObjeto(antesPendiente.modelo)) {
  const A = antesPendiente;
  for (const k of ['portada', ...CON_LISTA]) if (Array.isArray(A.modelo[k])) modelo[k] = A.modelo[k];
  modelo.inicio = A.inicio;
  ponerFondo(A.fondo);
  paletaElegida = !!A.paletaElegida;
  if (A.materia) materia.reponer(A.materia, 'demo');
  demoElegida = DEMOS.some((D) => D.id === A.demo) ? A.demo : null;
  try { if (demoElegida) localStorage.setItem(ALMACEN_DEMO, demoElegida); else localStorage.removeItem(ALMACEN_DEMO); } catch {}
  creditoArranque = A.credito ?? null;
  estadoAjeno = null;
  guardarModelo();
}
try { localStorage.removeItem(ALMACEN_ANTES); } catch {}

// Portada de inicio. `modelo.inicio` dice con qué portada de inicio empezó el diseño mientras el
// visitante no toca la portada; null = la portada ya es suya. Quien no la ha tocado ve siempre la
// portada de inicio actual, también cuando esta cambia, y una portada hecha por el visitante no
// se pierde.
const INICIO = plantillaInicial ? PORTADA_INICIAL : 'generada';
if (mEditor && !modeloPrevio) { modelo.inicio = INICIO; if (plantillaInicial) materia.partirDe(MATERIA_INICIAL); }
else if (mEditor && modelo.inicio !== null && modelo.inicio !== INICIO) {
  // Sin marca = guardado antes del 9 de diciembre de 2026, cuando la demo que solo se miraba en el
  // paso 2 quedaba como portada. Se guarda una copia y empieza con la portada de inicio actual;
  // el nombre, las fechas y las páginas se quedan.
  const antiguo = modelo.inicio === undefined;
  if (antiguo) {
    try { localStorage.setItem('paca-respaldo-portada', JSON.stringify({ modelo: leerModelo(), estado: estadoGuardado, materia: materia.leer(), demo: demoElegida })); } catch {}
  }
  modelo.portada = portadaInicial();
  modelo.inicio = INICIO;
  ponerFondo(fondoInicial || { motivo: MOTIVOS[0].id, paleta: MOTIVOS[0].paleta, liso: 0 });
  estado.variacion = 0;
  estado.lamina = true;
  paletaElegida = false;
  if (antiguo) {
    demoElegida = null;
    try { localStorage.removeItem(ALMACEN_DEMO); } catch {}
    materia.reponer(MATERIA_INICIAL, 'reinicio');
  }
  // Con la portada de inicio van sus materiales, si el visitante no eligió otros
  materia.partirDe(MATERIA_INICIAL);
  estadoAjeno = null;
  guardarModelo();
}
// La portada pasa a ser del visitante (la tocó en la mesa, eligió fondo, se quedó una demo…)
function portadaPropia() {
  if (!mEditor || antesDeDemos || modelo.inicio === null) return;
  modelo.inicio = null;
  guardarModelo();
}

// Fondo de la portada tal como lo entiende el editor (plantillas, deshacer)
const fondoActual = () => ({ motivo: estado.motivo, paleta: estado.paleta, liso: estado.liso, lamina: estado.lamina });

// `medida` ({ ancho, alto, dpr }) fija el tamaño lógico del dibujo: sirve para pintarlo a
// resolución de imprenta con las mismas proporciones que tiene en pantalla.
function pintarFondo(canvas, fondo = {}, medida = null) {
  const f = { ...fondoActual(), ...fondo };
  const dpr = medida ? medida.dpr : Math.min(window.devicePixelRatio || 1, 2);
  const w = medida ? medida.ancho : canvas.clientWidth || canvas.width / dpr || 148;
  const h = medida ? medida.alto : canvas.clientHeight || canvas.height / dpr || Math.round((w * 210) / 148);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const L = new Lienzo(canvas);
  L.w = w; L.h = h; L.dpr = dpr;
  L.fijar({ motivo: f.motivo, paleta: f.paleta, clave: clave(f.motivo), lamina: f.lamina !== false }, true);
  L.liso = f.liso | 0;
  L.t = 4;
  L.pintar();
}

function alAplicarFondo(f) {
  if (!f) return;
  if (TODOS.some((m) => m.id === f.motivo)) estado.motivo = f.motivo;
  if (PALETAS.some((q) => q.id === f.paleta)) { estado.paleta = f.paleta; paletaElegida = true; }
  if (f.liso != null) estado.liso = limitar(f.liso | 0, 0, 5);
  if (f.lamina != null) estado.lamina = !!f.lamina;
  portadaPropia();
  empuje = 1;
  aplicar();
}

// ---------- Vistas de la portada ----------
const vistas = [];

function nuevaVista(tipo, hoja, canvas, capas, extra = {}) {
  const V = { tipo, hoja, capas, lienzo: new Lienzo(canvas), ry: -20, rx: hoja === HOJA.nombre ? 0 : -4, ...extra };
  vistas.push(V);
  return V;
}

// Las piezas físicas (texto del lomo, anillos, cinta y elástico) están siempre en el libro;
// los estilos enseñan las que tocan según los datos que pone `vestirLibro`.
const PARES_ANILLO = '<i class="par"></i>'.repeat(14);
function crearLibro(atril, tipo, hoja) {
  atril.innerHTML = `
    <div class="halo" aria-hidden="true"></div>
    <div class="libro">
      <div class="contra"></div><div class="lomo"><span class="lomo-texto"></span></div>
      <div class="anillos-espina" aria-hidden="true">${PARES_ANILLO}</div>
      <div class="canto"></div><div class="canto-pie"></div><div class="canto-cima"></div>
      <i class="cinta" aria-hidden="true"></i>
      <div class="cara portada" data-cursor="Arrastra">
        <canvas role="img" aria-label="Portada generada con tu nombre y el versículo"></canvas>
        <div class="capas"></div>
        <div class="brillo"></div>
      </div>
      <div class="anillos-tapa" aria-hidden="true">${PARES_ANILLO}</div>
      <i class="elastico" aria-hidden="true"></i>
    </div>
    <div class="suelo" aria-hidden="true"></div>
    <div class="bajo">${tipo === 'demos'
    ? '<div class="demo-ficha" hidden><p class="df-quien"></p><p class="df-semana"></p><p class="df-pie"><span class="df-mat"></span><b class="df-precio"></b></p></div>'
    : '<span class="pista">Arrastra sobre la portada para cambiarla</span>'}</div>`;
  const V = nuevaVista(tipo, hoja, $('canvas', atril), $('.capas', atril), {
    libro: $('.libro', atril), cara: $('.cara', atril), halo: $('.halo', atril), cita: $('.cita', atril),
    ficha: $('.demo-ficha', atril), lomoTexto: $('.lomo-texto', atril)
  });
  conArrastre(V.cara, V.lienzo);
  return V;
}

const libroNombre = crearLibro($('[data-libro="nombre"]'), 'nombre', HOJA.nombre);
const libroDemos = crearLibro($('[data-libro="demos"]'), 'demos', HOJA.demos);
// El radio de las esquinas depende del ancho del libro en pantalla: se apunta cuando cambia
if ('ResizeObserver' in window) {
  const vigiaLibros = new ResizeObserver((entradas) => {
    for (const en of entradas) {
      const V = vistas.find((v) => v.libro === en.target);
      if (V && Math.abs((V.ancho || 0) - en.contentRect.width) > 0.5) { V.ancho = en.contentRect.width; pintarMateria(); }
    }
  });
  vigiaLibros.observe(libroNombre.libro);
  vigiaLibros.observe(libroDemos.libro);
}

// Telones: el mismo dibujo, tenue y a baja resolución, detrás de las hojas 2 y 4
for (const [id, tipo, hoja] of [['#h-demos', 'telon', HOJA.demos], ['#h-agenda', 'telon', HOJA.agenda]]) {
  const V = nuevaVista(tipo, hoja, $(`${id} .telon`), null, { telon: true });
  V.lienzo.dprMax = 1;
}

// Fondo generativo que se entrega al editor
const fondoEditor = document.createElement('div');
fondoEditor.className = 'fondo-gen';
fondoEditor.style.cssText = 'position:absolute;inset:0';
fondoEditor.innerHTML = '<canvas style="display:block;width:100%;height:100%"></canvas>';
const vistaEditor = nuevaVista('editor', HOJA.mesa, $('canvas', fondoEditor), null);

// Tapa que se entrega a la encuadernación
const tapa = document.createElement('div');
tapa.className = 'tapa portada';
tapa.innerHTML = '<canvas role="img" aria-label="Portada de tu agenda"></canvas><div class="capas"></div>';
const vistaTapa = nuevaVista('tapa', HOJA.agenda, $('canvas', tapa), $('.capas', tapa));

// Solo se pintan las portadas que se ven. Las de los otros pasos quedan apuntadas y se ponen al día
// con la página quieta (prepararVecinas) o, como tarde, en cuanto su hoja empieza a asomar: así
// escribir el nombre no repinta tres libros, ni la primera visita baja la copia de imprenta.
function pintarCapas() {
  for (const V of vistas) if (V.capas) V.capasPendientes = true;
  pintarCapasPendientes(aLaVista);
  prepararVecinas();
}
function pintarCapasPendientes(toca) {
  for (const V of vistas) {
    if (!V.capas || !V.capasPendientes || !toca(V.hoja)) continue;
    V.capasPendientes = false;
    const ctx = contexto(V);
    const P = ctx.P;
    if (mEditor && modelo.portada) {
      // La tapa de «Tu agenda» enseña las obras a la resolución con que se imprimen
      mEditor.pintarElementos(V.capas, modelo.portada, V === vistaTapa ? { ...ctx, calidadArte: 'impresion' } : ctx);
      continue;
    }
    if (!V.placa) {
      V.capas.innerHTML = '<div class="placa"><span class="n"></span><span class="d"></span></div>';
      V.placa = $('.placa', V.capas);
    }
    $('.n', V.placa).textContent = ctx.nombre;
    $('.d', V.placa).textContent = ctx.cita ? `Agenda 2027 · ${ctx.cita}` : 'Agenda 2027';
    V.placa.style.setProperty('--placa', P.hex.fondo);
    V.placa.style.setProperty('--placa-tinta', tintaPara(P));
    V.placa.style.boxShadow = luminancia(P.c.fondo) <= 0.5 ? 'inset 0 0 0 1px rgba(255,255,255,0.3)' : '';
  }
}

// ---------- Controles de fondo (pestaña «Fondo» del editor) ----------
function crearMuestras(destino) {
  for (const P of PALETAS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'muestra';
    b.dataset.paleta = P.id;
    b.setAttribute('aria-label', `Colores ${P.nombre}`);
    b.title = P.nombre;
    b.style.background = `conic-gradient(from 45deg, ${P.hex.fondo} 0 25%, ${P.hex.tonos[1]} 0 50%, ${P.hex.tonos[3]} 0 75%, ${P.hex.tonos[4]} 0)`;
    destino.append(b);
  }
}

// Pestaña «Fondo» para la bandeja del editor
const panelFondo = document.createElement('div');
panelFondo.className = 'pf';
panelFondo.innerHTML = `
  <span class="etq">Dibujo</span>
  <div class="pf-motivos">${TODOS.map((M) => `<button type="button" class="mini pf-motivo" data-motivo="${M.id}">${M.nombre}</button>`).join('')}</div>
  <span class="etq">Colores</span>
  <div class="paletas"></div>
  <div class="pf-lisos" hidden>
    <span class="etq">Color del fondo liso</span>
    <div class="pf-tonos">${[0, 1, 2, 3, 4, 5].map((i) => `<button type="button" class="muestra" data-liso="${i}" aria-label="Tono ${i + 1}"></button>`).join('')}</div>
  </div>
  <div class="pf-acciones">
    <button type="button" class="mini" data-accion="otra">Otra variación</button>
    <button type="button" class="mini conmuta" data-accion="lamina" aria-pressed="true">Lámina dorada</button>
  </div>`;
crearMuestras($('.paletas', panelFondo));
const estiloPanel = document.createElement('style');
estiloPanel.textContent = `
  .pf { display: grid; gap: 10px; align-content: start; }
  .pf .etq { margin: 6px 0 0; }
  .pf-motivos, .pf-acciones, .pf-tonos, .pf .paletas { display: flex; flex-wrap: wrap; gap: 6px; }
  .pf-motivo { min-height: 36px; padding: 0 12px; font-size: 13.5px; }
  .pf-motivo[aria-pressed="true"] { background: var(--tinta); border-color: var(--tinta); color: var(--papel); }
  .pf .muestra { width: 32px; height: 32px; }
  .pf-lisos .etq { display: block; margin-bottom: 12px; }
  .pf-lisos[hidden] { display: none; }`;
document.head.append(estiloPanel);

function elegirMotivo(id) {
  const M = motivoDe(id);
  estado.motivo = M.id;
  if (!paletaElegida && M.id !== 'liso') estado.paleta = M.paleta;
  previa = null;
  for (const V of vistas) V.lienzo.origen = V.lienzo.px != null && V.lienzo.w ? [V.lienzo.px / V.lienzo.w, V.lienzo.py / V.lienzo.h] : [0.5, 0.5];
  empuje = 1;
  aplicar();
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-motivo],[data-paleta],[data-accion],[data-liso],[data-ir],[data-sig]');
  if (!b) return;
  if (b.dataset.motivo || b.dataset.paleta || b.dataset.accion || b.dataset.liso) portadaPropia();
  if (b.dataset.motivo) { elegirMotivo(b.dataset.motivo); sonido.elegir(); }
  else if (b.dataset.paleta) { estado.paleta = b.dataset.paleta; paletaElegida = true; aplicar(); sonido.elegir(); }
  else if (b.dataset.accion === 'otra') { estado.variacion += 1; empuje = 1; aplicar(); }
  else if (b.dataset.accion === 'lamina') { estado.lamina = !estado.lamina; aplicar(); }
  else if (b.dataset.liso) { estado.liso = Number(b.dataset.liso); aplicar(); }
  else if (b.dataset.ir) irA(Number(b.dataset.ir));
  else if ('sig' in b.dataset) siguiente();
});

// Pestaña «Fechas» para la bandeja del editor: los días especiales que antes tenían su propio
// paso. Cada fecha marcada sale en su página de la agenda y en la página del año.
const FESTIVOS = mAnio?.FESTIVOS || new Map();
const panelFechas = document.createElement('div');
panelFechas.className = 'pfe';
panelFechas.innerHTML = `
  <p class="pfe-guia">Un cumpleaños, un aniversario, un bautismo. Toca el día y sale en su página de tu agenda.</p>
  <div class="pfe-cal">
    <div class="pfe-cab">
      <button type="button" class="pfe-flecha" data-pfe-mes="-1" aria-label="Mes anterior"><svg width="8" height="12" viewBox="0 0 8 12" aria-hidden="true"><path d="M6 1L1.5 6 6 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <b class="pfe-mes" aria-live="polite"></b>
      <button type="button" class="pfe-flecha" data-pfe-mes="1" aria-label="Mes siguiente"><svg width="8" height="12" viewBox="0 0 8 12" aria-hidden="true"><path d="M2 1l4.5 5L2 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </div>
    <div class="pfe-sem" aria-hidden="true">${'LMXJVSD'.split('').map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="pfe-dias"></div>
  </div>
  <span class="etq">Marcados</span>
  <div class="pfe-lista"></div>
  <p class="pfe-vacio">Todavía no hay fechas marcadas. Puedes marcar hasta 12.</p>`;
let mesFechas = 0;
function pintarFechas(enfocar = '') {
  const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  $('.pfe-mes', panelFechas).textContent = `${meses[mesFechas]} 2027`;
  $('[data-pfe-mes="-1"]', panelFechas).disabled = mesFechas === 0;
  $('[data-pfe-mes="1"]', panelFechas).disabled = mesFechas === 11;
  const hueco = (new Date(2027, mesFechas, 1).getDay() + 6) % 7;
  const dias = new Date(2027, mesFechas + 1, 0).getDate();
  const marcadas = new Set(estado.fechas.map((f) => f.fecha));
  const caja = $('.pfe-dias', panelFechas);
  caja.replaceChildren();
  for (let i = 0; i < hueco; i++) caja.append(document.createElement('span'));
  for (let d = 1; d <= dias; d++) {
    const fecha = `2027-${String(mesFechas + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.pfeDia = fecha;
    b.textContent = String(d);
    b.setAttribute('aria-pressed', String(marcadas.has(fecha)));
    const festivo = FESTIVOS.get(fecha);
    if (festivo) { b.classList.add('pfe-festivo'); b.title = festivo === 'Festivo' ? 'Festivo' : `Festivo: ${festivo}`; }
    b.setAttribute('aria-label', fechaLarga(fecha) + (festivo ? ', festivo' : ''));
    caja.append(b);
  }
  const lista = $('.pfe-lista', panelFechas);
  lista.replaceChildren();
  for (const f of [...estado.fechas].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const fila = document.createElement('div');
    fila.className = 'pfe-fila';
    const b = document.createElement('b');
    b.textContent = fechaCorta(f.fecha);
    const campo = document.createElement('input');
    Object.assign(campo, { type: 'text', maxLength: 28, value: f.texto, placeholder: 'Qué pasa ese día', autocomplete: 'off' });
    campo.dataset.pfeTexto = f.fecha;
    campo.setAttribute('aria-label', `Qué pasa el ${fechaLarga(f.fecha)}`);
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.className = 'pfe-quitar';
    quitar.dataset.pfeQuitar = f.fecha;
    quitar.setAttribute('aria-label', `Quitar el ${fechaLarga(f.fecha)}`);
    quitar.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    fila.append(b, campo, quitar);
    lista.append(fila);
  }
  $('.pfe-vacio', panelFechas).hidden = estado.fechas.length > 0;
  if (enfocar) { const c = $(`[data-pfe-texto="${enfocar}"]`, panelFechas); if (c) { c.focus(); c.select(); } }
}
panelFechas.addEventListener('click', (ev) => {
  const flecha = ev.target.closest('[data-pfe-mes]');
  if (flecha) { mesFechas = limitar(mesFechas + Number(flecha.dataset.pfeMes), 0, 11); pintarFechas(); return; }
  const dia = ev.target.closest('[data-pfe-dia]');
  if (dia) {
    const fecha = dia.dataset.pfeDia;
    if (!estado.fechas.some((f) => f.fecha === fecha)) {
      if (estado.fechas.length >= 12) return;
      estado.fechas.push({ fecha, texto: 'Día importante' });
      aplicar();
      sonido.elegir();
    }
    pintarFechas(fecha);
    return;
  }
  const quitar = ev.target.closest('[data-pfe-quitar]');
  if (quitar) {
    estado.fechas = estado.fechas.filter((f) => f.fecha !== quitar.dataset.pfeQuitar);
    aplicar();
    pintarFechas();
  }
});
panelFechas.addEventListener('input', (ev) => {
  const campo = ev.target.closest('[data-pfe-texto]');
  const f = campo && estado.fechas.find((x) => x.fecha === campo.dataset.pfeTexto);
  if (f) f.texto = campo.value.slice(0, 28);
});
panelFechas.addEventListener('change', (ev) => {
  const campo = ev.target.closest('[data-pfe-texto]');
  const f = campo && estado.fechas.find((x) => x.fecha === campo.dataset.pfeTexto);
  if (!f) return;
  f.texto = campo.value.trim().slice(0, 28) || 'Día importante';
  campo.value = f.texto;
  aplicar();
});
panelFechas.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.matches('[data-pfe-texto]')) { ev.preventDefault(); ev.target.blur(); }
});
estiloPanel.textContent += `
  .pfe { display: grid; gap: 10px; align-content: start; }
  .pfe .etq { margin: 6px 0 0; }
  .pfe-guia { margin: 0; font-size: 13px; line-height: 1.35; color: var(--tinta-2, #55544f); }
  .pfe-cal, .pfe-fila { border-radius: 14px; background: rgba(255, 255, 255, 0.72); box-shadow: 0 0 0 1px rgba(21, 21, 23, 0.05); }
  .pfe-cal { padding: 10px 12px; }
  .pfe-cab { display: flex; align-items: center; justify-content: space-between; height: 30px; }
  .pfe-cab b { font-size: 13px; font-weight: 700; }
  .pfe-flecha { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%; background: rgba(21, 21, 23, 0.055); color: var(--tinta, #151517); }
  .pfe-flecha:disabled { opacity: 0.3; }
  .pfe-sem, .pfe-dias { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; }
  .pfe-sem { margin-top: 6px; font-size: 11px; font-weight: 700; color: var(--tinta-3, #8f8d86); }
  .pfe-dias { gap: 2px; margin-top: 4px; }
  .pfe-dias button { height: 30px; padding: 0; border: 0; border-radius: 999px; background: transparent; font: inherit; font-size: 13px; font-weight: 500; color: var(--tinta, #151517); }
  .pfe-dias button:hover { background: rgba(21, 21, 23, 0.06); }
  .pfe-dias button.pfe-festivo { color: ${mAnio?.ROJO_FESTIVO || '#c4381f'}; }
  .pfe-dias button[aria-pressed="true"] { background: var(--tinta, #151517); color: var(--papel, #fbf9f4); font-weight: 700; }
  .pfe-lista { display: grid; gap: 6px; }
  .pfe-fila { display: flex; align-items: center; gap: 8px; padding: 4px 4px 4px 12px; }
  .pfe-fila b { flex: none; font-size: 13px; font-weight: 700; }
  .pfe-fila input { flex: 1; min-width: 0; height: 32px; padding: 0 6px; border: 0; border-radius: 8px; background: transparent; font: inherit; font-size: 13px; color: var(--tinta-2, #55544f); }
  .pfe-fila input:focus { outline: 2px solid var(--tinta, #151517); outline-offset: -1px; background: #fff; color: var(--tinta, #151517); }
  .pfe-quitar { flex: none; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--tinta-2, #55544f); }
  .pfe-quitar:hover { background: rgba(21, 21, 23, 0.06); }
  .pfe-vacio { margin: 0; font-size: 13px; color: var(--tinta-3, #8f8d86); }
  .pfe-vacio[hidden] { display: none; }`;

// ---------- Editor ----------
// La mesa se monta cuando hace falta: con la página ya quieta, al elegir una demo o al ir a la mesa.
// Son más de mil nodos y decenas de miniaturas que en el primer paso no se ven.
let editor = null;
let editorPendiente = false;   // hay cambios de estado que la mesa, escondida, aún no refleja
function asegurarEditor() {
  if (editor || !mEditor) return editor;
  editor = mEditor.crearEditor({
    contenedor: $('#editor'),
    portada: { fondo: fondoEditor, elementos: modelo.portada },
    contraportada: { elementos: modelo.contraportada },
    paginas: { elementos: modelo.paginas },
    pliegos: Object.fromEntries(PLIEGOS.filter((id) => modelo[id]).map((id) => [id, { elementos: modelo[id] }])),
    retoques: modelo.retoques,
    baseOculta: modelo.baseOculta,
    pintarFondo,
    alAplicarFondo,
    fondoActual,
    contexto,
    pestanas: [{ id: 'fondo', titulo: 'Fondo', contenido: panelFondo }, { id: 'fechas', titulo: 'Fechas', contenido: panelFechas }],
    creditoInicial: creditoArranque !== undefined ? creditoArranque : modelo.inicio === PORTADA_INICIAL && plantillaInicial ? PORTADA_INICIAL : null,
    alCambiar(superficie, elementos) {
      modelo[superficie] = elementos;
      if (superficie === 'portada') portadaPropia();
      guardarModelo();
      pintarEdicion();
      if (superficie === 'portada') pintarCapas();
      if (superficie === 'portada' || superficie === 'contraportada') pintarMateria();   // puede cambiar la lámina, y con ella el precio
    },
    alEditarLigado(claveLigada, texto) {
      if (claveLigada !== 'nombre') return;
      pararDemo();
      estado.nombre = String(texto).replace(/\s+/g, ' ').slice(0, 24);
      entrada.value = estado.nombre;
      aplicar();
    }
  });
  if (avanzada) editor.portadaExterna?.(notaAvanzada(false));
  editorPendiente = false;
  if (activa >= HOJA.demos) ponerLuz();
  return editor;
}
// La superficie y la luz de la mesa (mesa-luz.js). Se piden desde el paso 2, en un rato libre: en el
// primer paso no se ven y no deben quitarle nada a la carga
let luzMesa = null;
let luzPedida = false;
function ponerLuz() {
  if (luzPedida || !editor) return;
  luzPedida = true;
  Promise.all([import('./mesa-luz.js'), activa === HOJA.mesa ? null : new Promise((r) => (window.requestIdleCallback || setTimeout)(r))]).then(([{ crearMesaLuz }]) => {
    const raiz = $('#editor .ed-raiz');
    luzMesa = raiz && crearMesaLuz({ paso: $('#h-mesa'), raiz, escenario: raiz.querySelector('.ed-escenario'), libro: raiz.querySelector('.ed-caja-sup'), antesDe: raiz.querySelector('.ed-historial') });
    luzMesa?.ver(activa === HOJA.mesa);
  }).catch(() => {});
}
function refrescarEditor() {
  if (!editor) return;
  if (aLaVista(HOJA.mesa)) { editorPendiente = false; editor.refrescar(); } else editorPendiente = true;
}
if (!mEditor) {
  $('#editor').innerHTML = '<p class="editor-vacio">La mesa de trabajo no se pudo cargar.</p>';
}

// ---------- Fechas ----------
// Las marcas de las fechas en la página del año (instantánea) van con los colores de la paleta
let bajando = false;
const marcasPara = (P) => estado.fechas.map((f, k) => ({ fecha: f.fecha, texto: f.texto, color: colorMarca(P, k) }));

// ---------- Hojas ----------
let pila = null;
let enc = null;
const visibles = new Set([0]);

function alActivar() {
  alcanzada = Math.max(alcanzada, activa);
  ponerAlDia();
  for (const b of $$('.ruta button')) {
    const i = Number(b.dataset.ir);
    if (i === activa) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.classList.toggle('hecho', i < alcanzada || (i < activa));
  }
  bloquear();
  // Llegar a la mesa confirma la agenda elegida en el paso 2: «Crear mi propio diseño» ya no la deshace.
  // Volver al paso 1 sin elegirla devuelve el diseño propio: en el paso 2 las demos solo se miran.
  if (activa >= HOJA.mesa) confirmarDemo();
  else if (activa < HOJA.demos && antesDeDemos) restaurarDiseno();
  if (activa >= HOJA.demos) ponerLuz();
  luzMesa?.ver(activa === HOJA.mesa);
  if (activa === HOJA.demos) entrarDemos();
  if (activa === HOJA.agenda && enc) {
    // Al llegar, el libro ya lleva los materiales, el lomo y el precio de ahora
    pintarMateria();
    enc.reiniciar?.();
    if (enc.estado?.().abierta) enc.cerrar?.();
    Promise.resolve(enc.reproducir?.()).then(() => { if (activa === HOJA.agenda) { sonido.listo(); precalentar(); } });
  }
  cielo.activar(activa === HOJA.nombre);
  if (activa === HOJA.nombre) reanudarDemo(); else if (iniciado) dormirDemo();
  if (activa === HOJA.agenda) adelantarPagina('/pedido');
  if (activa === HOJA.mesa) adelantarAgenda();
  despertar();
}

// Baja con prioridad mínima el código de una página a la que se puede ir desde aquí, para que al
// abrirla ya esté. La lista sale de su propio HTML. Con ahorro de datos o conexión lenta, no.
const adelantadas = new Set();
async function adelantarPagina(ruta) {
  const red = navigator.connection;
  if (adelantadas.has(ruta) || (red && (red.saveData || /2g|3g/.test(red.effectiveType || '')))) return;
  adelantadas.add(ruta);
  await esperar(2500);
  await ocioso();
  try {
    const doc = new DOMParser().parseFromString(await (await fetch(ruta, { priority: 'low' })).text(), 'text/html');
    for (const n of doc.querySelectorAll('script[type="module"][src], link[rel="modulepreload"]')) {
      const l = document.createElement('link');
      l.rel = 'prefetch';
      l.href = n.getAttribute('src') || n.getAttribute('href');
      document.head.append(l);
    }
  } catch { /* es solo un adelanto */ }
}

// El motor 3D de «Tu agenda» se baja desde la mesa, con la página quieta, para no hacer esperar allá
let agendaAdelantada = false;
async function adelantarAgenda() {
  const red = navigator.connection;
  if (agendaAdelantada || (red && (red.saveData || /2g|3g/.test(red.effectiveType || '')))) return;
  agendaAdelantada = true;
  await esperar(3000);
  await ocioso();
  enc?.preparar?.();
}

function bloquear() {
  // con la agenda abierta la rueda acerca y las flechas pasan páginas: el paso no se mueve
  pila?.bloquear(activa === HOJA.mesa || bajando || (hojeando && activa === HOJA.agenda) ? 'ambos' : false);
}

// Los botones que cambian de paso lo hacen bajo el velo de nubes; con la rueda o el dedo,
// una hoja se desvanece y aparece la siguiente. Sin las nubes cargadas todavía, o con movimiento
// reducido, no hay velo.
function irA(n) {
  const destino = limitar(n, 0, hojas.length - 1);
  if (destino >= HOJA.mesa) asegurarEditor();
  const mover = (animado) => {
    if (pila) pila.irA(destino, { animado });
    else hojas[destino].scrollIntoView({ behavior: animado ? 'smooth' : 'auto' });
  };
  if (!reducido && destino !== activa && velo.listo()) {
    // El coro entra con las nubes y se ilumina cuando se abren (coro-nubes.js)
    const pase = velo.pasando() ? null : sonido.nubes({ destino, sentido: destino > activa ? 1 : -1, cubre: velo.cubre });
    velo.pasar(() => mover(false), { alAbrir: () => { pase?.abrir(); asomarSonido(); } });
  }
  else mover(!reducido);
}
const siguiente = () => irA(activa + 1);

if (mPapel?.crearPila) {
  pila = mPapel.crearPila({ hojas });
  pila.alCambiar((e) => {
    progreso = e.progreso;
    ponerAlDia();
    if (e.activa !== activa) { activa = e.activa; alActivar(); }
    despertar();
  });
} else {
  document.documentElement.classList.add('sin-pila');
  const vigia = new IntersectionObserver((entradas) => {
    for (const en of entradas) {
      const i = hojas.indexOf(en.target);
      if (en.isIntersecting) visibles.add(i); else visibles.delete(i);
      if (en.intersectionRatio > 0.55 && i !== activa) { activa = i; progreso = i; alActivar(); }
    }
    ponerAlDia();
    despertar();
  }, { threshold: [0, 0.55] });
  hojas.forEach((h) => vigia.observe(h));
}

// ---------- Páginas interiores de la agenda que se hojea ----------
// Son las páginas reales, en el orden y con las fechas con que se imprimen (componerAgenda, el
// mismo que usa la imprenta): presentación, año, cada mes con sus semanas y las notas. Al motor
// se le entregan todas, pero vacías. Cada una sabe pintarse y vaciarse, y el motor solo mantiene
// pintadas las de los pliegos cercanos al que se ve: abrir la agenda no espera a pintar 144
// páginas ni las guarda todas en memoria.
const MESES_CORTOS = MESES.map((m) => m[0].toUpperCase() + m.slice(1, 3));
let paginasListas = [];   // lo que recibe el motor: guarda, páginas y guarda
let secciones = [];       // [{ texto, titulo, pliego }]: a dónde salta cada botón
let totalPaginas = 0;
let firmaEstructura = '';
let selloFechas = '';
let fotoAnio = { firma: '', promesa: null };
const salto = $('#hojeo-salto');
let hojeando = false;                             // la agenda del último paso está abierta
// Cede el turno al navegador para no bloquear un cuadro con trabajo pesado
const ocioso = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 30)));

// La agenda tal como se imprime. El total de páginas se completa hasta el múltiplo que pide la
// encuadernación elegida (cuadernillos de 16 en las cosidas, hojas sueltas en la de argolla),
// igual que hace la imprenta.
function componer() {
  return componerAgenda({ modelo, estado }, { ...ajustesAgenda, multiploDePaginas: materia.geometria().multiploPaginas });
}

// Cuántas páginas lleva, sin componerla entera cada vez que se pregunta
let cuentaPaginas = { clave: '', total: 0 };
function totalDePaginas() {
  const clave = materia.geometria().multiploPaginas + '|' + ['mes', 'paginas', 'notas'].map((sup) => (Array.isArray(modelo[sup]) ? 1 : 0)).join('');
  if (cuentaPaginas.clave !== clave) cuentaPaginas = { clave, total: componer().resumen.total };
  return cuentaPaginas.total;
}

// Una página vacía que sabe pintarse (_pintar) y soltar lo que pintó (_vaciar)
function cascaron(clase, pintar, vaciar) {
  const d = document.createElement('div');
  d.className = 'pag ' + clase;
  d._pintada = false;
  if (pintar) d._pintar = () => pintar(d);
  if (vaciar) d._vaciar = () => vaciar(d);
  return d;
}

// Guarda: el dibujo de la portada sobre un tono de la paleta
function pintarGuarda(d) {
  const P = paletaDe(estado.paleta);
  d.style.background = P.hex.tonos[1];
  const firma = `${clave()}|${P.id}|${estado.liso}`;
  if (d._firma === firma && d.firstElementChild) return;
  d._firma = firma;
  let lienzo = d.firstElementChild;
  if (!lienzo) { lienzo = document.createElement('canvas'); d.append(lienzo); }
  // Con medida fija el dibujo no depende de dónde esté la página ni obliga a medirla
  pintarFondo(lienzo, { lamina: false }, { ancho: 296, alto: 420, dpr: 2 });
}
function vaciarGuarda(d) { d.replaceChildren(); d._firma = ''; }

function pintarPresentacion(d) {
  const M = motivoDe(estado.motivo);
  if (!d.firstElementChild) {
    d.innerHTML = '<span class="pp-de">Esta agenda es de</span><span class="pp-nombre"></span><span class="pp-linea"></span><span class="pp-verso"></span><span class="pp-ref"></span><span class="pp-pie"><span>Agenda 2027</span><span class="pp-codigo"></span></span>';
  }
  $('.pp-nombre', d).textContent = nombreActivo() || 'Tu nombre';
  $('.pp-verso', d).textContent = M.texto ? `«${M.texto}»` : '';
  $('.pp-ref', d).textContent = M.cita ? `${M.cita} · Reina-Valera 1909` : '';
  $('.pp-codigo', d).textContent = $('#res-codigo').textContent;
}

// El año es una imagen fija del motor del año, con las fechas marcadas. Se dibuja una vez y se
// guarda mientras no cambien el nombre ni las fechas.
function fotoDelAnio() {
  const nombre = nombreActivo();
  const marcas = marcasPara(paletaDe(estado.paleta));
  const firma = nombre + '|' + JSON.stringify(marcas);
  if (fotoAnio.firma !== firma) {
    fotoAnio = {
      firma,
      promesa: mAnio.instantanea({ nivel: 0, ancho: 592, nombre, marcas, fiestas: true, fondo: '#ffffff' })
        .then((lienzo) => { lienzo.removeAttribute('style'); return lienzo; })
        .catch((e) => { console.warn('No se pudo preparar la página del año', e); return null; })
    };
  }
  return fotoAnio;
}
function pintarAnio(d) {
  if (!mAnio?.instantanea) return;
  const foto = fotoDelAnio();
  d._espera = foto.promesa.then((lienzo) => {
    if (lienzo && d._pintada && foto === fotoAnio && lienzo.parentNode !== d) d.replaceChildren(lienzo);
  });
}
function vaciarAnio(d) { d.replaceChildren(); }

// Artes de sección hechos en el modo avanzado: una imagen transparente a pliego entero para la
// semana, el mes, el día, las notas o un mes concreto ('m0'…'m11'). Se leen de este navegador,
// como hacen la mesa y la imprenta, y van debajo o encima del calendario del cliente.
const artesSeccion = new Map();   // sección → { url, conSangre, sangreMm, posicion }
async function cargarArtesSeccion() {
  let todos = {};
  try { todos = await leerTodosArtesAvanzados(); } catch { /* sin almacén: no hay artes */ }
  for (const a of artesSeccion.values()) URL.revokeObjectURL(a.url);
  artesSeccion.clear();
  for (const [seccion, r] of Object.entries(todos || {})) {
    const imagen = r && (r.imagen || r.png);
    if (seccion === 'portada' || !(imagen instanceof Blob)) continue;
    artesSeccion.set(seccion, {
      url: URL.createObjectURL(imagen),
      conSangre: r.conSangre !== false,
      sangreMm: Number(r.sangreMm) > 0 ? Number(r.sangreMm) : 3,
      posicion: r.posicion === 'encima' ? 'encima' : 'debajo'
    });
  }
  for (const d of paginasListas) if (d._pintada && d._pintar) d._pintar();
}

// El arte de un mes concreto manda sobre el de todos los meses
function ponerArteSeccion(dentro, pagina) {
  const clavePagina = pagina.fecha?.clave;
  const arte = artesSeccion.get(clavePagina && artesSeccion.has(clavePagina) ? clavePagina : pagina.superficie);
  let img = dentro.querySelector(':scope > .pag-arte-avanzado');
  if (!arte) { img?.remove(); return; }
  if (!img) {
    img = new Image();
    img.className = 'pag-arte-avanzado';
    img.alt = '';
    img.draggable = false;
    dentro.prepend(img);
  }
  if (img.getAttribute('src') !== arte.url) img.src = arte.url;
  img.dataset.posicion = arte.posicion;
  // La imagen trae la sangre: se saca hacia fuera para que el corte caiga en el borde de la página
  const sx = arte.conSangre ? (arte.sangreMm / 296) * 100 : 0;
  const sy = arte.conSangre ? (arte.sangreMm / 210) * 100 : 0;
  Object.assign(img.style, { left: -sx + '%', top: -sy + '%', width: 100 + sx * 2 + '%', height: 100 + sy * 2 + '%' });
}

// Media plantilla (mes, semana o notas) con su fecha y, si lo tiene, el retoque de esa página
function pintarMitad(d) {
  const pagina = d._pagina;
  if (!mEditor || !pagina) return;
  let dentro = d.firstElementChild;
  if (!dentro) {
    dentro = document.createElement('div');
    dentro.className = 'pag-pliego ' + pagina.lado;
    d.append(dentro);
  }
  ponerArteSeccion(dentro, pagina);
  // Las fechas marcadas no cuentan en la firma con la que el editor decide si repinta
  if (d._sello !== selloFechas) {
    d._sello = selloFechas;
    const capa = $('.ed-capa', dentro);
    if (capa) capa._firma = null;
  }
  mEditor.pintarElementos(dentro, elementosDePliego(modelo, pagina.superficie, pagina.fecha?.clave), { ...contexto(), fecha: pagina.fecha });
}
// La capa del editor se queda, vacía: el editor recuerda cada capa que pinta, y así al hojear
// no se le acumulan capas sueltas
function vaciarMitad(d) {
  const capa = $('.ed-capa', d);
  if (capa) { capa.replaceChildren(); capa._firma = null; capa._args = null; }
  $('.pag-arte-avanzado', d)?.remove();
}

// A qué pliego salta cada botón. La página i de la agenda va en la posición i + 1 de la lista
// (la 0 es la guarda), y cada pliego enseña dos posiciones.
function seccionesDe(paginas) {
  const pliegoDe = (i) => Math.floor((i + 1) / 2);
  const lista = [{ texto: 'Presentación', titulo: 'Ir a la presentación', pliego: 0 }];
  for (let m = 0; m < 12; m++) {
    let i = paginas.findIndex((p) => p.tipo === 'pliego' && p.superficie === 'mes' && p.fecha?.mes === m);
    if (i < 0) i = paginas.findIndex((p) => p.tipo === 'pliego' && p.superficie === 'paginas' && p.fecha?.mes === m);
    if (i >= 0) lista.push({ texto: MESES_CORTOS[m], titulo: `Ir a ${MESES[m]}`, pliego: pliegoDe(i) });
  }
  const notas = paginas.findIndex((p) => p.tipo === 'pliego' && p.superficie === 'notas');
  if (notas >= 0) lista.push({ texto: 'Notas', titulo: 'Ir a las notas', pliego: pliegoDe(notas) });
  return lista;
}

function pintarSalto() {
  saltoMarcado = -1;
  salto.replaceChildren(...secciones.map((sec, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = sec.texto;
    b.title = sec.titulo;
    b.setAttribute('aria-label', sec.titulo);
    b.dataset.salto = String(k);
    return b;
  }));
}

// Marca la sección del pliego que se ve y la deja a la vista en la barra
let saltoMarcado = -1;
let centradoPedido = false;
function marcarSalto(pliego) {
  let actual = 0;
  secciones.forEach((sec, k) => { if (sec.pliego <= pliego) actual = k; });
  if (actual === saltoMarcado && salto.children[actual]?.hasAttribute('aria-current')) return;
  saltoMarcado = actual;
  [...salto.children].forEach((b, k) => { if (k === actual) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  // Centrar el botón obliga a medir la barra. Se deja para el siguiente cuadro, cuando el
  // navegador ya tiene las medidas hechas: medir aquí mismo le haría recalcular la hoja entera
  // justo al abrir la agenda.
  if (centradoPedido) return;
  centradoPedido = true;
  requestAnimationFrame(() => {
    centradoPedido = false;
    const b = salto.children[saltoMarcado];
    if (!b || salto.hidden || salto.scrollWidth <= salto.clientWidth) return;
    const caja = salto.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    salto.scrollLeft += r.left - caja.left - (caja.width - r.width) / 2;
  });
}

function textoPosicion(pliego) {
  const vale = (n) => (n >= 1 && n <= totalPaginas ? n : 0);
  const izq = vale(2 * pliego);
  const der = vale(2 * pliego + 1);
  if (izq && der) return `Páginas ${izq} y ${der} de ${totalPaginas}`;
  return izq || der ? `Página ${izq || der} de ${totalPaginas}` : '';
}

// Compone la agenda con el diseño de ahora y devuelve la lista para el motor. Si la estructura
// no cambió se conservan las mismas páginas, y lo que ya estaba pintado se pone al día.
function prepararPaginas() {
  if (!enc?.abrir) return paginasListas;
  const { paginas } = componer();
  const firma = paginas.map((p) => `${p.tipo[0]}${p.superficie || ''}${p.lado || ''}${p.fecha?.clave || ''}`).join(' ');
  if (firma !== firmaEstructura) {
    firmaEstructura = firma;
    totalPaginas = paginas.length;
    paginasListas = [
      cascaron('pag-guarda', pintarGuarda, vaciarGuarda),
      ...paginas.map((p) => (p.tipo === 'presentacion' ? cascaron('pag-pertenece', pintarPresentacion)
        : p.tipo === 'anio' ? cascaron('pag-anio', pintarAnio, vaciarAnio)
          : p.tipo === 'pliego' ? cascaron('pag-mitad', pintarMitad, vaciarMitad)
            : cascaron('pag-blanca'))),
      cascaron('pag-guarda', pintarGuarda, vaciarGuarda)
    ];
    secciones = seccionesDe(paginas);
    pintarSalto();
  }
  paginas.forEach((p, i) => { paginasListas[i + 1]._pagina = p; });
  selloFechas = JSON.stringify(estado.fechas);
  for (const d of paginasListas) if (d._pintada && d._pintar) d._pintar();
  return paginasListas;
}

// Con la agenda ya armada y la página quieta, deja lista la imagen del año (es lo único que
// tarda en dibujarse) para que abrir no espere por ella
async function precalentar() {
  if (!enc?.abrir || !mAnio?.instantanea) return;
  await ocioso();
  if (activa === HOJA.agenda) fotoDelAnio();
}

// Dos planchas: la de la lámina y, si el diseño lleva algo grabado en seco, la del golpe en seco
async function planchas(rasterizar, elementos, estampa, ctx) {
  const enSeco = estampa.tipo === 'relieve' ? [] : elementos.filter((e) => e.seco);
  return {
    imagen: await rasterizar(enSeco.length ? elementos.filter((e) => !e.seco) : elementos, ctx),
    seco: enSeco.length ? await rasterizar(enSeco, ctx) : null
  };
}

// La portada como imagen: la estampa o la imprime la agenda 3D del paso «Tu agenda». En tela o
// cuero va sola, sin fondo, y quien la recibe la convierte en estampado; impresa, va con su fondo.
let fotoTapa = { firma: '', promesa: null };
function imagenPortada() {
  const estampa = avanzada?.url ? null : materia.estampa();
  const elementos = modelo.portada || mEditor?.inicialesPortada() || [];
  const firma = JSON.stringify([avanzada?.url || '', estampa, clave(), estado.paleta, estado.liso, nombreActivo(), avanzada?.url ? 0 : elementos]);
  if (fotoTapa.firma !== firma) {
    const promesa = (async () => {
      if (avanzada?.url) return { tipo: 'impresa', imagen: await (await fetch(avanzada.url)).blob() };
      const { rasterizarPortada } = await import('../agenda3d/rasterizar.js');
      if (estampa) return { tipo: 'estampada', estampa, ...await planchas(rasterizarPortada, elementos, estampa, contexto(vistaTapa)) };
      const fondo = document.createElement('canvas');
      pintarFondo(fondo, {}, { ancho: 296, alto: 420, dpr: 4 });
      return { tipo: 'impresa', imagen: await rasterizarPortada(elementos, contexto(vistaTapa), fondo) };
    })();
    fotoTapa = { firma, promesa };
    promesa.catch(() => { if (fotoTapa.promesa === promesa) fotoTapa = { firma: '', promesa: null }; });
  }
  return fotoTapa.promesa;
}

// La contraportada, igual: sola y sin fondo, para ponerla sobre su color o estamparla. null si va lisa
let fotoAtras = { firma: '', promesa: null };
function imagenContraportada() {
  const elementos = (modelo.contraportada || []).filter((e) => !e.oculto);
  if (!elementos.length) return Promise.resolve(null);
  const estampa = avanzada?.url ? null : materia.estampa();
  const sobre = fisicoDe(paletaDe(estado.paleta)).contra;
  const firma = JSON.stringify([estampa, sobre, estado.paleta, nombreActivo(), contexto().cita, elementos]);
  if (fotoAtras.firma !== firma) {
    const promesa = import('../agenda3d/rasterizar.js').then(async ({ rasterizarPortada }) => {
      const { estampa: _, ...ctx } = contexto(vistaTapa);
      if (estampa) return { tipo: 'estampada', ...await planchas(rasterizarPortada, elementos, estampa, { ...ctx, sobre, estampa }) };
      return { tipo: 'impresa', imagen: await rasterizarPortada(elementos, { ...ctx, sobre }) };
    });
    fotoAtras = { firma, promesa };
    promesa.catch(() => { if (fotoAtras.promesa === promesa) fotoAtras = { firma: '', promesa: null }; });
  }
  return fotoAtras.promesa;
}

// Papel de las guardas como imagen, para la agenda 3D: el mismo dibujo tenue sobre un tono de la paleta
function imagenGuarda() {
  const P = paletaDe(estado.paleta), dibujo = document.createElement('canvas'), imagen = document.createElement('canvas');
  pintarFondo(dibujo, { lamina: false }, { ancho: 296, alto: 420, dpr: 2 });
  imagen.width = dibujo.width; imagen.height = dibujo.height;
  const g = imagen.getContext('2d');
  g.fillStyle = P.hex.tonos[1]; g.fillRect(0, 0, imagen.width, imagen.height);
  g.globalAlpha = 0.5; g.globalCompositeOperation = 'multiply'; g.drawImage(dibujo, 0, 0);
  // el tono medio del borde, para que la bisagra siga del mismo papel
  const uno = document.createElement('canvas'); uno.width = uno.height = 1;
  const u = uno.getContext('2d', { willReadFrequently: true }); u.drawImage(imagen, 0, 0, 24, imagen.height, 0, 0, 1, 1);
  const [a, b, c] = u.getImageData(0, 0, 1, 1).data;
  return { imagen, tono: `rgb(${a}, ${b}, ${c})` };
}

if (mPapel?.crearEncuadernacion) {
  enc = mPapel.crearEncuadernacion({
    contenedor: $('#encuadernacion'), tapa, color: masOscuro(paletaDe(estado.paleta)),
    // El motor pide las páginas al abrir: siempre salen con el diseño de ese momento
    paginas: prepararPaginas,
    ventana: 3
  });
  if (enc.abrir) {
    const cajaFinal = $('#h-agenda .hoja-int');
    enc = conAgenda3d(enc, {
      contenedor: $('#encuadernacion'), hoja: $('#h-agenda'), paginas: prepararPaginas, portada: imagenPortada, contraportada: imagenContraportada, guarda: imagenGuarda, sonido, rotular: rotularAgenda, enTurno: () => activa === HOJA.agenda
    });
    $('#hojear').hidden = false;
    $('#hojear').addEventListener('click', () => enc.abrir());
    $('#hojeo-cerrar').addEventListener('click', () => enc.cerrar());
    $('#hojeo-ant').addEventListener('click', () => enc.pasar(-1));
    $('#hojeo-sig').addEventListener('click', () => enc.pasar(1));
    $('#hojeo-menos').addEventListener('click', () => enc.acercar(-1));
    $('#hojeo-mas').addEventListener('click', () => enc.acercar(1));
    $('#caras').addEventListener('click', (ev) => { const b = ev.target.closest('[data-cara]'); if (b) enc.mirar(b.dataset.cara); });
    salto.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-salto]');
      const sec = b && secciones[Number(b.dataset.salto)];
      if (!sec) return;
      marcarSalto(sec.pliego);
      enc.irAPliego(sec.pliego);
    });
    let pasos = 0;
    enc.alHojear?.(({ abierta, pliego, total, primero = pliego <= 0, ultimo = pliego >= total - 1, enBlanco = false, modo, cara = 'frente', zoom = 1, zoomMax = 1 }) => {
      const en3d = modo === '3d';
      if (hojeando !== !!abierta) { hojeando = !!abierta; pasos = 0; cajaFinal.classList.toggle('hojeando', hojeando); bloquear(); } else if (abierta) pasos++;
      cajaFinal.classList.toggle('de-cerca', !!abierta && zoom > 1);
      $('#hojeo').hidden = !abierta;
      salto.hidden = !abierta || secciones.length < 2;
      $('#hojeo-pos').textContent = abierta ? (enBlanco ? 'Hoja en blanco' : textoPosicion(pliego)) : '';
      $('#hojeo-ant').disabled = primero;
      $('#hojeo-sig').disabled = ultimo;
      $('#hojeo-zoom').hidden = !en3d;
      $('#hojeo-menos').disabled = zoom <= 1;
      $('#hojeo-mas').disabled = zoom >= zoomMax;
      $('#caras').hidden = !en3d || !!abierta;
      for (const b of $$('#caras [data-cara]')) b.setAttribute('aria-pressed', String(b.dataset.cara === cara));
      // cómo se maneja, hasta que se nota que ya se sabe
      const pista = $('#manejo-pista');
      pista.hidden = !en3d || (abierta && pasos > 3);
      pista.textContent = !abierta ? (fino ? 'Arrastra para girarla. Un clic la abre.' : 'Deslízala de lado para girarla. Tócala para abrirla.')
        : zoom > 1 ? (fino ? 'Arrastra para recorrer la página.' : 'Desliza para recorrer la página.')
        : fino ? 'Arrastra o haz clic en una página para pasarla. Con la rueda te acercas.' : 'Desliza la página para pasarla. Con dos dedos te acercas.';
      if (!en3d) $('#encuadernacion').dataset.cursor = abierta ? 'Arrastra la página' : 'Abre la agenda';
      // la agenda 3D suena sola, con cada hoja que se mueve
      if (abierta) { marcarSalto(Math.max(0, pliego)); if (!en3d) sonido.hoja(0.8); }
    });
  }
} else {
  $('#encuadernacion').classList.add('simple');
  $('#encuadernacion').append(tapa);
}

// `seVe` incluye las hojas vecinas, que están a punto de verse; `aLaVista`, solo las que se ven ya
const seVe = (i) => (pila ? Math.abs(progreso - i) < 1.02 : visibles.has(i));
const aLaVista = (i) => (pila ? Math.abs(progreso - i) < 0.999 : visibles.has(i));
// Pone al día lo que está a la vista (o empieza a asomar) y se dejó pendiente mientras no se veía
function ponerAlDia() {
  pintarCapasPendientes(aLaVista);
  if (activa >= HOJA.mesa || aLaVista(HOJA.mesa)) {
    asegurarEditor();
    if (editorPendiente) refrescarEditor();
  }
}

// Con la página quieta se adelanta el trabajo de las hojas vecinas. Cada cambio vuelve a empezar la
// cuenta, para no competir con quien está escribiendo o pasando de hoja.
let relojVecinas = 0;
let arranqueListo = false;
function prepararVecinas() {
  if (!arranqueListo) return;
  clearTimeout(relojVecinas);
  relojVecinas = setTimeout(() => ocioso().then(() => {
    if (document.hidden) return;
    pintarCapasPendientes((i) => Math.abs(i - activa) <= 1);
    asegurarEditor();
  }), 700);
}

// ¿Hay a la vista una portada que siga al puntero? (los libros de los pasos 1 y 2 y la agenda cerrada)
const portadaALaVista = () => aLaVista(HOJA.nombre) || aLaVista(HOJA.demos) || (aLaVista(HOJA.agenda) && enc?.modo !== '3d' && !enc?.estado?.().abierta);

// ---------- Parte física: materiales, lomo y contraportada ----------
// Los materiales se eligen en la mesa de trabajo y viven en materia.js. Aquí solo se reflejan:
// en los libros de los pasos 1 y 2, en la agenda encuadernada, en el precio y en el resumen.
const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const lumHex = (hex) => luminancia([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
const pesos = (n) => '$' + Math.round(n).toLocaleString('es-CO');
const html = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Ceja de la tapa sobre el bloque de hojas, en píxeles de pantalla: la pasta flexible va al ras
const CEJA = { libro: 3.5, argolla: 2, flexible: 0 };

// Color de una ficha de la paleta ('tono0'…'tono4', 'fondo' o 'acento') o uno propio, ya en #rrggbb
function fichaHex(ficha, P) {
  if (esHex(ficha)) return ficha;
  if (ficha === 'fondo') return P.hex.fondo;
  if (ficha === 'acento') return P.hex.acento;
  const m = /^tono([0-4])$/.exec(ficha || '');
  return P.hex.tonos[m ? Number(m[1]) : 4];
}

// ¿Lleva lámina dorada alguna de las dos tapas? Lo decide la misma función que usa el pedido para el precio
function llevaOro() {
  return disenoLlevaOro({
    materiales: materia.materiales(), modelo, estado,
    contexto: { fondo: fondoActual() },
    portada: avanzada ? { origen: 'avanzado' } : null
  });
}

// Lo que un libro enseña de la parte física, con los colores de una paleta. Sigue las reglas de
// la mesa de trabajo (partes.js): el lomo y la contraportada van del color elegido para la
// contraportada o, en tela y cuero, del color del material; la cinta y el elástico comparten tono.
function fisicoDe(P) {
  const info = materia.info();
  const estampa = materia.estampa();
  const geo = materia.geometria(totalPaginas || 144);
  const contra = estampa ? estampa.base : fichaHex(materia.contra(), P);
  const tonoDetalle = info.tonoDetalleObj && info.tonoDetalleObj.hex;
  return {
    info, estampa, geo, contra,
    mat: info.materiales,
    detalle: esHex(tonoDetalle) ? tonoDetalle : estampa ? mezclarHex(estampa.base, '#000000', 0.3) : P.hex.tonos[4],
    tintaLomo: lumHex(contra) > 0.5 ? '#151517' : '#f4f1ea',
    lomo: geo.tieneLomo ? (materia.lomo() || `${nombreActivo() || 'Tu nombre'} · 2027`) : ''
  };
}

// Libro de los pasos 1 y 2: datos y variables que leen los estilos de .libro
function vestirLibro(V, F, lamina) {
  const libro = V.libro;
  const enc = F.mat.encuadernacion;
  libro.dataset.enc = enc;
  libro.dataset.anillo = F.mat.anillo;
  libro.dataset.acabado = F.mat.acabado;
  libro.toggleAttribute('data-estampada', !!F.estampa);
  if (F.estampa) libro.dataset.estampado = F.estampa.tipo; else delete libro.dataset.estampado;
  libro.toggleAttribute('data-lamina', lamina);
  libro.toggleAttribute('data-cinta', !!F.mat.cinta);
  libro.toggleAttribute('data-elastico', !!F.mat.elastico);
  const st = libro.style;
  st.setProperty('--lomo', F.contra);
  if (F.estampa) st.setProperty('--cubierta', F.estampa.base); else st.removeProperty('--cubierta');
  st.setProperty('--lomo-tinta', F.tintaLomo);
  st.setProperty('--detalle', F.detalle);
  st.setProperty('--papel-canto', F.info.papelObj.cantoHex);
  st.setProperty('--papel-int', F.info.papelObj.hexPantalla);
  // El grosor sigue al taco de hojas (11,9 mm con el papel de 115 g, que es la medida de partida)
  st.setProperty('--grosor', (F.geo.tacoMm / 11.9).toFixed(3));
  st.setProperty('--ceja', (CEJA[enc] ?? 3.5) + 'px');
  const radio = ((F.geo.radioMm / 148) * (V.ancho || 440)).toFixed(1) + 'px';
  st.setProperty('--radio-tapa', radio);
  // En argolla las tapas van sueltas y redondeadas por los cuatro lados
  st.setProperty('--radio-lomo', enc === 'libro' ? '4px' : enc === 'argolla' ? radio : '2px');
  V.lomoTexto.textContent = F.lomo;
}

// Agenda encuadernada: lo mismo, por la API del motor
function vestirEncuadernacion(F, lamina) {
  tapa.dataset.enc = F.mat.encuadernacion;
  tapa.dataset.acabado = F.mat.acabado;
  if (F.estampa) tapa.style.setProperty('--pm-cubierta', F.estampa.base); else tapa.style.removeProperty('--pm-cubierta');
  enc?.actualizar?.({
    color: F.contra,
    colorCubierta: F.estampa ? F.estampa.base : null,
    encuadernacion: F.mat.encuadernacion,
    anillo: F.mat.anillo,
    acabado: F.mat.acabado,
    esEstampada: !!F.estampa,
    estampado: F.mat.estampado,
    lamina,
    tieneLomo: F.geo.tieneLomo,
    lomoTexto: F.lomo,
    tintaLomo: F.tintaLomo,
    cinta: !!F.mat.cinta,
    elastico: !!F.mat.elastico,
    colorDetalle: F.detalle,
    papelHex: F.info.papelObj.hexPantalla,
    cantoHex: F.info.papelObj.cantoHex,
    fibra: !!F.info.papelObj.fibra,
    gramaje: F.info.papelObj.gramaje,
    calibre: F.info.papelObj.calibreMm,
    tacoMm: F.geo.tacoMm,
    cejaMm: F.geo.cejaMm,
    radioMm: F.geo.radioMm
  });
}

// Precio, resumen y bandeja del último paso
function pintarPrecio(F, lamina) {
  let importe;
  try { importe = materia.importe(lamina); } catch (e) { console.warn('No se pudo calcular el precio', e); return; }
  $('#precio-valor').textContent = `${pesos(importe.total)} ${importe.moneda}`;
  $('#precio-detalle').textContent = importe.envioIncluido ? 'Envío incluido' : 'Envío aparte';

  const mat = F.mat;
  $('#res-material').textContent = F.info.resumenCorto;

  // Bandeja: lo elegido y lo que suma cada cosa. Se cambia en la mesa de trabajo, no aquí.
  const dato = (texto, color) => `<span class="bm-dato">${color ? `<i class="bm-punto" style="background:${color}"></i>` : ''}${html(texto)}</span>`;
  const enc = F.info.encuadernacionObj;
  const datos = [
    dato(enc.nombreCorto || enc.nombre, mat.encuadernacion === 'argolla' && esHex(F.info.anilloObj.hex) ? F.info.anilloObj.hex : ''),
    dato(F.estampa && F.info.tonoCubiertaObj
      ? `${F.info.acabadoObj.nombreCorto || F.info.acabadoObj.nombre} ${F.info.tonoCubiertaObj.nombre.toLowerCase()}`
      : (F.info.acabadoObj.nombreCorto || F.info.acabadoObj.nombre), F.estampa ? F.estampa.base : ''),
    F.estampa ? dato(F.info.estampadoObj.nombre, F.estampa.plano) : '',
    dato(F.info.papelObj.nombreCorto || F.info.papelObj.nombre, F.info.papelObj.hexPantalla),
    mat.cinta ? dato('Cinta', F.detalle) : '',
    mat.elastico ? dato('Elástico', F.detalle) : '',
    F.lomo ? dato(`Lomo: ${F.lomo}`) : ''
  ].join('');
  const cuenta = [`${enc.nombreCorto || enc.nombre} ${pesos(importe.base)}`, ...importe.suplementos.map((x) => `${x.nombre.split(' · ')[0]} + ${pesos(x.valor)}`)].join(' · ');
  const medidas = `${F.geo.anchoMm} × ${F.geo.altoMm} mm · ${F.geo.totalPaginas} páginas`;
  const firma = datos + cuenta + medidas;
  const bandeja = $('#bandeja-material');
  if (bandeja.dataset.firma === firma) return;
  bandeja.dataset.firma = firma;
  bandeja.innerHTML = `
    <div class="bm-cab"><span class="bm-titulo">Material y encuadernación</span><span class="bm-medidas">${html(medidas)}</span></div>
    <div class="bm-fila">${datos}</div>
    <div class="bm-pie"><span class="bm-cuenta">${html(cuenta)}</span><button type="button" class="mini" data-ir="${HOJA.mesa}">Cambiar materiales</button></div>`;
}

// Pone al día todo lo que depende de los materiales, del lomo y del color de la contraportada.
// Se llama con cada cambio de estado; si nada de lo físico cambió, no toca nada.
let firmaMateria = '';
function pintarMateria() {
  const P = paletaDe(estado.paleta);
  const lamina = llevaOro();
  const libros = vistas.filter((V) => V.libro);
  totalPaginas = totalDePaginas();
  const firma = JSON.stringify([materia.leer(), lamina, P.id, nombreActivo(), totalPaginas, libros.map((V) => [V.pal ? V.pal.id : '', Math.round(V.ancho || 0)])]);
  if (firma === firmaMateria) return;
  firmaMateria = firma;
  const F = fisicoDe(P);
  for (const V of libros) vestirLibro(V, V.pal && V.pal !== P ? fisicoDe(V.pal) : F, lamina);
  vestirEncuadernacion(F, lamina);
  pintarPrecio(F, lamina);
  // En tela y cuero el dibujo de las tapas queda oculto bajo el material: el bucle no lo pinta
  for (const V of [...libros, vistaTapa]) V.sinArte = !!F.estampa;
}

// La mesa cambia un material: se repintan las portadas (en tela y cuero el diseño va estampado)
// y lo físico. Las páginas de la agenda se ponen al día al abrirla; si ya está abierta, ahora
// (la encuadernación decide cuántas páginas lleva).
materia.alCambiar(() => {
  pintarCapas();
  pintarMateria();
  pintarDemos();
  if (enc?.estado?.().abierta) enc.refrescarPaginas?.();
  despertar();
});

// ---------- Paso 2: agendas terminadas ----------
// Cada demo es una agenda ya armada (src/contenido/demos.json): plantilla de portada, materiales
// y pliegos de dentro. Elegirla la carga de verdad en la mesa, así el libro la enseña con el nombre,
// los materiales y el precio de verdad. Antes de la primera se guarda el diseño que había y
// «Crear mi propio diseño» lo devuelve. Al llegar a la mesa esa copia se olvida: no puede pisar
// lo que se edite allí.
const INTERIOR = new Map(datosInterior.map((T) => [T.id, T]));
const SUPERFICIES_DEMO = ['portada', ...CON_LISTA];
const clonarJson = (v) => JSON.parse(JSON.stringify(v));
const listaDemos = $('#demos');
for (const D of DEMOS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'fila';
  b.dataset.demo = D.id;
  b.style.setProperty('--tono', D.tono);
  b.innerHTML = `<span class="fn">${html(D.nombre)}</span><span class="fr">${html(D.para)}</span>`;
  listaDemos.append(b);
}
listaDemos.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-demo]');
  if (!b) return;
  elegirDemo(b.dataset.demo);
  sonido.elegir();
});

function elementosInterior(def) {
  const T = typeof def === 'string' ? INTERIOR.get(def) : null;
  const lista = T ? T.elementos : Array.isArray(def) ? def : null;
  return lista ? clonarJson(lista) : null;
}

function elegirDemo(id) {
  const D = DEMOS.find((x) => x.id === id);
  if (!D || !asegurarEditor()) return;
  pararDemo();
  if (!antesDeDemos) {
    fijarAntes({
      modelo: Object.fromEntries(SUPERFICIES_DEMO.map((k) => [k, modelo[k] ? clonarJson(modelo[k]) : null])),
      inicio: modelo.inicio ?? null,
      fondo: fondoActual(), paletaElegida, materia: materia.leer(), demo: demoElegida, credito: editor.creditoId?.() ?? null
    });
  }
  editor.aplicarPlantilla(D.portada);
  // La contraportada que hubiera es de otro diseño
  for (const [sup, def] of Object.entries({ contraportada: [], ...D.interior })) {
    const els = SUPERFICIES_DEMO.includes(sup) ? elementosInterior(def) : null;
    if (!els) continue;
    modelo[sup] = els;
    editor.fijar(sup, els);
  }
  guardarModelo();
  materia.fijar({ materiales: { anillo: 'laton', estampado: 'oro', ...D.materiales } }, 'demo');
  demoElegida = D.id;
  try { localStorage.setItem(ALMACEN_DEMO, D.id); } catch {}
  libroDemos.lienzo.origen = [0.5, 0.5];
  aplicar();
}

function restaurarDiseno() {
  const A = antesDeDemos;
  if (!A || !editor) return;
  fijarAntes(null);
  for (const k of SUPERFICIES_DEMO) {
    if (!A.modelo[k]) continue;
    modelo[k] = A.modelo[k];
    editor.fijar(k, modelo[k]);
  }
  materia.reponer(A.materia, 'demo');
  demoElegida = A.demo;
  try { if (demoElegida) localStorage.setItem(ALMACEN_DEMO, demoElegida); else localStorage.removeItem(ALMACEN_DEMO); } catch {}
  alAplicarFondo(A.fondo);
  paletaElegida = A.paletaElegida;
  if (A.inicio !== undefined) modelo.inicio = A.inicio;
  guardarModelo();
  editor.credito?.(A.credito);
  editor.refrescar();
}

// La agenda que se miraba queda como diseño propio
function confirmarDemo() {
  if (!antesDeDemos) return;
  fijarAntes(null);
  if (mEditor) { modelo.inicio = null; guardarModelo(); }
}

// Quien llega por primera vez ve ya la primera agenda; quien vuelve encuentra la suya
function entrarDemos() {
  if (!demoElegida && !antesDeDemos && modelo.inicio === INICIO && alcanzada <= HOJA.demos && DEMOS[0]) elegirDemo(DEMOS[0].id);
  pintarDemos();
}

function pintarDemos() {
  for (const b of $$('#demos [data-demo]')) b.setAttribute('aria-pressed', String(b.dataset.demo === demoElegida));
  const D = DEMOS.find((x) => x.id === demoElegida);
  const ficha = libroDemos.ficha;
  if (!ficha) return;
  ficha.hidden = !D;
  if (!D) return;
  $('.df-quien', ficha).textContent = D.quien;
  $('.df-semana', ficha).textContent = D.semana;
  let precio = '';
  try { precio = pesos(materia.importe(llevaOro()).total); } catch {}
  $('.df-mat', ficha).textContent = materia.info().resumenCorto;
  $('.df-precio', ficha).textContent = precio;
}

$('#usar-demo').addEventListener('click', () => {
  if (!demoElegida && DEMOS[0]) elegirDemo(DEMOS[0].id);
  confirmarDemo();
  irA(HOJA.mesa);
});
$('#diseno-propio').addEventListener('click', () => {
  restaurarDiseno();
  irA(HOJA.mesa);
});

// ---------- Aplicar el estado a todo ----------
function aplicar(directo = false) {
  const M = motivoDe(estado.motivo);
  const P = paletaDe(estado.paleta);
  const nombre = nombreActivo();
  const directoArte = directo || reducido;

  for (const V of vistas) {
    const mirando = V.tipo === 'versiculo' && previa ? motivoDe(previa) : M;
    const pal = mirando !== M && !paletaElegida ? paletaDe(mirando.paleta) : P;
    V.lienzo.fijar({ motivo: mirando.id, paleta: pal.id, clave: clave(mirando.id), lamina: estado.lamina && !V.sinLamina }, directoArte || !seVe(V.hoja));
    V.lienzo.liso = estado.liso;
    if (V.libro) {
      V.pal = pal;
      V.halo.style.setProperty('--halo', haloDe(pal));
    }
    if (V.telon) {
      const oscuro = mirando.id === 'estrellas' || luminancia(pal.c.fondo) < 0.5;
      V.lienzo.canvas.style.setProperty('--telon', mirando.id === 'liso' ? '0' : oscuro ? '0.08' : '0.18');
    }
    if (V.cita) V.cita.innerHTML = mirando.texto ? `«${mirando.texto}»<span>${mirando.cita} · Reina-Valera 1909</span>` : '';
  }
  pintarCapas();

  // Lista, muestras y conmutadores
  for (const b of $$('[data-motivo]')) b.setAttribute('aria-pressed', String(b.dataset.motivo === M.id));
  for (const b of $$('[data-paleta]')) b.setAttribute('aria-pressed', String(b.dataset.paleta === P.id));
  for (const b of $$('[data-accion="lamina"]')) b.setAttribute('aria-pressed', String(estado.lamina));
  $('.pf-lisos', panelFondo).hidden = M.id !== 'liso';
  for (const b of $$('[data-liso]', panelFondo)) {
    const i = Number(b.dataset.liso);
    b.style.background = i === 0 ? P.hex.fondo : P.hex.tonos[i - 1];
    b.setAttribute('aria-pressed', String(i === estado.liso));
  }

  // Ruta y resumen
  $('#r-nombre').textContent = estado.nombre || 'Nombre';
  const nf = estado.fechas.length;
  $('#res-nombre').textContent = nombre || 'Sin nombre todavía';
  pintarVersiculos();
  const resFecha = $('#res-fecha');
  resFecha.textContent = nf === 0 ? 'Sin fechas marcadas' : nf === 1 ? fechaLarga(estado.fechas[0].fecha) : `${nf} fechas marcadas`;
  if (nf) {
    const lista = document.createElement('small');
    lista.textContent = estado.fechas.slice(0, 3).map((f) => (nf === 1 ? f.texto : `${fechaCorta(f.fecha)} · ${f.texto}`)).join('   ') + (nf > 3 ? `   y ${nf - 3} más` : '');
    resFecha.append(lista);
  }
  $('#res-codigo').textContent = codigo(`${clave()}|${P.id}|${estado.fechas.map((f) => f.fecha).join(',')}`);
  pintarEdicion();

  // Motores
  pintarMateria();
  pintarDemos();
  refrescarEditor();

  if (estado.nombre || estado.variacion || paletaElegida || M.id !== (fondoInicial ? fondoInicial.motivo : MOTIVOS[0].id) || nf) {
    const q = new URLSearchParams({ n: estado.nombre, m: M.id, p: P.id, v: String(estado.variacion), l: estado.lamina ? '1' : '0' });
    if (estado.liso) q.set('c', String(estado.liso));
    for (const f of estado.fechas) q.append('f', `${f.fecha}~${f.texto}`);
    const texto = q.toString();
    history.replaceState(null, '', '#' + texto);
    if (estadoAjeno === 'pendiente') estadoAjeno = texto === estadoGuardado ? null : texto;
    if (estadoAjeno === null || texto !== estadoAjeno) {
      estadoAjeno = null;
      estadoGuardado = texto;
      try { localStorage.setItem(ALMACEN_ESTADO, texto); } catch {}
    }
  } else if (estadoAjeno === null && estadoGuardado) {
    // De vuelta al diseño de inicio (por ejemplo, tras «Empezar de nuevo»): no queda nada que recordar
    estadoGuardado = '';
    try { localStorage.removeItem(ALMACEN_ESTADO); } catch {}
  }
  const enElCielo = (estado.nombre || fantasma).replace(/\s+/g, ' ').trim();
  cielo.pintar(enElCielo || 'Tu nombre', { fantasma: !enElCielo, escribe: demo.activo && !reducido });
  despertar();
}

function pintarVersiculos() {
  const M = motivoDe(estado.motivo);
  const vs = versiculosDe(avanzada ? { ...modelo, portada: null } : modelo, M.cita ? M : null);
  const dd = $('#res-vers');
  // Una plantilla puede llevar el suyo escrito como texto suelto: sin ninguno en la lista, la fila se quita en
  // vez de decir que no hay
  dd.parentElement.hidden = !vs.length;
  dd.textContent = resumirCitas(vs) || (vs.length ? 'Con versículo' : '');
  if (vs.length !== 1) return;
  const texto = document.createElement('small');
  texto.textContent = muestraVersiculo(vs[0]);
  dd.append(texto);
}

function pintarEdicion() {
  pintarVersiculos();
  const el = $('#res-edicion');
  if (!modelo.portada) { el.textContent = avanzada ? 'Portada del modo avanzado' : 'Plantilla inicial'; return; }
  const n = modelo.portada.length;
  const mods = modelo.paginas.filter((e) => e.tipo === 'modulo').length;
  if (avanzada) { el.textContent = `Portada del modo avanzado · ${mods} ${mods === 1 ? 'módulo' : 'módulos'} en la semana`; return; }
  const atras = modelo.contraportada?.length || 0;
  el.textContent = `${n} ${n === 1 ? 'elemento' : 'elementos'} en la portada${atras ? ` y ${atras} en la contraportada` : ''} · ${mods} ${mods === 1 ? 'módulo' : 'módulos'} en la semana`;
}

// ---------- Nombre: la demostración y el campo ----------
// La demostración escribe nombres de muestra mientras el visitante no ha escrito el suyo. Empieza con
// el primero ya escrito, que es el que trae el HTML. Descansa, con un nombre completo a la vista,
// cuando su hoja no se ve o cuando hace un rato que nadie mueve nada, y sigue en cuanto vuelve la
// actividad: sin nadie delante, la página no consume nada. Con movimiento reducido no cambia sola.
const DESCANSO_DEMO = 25000;
const demo = { activo: !estado.nombre, i: 0, n: MUESTRAS[0].length, fase: 'pausa', reloj: 0, dormida: false };
let ultimaActividad = performance.now();

function esperarDemo(ms) {
  clearTimeout(demo.reloj);
  if (!reducido) demo.reloj = setTimeout(ticDemo, ms);
}

function ticDemo() {
  if (!demo.activo) return;
  if (activa !== HOJA.nombre || document.hidden) { demo.dormida = true; return; }
  if (demo.fase === 'pausa') {
    if (performance.now() - ultimaActividad > DESCANSO_DEMO) { demo.dormida = true; despertar(); return; }
    demo.fase = 'borra';
  }
  let espera = 60;
  if (demo.fase === 'borra') {
    demo.n -= 1;
    // Con la última letra borrada entra ya la primera del siguiente: el cielo no se queda vacío
    if (demo.n <= 0) { demo.fase = 'escribe'; demo.i = (demo.i + 1) % MUESTRAS.length; demo.n = 0; }
  }
  const palabra = MUESTRAS[demo.i];
  if (demo.fase === 'escribe') {
    demo.n += 1;
    espera = 135;
    if (demo.n >= palabra.length) { demo.fase = 'pausa'; espera = 3200; }
  }
  fantasma = palabra.slice(0, demo.n);
  empuje = Math.max(empuje, 0.5);
  aplicar();
  esperarDemo(espera);
}

function pararDemo() {
  if (!demo.activo) return;
  demo.activo = false;
  demo.dormida = false;
  clearTimeout(demo.reloj);
  fantasma = '';
  aplicar();
}

// Fuera del primer paso no queda un nombre de muestra: ni en la portada ni en el pedido
function dormirDemo() {
  if (!demo.activo) return;
  clearTimeout(demo.reloj);
  demo.dormida = true;
  if (!fantasma) return;
  fantasma = '';
  aplicar();
}

function reanudarDemo() {
  if (!demo.activo || !demo.dormida || activa !== HOJA.nombre || document.hidden) return;
  demo.dormida = false;
  if (!fantasma) {
    // Vuelve de otra hoja: el nombre entero, como al llegar
    fantasma = MUESTRAS[demo.i];
    Object.assign(demo, { n: fantasma.length, fase: 'pausa' });
    aplicar();
    esperarDemo(2600);
  } else esperarDemo(400);
  despertar();
}

function actividad() {
  ultimaActividad = performance.now();
  if (demo.dormida) reanudarDemo();
}
for (const tipo of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) window.addEventListener(tipo, actividad, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { actividad(); despertar(); } });

entrada.addEventListener('focus', pararDemo);
entrada.addEventListener('input', () => {
  pararDemo();
  estado.nombre = entrada.value.slice(0, 24);
  empuje = 1;
  sonido.tecla();
  aplicar();
});
entrada.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') { ev.preventDefault(); entrada.blur(); siguiente(); }
});

window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || activa !== HOJA.nombre) return;
  const foco = document.activeElement;
  if (foco && ['INPUT', 'TEXTAREA', 'BUTTON', 'A', 'SELECT'].includes(foco.tagName)) return;
  if (ev.key.length === 1 && /\S/.test(ev.key)) entrada.focus();
});

// ---------- Otras acciones ----------
$('#en-blanco').addEventListener('click', () => {
  pararDemo();
  estado.motivo = 'liso';
  estado.liso = 0;
  // La portada inicial trae una obra: en blanco queda solo la placa con el nombre
  if (asegurarEditor()) {
    modelo.portada = mEditor.inicialesPortada();
    modelo.inicio = null;
    editor.fijar('portada', modelo.portada);
    modelo.contraportada = [];
    editor.fijar('contraportada', []);
    editor.credito?.(null);
    guardarModelo();
  }
  aplicar();
  irA(HOJA.mesa);
});

// ---------- Lupa: la portada a tamaño de imprenta ----------
// 148 mm a 300 ppp son 1748 puntos: la portada se pinta con ese ancho en píxeles de pantalla reales
// (dividido por devicePixelRatio), con las obras en su copia de imprenta. Se recorre arrastrando.
{
  const lupa = $('#lupa');
  const vista = $('#lupa-vista');
  const portadaLupa = $('#lupa-portada');
  const ANCHO_IMPRESO = 1748;
  async function abrirLupa() {
    if (!lupa || typeof lupa.showModal !== 'function') return;
    const dpr = window.devicePixelRatio || 1;
    portadaLupa.style.width = `${ANCHO_IMPRESO / dpr}px`;
    lupa.showModal();
    const ctx = contexto(vistaTapa);
    const lienzo = $('canvas', portadaLupa);
    lienzo.width = ANCHO_IMPRESO;
    lienzo.height = Math.round((ANCHO_IMPRESO * 210) / 148);
    const g = lienzo.getContext('2d');
    if (ctx.estampa || !mEditor) {
      // Tapa de tela o cuero: no se imprime fondo, se ve el color del material
      g.fillStyle = getComputedStyle(tapa).backgroundColor || '#3a3a3a';
      g.fillRect(0, 0, lienzo.width, lienzo.height);
    } else {
      await mEditor.pintarFondoRespaldo(lienzo, ctx.fondo).catch(() => {});
    }
    if (mEditor && modelo.portada) mEditor.pintarElementos($('.capas', portadaLupa), modelo.portada, { ...ctx, calidadArte: 'impresion' });
    // Empieza centrada en el nombre (abajo) o en el centro de la portada
    requestAnimationFrame(() => {
      vista.scrollLeft = (vista.scrollWidth - vista.clientWidth) / 2;
      vista.scrollTop = (vista.scrollHeight - vista.clientHeight) / 2;
    });
  }
  $('#ver-cerca')?.addEventListener('click', abrirLupa);
  $('#lupa-cerrar')?.addEventListener('click', () => lupa.close());
  lupa?.addEventListener('click', (ev) => { if (ev.target === lupa) lupa.close(); });
  // Arrastrar para recorrerla con el ratón (en táctil ya se desplaza con el dedo)
  let arrastre = null;
  vista?.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
    arrastre = { x: ev.clientX, y: ev.clientY, l: vista.scrollLeft, t: vista.scrollTop };
    vista.classList.add('arrastra');
    vista.setPointerCapture(ev.pointerId);
  });
  vista?.addEventListener('pointermove', (ev) => {
    if (!arrastre) return;
    vista.scrollLeft = arrastre.l - (ev.clientX - arrastre.x);
    vista.scrollTop = arrastre.t - (ev.clientY - arrastre.y);
  });
  const soltar = () => { arrastre = null; vista?.classList.remove('arrastra'); };
  vista?.addEventListener('pointerup', soltar);
  vista?.addEventListener('pointercancel', soltar);
}

$('#reiniciar').addEventListener('click', () => {
  Object.assign(estado, { nombre: '', motivo: fondoInicial ? fondoInicial.motivo : MOTIVOS[0].id, paleta: paletaInicial(), variacion: 0, lamina: true, liso: fondoInicial ? fondoInicial.liso | 0 : 0, fechas: [] });
  paletaElegida = false;
  entrada.value = '';
  if (asegurarEditor()) {
    modelo.portada = portadaInicial();
    modelo.inicio = INICIO;
    modelo.paginas = mEditor.inicialesPaginas();
    editor.fijar('portada', modelo.portada);
    modelo.contraportada = [];
    editor.fijar('contraportada', []);
    editor.credito?.(plantillaInicial ? PORTADA_INICIAL : null);
    editor.fijar('paginas', modelo.paginas);
    if (mEditor.inicialesPliego) for (const id of PLIEGOS) { modelo[id] = mEditor.inicialesPliego(id); editor.fijar(id, modelo[id]); }
    // Los retoques por página son del diseño anterior: el editor los quita y avisa por alCambiar
    editor.vaciarRetoques?.();
    delete modelo.retoques;
    delete modelo.baseOculta;
    guardarModelo();
  }
  // Vuelven también los materiales de partida, el lomo automático y el color de la contraportada
  materia.reponer(MATERIA_INICIAL, 'reinicio');
  // Empezar de nuevo también deja atrás la portada del modo avanzado
  if (avanzada) {
    borrarPortadaAvanzada().catch(() => {});
    URL.revokeObjectURL(avanzada.url);
    avanzada = null;
    pintarAvanzada();
  }
  // Y los artes de sección hechos allí: el pedido y la imprenta toman todos los que haya
  // guardados, así que un diseño nuevo se llevaría los del anterior
  Promise.all(SECCIONES_AVANZADO.map((seccion) => borrarArteAvanzado(seccion).catch(() => {})))
    .then(() => { cargarArtesSeccion(); editor?.recargarArtes?.(); });
  demoElegida = null;
  fijarAntes(null);
  try { localStorage.removeItem(ALMACEN_DEMO); } catch {}
  pintarFechas();
  history.replaceState(null, '', location.pathname);
  estadoAjeno = null;
  // Sin nombre otra vez: la primera pantalla vuelve a escribir los de muestra
  Object.assign(demo, { activo: true, dormida: true });
  aplicar(true);
  // Deshacer no debe traer de vuelta piezas del diseño anterior sobre el nuevo
  editor?.olvidarHistorial?.();
  irA(HOJA.nombre);
  reanudarDemo();
});

// ---------- Pedido ----------
// Congela el diseño tal como está (nombre, versículo, fechas, portada y páginas) y abre la
// página de pedido, que lo enseña, pide los datos de entrega y lo envía.

// Artes de sección del modo avanzado que lleva la agenda (la portada va aparte, en `portada`).
// Aquí solo se declaran, con los mismos campos que escribe la página de pedido: los archivos se
// quedan en este navegador y esa página los recoge de ahí al enviar.
async function artesAvanzadosDeclarados() {
  const guardados = await leerTodosArtesAvanzados().catch(() => ({}));
  const artes = {};
  for (const [seccion, arte] of Object.entries(guardados || {})) {
    if (seccion === 'portada' || !arte || typeof arte !== 'object') continue;
    if (!(arte.png instanceof Blob) && !(arte.imagen instanceof Blob)) continue;
    artes[seccion] = {
      activo: true,
      seccion,
      fecha: arte.fecha,
      anchoMm: arte.anchoMm,
      altoMm: arte.altoMm,
      sangreMm: arte.sangreMm,
      posicion: arte.posicion,
      tienePng: true,
      tienePdf: arte.pdf instanceof Blob,
      tieneDesigncraft: typeof arte.documento === 'string' && !!arte.documento
    };
  }
  return artes;
}

let abriendoPedido = false;
$('#ir-editor').addEventListener('click', async (ev) => {
  ev.preventDefault();
  if (abriendoPedido) return;
  abriendoPedido = true;
  const boton = ev.currentTarget;
  boton.textContent = 'Preparando tu pedido…';
  try {
    const M = motivoDe(estado.motivo);
    const ctx = contexto();
    // La portada viaja dentro del pedido: la del modo avanzado con su imagen, su PDF y su
    // documento; la de la mesa, descrita para imprenta. Si la del modo avanzado ya no está
    // guardada, se pide con la de la mesa.
    let portada = null;
    if (avanzada) {
      const guardada = await leerPortadaAvanzada().catch(() => null);
      if (guardada && guardada.imagen instanceof Blob) {
        portada = { origen: 'avanzado', imagen: guardada.imagen, pdf: guardada.pdf instanceof Blob ? guardada.pdf : null, documento: typeof guardada.documento === 'string' ? guardada.documento : null };
      } else {
        await cargarAvanzada();
      }
    }
    if (!portada) portada = { origen: 'mesa', ...(await portadaParaImprenta()) };
    const artesAvanzados = await artesAvanzadosDeclarados();
    await guardarPedidoLocal({
      version: 1,
      fecha: Date.now(),
      volver: location.href,
      codigo: $('#res-codigo')?.textContent || '',
      nombre: nombreActivo(),
      versiculo: M.cita ? { cita: M.cita, texto: M.texto } : null,
      estado: { ...estado, fechas: estado.fechas.map((f) => ({ ...f })) },
      modelo: JSON.parse(JSON.stringify(modelo)),
      contexto: { paleta: ctx.paleta, nombre: ctx.nombre, cita: ctx.cita, fondo: fondoActual(), ...(!avanzada && materia.estampa() ? { estampa: materia.estampa() } : {}) },
      // Materiales, texto del lomo y color de la contraportada. Los retoques por página
      // (modelo.retoques y modelo.baseOculta) van dentro del modelo.
      ...materia.paraPedido(),
      ...(Object.keys(artesAvanzados).length ? { artesAvanzados } : {}),
      portada
    });
  } catch (e) {
    console.warn('No se pudo preparar el pedido', e);
  }
  location.href = '/pedido';
});

// ---------- Libros: inclinación, arrastre y forma compartida ----------
let objRy = -20;
let objRx = -4;
let empuje = 0;
let arrastre = null;
const forma = { u: 0, v: 0 };
// En una portada lisa no hay dibujo que mover: arrastrarla gira el libro, que al soltarlo vuelve solo
const giro = { ry: 0, rx: 0 };

window.addEventListener('pointermove', (ev) => {
  if (ev.pointerType === 'touch') return;
  objRy = lerp(-30, -8, ev.clientX / window.innerWidth);
  objRx = lerp(-8, -1, ev.clientY / window.innerHeight);
  if (fino) { cursor.x = ev.clientX; cursor.y = ev.clientY; imanes(ev); }
  // Los libros y sus dibujos siguen al puntero: el bucle solo hace falta con una portada a la vista.
  // En las demás hojas basta con mover el rótulo del cursor, si se está enseñando.
  if (portadaALaVista()) despertar();
  else if (fino && rotulo.classList.contains('visible')) pedirCuadro();
});

function punteroEn(lienzo, el, ev) {
  const r = el.getBoundingClientRect();
  lienzo.px = ((ev.clientX - r.left) / r.width) * lienzo.w;
  lienzo.py = ((ev.clientY - r.top) / r.height) * lienzo.h;
}

function conArrastre(el, lienzo) {
  el.addEventListener('pointerdown', (ev) => {
    arrastre = { x: ev.clientX, y: ev.clientY, u: forma.u, v: forma.v, el };
    try { el.setPointerCapture(ev.pointerId); } catch {}
    despertar();
  });
  el.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'touch' || arrastre) { punteroEn(lienzo, el, ev); despertar(); }
    if (!arrastre || arrastre.el !== el) return;
    if (estado.motivo === 'liso') {
      giro.ry = limitar((ev.clientX - arrastre.x) * 0.24, -40, 62);
      if (ev.pointerType !== 'touch') giro.rx = limitar((arrastre.y - ev.clientY) * 0.1, -16, 16);
      return;
    }
    const r = el.getBoundingClientRect();
    forma.u = limitar(arrastre.u + ((ev.clientX - arrastre.x) / r.width) * 1.7, -1, 1);
    if (ev.pointerType !== 'touch') forma.v = limitar(arrastre.v + ((ev.clientY - arrastre.y) / r.height) * 1.7, -1, 1);
  });
  const soltar = () => { if (arrastre && arrastre.el === el) { arrastre = null; giro.ry = giro.rx = 0; } despertar(); };
  el.addEventListener('pointerup', soltar);
  el.addEventListener('pointercancel', soltar);
  el.addEventListener('pointerleave', () => { if (!arrastre) { lienzo.px = null; lienzo.py = null; despertar(); } });
}

// ---------- Rótulo que sigue al cursor y botones con imán ----------
const rotulo = $('.rotulo-cursor');
const cursor = { x: 0, y: 0, rx: 0, ry: 0 };
// La agenda 3D dice qué se puede hacer con lo que tiene debajo el cursor, sin esperar a que salga y entre
function rotularAgenda(texto) {
  const el = $('#encuadernacion');
  el.dataset.cursor = texto;
  if (!fino || !el.matches(':hover')) return;
  if (texto) { rotulo.textContent = texto; pedirCuadro(); }
  rotulo.classList.toggle('visible', !!texto);
}

if (fino) {
  document.addEventListener('pointerover', (ev) => {
    const el = ev.target.closest?.('[data-cursor]');
    const texto = el && !arrastre ? el.dataset.cursor : '';
    if (texto) { rotulo.textContent = texto; rotulo.classList.add('visible'); pedirCuadro(); } else rotulo.classList.remove('visible');
  });
  document.addEventListener('pointerdown', () => rotulo.classList.remove('visible'));
}

function imanes(ev) {
  if (reducido || ev.buttons) return;   // con algo en la mano (la mesa), ni se mide ni se mueve ningún botón
  for (const b of $$('.boton.iman')) {
    const r = b.getBoundingClientRect();
    if (!r.width) continue;
    const dx = ev.clientX - (r.left + r.width / 2);
    const dy = ev.clientY - (r.top + r.height / 2);
    const cerca = Math.abs(dx) < r.width / 2 + 60 && Math.abs(dy) < r.height / 2 + 50;
    b.style.setProperty('--mx', cerca ? (dx * 0.16).toFixed(1) + 'px' : '0px');
    b.style.setProperty('--my', cerca ? (dy * 0.24).toFixed(1) + 'px' : '0px');
  }
}

// El telón se desvanece hacia los bordes con una máscara pintada en el propio lienzo
const estrecho = matchMedia('(max-width: 900px)');
function velarTelon(L) {
  const { ctx, canvas } = L;
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return;
  const [cx, cy, rx, ry] = estrecho.matches ? [0.5, 0.44, 0.9, 0.46] : [0.76, 0.46, 0.44, 0.64];
  ctx.save();
  ctx.setTransform(rx * w, 0, 0, ry * h, cx * w, cy * h);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.46, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = g;
  ctx.fillRect(-4, -4, 8, 8);
  ctx.restore();
}

// ---------- Bucle ----------
// Solo corre mientras hay algo que mover. `despertar` lo pone en marcha un rato (lo que tardan
// en asentarse los dibujos y los libros) y lo llaman los cambios de estado, el paso de hoja, el
// puntero cuando hay una portada a la vista, el arrastre y los cambios de tamaño. Sin nada de
// eso no se pide ningún cuadro: la página quieta no gasta.
let previo = performance.now();
let tiempo = 0;
let cuadros = 0;
let rafCuadro = 0;
let vivoHasta = 0;

function pedirCuadro() {
  if (!rafCuadro) rafCuadro = requestAnimationFrame(cuadro);
}

function despertar(ms = 1400) {
  const hasta = performance.now() + ms;
  if (hasta > vivoHasta) vivoHasta = hasta;
  pedirCuadro();
}

function cuadro(ahora) {
  rafCuadro = 0;
  // Tras un descanso, el primer cuadro cuenta como uno normal: nada da un salto
  if (ahora - previo > 200) previo = ahora - 16;
  const dt = Math.min((ahora - previo) / 1000, 0.05);
  previo = ahora;

  hojas.forEach((h, i) => {
    const e = i === 0 ? 1 : limitar(progreso - (i - 1), 0, 1);
    if (h._entra !== e) { h._entra = e; h.style.setProperty('--entra', e.toFixed(3)); }
  });

  const demoViva = demo.activo && !demo.dormida && !reducido && activa === HOJA.nombre;
  const vivo = ahora < vivoHasta || !!arrastre || empuje > 0.002 || demoViva;
  if (vivo) {
    tiempo += dt;
    empuje *= Math.exp(-dt * 7);
    const k = 1 - Math.exp(-dt * 4);
    const flota = reducido ? 0 : 1;
    // En el último cuadro antes de descansar se pinta todo, también los telones
    const ultimo = !(ahora + 34 < vivoHasta || arrastre || empuje > 0.002 || demoViva);

    cuadros += 1;
    for (const V of vistas) {
      if (!seVe(V.hoja)) continue;
      // El telón es un fondo tenue: basta con repintarlo unas doce veces por segundo
      if (V.telon && !ultimo && cuadros % 5 !== 0 && !V.lienzo.ant && V.lienzo.w) continue;
      V.lienzo.uObj = forma.u;
      V.lienzo.vObj = forma.v;
      if (V.libro) {
        // En la primera hoja el libro está de pie en la mesa: ni flota ni cabecea, solo gira un poco
        const dePie = V.hoja === HOJA.nombre;
        const quiereRy = dePie ? -20 + (objRy + 20) * 0.5 : objRy + Math.sin(tiempo * 0.6 + V.hoja) * 2.2 * flota;
        const quiereRx = dePie ? 0 : objRx + Math.cos(tiempo * 0.5 + V.hoja) * 1.2 * flota;
        V.ry += (quiereRy + giro.ry - V.ry) * k;
        V.rx += (quiereRx + (dePie ? 0 : giro.rx) - V.rx) * k;
        V.libro.style.setProperty('--ry', V.ry.toFixed(2) + 'deg');
        V.libro.style.setProperty('--rx', V.rx.toFixed(2) + 'deg');
        V.libro.style.setProperty('--esc', (1 + empuje * 0.022).toFixed(4));
        V.libro.style.setProperty('--bt', ((V.ry + 19) * 2.2).toFixed(1) + '%');
        // La lámina del texto del lomo desliza su reflejo con el giro del libro
        V.libro.style.setProperty('--oro-pos', limitar(50 + (V.ry + 20) * 2.4, 0, 100).toFixed(1) + '%');
        V.lienzo.incl = V.ry / 20;
      }
      V.lienzo.medir();
      V.lienzo.paso(reducido ? 0.016 : V.telon ? dt * 5 : dt);
      if (reducido) V.lienzo.t = 0;
      if (!V.sinArte) V.lienzo.pintar();
      if (V.telon) velarTelon(V.lienzo);
    }
  }

  // El rótulo sigue al cursor con un poco de retraso; escondido, no hace falta moverlo
  let rotuloVivo = false;
  if (fino) {
    if (rotulo.classList.contains('visible')) {
      const kc = 1 - Math.exp(-dt * 14);
      cursor.rx += (cursor.x - cursor.rx) * kc;
      cursor.ry += (cursor.y - cursor.ry) * kc;
      rotuloVivo = Math.abs(cursor.x - cursor.rx) > 0.3 || Math.abs(cursor.y - cursor.ry) > 0.3;
    }
    if (!rotuloVivo) { cursor.rx = cursor.x; cursor.ry = cursor.y; }
    rotulo.style.setProperty('--x', (cursor.rx + 16).toFixed(1) + 'px');
    rotulo.style.setProperty('--y', (cursor.ry + 18).toFixed(1) + 'px');
  }
  if (vivo || rotuloVivo) pedirCuadro();
}

// ---------- Modo avanzado ----------
// Ida: describe la portada tal como está (fondo a resolución de imprenta, formas, imágenes y
// textos ya resueltos), la guarda y abre la página del motor de maquetación, que la reconstruye.
// Vuelta: si allí se eligió «Usar esta portada», esa imagen es la portada de la mesa de trabajo
// y de la agenda encuadernada hasta que el cliente vuelva a la portada de la mesa.
const imgTapa = document.createElement('img');
imgTapa.className = 'tapa-avanzada';
imgTapa.alt = 'Portada de tu agenda, hecha en el modo avanzado';
imgTapa.hidden = true;
imgTapa.draggable = false;
tapa.append(imgTapa);

// La portada de la mesa con todo resuelto para imprimirla: el fondo a 300 ppp con la sangre y
// cada elemento descrito (medidas en puntos, colores, tipografías y formas como SVG)
async function portadaParaImprenta() {
  const [{ describirPortada }, { FONDO_PX, PAGINA }] = await Promise.all([
    import('../avanzado/describir.js'),
    import('../avanzado/pagina.js')
  ]);
  // El fondo se pinta con el tamaño lógico que tiene en la mesa (más la sangre), para que
  // trazos y detalles guarden la proporción que el cliente ve en pantalla
  const lienzo = document.createElement('canvas');
  const visto = fondoEditor.querySelector('canvas')?.clientWidth || 420;
  const ancho = (visto * (PAGINA.ancho + PAGINA.sangre * 2)) / PAGINA.ancho;
  // En tela o cuero no hay arte impreso: el fondo es el color del material
  const estampa = materia.estampa();
  if (estampa) {
    lienzo.width = FONDO_PX.ancho;
    lienzo.height = FONDO_PX.alto;
    const g = lienzo.getContext('2d');
    g.fillStyle = estampa.base;
    g.fillRect(0, 0, lienzo.width, lienzo.height);
  } else {
    pintarFondo(lienzo, {}, { ancho, alto: (ancho * FONDO_PX.alto) / FONDO_PX.ancho, dpr: FONDO_PX.ancho / ancho });
  }
  const fondo = await new Promise((r) => lienzo.toBlob(r, 'image/jpeg', 0.92));
  const ctx = contexto();
  const elementos = await describirPortada(modelo.portada || mEditor?.inicialesPortada() || [], { ...ctx, fondo: fondoActual(), ...(estampa ? { estampa } : {}) });
  return { fondo, elementos };
}

// Sección del modo avanzado que corresponde a lo que el cliente tiene abierto en la mesa: la
// portada, un pliego de páginas (semana, mes, día o notas) o un mes concreto si está retocándolo
function seccionDeLaMesa() {
  const e = editor?.estado?.();
  if (!e || e.superficie === 'portada' || e.superficie === 'contraportada') return 'portada';
  if (/^m([0-9]|1[01])$/.test(e.retoque || '')) return e.retoque;
  return ['paginas', 'mes', 'dia', 'notas'].includes(e.superficie) ? e.superficie : 'portada';
}

let abriendoAvanzado = false;
async function abrirModoAvanzado() {
  if (abriendoAvanzado) return;
  abriendoAvanzado = true;
  const boton = $('#modo-avanzado');
  if (boton) { boton.disabled = true; boton.textContent = 'Preparando…'; }
  try {
    const ctx = contexto();
    // Lo que el modo avanzado necesita para cualquier sección: el diseño de las páginas (con sus
    // retoques) para dibujar el calendario de guía, los colores, el nombre y las fechas marcadas
    const comun = {
      seccion: seccionDeLaMesa(),
      nombre: nombreActivo(),
      cita: ctx.cita,
      codigo: $('#res-codigo')?.textContent || '',
      modelo: JSON.parse(JSON.stringify(modelo)),
      contexto: { paleta: ctx.paleta, nombre: ctx.nombre, cita: ctx.cita, fondo: fondoActual(), ...(!avanzada && materia.estampa() ? { estampa: materia.estampa() } : {}) },
      fechas: estado.fechas.map((f) => ({ ...f })),
      volver: location.href,
      fecha: Date.now()
    };
    if (avanzada) {
      // La portada ya se trabajó allí: se sigue con el documento guardado
      await guardarTraspaso({ version: 3, continuar: true, ...comun });
    } else {
      const { fondo, elementos } = await portadaParaImprenta();
      await guardarTraspaso({ version: 2, ...comun, fondo, elementos });
    }
  } catch (e) {
    console.warn('No se pudo preparar la portada para el modo avanzado', e);
  }
  location.href = '/avanzado';
}
$('#modo-avanzado')?.addEventListener('click', abrirModoAvanzado);

// Nota que el editor enseña en lugar de las herramientas de la portada
function notaAvanzada(confirmando) {
  return {
    imagen: avanzada.url,
    titulo: confirmando ? '¿Quitar la portada del modo avanzado?' : 'Portada del modo avanzado',
    texto: confirmando
      ? 'Tu agenda volverá a usar la portada de la mesa de trabajo. La del modo avanzado se borra y no se puede recuperar.'
      : 'Esta portada la terminaste en el modo avanzado y es la que lleva tu agenda. Para cambiarla, sigue allí. La contraportada y las páginas se editan aquí.',
    acciones: confirmando
      ? [{ id: 'conservar', texto: 'Conservarla', principal: true }, { id: 'borrar', texto: 'Quitarla' }]
      : [{ id: 'seguir', texto: 'Seguir en el modo avanzado', principal: true }, { id: 'quitar', texto: 'Volver a la portada de la mesa' }],
    alElegir: alElegirAvanzada
  };
}

function pintarAvanzada(confirmando = false) {
  if (avanzada) asegurarEditor();
  imgTapa.hidden = !avanzada;
  tapa.classList.toggle('con-avanzada', !!avanzada);
  if (avanzada) imgTapa.src = avanzada.url; else imgTapa.removeAttribute('src');
  editor?.portadaExterna?.(avanzada ? notaAvanzada(confirmando) : null);
  pintarEdicion();
  pintarMateria();
}

async function alElegirAvanzada(id) {
  if (!avanzada) return;
  if (id === 'seguir') abrirModoAvanzado();
  else if (id === 'quitar') pintarAvanzada(true);
  else if (id === 'conservar') pintarAvanzada(false);
  else if (id === 'borrar') {
    try { await borrarPortadaAvanzada(); } catch (e) { console.warn('No se pudo borrar la portada del modo avanzado', e); }
    URL.revokeObjectURL(avanzada.url);
    avanzada = null;
    pintarAvanzada();
  }
}

async function cargarAvanzada() {
  let guardada = null;
  try { guardada = await leerPortadaAvanzada(); } catch {}
  if (avanzada) URL.revokeObjectURL(avanzada.url);
  avanzada = guardada && guardada.imagen instanceof Blob ? { url: URL.createObjectURL(guardada.imagen) } : null;
  pintarAvanzada();
}

// Al volver con el botón Atrás el navegador puede devolver la página tal como quedó
window.addEventListener('pageshow', (ev) => {
  if (!ev.persisted) return;
  abriendoAvanzado = false;
  const boton = $('#modo-avanzado');
  if (boton) { boton.disabled = false; boton.textContent = 'Modo avanzado'; }
  abriendoPedido = false;
  $('#ir-editor').textContent = 'Pedir esta agenda';
  cargarAvanzada();
  // Los artes de sección pueden haber cambiado en el modo avanzado
  cargarArtesSeccion();
  editor?.recargarArtes?.();
});

// ---------- Sonido ----------
const botonSonido = $('#sonido');
function pintarSonido() {
  botonSonido.setAttribute('aria-pressed', String(sonido.activo));
  botonSonido.title = sonido.activo ? 'Silenciar' : 'Activar el sonido';
}
pintarSonido();
botonSonido.addEventListener('click', () => { sonido.alternar(); pintarSonido(); });
// La primera vez que pasan las nubes sin sonido, el botón brilla una sola vez. Quien ya lo encendió
// o lo apagó alguna vez no lo ve.
let sonidoAsomado = false;
function asomarSonido() {
  if (sonidoAsomado || sonido.elegido) return;
  sonidoAsomado = true;
  botonSonido.classList.add('asoma');
  botonSonido.addEventListener('animationend', () => botonSonido.classList.remove('asoma'), { once: true });
}

// ---------- Arranque ----------
entrada.value = estado.nombre;
aplicar(true);
alActivar();
iniciado = true;
pintarFechas();
window.addEventListener('resize', () => despertar());
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => despertar());
// Un lienzo que cambia de tamaño (la ventana, el zoom de la mesa, la agenda al abrirse) se repinta
if ('ResizeObserver' in window) {
  const vigiaLienzos = new ResizeObserver(() => despertar(400));
  for (const V of vistas) vigiaLienzos.observe(V.lienzo.canvas);
}
despertar();
if (demo.activo) esperarDemo(3400);

// Al volver del modo avanzado se llega directamente a la mesa de trabajo
let llegada = null;
try { llegada = sessionStorage.getItem('paca-llegada'); sessionStorage.removeItem('paca-llegada'); } catch {}
if (llegada === 'mesa') {
  pararDemo();
  alcanzada = HOJA.mesa;
  if (pila) pila.irA(HOJA.mesa, { animado: false });
  else hojas[HOJA.mesa].scrollIntoView();
}
cargarAvanzada();
cargarArtesSeccion();
// Con el primer paso ya a la vista y todo bajado, se prepara lo de los siguientes
{
  const empezar = () => {
    arranqueListo = true;
    prepararVecinas();
    if (mEditor) ocioso().then(() => mEditor.precargarBandeja());
    // La foto del cielo pasa a su copia más nítida cuando ya están las nubes del velo
    ocioso().then(() => (reducido ? null : velo.precargar())).then(() => cielo.afinar());
  };
  if (document.readyState === 'complete') empezar(); else addEventListener('load', empezar, { once: true });
}

// Ganchos para revisar estados con capturas
window.__demo = {
  estado, vistas, modelo, materia,
  get pila() { return pila; }, get editor() { return editor; }, get enc() { return enc; },
  // Páginas que recibe el motor, secciones del salto y si el bucle de la página está despierto
  get paginas() { return paginasListas; }, get secciones() { return secciones; }, get despierto() { return !!rafCuadro; },
  get demostracion() { return { ...demo }; },
  llevaOro, despertar, cargarArtesSeccion,
  motores: { papel: !!mPapel, anio: !!mAnio, editor: !!mEditor },
  get demoElegida() { return demoElegida; },
  fijar(cambios = {}) {
    pararDemo();
    Object.assign(estado, cambios);
    if (cambios.paleta) paletaElegida = true;
    entrada.value = estado.nombre;
    aplicar(true);
  },
  irA, siguiente, aplicar, elegirDemo
};
