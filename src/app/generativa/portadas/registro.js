// Registro de motores de portada generativa (elemento «lienzo» del editor y de la imprenta).
//
// pintarLienzo(canvas, { motor, receta, semilla }, { anchoPx, altoPx, urlArte, calidadArte })
//   Pinta la receta en el canvas al tamaño pedido. La composición se piensa en unidades de portada
//   (740 × 1050, como el muestrario) y se escala al tamaño de destino, así que la misma receta y
//   semilla dan el mismo dibujo en la pantalla y a 300 ppp. Si la caja no tiene la proporción de
//   la portada, el dibujo la cubre centrado (como background-size: cover).
//   Solo carga el módulo de la familia que hace falta. Nunca lanza: si el motor no existe o algo
//   falla, pinta liso con receta.fondo (o #ddd) y avisa en la consola.
//
//   Los motores «kit.…» se delegan en kits.js (pintarKit), con la misma regla de no lanzar.
//   Devuelve true si pintó la receta y false si pintó liso o si otra llamada posterior la sustituyó.
//
// Las imágenes de la receta se escriben { arte: "<id del catálogo>", recorte?: [x, y, w, h] } y se
// piden con urlArte(id, calidad): «maestra» si el lado largo pedido pasa de 1600 px, si no «pantalla»,
// y nunca por encima de calidadArte si viene (las miniaturas de la bandeja piden «mini»).
// Si quien llama no pasa urlArte, se usa la de src/comun/arte.js.

import { urlArteCanvas as urlArteSitio, arteLlego, sustitutaArte } from '../../../comun/arte.js';
import { A, H, esHex, limitar, lienzo2d, soltar } from './util.js';

const FAMILIAS = {
  luz: () => import('./luz.js'),
  tinta: () => import('./tinta.js'),
  algoritmo: () => import('./algoritmo.js'),
  materia: () => import('./materia.js'),
  trama: () => import('./trama.js'),
  riso: () => import('./riso.js')
};

// motor → [familia, función del módulo]
const TABLA = {
  'luz.grano': ['luz', 'grano'],
  'luz.malla': ['luz', 'malla'],
  'luz.vidrio': ['luz', 'vidrio'],
  'luz.semitono': ['luz', 'semitono'],
  'tinta.montes': ['tinta', 'montes'],
  'tinta.retazos': ['tinta', 'retazos'],
  'tinta.corriente': ['tinta', 'corriente'],
  'algoritmo.relieve': ['algoritmo', 'relieve'],
  'algoritmo.vitral': ['algoritmo', 'vitral'],
  'algoritmo.tejido': ['algoritmo', 'tejido'],
  materia: ['materia', 'materia'],
  trama: ['trama', 'trama'],
  riso: ['riso', 'riso']
};

// Los motores de los kits de piezas («kit.…») los pinta kits.js, que escribe otro módulo. Se busca con
// import.meta.glob para que el sitio compile aunque ese archivo todavía no exista; sus nombres no
// entran en MOTORES (habría que cargar el módulo para leerlos).
const KITS = import.meta.glob('./kits.js');

export const MOTORES = Object.keys(TABLA);

// Límite de un canvas en iPhone (≈ 16,7 Mpx); por encima se pinta más pequeño y se avisa
const MAX_PIXELES = 16_000_000;
const ARTE = /^[a-z0-9-]{3,48}$/;
const CALIDADES = ['mini', 'pantalla', 'maestra'];

const turnos = new WeakMap();

