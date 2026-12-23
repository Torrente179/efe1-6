// Visor de la agenda (/agenda-3d): el panel de materiales, los botones y las páginas de muestra
// alrededor del motor (agenda.js). Lo que se elige aquí no cambia el pedido.
import catalogo from '../../contenido/materiales.json';
import { calcularGeometria } from '../../comun/materiales.js';
import { leerVista3d } from '../avanzado/traspaso.js';
import { crearSonido } from '../tres-pasos/sonido.js';
import { crearAgenda } from './agenda.js';
import { crearVestido, IMPRESOS } from './vestido.js';
import { dibujarPagina, paginasAgenda, siluetaEstampado } from './texturas.js';

// ---------- catálogo ----------
const deCatalogo = (id) => catalogo.acabados.find((a) => a.id === id);
const ACABADOS = Object.fromEntries(['tela', 'cuero'].map((id) => [id, { nombre: id === 'tela' ? 'Tela' : 'Cuero', tonos: deCatalogo(id).tonos.map((t) => [t.id, t.nombre, t.hex]) }]));
const NOMBRE_IMPRESO = { mate: 'Mate', terciopelo: 'Soft-touch', lino: 'Lino gofrado' };
const ESTAMPADOS = [['oro', 'Oro'], ['plata', 'Plata'], ['blanco', 'Tinta blanca'], ['relieve', 'Relieve en seco']];
const PAPELES = Object.fromEntries(catalogo.papeles.map((p) => [p.id, { nombre: p.nombreCorto, gramaje: p.gramaje, calibre: p.calibreMm, hex: p.hexPantalla, canto: p.cantoHex, fibra: p.fibra }]));
const CINTAS = catalogo.detalles.tonosDetalle.filter((t) => t.hex).map((t) => [t.id, t.nombre, t.hex]);
const libroCat = catalogo.encuadernaciones.find((e) => e.id === 'libro');

const estado = { nombre: 'Sara', acabado: 'tela', tono: 'medianoche', estampado: 'oro', papel: 'marfil', cinta: 'dorado' };
const eleccion = { impresa: false, encuadernacion: 'libro' };
const tomarMateriales = (m) => {
  if (ACABADOS[m.acabado]) {
    estado.acabado = m.acabado;
    estado.tono = ACABADOS[m.acabado].tonos.some((t) => t[0] === m.tonoCubierta) ? m.tonoCubierta : ACABADOS[m.acabado].tonos[0][0];
  }
  if (ESTAMPADOS.some((e) => e[0] === m.estampado)) estado.estampado = m.estampado;
  if (PAPELES[m.papel]) estado.papel = m.papel;
  if (CINTAS.some((c) => c[0] === m.tonoDetalle)) estado.cinta = m.tonoDetalle;
};
// Lo que el cliente eligió en la mesa (materiales y nombre), leído de este navegador
try {
  const m = JSON.parse(localStorage.getItem('paca-materia-v1') || 'null')?.materiales || {};
  tomarMateriales(m);
  if (m.acabado && !ACABADOS[m.acabado]) eleccion.impresa = true;
  if (m.encuadernacion) eleccion.encuadernacion = m.encuadernacion;
} catch { /* sin almacenamiento: se muestra la agenda de muestra */ }
try {
  const n = new URLSearchParams(localStorage.getItem('paca-tres-pasos-estado-v1') || '').get('n');
  if (n && n.trim()) estado.nombre = n.trim().slice(0, 24);
} catch { /* idem */ }
// La portada que el cliente hizo en la mesa: la deja «Verla en 3D» en este navegador (IndexedDB).
// Si es de hace más de unas horas puede no coincidir con lo que hay ahora en la mesa: no se usa.
const vista = await leerVista3d().then((v) => (v && Date.now() - (v.fecha || 0) < 6 * 3600e3 ? v : null)).catch(() => null);
let portadaCliente = null;
if (vista && vista.imagen instanceof Blob) {
  try { portadaCliente = await createImageBitmap(vista.imagen); } catch { portadaCliente = null; }
}
if (vista) {
  const m = vista.fisico?.materiales || {};
  tomarMateriales(m);
  if (portadaCliente && vista.tipo === 'impresa') estado.acabado = Object.hasOwn(IMPRESOS, m.acabado) ? m.acabado : 'mate';
  if (vista.nombre) estado.nombre = String(vista.nombre).slice(0, 24);
  eleccion.impresa = !portadaCliente && eleccion.impresa;
}
const silueta = portadaCliente && vista.tipo === 'estampada' ? siluetaEstampado(portadaCliente) : null;
const modoImpresa = () => Object.hasOwn(IMPRESOS, estado.acabado);
const tonoHex = () => (modoImpresa() ? (vista?.fisico?.contra || '#e9e3d6') : ACABADOS[estado.acabado].tonos.find((t) => t[0] === estado.tono)[2]);

