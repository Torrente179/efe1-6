// Página de imprenta: prepara los archivos de una agenda para la imprenta y el taller.
//   · Interior: todas las páginas a su tamaño real, con sangre (154 × 216 mm por hoja).
//   · Pliego de tapa: contraportada, lomo y portada en una hoja, con sus marcas (tapa.js).
//   · Máscara de lámina: la misma hoja del pliego con lo que va en lámina o estampado, en negro.
//   · Ficha de taller: materiales, medidas y precio en una hoja A4 (ficha.js).
//   · Portada suelta: la portada sola, como una página más.
// Cada parte se guarda como PDF desde el diálogo de impresión del navegador. Se pinta con el
// mismo código que la mesa de trabajo, así que sale igual que lo que vio el cliente, con el
// texto como texto y las tipografías incrustadas.
//
// El diseño llega de un pedido (/panel/imprenta#PA-XXXXXXXX, con la sesión del panel) o, sin
// número de pedido, del diseño que este navegador preparó al pulsar «Pedir esta agenda».
// Además de lo que pinta la mesa, el diseño puede traer `materiales`, `lomo` (texto; vacío es
// «nombre · año») y `contra` (color de la contraportada: ficha de la paleta o #rrggbb; por defecto tono4).

import { leerPedidoLocal, leerTodosArtesAvanzados } from '../avanzado/traspaso.js';
import { pintarElementos, FORMAS, PALETAS, esperarGenerados, fijarCapas } from '../tres-pasos/editor.js';
import { cargarMapaActivos, recolectarActivosDiseno } from '../tres-pasos/imagenes.js';
import { instantanea } from '../anio/motor.js';
import { componerAgenda } from './componer.js';
import { geometriaTapa, leyendaTapa } from './tapa.js';
import { datosDelArte, registrarArte, repintarArte, mascaraDelArte } from './oro-arte.js';
import { seccionesFicha, pintarFicha } from './ficha.js';
import { sanearDiseno } from '../../comun/sanear-diseno.js';
import { sustitutaArte } from '../../comun/arte.js';
import { creditoBiblias } from '../../comun/biblia.js';
import { obrasSinVentaDiseno } from '../../comun/venta.js';
import { calcularGeometria, infoMateriales, esCubiertaEstampada, disenoLlevaOro, elementosDePliego } from '../../comun/materiales.js';
import ajustes from '../../contenido/agenda.json';

const $ = (s) => document.querySelector(s);
const estado = $('#imp-estado');
const hojas = $('#imp-hojas');
const listaAvisos = $('#imp-avisos');
const BOTONES = { interior: $('#imp-interior'), tapa: $('#imp-tapa'), lamina: $('#imp-lamina'), ficha: $('#imp-ficha'), portada: $('#imp-portada') };

const SANGRE = Number(ajustes.sangreMm) || 3;
const ANCHO = Number(ajustes.anchoMm) || 148;
const ALTO = Number(ajustes.altoMm) || 210;
const ANIO = Number(ajustes.anio) || 2027;
const PX_MM = 300 / 25.4;
const TINTA = '#151517';
const CLARO = '#f4f1ea';
const ORO = 'linear-gradient(118deg, #a8771f 0%, #d2a03a 26%, #fff2be 50%, #dcae45 72%, #946618 100%)';
const PLATA = 'linear-gradient(118deg, #868c95 0%, #c3c8d0 26%, #ffffff 50%, #cfd4dc 72%, #7b818a 100%)';
const ORO_PLANO = '#c9993a';
const FICHAS_CONTRA = ['tono0', 'tono1', 'tono2', 'tono3', 'tono4', 'fondo', 'acento'];
const coma = (v) => String(+(+v).toFixed(2)).replace('.', ',');

// ---------- Medidas para imprimir ----------
// El editor mide todo en cqw (centésimas del ancho de su superficie). Al paginar para imprimir,
// el navegador no resuelve bien esa unidad, así que antes de imprimir cada medida se pasa a
// milímetros con el ancho real de su superficie (148 mm la portada, 296 mm un pliego).
function enMilimetros() {
  for (const raiz of hojas.querySelectorAll('[data-ancho-mm]')) {
    const uno = Number(raiz.dataset.anchoMm) / 100;
    raiz.style.setProperty('--ed-u', `${uno}mm`);
    for (const n of raiz.querySelectorAll('[style*="cqw"]')) {
      n.style.cssText = n.style.cssText.replace(/(-?\d*\.?\d+(?:e-?\d+)?)cqw/g, (_, v) => `${+(v * uno).toFixed(4)}mm`);
    }
  }
}

// Sangre de la portada: un bloque de color que llega al borde de la página tiene que seguir más
// allá, o al cortar puede asomar un filo del fondo. Se alargan solo los rectángulos sin girar
// (bandas, cajas y líneas) que tocan un borde; el resto se queda como está. `hasta` dice cuánto
// por cada lado: 3 mm en la portada suelta y, en el pliego de tapa, hasta el borde del pliego.
// Las fotos y los dibujos no se pueden estirar sin deformarlos: de eso se ocupa alargarEnEspejo.
const TRES = { izq: SANGRE, der: SANGRE, arriba: SANGRE, abajo: SANGRE };
function sangrarPortada(corte, elementos, hasta = TRES) {
  const capa = corte.querySelector('.ed-capa');
  if (!capa) return;
  capa.style.overflow = 'visible';
  elementos.forEach((el, i) => {
    const nodo = capa.children[i];
    const forma = el && el.tipo === 'forma' ? FORMAS[el.forma] : null;
    if (!nodo || !forma || !forma.libre || forma.clase || el.rot || el.oculto || el.h == null) return;
    let x0 = (el.x - el.w / 2) * ANCHO;
    let x1 = (el.x + el.w / 2) * ANCHO;
    let y0 = el.y * ALTO - (el.h * ANCHO) / 2;
    let y1 = el.y * ALTO + (el.h * ANCHO) / 2;
    const toca = x0 <= 0.5 || x1 >= ANCHO - 0.5 || y0 <= 0.5 || y1 >= ALTO - 0.5;
    if (!toca) return;
    if (x0 <= 0.5) x0 = -hasta.izq;
    if (x1 >= ANCHO - 0.5) x1 = ANCHO + hasta.der;
    if (y0 <= 0.5) y0 = -hasta.arriba;
    if (y1 >= ALTO - 0.5) y1 = ALTO + hasta.abajo;
    Object.assign(nodo.style, { left: `${x0}mm`, top: `${y0}mm`, width: `${x1 - x0}mm`, height: `${y1 - y0}mm`, transform: 'none' });
  });
}

const ocioso = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 200 }) : setTimeout(r, 16)));

