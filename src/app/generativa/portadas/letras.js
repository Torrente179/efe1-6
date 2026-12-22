// Portadas de letra: el nombre del cliente compuesto letra a letra en el DOM (spans en posición
// absoluta), no en canvas. Portado de la colección «Letra» (Ancho variable, Sobreimpresión, Rejilla)
// y de «Dentro de la letra» (Papel marmoleado) de ideas/colecciones/app.js.
//
// pintarLetras(nodo, { motor, receta, semilla }, { nombre, urlArte, calidadArte })
//   Pone dentro de `nodo` una capa (div[data-letras-capa], position:absolute; inset:0) con las letras.
//   Todo va en % del nodo y en cqw (la capa es contenedor de consultas), como en el muestrario,
//   donde el nodo era la portada entera (148:210). Los motores que estiran letras las miden: se
//   miden en una caja fuera de la vista de 740 px de ancho con la proporción del nodo, así que el
//   resultado no depende del tamaño en pantalla; si cambia la proporción del nodo, hay que volver a
//   llamar. Espera a document.fonts.load de su tipografía (la página tiene que tenerla registrada).
//   El azar sale de la semilla. Nunca lanza: devuelve true si pintó, false si no (y avisa en consola).
//   Si se llama otra vez sobre el mismo nodo antes de acabar, gana la última llamada.
//
// receta.fondo (opcional) pinta el fondo de la capa; si no viene, se ve lo que haya detrás.
// Las imágenes de la receta se escriben { arte, recorte?: [x, y, w, h] } y se piden con
// urlArte(id, calidadArte) (por defecto, la de src/comun/arte.js y la calidad «pantalla»).

import { urlArteCanvas as urlArteSitio, sustitutaArte } from '../../../comun/arte.js';
import { A, H, azar, color, colores, numero, limitar, cargarFuente, FAMILIAS } from './util.js';

export const MOTORES_LETRAS = ['letra.ancho', 'letra.sobreimpresion', 'letra.rejilla', 'letra.apilada'];

const ARTE = /^[a-z0-9-]{3,48}$/;
const CQW = A / 100;   // px de la caja de medida por cqw
const turnos = new WeakMap();

const familia = (v, porDefecto) => (FAMILIAS.includes(v) ? v : porDefecto);
const cssFamilia = (f) => `font-family:"${f}"`;
const primeraPalabra = (t) => [...t.split(/\s+/)[0].toUpperCase()];

function letra(capa, t, css) {
  const s = document.createElement('span');
  s.textContent = t;
  s.style.cssText = `position:absolute;white-space:nowrap;line-height:1;${css}`;
  capa.append(s);
  return s;
}

// ---------- Motores ----------

// «Ancho variable»: el nombre repetido en nueve franjas de alto al azar, cada una estirada a lo ancho.
// receta: { fondo?, colores: [letra, acento], fuente? (Anybody), filas? (9) }
async function ancho(capa, r, semilla, { texto }) {
  const f = familia(r.fuente, 'Anybody');
  const [a, b] = colores(r.colores, ['#120805', '#ffd9c9']);
  const N = texto.toUpperCase(), az = azar(semilla), filas = Math.round(numero(r.filas, 9, 1, 30));
  await cargarFuente(f, 900, N);
  const anchos = Array.from({ length: filas }, () => 0.35 + az() * az() * 1.9), tot = anchos.reduce((x, y) => x + y, 0);
  const C = capa.getBoundingClientRect();
  let y = 5;
  anchos.forEach((k, i) => {
    const h = (k / tot) * 92;
    const t = letra(capa, N, `left:8%;top:${y}%;${cssFamilia(f)};font-weight:${Math.round(200 + (i % 2 ? 700 : 300) * az())};font-stretch:${i % 2 ? 60 : 150}%;font-size:20cqw;line-height:.8;color:${i % 3 === 1 ? b : a};transform-origin:0 0`);
    const R = t.getBoundingClientRect();
    if (R.width > 0 && R.height > 0) t.style.transform = `scale(${(0.86 * C.width) / R.width},${((h / 100) * C.height * 0.95) / R.height})`;
    y += h;
  });
}