// ---------- motor ----------
const $ = (s) => document.querySelector(s);
const lienzo = $('#lienzo');
const TACTIL = matchMedia('(pointer: coarse)').matches;
const sonido = crearSonido();
// La hoja 0 es la primera hoja en blanco: la página 1 impresa va en el frente de la hoja 1
const PAGINAS = paginasAgenda();
const agenda = crearAgenda({
  lienzo, tactil: TACTIL,
  medidas: { tacoMm: vista?.fisico?.tacoMm || calcularGeometria({ encuadernacion: 'libro', acabado: estado.acabado, papel: estado.papel }, PAGINAS.length).tacoMm, cartonMm: libroCat.cartonMm, cejaMm: libroCat.cejaMm, bisagraMm: libroCat.bisagraMm, radioMm: libroCat.radioMm },
  hojas: PAGINAS.length / 2 + 2,
  pagina(n) {
    const p = PAGINAS[n - 2];
    return p ? dibujarPagina(p, { nombre: estado.nombre.trim() || ' ', papel: '#ffffff', esc: TACTIL ? 6 : 8 }) : null;
  },
  alCambiar: actualizarMandos,
  alSonar(tipo, f) {
    if (tipo === 'hoja' || tipo === 'roce') sonido.hoja(f); else if (tipo === 'posa') sonido.hoja(f * 0.5);
    else if (tipo === 'tapa' || tipo === 'mesa') sonido.golpe(f); else if (tipo === 'tela') sonido.roce(f); else if (tipo === 'elastico') sonido.chasquido(f);
  }
});
const vestido = crearVestido(agenda, { tactil: TACTIL });
const { M } = agenda;