// ---------- Color ----------
const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const canales = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) || 0);
const luz = (hex) => { const [r, g, b] = canales(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const mezclar = (a, b, t) => { const [x, y] = [canales(a), canales(b)]; return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const tintaSobre = (hex) => (luz(hex) > 0.5 ? TINTA : CLARO);

function colorDeFicha(ficha, paleta) {
  if (esHex(ficha)) return ficha;
  if (ficha === 'fondo') return paleta.fondo;
  if (ficha === 'acento') return paleta.acento;
  const m = /^tono([0-4])$/.exec(ficha || '');
  return paleta.tonos[m ? +m[1] : 4];
}

function colorLiso(fondo, paleta) {
  const i = fondo && fondo.motivo === 'liso' ? fondo.liso | 0 : 0;
  return i <= 0 ? paleta.fondo : paleta.tonos[Math.min(4, i - 1)];
}

// Estampado de una tapa de tela o cuero, con los mismos colores que enseña la mesa de trabajo:
// { tipo, base (color del material), plano, degradado? }. null si la tapa va impresa.
function estampaDe(info) {
  if (!esCubiertaEstampada(info.materiales)) return null;
  const base = esHex(info.colorCubiertaHex) ? info.colorCubiertaHex : '#1b263b';
  const tipo = info.materiales.estampado;
  const seco = mezclar(base, '#000000', 0.36);
  if (tipo === 'oro') return { tipo, base, plano: ORO_PLANO, degradado: ORO, seco };
  if (tipo === 'plata') return { tipo, base, plano: '#c4c9d1', degradado: PLATA, seco };
  if (tipo === 'blanco') return { tipo, base, plano: '#f5f2eb', seco };
  return { tipo: 'relieve', base, plano: seco, seco };
}

// ---------- Lectura del diseño ----------
// Limpia el diseño y, si su paleta no era válida, le pone la de su fondo o la primera del sitio
function prepararDiseno(crudo) {
  const diseno = sanearDiseno(crudo);
  if (!diseno.contexto.paleta) {
    const deSuFondo = diseno.contexto.fondo && PALETAS[diseno.contexto.fondo.paleta];
    diseno.contexto.paleta = deSuFondo || Object.values(PALETAS)[0];
  }
  return diseno;
}

// El texto del lomo y el color de la contraportada viajan junto al diseño. Aquí se leen del
// diseño tal como llegó y se limpian: un texto de una línea y una ficha de la lista o un #rrggbb.
function parteFisica(crudo, diseno) {
  const c = crudo && typeof crudo === 'object' ? crudo : {};
  const escrito = typeof c.lomo === 'string' ? c.lomo : diseno.modelo.lomo || '';
  const lomo = String(escrito).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const nombre = String(diseno.nombre || '').trim();
  return {
    lomo: lomo || (nombre ? `${nombre} · ${ANIO}` : String(ANIO)),
    contra: FICHAS_CONTRA.includes(c.contra) || esHex(c.contra) ? c.contra : 'tono4'
  };
}

const RE_PEDIDO = /^PA-[A-Z0-9]{8}$/;
const RE_ACTIVO = /^activo-(img_[a-f0-9]{16,40})\.(?:jpg|png|webp)$/;
const RE_ARTE = /^avanzado-(paginas|mes|dia|notas|m(?:[0-9]|1[01]))\.png$/;

// El motivo que da el servidor cuando responde con un fallo ({ error, mensaje })
async function motivoDe(respuesta) {
  try {
    const d = await respuesta.json();
    if (d && typeof d.mensaje === 'string' && d.mensaje.trim()) return d.mensaje.trim().slice(0, 240);
  } catch { /* la respuesta no trae un motivo legible */ }
  return `El servidor respondió ${respuesta.status}.`;
}

const pedir = (url) => fetch(url).catch(() => { throw new Error('No se pudo conectar con el servidor.'); });

const NOMBRE_SECCION = { paginas: 'Semana', mes: 'Mes', dia: 'Día', notas: 'Notas' };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const nombreSeccion = (s) => NOMBRE_SECCION[s] || (/^m\d+$/.test(s) ? MESES[+s.slice(1)] || s : s);

async function leerDiseno() {
  const id = location.hash.slice(1);
  if (RE_PEDIDO.test(id)) {
    const r = await pedir(`/api/panel/pedidos/${id}`);
    if (r.status === 401) throw new Error('Entra al panel para ver este pedido.');
    if (!r.ok) throw new Error(`No se pudo leer el pedido ${id}. ${await motivoDe(r)}`);
    const pedido = await r.json().catch(() => null);
    if (!pedido || typeof pedido !== 'object') throw new Error(`No se pudo leer el pedido ${id}: la respuesta del servidor no es un pedido.`);
    const nombres = (Array.isArray(pedido.archivos) ? pedido.archivos : []).map((a) => a && a.nombre).filter((n) => typeof n === 'string');
    if (!nombres.includes('diseno.json')) throw new Error('El pedido no tiene el archivo del diseño.');
    const archivo = (nombre) => pedir(`/api/panel/pedidos/${id}/archivos/${nombre}`);
    // Un archivo apuntado en el pedido que no se puede descargar no se pasa por alto: queda en
    // `fallidos` con el motivo del servidor, y la página lo dice
    const fallidos = {};
    const blob = async (nombre) => {
      if (!nombres.includes(nombre)) return null;
      const x = await archivo(nombre);
      if (x.ok) return x.blob();
      fallidos[nombre] = await motivoDe(x);
      return null;
    };
    // El diseño es lo que se va a fabricar. Si el servidor no lo entrega (no existe, está
    // alterado, caducó la sesión) no se pinta nada: una respuesta de error no es un diseño.
    const rd = await archivo('diseno.json');
    if (rd.status === 401) throw new Error('Entra al panel para ver este pedido.');
    if (!rd.ok) throw new Error(`No se pudo leer el diseño del pedido ${id}. ${await motivoDe(rd)}`);
    // El diseño lo escribió el navegador de un cliente: se limpia antes de pintarlo
    const crudo = await rd.json().catch(() => null);
    if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo) || !crudo.modelo || typeof crudo.modelo !== 'object') {
      throw new Error(`El diseño del pedido ${id} está vacío o no se puede leer. No se ha pintado nada.`);
    }
    // Imágenes del cliente a resolución de imprenta y artes del modo avanzado, si el pedido los trae
    const activos = {};
    const artes = {};
    for (const nombre of nombres) {
      const a = RE_ACTIVO.exec(nombre);
      const s = RE_ARTE.exec(nombre);
      if (!a && !s) continue;
      const b = await blob(nombre);
      if (!b) continue;
      if (a) activos[a[1]] = URL.createObjectURL(b); else artes[s[1]] = { imagen: b };
    }
    const resumenDiseno = pedido.diseno && typeof pedido.diseno === 'object' ? pedido.diseno : {};
    const veredicto = (v) => (v === 'avanzado' || v === 'mesa' ? v : null);
    return {
      titulo: `Pedido ${id}`, dePedido: true, crudo, activos, artes, fallidos,
      fondo: await blob('portada-fondo.jpg'),
      imagenPortada: await blob('portada.png'),
      portadaLista: nombres.includes('portada.pdf'),
      // De quién es la portada lo decide el servidor, que comprueba el archivo en el almacén;
      // `portadaDeclarada` es lo que dijo el navegador del cliente
      portadaServidor: veredicto(resumenDiseno.portada),
      portadaDeclarada: veredicto(resumenDiseno.portadaDeclarada),
      importePedido: pedido.importe && typeof pedido.importe === 'object' ? pedido.importe : null
    };
  }
  const local = await leerPedidoLocal().catch(() => null);
  if (!local || !local.modelo) throw new Error('No hay ningún diseño preparado. Abre un pedido desde el panel.');
  const p = local.portada && typeof local.portada === 'object' ? local.portada : {};
  const guardados = await leerTodosArtesAvanzados().catch(() => ({}));
  const artes = {};
  for (const [seccion, arte] of Object.entries(guardados)) {
    const imagen = arte && (arte.imagen || arte.png);
    if (seccion !== 'portada' && imagen instanceof Blob) artes[seccion] = { imagen, posicion: arte.posicion };
  }
  return {
    titulo: 'Diseño de este navegador', dePedido: false, crudo: local, activos: {}, artes, fallidos: {},
    portadaServidor: null, portadaDeclarada: null,
    fondo: p.fondo instanceof Blob ? p.fondo : null,
    imagenPortada: p.imagen instanceof Blob ? p.imagen : null,
    portadaLista: !!p.pdf,
    importePedido: null
  };
}

// ---------- Hojas ----------
function nuevaHoja(parte, rotulo, medida = null) {
  const figura = document.createElement('figure');
  figura.className = 'imp-fig';
  figura.dataset.parte = parte;
  const hoja = document.createElement('section');
  hoja.className = 'imp-hoja';
  let corte = null;
  if (medida) {
    hoja.style.setProperty('--hoja-an', `${medida.ancho}mm`);
    hoja.style.setProperty('--hoja-al', `${medida.alto}mm`);
  } else {
    corte = document.createElement('div');
    corte.className = 'imp-corte';
    hoja.append(corte);
  }
  const pie = document.createElement('figcaption');
  pie.textContent = rotulo;
  figura.append(hoja, pie);
  hojas.append(figura);
  return { hoja, corte };
}

const caja = (clase, r) => {
  const d = document.createElement('div');
  d.className = clase;
  if (r) Object.assign(d.style, { left: `${r.x}mm`, top: `${r.y}mm`, width: `${r.ancho}mm`, height: `${r.alto}mm` });
  return d;
};

async function imagenDe(blob) {
  const img = new Image();
  img.alt = '';
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return img;
}

function pintarPresentacion(corte, diseno) {
  const marco = document.createElement('div');
  marco.className = 'imp-pertenece';
  const linea = (clase, texto) => { const s = document.createElement('span'); s.className = clase; if (texto != null) s.textContent = texto; return s; };
  const pie = linea('pp-pie');
  pie.append(linea('', `Agenda ${ANIO}`), linea('pp-codigo', diseno.codigo || ''));
  const m = diseno.modelo;
  const biblias = creditoBiblias([m.portada, m.contraportada, m.paginas, m.mes, m.dia, m.notas, ...Object.values(m.retoques || {})]);
  marco.append(
    linea('pp-de', 'Esta agenda es de'),
    linea('pp-nombre', diseno.nombre || ''),
    linea('pp-linea'),
    linea('pp-verso', diseno.versiculo ? `«${diseno.versiculo.texto}»` : ''),
    linea('pp-ref', diseno.versiculo ? `${diseno.versiculo.cita} · Reina-Valera 1909` : ''),
    ...(biblias ? [linea('pp-biblias', biblias)] : []),
    pie
  );
  corte.append(marco);
}

async function pintarAnio(corte, diseno) {
  const p = diseno.contexto.paleta;
  const colores = [p.tonos[2], p.tonos[3], p.acento, p.tonos[1]];
  const marcas = (diseno.estado.fechas || []).map((f, k) => ({ fecha: f.fecha, texto: f.texto, color: colores[k % 4] }));
  // 874 px de ancho a doble densidad son 1748 px: 300 píxeles por pulgada en los 148 mm de la página
  const lienzo = await instantanea({ nivel: 0, ancho: 874, nombre: diseno.nombre || '', marcas, fiestas: true, fondo: '#ffffff' });
  lienzo.removeAttribute('style');
  corte.append(lienzo);
}

// ---------- Elementos ----------
const visible = (el) => !!el && !el.oculto;
const esOro = (el) => el.color === 'oro' && !el.color2;
const bordeOro = (el) => !!(el.borde && el.borde.g > 0 && el.borde.color === 'oro');

// El color «papel» de la paleta es el crema de la interfaz. En el interior quiere decir
// «sin tinta»: se imprime en blanco para no teñir un papel que ya trae su propio tono.
const sinCrema = (v) => (v === 'papel' ? '#ffffff' : v);
function enBlanco(lista) {
  return lista.map((el) => {
    if (!el || (el.color !== 'papel' && el.color2 !== 'papel' && !(el.borde && el.borde.color === 'papel'))) return el;
    return { ...el, color: sinCrema(el.color), color2: sinCrema(el.color2), ...(el.borde ? { borde: { ...el.borde, color: sinCrema(el.borde.color) } } : {}) };
  });
}

// Tapa de tela o cuero: van estampados los textos y las formas; las fotos y los módulos, no.
// Sin sombras ni transparencias, que un estampado no tiene.
const paraEstampar = (portada) => portada
  .filter((el) => visible(el) && el.tipo !== 'imagen' && el.tipo !== 'modulo')
  .map(({ sombra, opacidad, ...resto }) => resto);

// Lista para la máscara de lámina de una tapa impresa: lo que va en oro, en negro; lo que el
// diseño le pone encima, en blanco para que lo recorte; el resto no se pinta.
function paraMascara(portada, hayArte) {
  const lista = portada.filter(visible);
  const primero = hayArte ? 0 : lista.findIndex((el) => esOro(el) || bordeOro(el));
  if (primero < 0) return [];
  return lista.slice(primero).map((el) => {
    const { color2, ang, sombra, opacidad, borde, ...resto } = el;
    const bordeNegro = bordeOro(el) ? { borde: { g: borde.g, color: '#000000' } } : {};
    if (esOro(el)) return { ...resto, color: '#000000', ...bordeNegro };
    if (bordeOro(el)) return { ...resto, color: '#ffffff', ...bordeNegro };
    // Lo casi transparente no tapa la lámina de debajo
    if (opacidad != null && opacidad < 0.5) return null;
    if (el.tipo === 'imagen' || el.tipo === 'modulo') {
      const redonda = el.tipo === 'imagen' && el.mascara === 'circulo' && FORMAS.circulo && !FORMAS.circulo.libre;
      return { id: el.id, tipo: 'forma', forma: redonda ? 'circulo' : 'caja', x: el.x, y: el.y, w: el.w, h: el.h ?? el.w, rot: el.rot || 0, radio: redonda ? 0 : el.radio || 0, color: '#ffffff' };
    }
    return { ...resto, color: '#ffffff' };
  }).filter(Boolean);
}

// Las imágenes que subió el cliente: si hay copia a resolución de imprenta se usa esa; si no,
// se queda la copia ligera que viaja dentro del diseño
function ponerActivos(destino, elementos, activos) {
  const capa = destino.querySelector(':scope > .ed-capa');
  if (!capa) return;
  elementos.forEach((el, i) => {
    const url = el && el.tipo === 'imagen' && el.assetId ? activos[el.assetId] : '';
    const relleno = url && capa.children[i] ? capa.children[i].firstElementChild : null;
    if (relleno) Object.assign(relleno.style, { backgroundImage: `url("${url}")`, backgroundColor: 'transparent' });
  });
}

// ---------- Pliego de tapa ----------
// Lleva una imagen (el fondo de la portada, con o sin su sangre) hasta los bordes de su zona:
// fuera de la imagen se repite en espejo, que es como se alarga un arte para la vuelta de la tapa.
// `marco` es dónde cae la imagen y `zona` lo que hay que cubrir, las dos en milímetros del pliego.
async function extender(fuente, marco, zona) {
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(zona.ancho * PX_MM);
  lienzo.height = Math.round(zona.alto * PX_MM);
  const g = lienzo.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, lienzo.width, lienzo.height);
  const w = Math.round(marco.ancho * PX_MM);
  const h = Math.round(marco.alto * PX_MM);
  const x0 = Math.round((marco.x - zona.x) * PX_MM);
  const y0 = Math.round((marco.y - zona.y) * PX_MM);
  for (let i = Math.floor(-x0 / w); x0 + i * w < lienzo.width; i++) {
    for (let j = Math.floor(-y0 / h); y0 + j * h < lienzo.height; j++) {
      g.save();
      g.translate(x0 + i * w + (i % 2 ? w : 0), y0 + j * h + (j % 2 ? h : 0));
      g.scale(i % 2 ? -1 : 1, j % 2 ? -1 : 1);
      g.drawImage(fuente, 0, 0, w, h);
      g.restore();
    }
  }
  return imagenDe(await new Promise((r) => lienzo.toBlob(r, 'image/jpeg', 0.95)));
}