// «Sobreimpresión»: las letras de la primera palabra, enormes, en tintas que se multiplican.
// receta: { fondo?, colores: [2–6 tintas], fuente? (Big Shoulders Stencil) }
async function sobreimpresion(capa, r, semilla, { texto }) {
  const f = familia(r.fuente, 'Big Shoulders Stencil');
  const cs = colores(r.colores, ['#ff3d2e', '#0a5cff', '#ffc400'], 6);
  const ls = primeraPalabra(texto).slice(0, 6);
  await cargarFuente(f, 900, ls.join(''));
  ls.forEach((l, i) => {
    letra(capa, l, `left:${5 + ((i * 41) % 46)}%;top:${-4 + (i * 62) / Math.max(1, ls.length - 1)}%;${cssFamilia(f)};font-weight:900;font-size:${i % 2 ? 78 : 92}cqw;line-height:.86;color:${cs[i % cs.length]};mix-blend-mode:multiply`);
  });
}

// «Rejilla»: 8 × 11 letras del nombre repetido, tenues y de grosor al azar; el nombre entero, en un
// sitio al azar, va en color de acento.
// receta: { fondo?, colores: [letras, acento], fuente? (Tektur) }
async function rejilla(capa, r, semilla, { texto }) {
  const f = familia(r.fuente, 'Tektur');
  const [a, b] = colores(r.colores, ['#f1f2ff', '#4d5bff']);
  const N = texto.toUpperCase(), az = azar(semilla), k = 8, filas = 11;
  await cargarFuente(f, 900, N);
  const w = 86 / k, pos = Math.floor(az() * Math.max(0, k * filas - N.length));
  let i = 0;
  for (let y = 0; y < filas; y++) for (let x = 0; x < k; x++, i++) {
    const vivo = i >= pos && i < pos + N.length;
    const peso = vivo ? 900 : 400 + Math.round(az() * 500);
    const anchura = 75 + Math.round(az() * 25);
    const opacidad = vivo ? 1 : 0.12 + az() * 0.75;
    letra(capa, N[i % N.length], `left:${9.5 + x * w}%;top:${4.6 + y * 8.3}%;width:${w}%;text-align:center;${cssFamilia(f)};font-weight:${peso};font-stretch:${anchura}%;font-size:${w * 1.02}cqw;color:${vivo ? b : a};opacity:${opacidad}`);
  }
}

// «Dentro de la letra»: la primera palabra en columna, hasta 7 letras, cada una estirada al mismo
// ancho y rellena con una obra (background-clip: text), cada letra con otro encuadre.
// receta: { fondo?, imagen: { arte, recorte? }, colores?: [color si no hay imagen], fuente? (Anybody) }
async function apilada(capa, r, semilla, { texto, urlArte, calidad }) {
  const f = familia(r.fuente, 'Anybody');
  const le = primeraPalabra(texto).slice(0, 7);
  const alto = 128 / le.length;
  const fuente = cargarFuente(f, 900, le.join(''));
  const im = imagenDe(r.imagen, urlArte, calidad);
  await fuente;
  const arte = await im;
  const liso = colores(r.colores, ['#1b1a1e', '#1b1a1e'])[0];
  const C = capa.getBoundingClientRect();
  le.forEach((l, i) => {
    const s = letra(capa, l, `left:8%;top:${5 + (i * 90) / le.length}%;${cssFamilia(f)};font-weight:900;font-stretch:150%;font-size:${alto * 1.28}cqw;line-height:.78;transform-origin:0 0`);
    const R = s.getBoundingClientRect();
    if (arte) {
      s.style.backgroundImage = `url("${arte.url}")`;
      Object.assign(s.style, fondoRecortado(arte, R.width, R.height, (i * 37) / 100, (i * 29) / 100, 2.6));
      s.style.webkitBackgroundClip = 'text';
      s.style.backgroundClip = 'text';
      s.style.color = 'transparent';
    } else s.style.color = liso;
    const w = (R.width / C.width) * 100;
    if (w > 0) s.style.transform = `scaleX(${86 / w})`;
  });
}

// Espera a que la imagen cargue: 'si', 'no' (falló) o 'tarde' (sigue cargando pasado el plazo)
const esperar = (i, ms) => {
  let reloj;
  return Promise.race([
    i.decode().then(() => 'si', () => (i.complete && !i.naturalWidth ? 'no' : 'tarde')),
    new Promise((ok) => { reloj = setTimeout(() => ok('tarde'), ms); })
  ]).finally(() => clearTimeout(reloj));
};