// ---------- lo que va en la tapa ----------
function ajustarFuente(g, texto, peso, tam, max) {
  let t = tam;
  g.font = `${peso} ${t}px Archivo`;
  while (g.measureText(texto).width > max && t > 8) { t *= 0.94; g.font = `${peso} ${t}px Archivo`; }
}
// La portada de la mesa sobre la tapa: 148 × 210 mm centrados en el cartón, cubriéndolo entero como
// hace el papel impreso que da la vuelta
function colocarDiseno(g, w, h, img) {
  const mm = w / M.WB, k = Math.max(M.WB / 148, M.HB / 210), dw = 148 * k * mm, dh = 210 * k * mm;
  g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
function dibujarTapa(g, w, h) {
  if (modoImpresa()) { g.fillStyle = tonoHex(); g.fillRect(0, 0, w, h); colocarDiseno(g, w, h, portadaCliente); return; }
  if (silueta) { colocarDiseno(g, w, h, silueta); return; }
  const mm = w / M.WB, nombre = estado.nombre.trim() || ' ', cx = w / 2 + 1.5 * mm;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.letterSpacing = `${0.35 * mm}px`;
  ajustarFuente(g, nombre, 600, 13 * mm, w - 40 * mm);
  g.fillText(nombre, cx, h * 0.5);
  g.letterSpacing = `${1.4 * mm}px`; g.font = `500 ${4.2 * mm}px Archivo`;
  g.fillText(String(PAGINAS.anio), cx + 0.7 * mm, h * 0.5 + 12 * mm);
  g.letterSpacing = '0px';
}
function dibujarLomo(g, w, h) {
  if (modoImpresa()) { g.fillStyle = tonoHex(); g.fillRect(0, 0, w, h); g.fillStyle = vista?.fisico?.tintaLomo || '#151517'; }
  const mm = w / 60, cx = w / 2 + 2 * mm;
  g.save(); g.textBaseline = 'alphabetic';
  if (vista?.fisico?.lomo) {
    // el texto del lomo que eligió el cliente en la mesa, centrado a lo largo
    g.translate(cx, h / 2); g.rotate(Math.PI / 2); g.textAlign = 'center'; g.letterSpacing = `${0.3 * mm}px`;
    ajustarFuente(g, vista.fisico.lomo, 600, 5.6 * mm, 170 * mm); g.fillText(vista.fisico.lomo, 0, 0);
  } else {
    const nombre = estado.nombre.trim() || ' ';
    g.save(); g.translate(cx, 22 * mm); g.rotate(Math.PI / 2); g.textAlign = 'left'; g.letterSpacing = `${0.3 * mm}px`;
    ajustarFuente(g, nombre, 600, 5.6 * mm, 120 * mm); g.fillText(nombre, 0, 0); g.restore();
    g.translate(cx - 0.6 * mm, h - 16 * mm); g.rotate(Math.PI / 2); g.textAlign = 'right'; g.letterSpacing = `${0.8 * mm}px`; g.font = `500 ${3.4 * mm}px Archivo`;
    g.fillText(String(PAGINAS.anio), 0, 0);
  }
  g.restore();
}
const vestir = () => vestido.poner({ acabado: estado.acabado, hex: tonoHex(), estampado: estado.estampado, tapa: dibujarTapa, lomo: dibujarLomo });
const vestirCinta = () => { const hex = CINTAS.find((c) => c[0] === estado.cinta)[2]; agenda.cinta(hex); agenda.elastico(hex); };

// ---------- mandos ----------
const bAbrir = $('#abrir'), bAtras = $('#atras'), bAdelante = $('#adelante'), bVuelta = $('#voltear'), pista = $('#pista'), bSonido = $('#sonido');
const poner = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
function actualizarMandos(e) {
  poner(bAbrir, e.abierta ? 'Cerrar' : 'Abrir');
  poner(bVuelta, e.base > 0 || e.abierta ? 'Ver contraportada' : 'Ver portada');
  bAtras.disabled = !e.abierta && e.base > 0; bAdelante.disabled = !e.abierta && e.base < 0;
  poner(pista, e.abierta
    ? 'Toma una hoja de donde quieras y pásala · la rueda acerca la vista'
    : e.enMano ? 'Llévala a un lado para darle la vuelta' : 'Ábrela por el borde · tómala del centro para levantarla y darle la vuelta');
}
bAbrir.addEventListener('click', () => (agenda.estado().abierta ? agenda.cerrar() : agenda.abrir()));
bAtras.addEventListener('click', agenda.atras);
bAdelante.addEventListener('click', agenda.adelante);
bVuelta?.addEventListener('click', agenda.voltear);
bSonido?.addEventListener('click', () => { const si = sonido.alternar(); bSonido.setAttribute('aria-pressed', String(si)); });
window.addEventListener('keydown', (ev) => {
  if (ev.target.closest('input')) return;
  if (ev.key === 'ArrowRight') agenda.adelante(); else if (ev.key === 'ArrowLeft') agenda.atras();
});

function opciones(contenedor, lista, clave, alCambiar, tipo = 'pastilla') {
  const el = $(contenedor);
  el.innerHTML = '';
  for (const [id, nombre, hex] of lista) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = tipo; b.dataset.id = id;
    b.setAttribute('aria-pressed', String(estado[clave] === id));
    if (tipo === 'disco') { b.style.setProperty('--c', hex); b.title = nombre; b.setAttribute('aria-label', nombre); } else b.textContent = nombre;
    b.addEventListener('click', () => {
      estado[clave] = id;
      el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.id === id)));
      alCambiar();
    });
    el.append(b);
  }
}
const nombrarTono = () => poner($('#tono-nombre'), modoImpresa() ? 'Impresa y laminada' : ACABADOS[estado.acabado].tonos.find((t) => t[0] === estado.tono)[1]);
function pintarTonos() {
  const impresa = modoImpresa();
  $('#tonos').hidden = impresa; $('#sec-estampado').hidden = impresa;
  if (!impresa) opciones('#tonos', ACABADOS[estado.acabado].tonos, 'tono', () => { nombrarTono(); vestir(); }, 'disco');
  nombrarTono();
}
const listaAcabados = portadaCliente && vista.tipo === 'impresa' ? Object.keys(IMPRESOS).map((id) => [id, NOMBRE_IMPRESO[id]]) : Object.entries(ACABADOS).map(([id, a]) => [id, a.nombre]);
opciones('#acabados', listaAcabados, 'acabado', () => { if (!modoImpresa()) estado.tono = ACABADOS[estado.acabado].tonos[0][0]; pintarTonos(); vestir(); });
if (portadaCliente) { $('#campo-nombre').hidden = true; $('#origen-portada').hidden = false; }
opciones('#estampados', ESTAMPADOS, 'estampado', vestir);
opciones('#papeles', Object.entries(PAPELES).map(([id, p]) => [id, p.nombre]), 'papel', () => agenda.papel(PAPELES[estado.papel]));
opciones('#cintas', CINTAS, 'cinta', vestirCinta, 'disco');
const campoNombre = $('#nombre');
campoNombre.value = estado.nombre;
let tNombre = 0;
campoNombre.addEventListener('input', () => {
  estado.nombre = campoNombre.value.slice(0, 28);
  clearTimeout(tNombre);
  tNombre = setTimeout(() => { vestir(); agenda.repintar([2]); }, 140);
});