// Si una imagen deja ver lo de abajo (la sombra de una rama, un logo): se mira en una copia mínima. De una
// imagen de otro sitio no se pueden leer los píxeles, pero esas son las obras del catálogo, todas opacas
async function transparenta(nodo) {
  const url = /url\("?((?:data:|blob:|\/)[^")]+)"?\)/.exec(nodo.querySelector('.ed-relleno')?.style.backgroundImage || '')?.[1];
  if (!url) return false;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const g = Object.assign(document.createElement('canvas'), { width: 32, height: 45 }).getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 32, 45);
    return g.getImageData(0, 0, 32, 45).data.some((v, i) => i % 4 === 3 && v < 250);
  } catch { return false; }
}

// Las fotos, las obras y los dibujos que llegan a un borde de la página siguen más allá, repetidos en
// espejo: la tapa es más grande que la página y el papel da la vuelta al cartón
async function alargarEnEspejo(corte, elementos, hasta) {
  const capa = corte.querySelector('.ed-capa');
  if (!capa) return;
  const nodos = [...capa.children];
  for (const [i, el] of elementos.entries()) {
    const nodo = nodos[i];
    if (!nodo || !el || el.oculto || el.rot || el.h == null || el.radio || !(el.tipo === 'lienzo' || (el.tipo === 'imagen' && (!el.mascara || el.mascara === 'rect')))) continue;
    const w = el.w * ANCHO, h = el.h * ANCHO, cx = el.x * ANCHO, cy = el.y * ALTO;
    const xs = [0], ys = [0];
    if (cx - w / 2 <= 0.5) for (let x = cx - w / 2, k = -1; x > -hasta.izq; x -= w, k--) xs.push(k);
    if (cx + w / 2 >= ANCHO - 0.5) for (let x = cx + w / 2, k = 1; x < ANCHO + hasta.der; x += w, k++) xs.push(k);
    if (cy - h / 2 <= 0.5) for (let y = cy - h / 2, k = -1; y > -hasta.arriba; y -= h, k--) ys.push(k);
    if (cy + h / 2 >= ALTO - 0.5) for (let y = cy + h / 2, k = 1; y < ALTO + hasta.abajo; y += h, k++) ys.push(k);
    // El navegador redondea el tamaño de la imagen a píxeles y puede dejar sin pintar su último filo:
    // entre dos copias asomaría una raya. Por eso debajo va otra tanda metida 1,2 mm bajo su vecina. Los
    // lienzos no se redondean así, y copiarlos dos veces a 300 ppp pesaría demasiado: van una vez. Lo que
    // se transparenta también: dos capas se verían más oscuras que una.
    const lienzos = nodo.querySelectorAll('canvas');
    const deja = el.opacidad < 1 || !!el.mezcla || (el.tipo === 'imagen' && await transparenta(nodo));
    for (const mete of deja ? [0] : lienzos.length ? [0.3] : [1.2, 0]) for (const a of xs) for (const b of ys) {
      if (!a && !b) continue;
      const copia = nodo.cloneNode(true);
      copia.querySelectorAll('canvas').forEach((c, k) => c.getContext('2d').drawImage(lienzos[k], 0, 0));
      Object.assign(copia.style, { left: `${cx + a * (w - mete)}mm`, top: `${cy + b * (h - mete)}mm`, transform: `translate(-50%, -50%) scale(${(el.vx ? -1 : 1) * (a % 2 ? -1 : 1)}, ${(el.vy ? -1 : 1) * (b % 2 ? -1 : 1)})` });
      nodo.before(copia);
    }
  }
}