// Carga la imagen antes de poner las letras (así salen ya rellenas). Con recorte, la región se copia
// a un canvas y se usa como imagen propia (blob:), para que se repita igual que la imagen recortada
// del muestrario; eso necesita CORS (la ruta /arte redirige a R2 o al museo, que lo mandan). Si no
// se puede, se usa la obra entera colocada para que se vea la región.
async function imagenDe(ref, urlArte, calidad) {
  const arte = await imagenDeCalidad(ref, urlArte, calidad);
  if (arte || !ref || typeof ref.arte !== 'string') return arte;
  // Si no la dio el Worker de R2, por /arte
  const otra = sustitutaArte(urlArte(ref.arte, calidad));
  return otra ? imagenDeCalidad(ref, () => `${otra}?cors=1`, calidad) : null;
}
async function imagenDeCalidad(ref, urlArte, calidad) {
  if (!ref || typeof ref !== 'object' || typeof ref.arte !== 'string' || !ARTE.test(ref.arte)) return null;
  const url = String(urlArte(ref.arte, calidad) || '').replace(/["\\\n\r]/g, encodeURIComponent);
  if (!url) return null;
  const rec = Array.isArray(ref.recorte) && ref.recorte.length === 4 && ref.recorte.every(Number.isFinite) ? ref.recorte : [0, 0, 1, 1];
  let [x, y, w, h] = rec;
  x = limitar(x, 0, 1); y = limitar(y, 0, 1);
  w = limitar(w, 0.001, 1 - x); h = limitar(h, 0.001, 1 - y);
  if (x === 0 && y === 0 && w === 1 && h === 1) {
    const i = new Image();
    i.decoding = 'async';
    i.src = url;
    const carga = await esperar(i, 8000);
    if (carga === 'no') { console.warn(`[letras] No cargó ${url}: las letras van lisas.`); return null; }
    if (carga === 'tarde') console.warn(`[letras] La imagen ${url} todavía no ha cargado.`);
    return { url, entera: true };
  }
  const recortada = await recortar(url, [x, y, w, h]);
  if (recortada) return { url: recortada, entera: true };
  const i = new Image();
  i.decoding = 'async';
  i.src = url;
  const carga = await esperar(i, 8000);
  if (carga === 'no') { console.warn(`[letras] No cargó ${url}: las letras van lisas.`); return null; }
  if (carga === 'tarde' || !i.naturalWidth) {
    console.warn(`[letras] La imagen ${url} todavía no ha cargado: se rellena sin recortar.`);
    return { url, entera: true };
  }
  return { url, recorte: [x, y, w, h], prop: i.naturalWidth / i.naturalHeight, entera: false };
}

const recortes = new Map();   // url|recorte → Promise<blob: | null>, los últimos 8
function recortar(url, [x, y, w, h]) {
  const clave = `${url}|${x},${y},${w},${h}`;
  if (recortes.has(clave)) return recortes.get(clave);
  const p = (async () => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.decoding = 'async';
    i.src = url;
    if ((await esperar(i, 10000)) !== 'si' || !i.naturalWidth) return null;
    const sw = w * i.naturalWidth, sh = h * i.naturalHeight, k = Math.min(1, 4096 / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    const z = c.getContext('2d');
    z.imageSmoothingQuality = 'high';
    z.drawImage(i, x * i.naturalWidth, y * i.naturalHeight, sw, sh, 0, 0, c.width, c.height);
    try {
      const blob = await new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('sin blob'))), 'image/jpeg', 0.92));
      const u = URL.createObjectURL(blob);
      const im = new Image();
      im.src = u;
      await im.decode().catch(() => {});
      return u;
    } catch {
      return null;   // la imagen vino sin CORS: el canvas queda «manchado»
    } finally {
      c.width = 0; c.height = 0;
    }
  })();
  p.then((u) => { if (!u) recortes.delete(clave); });
  recortes.set(clave, p);
  while (recortes.size > 8) {
    const [k, viejo] = recortes.entries().next().value;
    recortes.delete(k);
    viejo.then((u) => u && URL.revokeObjectURL(u));
  }
  return p;
}