export async function pintarLienzo(canvas, { motor, receta, semilla } = {}, { anchoPx, altoPx, urlArte, calidadArte } = {}) {
  const turno = (turnos.get(canvas) || 0) + 1;
  turnos.set(canvas, turno);
  const r = receta && typeof receta === 'object' && !Array.isArray(receta) ? receta : {};
  let ancho = Math.max(1, Math.round(Number(anchoPx) || 300));
  let alto = Math.max(1, Math.round(Number(altoPx) || 426));
  if (ancho * alto > MAX_PIXELES) {
    const k = Math.sqrt(MAX_PIXELES / (ancho * alto));
    console.warn(`[lienzo] ${ancho} × ${alto} px es demasiado; se pinta a ${Math.floor(ancho * k)} × ${Math.floor(alto * k)}.`);
    ancho = Math.floor(ancho * k);
    alto = Math.floor(alto * k);
  }
  const url = typeof urlArte === 'function' ? urlArte : urlArteSitio;
  const tope = CALIDADES.includes(calidadArte) ? calidadArte : 'maestra';

  if (typeof motor === 'string' && motor.startsWith('kit.')) {
    try {
      const cargar = KITS['./kits.js'];
      if (!cargar) throw new Error('falta kits.js');
      const m = await cargar();
      if (typeof m.pintarKit !== 'function') throw new Error('kits.js no tiene pintarKit');
      return await m.pintarKit(motor, canvas, receta, semilla, { anchoPx, altoPx, urlArte: url, calidadArte });
    } catch (e) {
      console.warn(`[lienzo] No se pudo pintar «${motor}»: ${e && e.message ? e.message : e}. Se pinta liso.`);
      if (turnos.get(canvas) === turno) pintarLiso(canvas, ancho, alto, r);
      return false;
    }
  }

  const s = Math.max(ancho / A, alto / H);
  const hoja = {
    s,
    // Tamaño en píxeles de la portada entera a esta escala (puede sobresalir de la caja)
    ancho: Math.round(A * s),
    alto: Math.round(H * s),
    // lado: píxeles que hacen falta (decide la calidad, sin pasar de calidadArte); maxLado: tope
    // del canvas que devuelve
    cargarArte: (ref, lado, maxLado) => cargarArte(ref, lado ?? Math.max(A, H) * s, url, maxLado, tope)
  };
  let hecho = null;
  try {
    const entrada = TABLA[motor];
    if (!entrada) throw new Error('el motor no existe');
    const modulo = await FAMILIAS[entrada[0]]();
    const [c, ctx] = lienzo2d(ancho, alto);
    hecho = c;
    ctx.setTransform(s, 0, 0, s, (ancho - A * s) / 2, (alto - H * s) / 2);
    await modulo[entrada[1]](ctx, r, (Number(semilla) || 0) >>> 0, hoja);
  } catch (e) {
    soltar(hecho);
    hecho = null;
    console.warn(`[lienzo] No se pudo pintar «${motor}»: ${e && e.message ? e.message : e}. Se pinta liso.`);
  }
  // Si mientras tanto se pidió otra pintura del mismo canvas, esta ya no vale
  if (turnos.get(canvas) !== turno) { soltar(hecho); return false; }
  if (!hecho) { pintarLiso(canvas, ancho, alto, r); return false; }
  canvas.width = ancho;
  canvas.height = alto;
  canvas.getContext('2d').drawImage(hecho, 0, 0);
  soltar(hecho);
  return true;
}

function pintarLiso(canvas, ancho, alto, r) {
  canvas.width = ancho;
  canvas.height = alto;
  const x = canvas.getContext('2d');
  x.fillStyle = colorLiso(r);
  x.fillRect(0, 0, ancho, alto);
}

function colorLiso(r) {
  for (const v of [r.fondo, r.papel, r.plomo, r.color, Array.isArray(r.colores) ? r.colores[0] : null]) if (esHex(v)) return v;
  return '#dddddd';
}

// ---------- Imágenes del catálogo ----------

const cache = new Map();   // url → Promise<HTMLImageElement>, las últimas 4
function cargarImagen(url) {
  if (cache.has(url)) {
    const p = cache.get(url);
    cache.delete(url);
    cache.set(url, p);
    return p;
  }
  const p = new Promise((ok, mal) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.decoding = 'async';
    i.onload = () => { arteLlego(i.src); ok(i); };
    i.onerror = () => {
      const otra = sustitutaArte(i.src);
      if (otra) i.src = `${otra}?cors=1`; else mal(new Error(`no cargó la imagen ${url}`));
    };
    i.src = url;
  });
  p.catch(() => cache.delete(url));
  cache.set(url, p);
  while (cache.size > 4) cache.delete(cache.keys().next().value);
  return p;
}

// Devuelve un canvas con la región pedida de la obra, como mucho de `maxLado` píxeles de lado largo
// calidad: «maestra» si hacen falta más de 1600 px, si no «pantalla»; nunca por encima de `tope`
export async function cargarArte(ref, lado, urlArte, maxLado = 4096, tope = 'maestra') {
  if (!ref || typeof ref !== 'object' || typeof ref.arte !== 'string' || !ARTE.test(ref.arte)) throw new Error('la imagen de la receta no tiene un «arte» válido');
  if (typeof urlArte !== 'function') throw new Error('falta urlArte para cargar la imagen');
  const quiere = lado > 1600 ? 'maestra' : 'pantalla';
  const calidad = CALIDADES.indexOf(tope) >= 0 && CALIDADES.indexOf(tope) < CALIDADES.indexOf(quiere) ? tope : quiere;
  const im = await cargarImagen(urlArte(ref.arte, calidad));
  const IW = im.naturalWidth, IH = im.naturalHeight;
  let [x, y, w, h] = Array.isArray(ref.recorte) && ref.recorte.length === 4 && ref.recorte.every(Number.isFinite) ? ref.recorte : [0, 0, 1, 1];
  x = limitar(x, 0, 1); y = limitar(y, 0, 1);
  w = limitar(w, 0.001, 1 - x); h = limitar(h, 0.001, 1 - y);
  const sw = w * IW, sh = h * IH;
  const k = Math.min(1, maxLado / Math.max(sw, sh));
  const [c, z] = lienzo2d(sw * k, sh * k);
  z.imageSmoothingQuality = 'high';
  z.drawImage(im, x * IW, y * IH, sw, sh, 0, 0, c.width, c.height);
  return c;
}