// Una hoja con la medida del pliego de tapa: el pliego centrado y, dentro, la zona donde van
// los elementos de la portada con la página del diseño (148 × 210) en su sitio. La zona recorta
// lo que se sale: lo impreso llega hasta el borde del pliego (`tapa.zonaPortada`); la lámina y
// el estampado, solo hasta el canto de la tapa (`caraDePortada`), porque no dan la vuelta.
function hojaDeTapa(parte, rotulo, tapa, rectZona) {
  const { hoja } = nuevaHoja(parte, rotulo, tapa.hoja);
  const pliego = caja('imp-tapa-pliego', { x: tapa.hoja.margen, y: tapa.hoja.margen, ancho: tapa.pliego.ancho, alto: tapa.pliego.alto });
  const { zona, pagina } = paginaEnPliego(pliego, rectZona, tapa.diseno);
  hoja.append(pliego);
  return { hoja, pliego, zona, pagina };
}
// La página del diseño (la de la portada o la de la contraportada) dentro de la zona que la recorta
function paginaEnPliego(pliego, rectZona, d) {
  const zona = caja('imp-zona', rectZona);
  const pagina = caja('imp-diseno', { x: d.x - rectZona.x, y: d.y - rectZona.y, ancho: d.ancho, alto: d.alto });
  pagina.dataset.anchoMm = String(d.ancho);
  zona.append(pagina);
  pliego.append(zona);
  return { zona, pagina };
}

const caraDe = (tapa, id) => {
  const p = tapa.paneles.find((x) => x.id === id);
  return { x: p.x, y: tapa.yTapa, ancho: p.ancho, alto: tapa.altoTapa };
};
const caraDePortada = (tapa) => caraDe(tapa, 'portada');

// Cuánto se alarga hasta el borde de su zona un bloque que toca el borde de la página
const hastaElBorde = (tapa, zona, d = tapa.diseno) => ({
  izq: d.x - zona.x,
  der: zona.x + zona.ancho - (d.x + d.ancho),
  arriba: d.y - zona.y,
  abajo: zona.y + zona.alto - (d.y + d.alto)
});

function pintarLomo(pliego, tapa, texto, tinta) {
  if (!tapa.lomo) return null;
  const marco = caja('imp-lomo', tapa.lomo);
  const t = document.createElement('span');
  t.className = 'imp-lomo-texto';
  t.textContent = texto;
  t.style.fontSize = `${+(tapa.lomo.ancho * 0.4).toFixed(2)}mm`;
  t.style.color = tinta;
  marco.append(t);
  pliego.append(marco);
  return { marco, t };
}

// El texto del lomo no pasa del 86 % del alto de la tapa: si es largo, se encoge
function ajustarLomo(lomo) {
  if (!lomo) return;
  const tope = lomo.marco.getBoundingClientRect().height * 0.86;
  const alto = lomo.t.getBoundingClientRect().height;
  if (tope > 0 && alto > tope) lomo.t.style.fontSize = `${+((parseFloat(lomo.t.style.fontSize) * tope) / alto).toFixed(2)}mm`;
}