// Fondo de la letra como en el muestrario: la imagen (o la región) mide `veces` el ancho de la caja,
// situada con los porcentajes px, py (como background-position) y repetida. Si hubo que usar la obra
// entera en vez de la región, se calcula en cqw para que se vea solo la región (sin repetirla).
function fondoRecortado(arte, Wb, Hb, px, py, veces) {
  const pc = (v) => `${Math.round(v * 10000) / 100}%`;
  if (arte.entera) return { backgroundSize: pc(veces), backgroundPosition: `${pc(px)} ${pc(py)}`, backgroundRepeat: 'repeat' };
  const [rx, ry, rw, rh] = arte.recorte;
  const Rw = veces * Wb, Rh = (Rw * rh) / (rw * arte.prop);
  const Fw = Rw / rw, Fh = Fw / arte.prop;
  const mod = (v, m) => { const t = ((v % m) + m) % m; return t === 0 ? 0 : t - m; };   // a (-m, 0]
  const ox = mod((Wb - Rw) * px, Rw) - rx * Fw, oy = mod((Hb - Rh) * py, Rh) - ry * Fh;
  const q = (v) => `${Math.round((v / CQW) * 1000) / 1000}cqw`;
  return { backgroundSize: `${q(Fw)} ${q(Fh)}`, backgroundPosition: `${q(ox)} ${q(oy)}`, backgroundRepeat: 'no-repeat' };
}

const MOTORES = { 'letra.ancho': ancho, 'letra.sobreimpresion': sobreimpresion, 'letra.rejilla': rejilla, 'letra.apilada': apilada };

export async function pintarLetras(nodo, { motor, receta, semilla } = {}, { nombre, urlArte, calidadArte } = {}) {
  if (!nodo || nodo.nodeType !== 1 || typeof document === 'undefined') return false;
  const turno = (turnos.get(nodo) || 0) + 1;
  turnos.set(nodo, turno);
  const r = receta && typeof receta === 'object' && !Array.isArray(receta) ? receta : {};
  const texto = typeof nombre === 'string' ? nombre.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  const capa = document.createElement('div');
  capa.setAttribute('data-letras-capa', '');
  capa.setAttribute('role', 'img');
  capa.setAttribute('aria-label', texto);
  // La capa no hereda nada del editor que cambie la letra
  capa.style.cssText = 'position:absolute;inset:0;overflow:hidden;container-type:inline-size;pointer-events:none;' +
    'font-style:normal;font-variant:normal;letter-spacing:normal;word-spacing:normal;text-transform:none;text-align:left;' +
    'text-indent:0;text-shadow:none;line-height:1;direction:ltr;writing-mode:horizontal-tb;color:#000';
  const fondo = color(r.fondo, '');
  if (fondo) capa.style.background = fondo;
  let hecho = false;
  try {
    const pintar = MOTORES[motor];
    if (!pintar) throw new Error('el motor no existe');
    const caja = nodo.getBoundingClientRect();
    const prop = caja.width > 0 && caja.height > 0 ? caja.height / caja.width : H / A;
    const medidor = document.createElement('div');
    medidor.style.cssText = `position:fixed;left:-40000px;top:0;width:${A}px;height:${A * prop}px;visibility:hidden;pointer-events:none;contain:strict`;
    medidor.append(capa);
    document.body.append(medidor);
    try {
      if (texto) {
        await pintar(capa, r, (Number(semilla) || 0) >>> 0, {
          texto,
          urlArte: typeof urlArte === 'function' ? urlArte : urlArteSitio,
          calidad: ['mini', 'pantalla', 'maestra'].includes(calidadArte) ? calidadArte : 'pantalla'
        });
      }
      hecho = true;
    } finally {
      medidor.remove();
    }
  } catch (e) {
    console.warn(`[letras] No se pudo pintar «${motor}»: ${e && e.message ? e.message : e}.`);
    capa.replaceChildren();
  }
  // Si mientras tanto se pidió otra pintura del mismo nodo, esta ya no vale
  if (turnos.get(nodo) !== turno) return false;
  if (getComputedStyle(nodo).position === 'static') nodo.style.position = 'relative';
  for (const viejo of nodo.querySelectorAll(':scope > [data-letras-capa]')) viejo.remove();
  nodo.append(capa);
  return hecho;
}