// giroscopio: inclinar el celular mueve la luz
const botonGiro = $('#giro');
if (botonGiro && TACTIL && 'DeviceOrientationEvent' in window) {
  botonGiro.hidden = false;
  botonGiro.addEventListener('click', async () => {
    try { if (typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch { /* sin permiso: no se mueve */ }
    window.addEventListener('deviceorientation', (e) => { if (e.gamma != null) agenda.luz(e.gamma / 30, (e.beta - 40) / 30); });
    botonGiro.hidden = true;
  });
}

// ---------- aviso y regreso ----------
{
  const avisos = [];
  if (eleccion.impresa && !portadaCliente) avisos.push('Tu portada va impresa; aquí se ve con tela de muestra para que sientas la encuadernación y el papel.');
  if (eleccion.encuadernacion && eleccion.encuadernacion !== 'libro') avisos.push('Este visor muestra la tapa dura cosida.');
  avisos.push('Lo que pruebes aquí no cambia tu pedido.');
  poner($('#nota-visor'), avisos.join(' '));
  $('#volver')?.addEventListener('click', (ev) => {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { ev.preventDefault(); history.back(); }
  });
}

// ---------- tamaño y arranque ----------
function ajustar() {
  const r = lienzo.parentElement.getBoundingClientRect(), panel = $('.panel').getBoundingClientRect();
  // en pantallas anchas el panel ocupa la derecha: el centro de la vista se corre a la zona libre
  const derecha = r.width > 760 ? Math.max(0, r.right - panel.left + 8) : 0;
  agenda.tamano(r.width, r.height, { x: 0, y: 48, w: r.width - derecha, h: r.height - 126 });
}
await Promise.all(['600', '500', '400'].map((p) => document.fonts.load(`${p} 40px Archivo`).catch(() => {})));
pintarTonos();
vestir();
vestirCinta();
agenda.papel(PAPELES[estado.papel]);
ajustar();
new ResizeObserver(ajustar).observe(lienzo.parentElement);
document.addEventListener('visibilitychange', () => agenda.mostrar(!document.hidden));
actualizarMandos(agenda.estado());
// la tela tarda poco en llegar: se espera un momento para no enseñar un cambio de textura
await Promise.race([vestido.listo, new Promise((r) => setTimeout(r, 900))]);
document.body.classList.add('listo');

// para capturas y pruebas
window.__agenda = { agenda, vestido, estado, cambiar(o) { Object.assign(estado, o); pintarTonos(); vestir(); vestirCinta(); agenda.papel(PAPELES[estado.papel]); } };