// Marcas en el margen de la hoja, fuera del pliego: corte en los cantos de cada tapa, doblez
// en las bisagras y el lomo, y la franja de perforación en la argolla
function pintarMarcas(hoja, tapa, leyenda) {
  const M = tapa.hoja.margen;
  const LARGO = 4.5;
  const HUECO = 1.5;
  const marca = (clase, estilo) => { const m = document.createElement('i'); m.className = `imp-marca ${clase}`; Object.assign(m.style, estilo); hoja.append(m); };
  const vertical = (x, tipo) => {
    for (const y of [M - HUECO - LARGO, M + tapa.pliego.alto + HUECO]) marca(`v ${tipo}`, { left: `${M + x}mm`, top: `${y}mm`, height: `${LARGO}mm` });
  };
  // Con lomo el pliego es una sola pieza; sin él, cada tapa es una pieza con sus marcas a los lados
  const piezas = tapa.conLomo ? [{ x: 0, ancho: tapa.pliego.ancho }] : [...tapa.zonasContra, tapa.zonaPortada];
  for (const x of tapa.marcas.cortes.xs) vertical(x, 'corte');
  for (const x of tapa.marcas.dobleces) vertical(x, 'doblez');
  for (const x of tapa.marcas.perforaciones) vertical(x, 'perforacion');
  for (const y of tapa.marcas.cortes.ys) {
    for (const p of piezas) {
      for (const x of [p.x - HUECO - LARGO, p.x + p.ancho + HUECO]) marca('h corte', { top: `${M + y}mm`, left: `${M + x}mm`, width: `${LARGO}mm` });
    }
  }
  const pie = document.createElement('p');
  pie.className = 'imp-leyenda';
  pie.textContent = leyenda;
  Object.assign(pie.style, { left: `${M}mm`, top: `${M + tapa.pliego.alto + HUECO + LARGO + 1}mm` });
  hoja.append(pie);
}

// ---------- Composición ----------
async function componer(origen) {
  const diseno = prepararDiseno(origen.crudo);
  // Un diseño con obras que no se venden (fotos con la licencia pendiente, por ejemplo) no se compone
  // para imprenta, aunque el pedido haya llegado hasta aquí
  const bloqueadas = obrasSinVentaDiseno(diseno);
  if (bloqueadas.length) throw new Error(`Este diseño usa obras que no se pueden imprimir (${bloqueadas.join(', ')}): licencia pendiente o sin venta.`);
  const fisico = parteFisica(origen.crudo, diseno);
  const materiales = diseno.materiales;
  const info = infoMateriales(materiales);
  const estampa = estampaDe(info);
  const contexto = diseno.contexto;
  const paleta = contexto.paleta;
  const avisos = [];
  // Lo que alguien tiene que revisar antes de fabricar: sale destacado en la página y en la ficha
  const alertas = [];
  for (const [nombre, motivo] of Object.entries(origen.fallidos)) {
    if (RE_ARTE.test(nombre)) continue; // los artes de sección se cuentan más abajo, con los que faltan
    // La portada es lo que se imprime: si su archivo no llega, hay que revisarlo. Una imagen del
    // cliente que falta se suple con su copia ligera, y basta con avisar.
    (RE_ACTIVO.test(nombre) ? avisos : alertas).push(`No se pudo descargar «${nombre}» del pedido. ${motivo}`);
  }

  // Qué páginas lleva: el total se completa hasta el múltiplo que pide la encuadernación
  const { paginas, resumen } = componerAgenda(diseno, { ...ajustes, multiploDePaginas: calcularGeometria(materiales).multiploPaginas });
  const tapa = geometriaTapa(materiales, resumen.total);
  const g = tapa.geometria;
  const medidas = {
    interior: [g.anchoMm + g.sangreMm * 2, g.altoMm + g.sangreMm * 2],
    portada: [g.anchoMm + g.sangreMm * 2, g.altoMm + g.sangreMm * 2],
    tapa: [tapa.hoja.ancho, tapa.hoja.alto],
    lamina: [tapa.hoja.ancho, tapa.hoja.alto],
    ficha: [210, 297]
  };

  // Imágenes del cliente a resolución de imprenta: las del pedido y, si faltan, las de este navegador
  const activos = { ...origen.activos };
  const pedidos = recolectarActivosDiseno(diseno);
  const faltan = pedidos.filter((id) => !activos[id]);
  if (faltan.length) Object.assign(activos, await cargarMapaActivos(faltan, { modo: 'maestro' }).catch(() => ({})));
  const sinMaestra = pedidos.filter((id) => !activos[id]).length;
  if (sinMaestra) avisos.push(`${sinMaestra} ${sinMaestra === 1 ? 'imagen no tiene' : 'imágenes no tienen'} su copia a resolución de imprenta: ${sinMaestra === 1 ? 'sale' : 'salen'} con la copia ligera del diseño.`);
  const conActivos = [];
  // Las obras del catálogo salen a resolución de imprenta (calidad «maestra»)
  const pintar = (destino, elementos, ctx) => {
    pintarElementos(destino, elementos, typeof ctx === 'function' ? () => ({ ...ctx(), calidadArte: 'maestra' }) : { ...ctx, calidadArte: 'maestra' });
    if (elementos.some((el) => el && el.tipo === 'imagen' && el.assetId && activos[el.assetId])) conActivos.push([destino, elementos]);
  };

  // ----- La portada: de dónde sale su fondo y qué lleva en lámina -----
  // Con pedido manda el veredicto del servidor; el diseño solo decide cuando se imprime el de
  // este navegador, sin pedido
  const segunDiseno = diseno.portada.origen === 'avanzado' || origen.portadaDeclarada === 'avanzado';
  const avanzada = origen.dePedido && origen.portadaServidor ? origen.portadaServidor === 'avanzado' : diseno.portada.origen === 'avanzado';
  if (origen.dePedido && !origen.portadaServidor) {
    alertas.push('El pedido no trae el veredicto del servidor sobre la portada: se sigue lo que dice el diseño del cliente. Revisar cuál es la portada buena.');
  } else if (origen.dePedido && !avanzada && segunDiseno) {
    alertas.push('El diseño decía que la portada se hizo en el modo avanzado, pero el servidor no la da por buena (no comprobó su archivo): se imprime la portada de la mesa de trabajo. Revisar con el cliente cuál es la que quiere.');
  } else if (origen.dePedido && avanzada && !segunDiseno) {
    alertas.push('El servidor da la portada por hecha en el modo avanzado, aunque el diseño decía que era la de la mesa de trabajo. Se sigue al servidor: revisar la portada.');
  }
  const deMesa = !avanzada && Array.isArray(diseno.modelo.portada);
  const portada = deMesa ? diseno.modelo.portada : [];
  const arte = deMesa && !estampa ? datosDelArte(diseno) : null;
  const generativo = !!arte && arte.motivo !== 'liso';
  const registro = generativo ? await registrarArte(arte, origen.fondo) : null;
  const mascaraArte = generativo && arte.lamina ? mascaraDelArte(arte, registro.vista) : null;

  let fondo = null; // { imagen } o { color }
  if (estampa) fondo = { color: estampa.base };
  else if (avanzada) fondo = origen.imagenPortada ? { imagen: await imagenDe(origen.imagenPortada).catch(() => null) } : null;
  else if (origen.fondo) fondo = { imagen: await imagenDe(origen.fondo).catch(() => null) };
  if (!estampa && deMesa && !(fondo && fondo.imagen)) {
    fondo = generativo ? { imagen: repintarArte(arte, registro.vista), repintado: true } : { color: colorLiso(contexto.fondo, paleta) };
    if (generativo) avisos.push('El pedido no trae el fondo de la portada: se ha vuelto a pintar aquí con los datos del diseño. Compáralo con la portada que vio el cliente.');
  }

  const listaTapa = estampa ? paraEstampar(portada) : portada;
  // Lo que lleva `seco` se graba sin lámina: va en una plancha aparte, salvo que todo el estampado sea en seco
  const listaSeco = estampa && estampa.tipo !== 'relieve' ? listaTapa.filter((el) => el.seco) : [];
  const listaMascara = estampa ? listaTapa.filter((el) => !listaSeco.includes(el)) : paraMascara(portada, !!mascaraArte);
  const piezasOro = estampa ? listaTapa.length : portada.filter((el) => visible(el) && (esOro(el) || bordeOro(el))).length;
  // La contraportada se hace siempre en la mesa, también cuando la portada viene del modo avanzado
  const contraportada = Array.isArray(diseno.modelo.contraportada) ? diseno.modelo.contraportada : [];
  const listaAtras = estampa ? paraEstampar(contraportada) : contraportada;
  const secoAtras = estampa && estampa.tipo !== 'relieve' ? listaAtras.filter((el) => el.seco) : [];
  const mascaraAtras = estampa ? listaAtras.filter((el) => !secoAtras.includes(el)) : paraMascara(contraportada, false);
  const oroAtras = estampa ? listaAtras.length : contraportada.filter((el) => visible(el) && (esOro(el) || bordeOro(el))).length;
  const hayLamina = estampa ? piezasOro > 0 || tapa.conLomo : piezasOro > 0 || !!mascaraArte;
  const llevaLamina = (deMesa && hayLamina) || oroAtras > 0;
  const lamina = {
    // Con pedido, vale lo que cobró el servidor; sin él (diseño de este navegador), lo que dice el diseño
    cobrada: origen.importePedido && Array.isArray(origen.importePedido.suplementos)
      ? origen.importePedido.suplementos.some((x) => x && x.id === 'laminaDorada')
      : disenoLlevaOro(diseno, { portadaAvanzadaVerificada: avanzada }),
    lleva: llevaLamina,
    elementos: piezasOro,
    atras: oroAtras,
    enSeco: listaSeco.length + secoAtras.length,
    arte: !!mascaraArte,
    lomo: llevaLamina && tapa.conLomo,
    aviso: null
  };
  if (mascaraArte && registro.coincide === false) {
    lamina.aviso = 'El oro del arte no coincide con el fondo guardado: revisar esta máscara sobre el pliego antes de usarla.';
    avisos.push(`El arte del fondo, repintado aquí, no coincide con el fondo guardado en el pedido (diferencia ${coma(registro.diferencia)}). La máscara de lámina puede no casar con el arte: revísala sobre el pliego.`);
  } else if (mascaraArte && registro.coincide === null) {
    lamina.aviso = 'El oro del arte se ha sacado sin poder compararlo con el fondo guardado.';
    avisos.push('No hay fondo guardado con el que comparar el arte: el oro del arte de la máscara está sin comprobar.');
  }
  // Lámina y dinero. En tela y cuero el estampado va en el precio del acabado; el suplemento
  // de lámina dorada solo cuenta en una tapa impresa.
  const importe = origen.dePedido ? 'el importe del pedido' : 'el precio calculado';
  if (!estampa && lamina.lleva && !lamina.cobrada) {
    const piezas = [piezasOro ? `${piezasOro} ${piezasOro === 1 ? 'elemento' : 'elementos'} de la portada` : '', oroAtras ? `${oroAtras} ${oroAtras === 1 ? 'elemento' : 'elementos'} de la contraportada` : '', mascaraArte ? 'el oro del arte del fondo' : ''].filter(Boolean).join(' y ');
    lamina.sinCobrar = true;
    alertas.push(`La máscara lleva lámina dorada (${piezas}), pero ${importe} no incluye el suplemento de lámina dorada. No estampar sin que alguien lo revise: o se cobra o se quita la lámina.`);
  }
  if (!estampa && deMesa && lamina.cobrada && !llevaLamina) alertas.push(`En ${importe} va el suplemento de lámina dorada, pero ningún elemento va entero en oro (un degradado hacia el dorado se imprime, no se estampa). No hay máscara que hacer: revisar el precio.`);
  if (avanzada) avisos.push('La portada se hizo en el modo avanzado: llega como imagen, así que aquí no se puede separar su lámina. Su PDF propio está entre los archivos del pedido.');
  if (avanzada && lamina.cobrada && !llevaLamina) alertas.push(`En ${importe} va el suplemento de lámina dorada, pero la portada es la del modo avanzado y aquí no hay máscara que hacer: revisar el precio.`);
  if (avanzada && !(fondo && fondo.imagen)) avisos.push('No está la imagen de la portada del modo avanzado: el pliego de tapa sale con la portada en blanco.');
  if (estampa) avisos.push(`Tapa de ${String(info.acabadoObj.nombreCorto || info.acabadoObj.nombre).toLowerCase()}: el pliego enseña el color del material como referencia. No se imprime; el diseño va en ${info.estampadoObj.nombre.toLowerCase()}, según la máscara.`);

  // Artes del modo avanzado: una imagen transparente por sección, a pliego entero. Las que se
  // guardan ahora traen la sangre (302 × 216 mm); se distinguen de las de 296 × 210 por su proporción.
  // Un arte que el diseño declara y no está, o no se puede leer, no se calla: va a las alertas.
  const artes = {};
  const conSangre = (ANCHO * 2 + SANGRE * 2) / (ALTO + SANGRE * 2);
  const sinSangre = (ANCHO * 2) / ALTO;
  for (const [seccion, arteSeccion] of Object.entries(origen.artes)) {
    const img = await imagenDe(arteSeccion.imagen).catch(() => null);
    if (!img) continue;
    const proporcion = img.naturalWidth / img.naturalHeight;
    const declarado = diseno.artesAvanzados[seccion];
    const posicion = arteSeccion.posicion || (declarado && declarado.posicion);
    artes[seccion] = { url: img.src, sangre: Math.abs(proporcion - conSangre) < Math.abs(proporcion - sinSangre), posicion: posicion === 'encima' ? 'encima' : 'debajo' };
  }
  const esperados = new Set([
    ...Object.keys(diseno.artesAvanzados).filter((s) => s !== 'portada'),
    ...Object.keys(origen.artes),
    ...Object.keys(origen.fallidos).map((n) => (RE_ARTE.exec(n) || [])[1]).filter(Boolean)
  ]);
  const artesQueFaltan = [];
  for (const seccion of esperados) {
    if (artes[seccion]) continue;
    const archivoArte = `avanzado-${seccion}.png`;
    const motivo = origen.fallidos[archivoArte]
      || (origen.artes[seccion] ? 'El archivo no es una imagen que se pueda leer.' : origen.dePedido ? 'El pedido no trae ese archivo.' : 'No está guardado en este navegador.');
    artesQueFaltan.push(seccion);
    alertas.push(`Falta el arte del modo avanzado de «${nombreSeccion(seccion)}» (${archivoArte}): el interior sale sin él. ${motivo}`);
  }

  const colorContra = estampa ? estampa.base : colorDeFicha(fisico.contra, paleta);
  // El texto del lomo va en tinta plana (el dorado de referencia, sin degradado): con la lámina
  // o el estampado si la tapa los lleva y, si no, en claro u oscuro según el color del lomo
  const tintaLomo = estampa ? estampa.plano : lamina.lomo ? ORO_PLANO : tintaSobre(colorContra);
  const ctxPortada = estampa ? { ...contexto, estampa: { plano: estampa.plano, degradado: estampa.degradado, seco: estampa.seco } } : contexto;
  const marcoFondo = avanzada
    ? tapa.diseno
    : { x: tapa.diseno.x - g.sangreMm, y: tapa.diseno.y - g.sangreMm, ancho: g.anchoMm + g.sangreMm * 2, alto: g.altoMm + g.sangreMm * 2 };
  const ctxAtras = { ...ctxPortada, sobre: colorContra };
  const lomos = [];
  const sangrados = [];

  // ----- Ficha de taller -----
  {
    const { hoja } = nuevaHoja('ficha', 'Ficha de taller · A4', { ancho: 210, alto: 297 });
    const secciones = seccionesFicha({
      materiales, tapa, paleta, paginas: resumen, lamina, lomo: fisico.lomo,
      atras: { elementos: listaAtras.filter(visible).length, color: colorContra },
      contra: { ficha: fisico.contra, hex: colorContra }, importePedido: origen.importePedido, portadaAvanzada: avanzada
    });
    pintarFicha(hoja, { titulo: `Ficha de taller · ${origen.titulo}`, lineas: [[diseno.nombre && `Agenda de ${diseno.nombre}`, diseno.codigo && `diseño ${diseno.codigo}`].filter(Boolean).join(' · '), info.resumenCorto] }, secciones, alertas);
  }

  // ----- Pliego de tapa -----
  {
    const rotulo = `Pliego de tapa · ${coma(tapa.hoja.ancho)} × ${coma(tapa.hoja.alto)} mm · lomo ${tapa.conLomo ? `${coma(g.lomoMm)} mm` : 'no lleva'}`;
    // Sobre tela o cuero el diseño va estampado y no pasa del canto de la tapa; impreso, llega al borde del pliego
    const rectZona = estampa ? caraDePortada(tapa) : tapa.zonaPortada;
    const { hoja, pliego, pagina } = hojaDeTapa('tapa', rotulo, tapa, rectZona);
    const fondoZona = caja('imp-zona', tapa.zonaPortada);
    pliego.prepend(fondoZona);
    for (const z of tapa.zonasContra) { const c = caja('imp-zona', z); c.style.background = colorContra; pliego.prepend(c); }
    if (fondo && fondo.color) fondoZona.style.background = fondo.color;
    else if (fondo && fondo.imagen) {
      const img = await extender(fondo.imagen, marcoFondo, tapa.zonaPortada);
      Object.assign(img.style, { left: '0', top: '0', width: '100%', height: '100%' });
      fondoZona.append(img);
    }
    if (deMesa) {
      pintar(pagina, listaTapa, ctxPortada);
      sangrados.push([pagina, listaTapa, hastaElBorde(tapa, rectZona), true]);
    }
    if (listaAtras.length) {
      const rectAtras = estampa ? caraDe(tapa, 'contra') : tapa.zonaAtras;
      const atras = paginaEnPliego(pliego, rectAtras, tapa.disenoAtras);
      pintar(atras.pagina, listaAtras, ctxAtras);
      sangrados.push([atras.pagina, listaAtras, hastaElBorde(tapa, rectAtras, tapa.disenoAtras), true]);
    }
    lomos.push(pintarLomo(pliego, tapa, fisico.lomo, tintaLomo));
    const referencia = estampa ? ` · color de referencia del material (${info.tonoCubiertaObj ? info.tonoCubiertaObj.nombre : estampa.base}): no se imprime` : '';
    pintarMarcas(hoja, tapa, `${origen.titulo} · pliego de tapa visto por fuera · ${leyendaTapa(tapa)}${referencia}`);
  }

  // ----- Máscara de lámina o de estampado -----
  if (lamina.lleva) {
    const que = estampa ? `estampado (${info.estampadoObj.nombre.toLowerCase()})` : 'lámina dorada';
    const cara = caraDePortada(tapa);
    const { pliego, zona, pagina } = hojaDeTapa('lamina', `Máscara de ${que} · misma hoja que el pliego de tapa`, tapa, cara);
    if (mascaraArte) {
      Object.assign(mascaraArte.style, {
        left: `${marcoFondo.x - cara.x}mm`, top: `${marcoFondo.y - cara.y}mm`,
        width: `${marcoFondo.ancho}mm`, height: `${marcoFondo.alto}mm`
      });
      zona.prepend(mascaraArte);
    }
    if (deMesa && listaMascara.length) {
      pintar(pagina, listaMascara, estampa ? { ...contexto, estampa: { plano: '#000000' } } : contexto);
      sangrados.push([pagina, listaMascara, hastaElBorde(tapa, cara)]);
    }
    if (mascaraAtras.length) {
      const rectAtras = caraDe(tapa, 'contra');
      const atras = paginaEnPliego(pliego, rectAtras, tapa.disenoAtras);
      pintar(atras.pagina, mascaraAtras, estampa ? { ...contexto, estampa: { plano: '#000000' } } : contexto);
      sangrados.push([atras.pagina, mascaraAtras, hastaElBorde(tapa, rectAtras, tapa.disenoAtras)]);
    }
    if (lamina.lomo) lomos.push(pintarLomo(pliego, tapa, fisico.lomo, '#000000'));
    if (listaSeco.length || secoAtras.length) {
      const seco = hojaDeTapa('lamina', 'Máscara de golpe en seco, sin lámina · misma hoja que el pliego de tapa', tapa, cara);
      const negro = { ...contexto, estampa: { plano: '#000000' } };
      if (listaSeco.length) {
        pintar(seco.pagina, listaSeco, negro);
        sangrados.push([seco.pagina, listaSeco, hastaElBorde(tapa, cara)]);
      }
      if (secoAtras.length) {
        const rectAtras = caraDe(tapa, 'contra');
        const atras = paginaEnPliego(seco.pliego, rectAtras, tapa.disenoAtras);
        pintar(atras.pagina, secoAtras, negro);
        sangrados.push([atras.pagina, secoAtras, hastaElBorde(tapa, rectAtras, tapa.disenoAtras)]);
      }
    }
  }

  // ----- Portada suelta (la de la mesa, impresa a todo color) -----
  const conPortadaSuelta = deMesa && !estampa;
  if (conPortadaSuelta) {
    const { hoja, corte } = nuevaHoja('portada', 'Portada suelta');
    if (fondo && fondo.color) hoja.style.background = fondo.color;
    else if (fondo && fondo.imagen) {
      const copia = fondo.imagen instanceof HTMLImageElement ? Object.assign(new Image(), { alt: '', src: fondo.imagen.src }) : fondo.imagen;
      copia.className = 'imp-fondo';
      hoja.prepend(copia);
      if (copia instanceof HTMLImageElement) await copia.decode().catch(() => {});
    }
    corte.dataset.anchoMm = String(ANCHO);
    corte.classList.add('imp-con-sangre');
    pintar(corte, portada, contexto);
    sangrados.push([corte, portada, TRES, true]);
  }

  // ----- Interior -----
  const usados = new Set();
  // El arte de un mes concreto manda sobre el de todos los meses
  const arteDe = (pagina) => {
    const clave = pagina.fecha && pagina.fecha.clave;
    const seccion = clave && artes[clave] ? clave : pagina.superficie;
    if (artes[seccion]) usados.add(seccion);
    return artes[seccion] || null;
  };
  for (let i = 0; i < paginas.length; i++) {
    const pagina = paginas[i];
    const { hoja, corte } = nuevaHoja('interior', `${i + 1} · ${pagina.rotulo}`);
    if (pagina.tipo === 'presentacion') pintarPresentacion(corte, diseno);
    else if (pagina.tipo === 'anio') await pintarAnio(corte, diseno);
    else if (pagina.tipo === 'pliego') {
      const pliego = document.createElement('div');
      pliego.className = `imp-pliego ${pagina.lado}`;
      pliego.dataset.anchoMm = String(ANCHO * 2);
      corte.append(pliego);
      const arteSeccion = arteDe(pagina);
      if (arteSeccion) {
        const img = Object.assign(new Image(), { alt: '', className: 'imp-arte', src: arteSeccion.url });
        img.dataset.posicion = arteSeccion.posicion;
        if (arteSeccion.sangre) {
          // Con sangre va sobre la hoja entera: cada página enseña su mitad y 3 mm más por fuera
          Object.assign(img.style, { inset: 'auto', top: '0', left: pagina.lado === 'izq' ? '0' : `-${ANCHO}mm`, width: `${ANCHO * 2 + SANGRE * 2}mm`, height: `${ALTO + SANGRE * 2}mm` });
          hoja.prepend(img);
        } else {
          pliego.append(img);
        }
      }
      // La plantilla del cliente más los retoques de ese mes o de esa semana
      const lista = enBlanco(elementosDePliego(diseno.modelo, pagina.superficie, pagina.fecha ? pagina.fecha.clave : ''));
      pintar(pliego, lista, { ...contexto, fecha: pagina.fecha });
    }
    if (i % 12 === 11) {
      estado.textContent = `Componiendo la agenda… ${i + 1} de ${paginas.length} páginas`;
      await ocioso();
    }
  }
  if (usados.size) avisos.push(`Arte del modo avanzado en: ${[...usados].join(', ')}. Va en las páginas de esa sección, a pliego entero, con el calendario del cliente encima.`);

  // Las obras del catálogo son fondos CSS: se espera a que lleguen todas antes de dar la agenda por lista
  // Los lienzos y las letras generadas se pintan a 300 ppp; también se espera a que terminen
  await esperarGenerados();
  const sinObra = await esperarObras();
  if (sinObra) alertas.push(`${sinObra} ${sinObra === 1 ? 'obra de una plantilla no llegó' : 'obras de plantillas no llegaron'} a tiempo: revisa la portada antes de imprimir.`);

  // Las tipografías que faltaban repintan sus textos al llegar: se espera a que estén todas
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 300));
  if (!await fijarCapas(document)) alertas.push('Una letra del diseño no llegó y saldría con otra: recarga la página antes de imprimir.');
  for (const [destino, elementos] of conActivos) ponerActivos(destino, elementos, activos);
  enMilimetros();
  for (const [destino, elementos, hasta, conArte] of sangrados) {
    sangrarPortada(destino, elementos, hasta);
    if (conArte) await alargarEnEspejo(destino, elementos, hasta);
  }
  lomos.forEach(ajustarLomo);

  // Solo se puede guardar lo que tiene hoja
  if (!lamina.lleva) delete medidas.lamina;
  if (!conPortadaSuelta) delete medidas.portada;
  return { resumen, medidas, avisos, alertas, artesQueFaltan, avanzada, info, tapa, lamina, registro, estampada: !!estampa, conPortadaSuelta, portadaLista: origen.portadaLista };
}

// Descarga (o espera) cada imagen de obra usada como fondo en la página. Devuelve cuántas fallaron.
async function esperarObras(limiteMs = 90000) {
  const urls = new Set();
  for (const n of document.querySelectorAll('.ed-relleno, .ed-t')) {
    const m = /url\("?((?:https:\/\/|\/arte\/)[^")]+)"?\)/.exec(n.style.backgroundImage || n.style.background || '');
    if (m) urls.add(m[1]);
  }
  if (!urls.size) return 0;
  const una = (u) => new Promise((ok) => {
    const img = new Image();
    const fin = (bien) => { clearTimeout(t); ok(bien); };
    const t = setTimeout(() => fin(false), limiteMs);
    img.onload = () => (img.decode ? img.decode().then(() => fin(true), () => fin(true)) : fin(true));
    img.onerror = () => {
      const otra = sustitutaArte(img.src);
      if (otra) img.src = otra; else fin(false);
    };
    img.src = u;
  });
  const res = await Promise.all([...urls].map(una));
  return res.filter((b) => !b).length;
}

// ---------- Guardar en PDF ----------
// Cada parte tiene su tamaño de hoja: se escribe en una regla @page justo antes de imprimir
const estiloPagina = document.createElement('style');
document.head.append(estiloPagina);
let medidasDeParte = {};

function preparar(parte) {
  const m = medidasDeParte[parte];
  if (!m) return false;
  document.body.dataset.imprime = parte;
  estiloPagina.textContent = `@page { size: ${m[0]}mm ${m[1]}mm; margin: 0; }`;
  enMilimetros();
  return true;
}

function imprimir(parte) {
  if (preparar(parte)) window.print();
}
// Por si se imprime con el atajo del navegador en vez de con los botones
window.addEventListener('beforeprint', enMilimetros);

let alTerminar;
const lista = new Promise((r) => { alTerminar = r; });
window.__imprenta = { lista, enMilimetros, preparar };

try {
  delete estado.dataset.error;
  const origen = await leerDiseno();
  $('#imp-titulo').textContent = origen.titulo;
  estado.textContent = 'Componiendo la agenda…';
  const r = await componer(origen);
  medidasDeParte = r.medidas;
  const g = r.tapa.geometria;
  const partes = [
    `${r.resumen.total} páginas interiores: ${r.resumen.meses} meses, ${r.resumen.semanas} semanas y ${r.resumen.notas} pliegos de notas`,
    r.info.resumenCorto,
    r.tapa.conLomo ? `lomo de ${coma(g.lomoMm)} mm` : 'sin lomo'
  ];
  if (r.portadaLista) partes.push('la portada ya tiene su PDF en el pedido');
  estado.textContent = partes.join(' · ');
  // Primero, destacado, lo que hay que revisar antes de fabricar; después, lo que conviene saber
  for (const [textos, clase] of [[r.alertas, 'imp-alerta'], [r.avisos, '']]) {
    for (const texto of textos) {
      const li = document.createElement('li');
      li.textContent = texto;
      if (clase) li.className = clase;
      listaAvisos.append(li);
    }
  }
  listaAvisos.hidden = r.alertas.length + r.avisos.length === 0;
  if (r.estampada) BOTONES.lamina.textContent = 'Guardar la máscara de estampado en PDF';
  const activar = (parte) => {
    const boton = BOTONES[parte];
    boton.hidden = false;
    boton.disabled = false;
    boton.addEventListener('click', () => imprimir(parte));
  };
  activar('interior');
  activar('tapa');
  activar('ficha');
  if (r.lamina.lleva) activar('lamina');
  if (r.conPortadaSuelta) activar('portada');
  preparar('interior');
  alTerminar({ resumen: r.resumen, medidas: r.medidas, avisos: r.avisos, alertas: r.alertas, artesQueFaltan: r.artesQueFaltan, portadaAvanzada: r.avanzada, lamina: r.lamina, registro: r.registro, lomoMm: g.lomoMm, pliego: r.tapa.pliego, hoja: r.tapa.hoja });
} catch (e) {
  // Con un error no queda nada pintado ni nada que guardar: solo el motivo
  hojas.replaceChildren();
  listaAvisos.replaceChildren();
  listaAvisos.hidden = true;
  medidasDeParte = {};
  for (const boton of Object.values(BOTONES)) boton.disabled = true;
  estado.textContent = e && e.message ? e.message : 'No se pudo preparar la agenda.';
  estado.dataset.error = '1';
  alTerminar({ error: estado.textContent });
}
