// Catálogo de obras de arte (src/contenido/arte/*.json) y direcciones de sus imágenes.
//
// Las plantillas y los diseños nombran una obra por su id (`arte: "cma-1958-206-1"`). La imagen
// siempre se pide al propio sitio, a /arte/<id>/<calidad>, y esa ruta redirige a la copia del
// almacén (R2) o, si todavía no está, al museo. Así el diseño no guarda direcciones de fuera.
//
// Calidades: `mini` (lado mayor 600 px, miniaturas de la bandeja), `pantalla` (2400 px, la mesa
// y el libro) y `maestra` (la imagen entera, con el lado mayor como mucho de 10 000 px; imprenta).
//
// Este archivo lo usan el navegador y el servidor: no toca el DOM ni lee el entorno.

// Todas las listas de src/contenido/arte/*.json se juntan en un solo catálogo (obras.json, piezas.json…)
const archivosObras = import.meta.glob('../contenido/arte/*.json', { eager: true, import: 'default' });
const datosObras = Object.keys(archivosObras).sort().flatMap((k) => (Array.isArray(archivosObras[k]) ? archivosObras[k] : []));

export const ID_ARTE = /^[a-z0-9-]{3,48}$/;
// mini: miniaturas de la bandeja · media: la portada en la mesa · pantalla: la mesa ampliada y el libro ·
// impresion: solo la región que usa una plantilla, a la resolución de imprenta («Tu agenda» y su lupa) ·
// maestra: el original (página de imprenta)
export const CALIDADES = ['mini', 'media', 'pantalla', 'impresion', 'maestra'];
export const LADO_ARTE = { mini: 600, media: 1400, pantalla: 2400, maestra: 10000 };
// Formato de cada copia en el almacén
export const FORMATO_ARTE = { mini: 'jpg', media: 'webp', pantalla: 'jpg', impresion: 'webp', maestra: 'jpg' };
// Píxeles por ancho de portada a 300 ppp (148 mm ≈ 1748 px; con margen)
export const PX_IMPRESION = 1800;

// De dónde salen las copias de R2: el Worker de motor/arte-r2, que las guarda cerca del visitante.
// Una imagen que falle se pide por /arte; si fallan varias sin que haya llegado ninguna, el Worker está
// caído o bloqueado y en esta visita todo vuelve a /arte.
export const CDN_ARTE = 'https://arte.jpramirez.dev/v1';
const FALLOS_CDN = 3;
let cdnResponde = false;
const sinCdn = new Set();   // direcciones de esta visita que el Worker no pudo dar
/** Apunta que una dirección cargó. */
export const arteLlego = (url) => { if (CDN_ARTE && url.startsWith(`${CDN_ARTE}/`)) cdnResponde = true; };
/** Apunta que una dirección no cargó. Devuelve la de /arte que la sustituye, o '' si no era del Worker. */
export function sustitutaArte(url) {
  if (!CDN_ARTE || typeof url !== 'string' || !url.startsWith(`${CDN_ARTE}/`)) return '';
  sinCdn.add(url);
  const [id, archivo] = url.slice(CDN_ARTE.length + 1).split('/');
  if (archivo.startsWith('r-')) return `/arte/${id}/impresion?r=${archivo.slice(2, -5)}`;
  return `/arte/${id}/${archivo.split('.')[0]}`;
}
function urlCdn(id, calidad, recorte) {
  if (!CDN_ARTE || calidad === 'maestra' || (!cdnResponde && sinCdn.size >= FALLOS_CDN) || !Object.hasOwn(OBRAS, id)) return '';
  if (OBRAS[id].licenciaPendiente) return ''; // esas no se suben a R2
  const url = `${CDN_ARTE}/${claveR2(id, calidad, recorte).slice('arte/'.length)}`;
  return sinCdn.has(url) ? '' : url;
}

const hayTexto = (v) => typeof v === 'string' && v.trim() !== '';
const esTexto = (v) => typeof v === 'string';
// Una dirección de museo va a una cabecera Location: https y sin espacios ni comillas
const URL_SEGURA = /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/[^\s"'<>()\\]*$/;
const esUrl = (v) => typeof v === 'string' && URL_SEGURA.test(v);
const esPx = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n > 0 && n < 1e6);

function falloObra(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return 'no es un objeto';
  if (!hayTexto(o.id) || !ID_ARTE.test(o.id)) return 'su id tiene que ser de 3 a 48 letras minúsculas, cifras o guiones';
  if (!hayTexto(o.obra)) return 'le falta obra';
  if (!esTexto(o.autor) || !esTexto(o.anio)) return 'autor y anio tienen que ser textos (vacíos si no se saben)';
  if (!hayTexto(o.institucion)) return 'le falta institucion';
  if (!hayTexto(o.licencia)) return 'le falta licencia';
  if (o.creditoExigido != null && !esTexto(o.creditoExigido)) return 'creditoExigido tiene que ser un texto';
  if (o.credito != null && !esTexto(o.credito)) return 'credito tiene que ser un texto';
  if (!esPx(o.px)) return 'px tiene que ser [ancho, alto] en píxeles';
  const f = o.fuente;
  if (!f || typeof f !== 'object') return 'le falta fuente';
  if (f.tipo === 'iiif') {
    if (!esUrl(f.iiif) || /\/info\.json$/.test(f.iiif)) return 'fuente.iiif tiene que ser una dirección https, sin /info.json';
  } else if (f.tipo === 'url') {
    if (!esUrl(f.pantalla) || !esUrl(f.maestra)) return 'fuente.pantalla y fuente.maestra tienen que ser direcciones https';
  } else if (f.tipo !== 'local') return 'fuente.tipo tiene que ser iiif, url o local';
  return '';
}

function leerObras(datos) {
  const obras = {};
  if (!Array.isArray(datos)) {
    console.warn('[contenido] arte/obras.json: tiene que ser una lista. No se carga.');
    return obras;
  }
  datos.forEach((o, i) => {
    const fallo = falloObra(o) || (Object.hasOwn(obras, o.id) ? 'su id está repetido' : '');
    if (fallo) {
      const cual = o && typeof o === 'object' && hayTexto(o.id) ? `«${o.id}»` : `n.º ${i + 1}`;
      console.warn(`[contenido] arte/obras.json, obra ${cual}: ${fallo}. No se carga.`);
      return;
    }
    // «local»: la copia está en el propio sitio, en public/arte-local/<id>/ (mini.jpg, pantalla.jpg, maestra.jpg
    // y, si `media` es true, media.webp); `pagina` es la página de la fuente, solo para el crédito
    const fuente = o.fuente.tipo === 'iiif'
      ? { tipo: 'iiif', iiif: o.fuente.iiif.replace(/\/+$/, '') }
      : o.fuente.tipo === 'local'
        ? { tipo: 'local', media: o.fuente.media === true, pagina: esUrl(o.fuente.pagina) ? o.fuente.pagina : '' }
        : { tipo: 'url', mini: esUrl(o.fuente.mini) ? o.fuente.mini : '', pantalla: o.fuente.pantalla, maestra: o.fuente.maestra };
    obras[o.id] = Object.freeze({
      id: o.id, obra: o.obra.trim(), autor: o.autor.trim(), anio: o.anio.trim(), institucion: o.institucion.trim(),
      licencia: o.licencia.trim(), creditoExigido: (o.creditoExigido || '').trim(), credito: (o.credito || '').trim(), venta: o.venta !== false && o.licenciaPendiente !== true,
      // Foto de pago cuya licencia no se ha comprado: solo vista previa, nunca se pide ni se imprime
      licenciaPendiente: o.licenciaPendiente === true, px: [o.px[0], o.px[1]], fuente: Object.freeze(fuente)
    });
  });
  return obras;
}

/** Obras del catálogo por id. Las entradas mal escritas se avisan en la consola y no se cargan. */
export const OBRAS = Object.freeze(leerObras(datosObras));

const calidadValida = (c) => (CALIDADES.includes(c) ? c : 'pantalla');

/** Región [x, y, w, h] como clave estable: fracciones con 4 decimales unidas por «_» (región entera: «0_0_1_1»). */
export function claveRecorte(r) {
  const v = Array.isArray(r) && r.length === 4 && r.every((n) => typeof n === 'number' && Number.isFinite(n)) ? r : [0, 0, 1, 1];
  return v.map((n) => String(+Math.min(1, Math.max(0, n)).toFixed(4))).join('_');
}
const CLAVE_RECORTE = /^[0-9.]{1,6}_[0-9.]{1,6}_[0-9.]{1,6}_[0-9.]{1,6}$/;
/** Lee una clave de recorte; null si no vale. */
export function recorteDeClave(k) {
  if (typeof k !== 'string' || !CLAVE_RECORTE.test(k)) return null;
  const v = k.split('_').map(Number);
  return v.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) && v[2] > 0 && v[3] > 0 ? v : null;
}

/** Dirección de la imagen de una obra: la copia de R2 en la red de Cloudflare o /arte/<id>/<calidad>. '' si el id no vale.
 *  Con calidad «impresion», `recorte` dice qué región de la obra. */
export function urlArte(id, calidad = 'pantalla', recorte = null) {
  if (typeof id !== 'string' || !ID_ARTE.test(id)) return '';
  const c = calidadValida(calidad);
  const cdn = urlCdn(id, c, recorte);
  if (cdn) return cdn;
  return c === 'impresion' ? `/arte/${id}/impresion?r=${claveRecorte(recorte)}` : `/arte/${id}/${c}`;
}

/** Igual que urlArte, para leer la imagen desde un canvas (crossOrigin): la ruta solo manda a R2 si su CORS lo permite. */
export function urlArteCanvas(id, calidad = 'pantalla') {
  const c = calidad === 'impresion' ? 'pantalla' : calidad;
  const u = urlArte(id, c);
  // El Worker permite leer sus imágenes desde cualquier página
  return u.startsWith('/arte/') ? `${u}?cors=1` : u;
}

/** Dirección del museo para esa calidad (la que se usa mientras el almacén no tiene la copia). */
export function urlFuente(obra, calidad = 'pantalla') {
  if (!obra || !obra.fuente) return '';
  // Lo que el almacén aún no tiene se pide al museo: «impresion» como «pantalla», «media» a 1400 px
  const c0 = calidadValida(calidad);
  const c = c0 === 'impresion' ? 'pantalla' : c0;
  const f = obra.fuente;
  if (f.tipo === 'local') {
    // Una foto con la licencia pendiente no tiene copia para imprenta
    if (c === 'maestra' && obra.licenciaPendiente) return '';
    const archivo = c === 'maestra' ? 'maestra.jpg' : c === 'media' && f.media ? 'media.webp' : c === 'mini' ? 'mini.jpg' : 'pantalla.jpg';
    return `/arte-local/${obra.id}/${archivo}`;
  }
  if (c === 'media' && f.tipo !== 'iiif') return f.pantalla;
  if (f.tipo === 'iiif') {
    if (c === 'maestra') {
      const lado = LADO_ARTE.maestra;
      return Math.max(obra.px[0], obra.px[1]) > lado ? `${f.iiif}/full/!${lado},${lado}/0/default.jpg` : `${f.iiif}/full/max/0/default.jpg`;
    }
    const lado = LADO_ARTE[c];
    return `${f.iiif}/full/!${lado},${lado}/0/default.jpg`;
  }
  return c === 'maestra' ? f.maestra : c === 'mini' && f.mini ? f.mini : f.pantalla;
}

/** Clave de la copia en el almacén, dentro del prefijo configurado: arte/<id>/<calidad>.<jpg|webp>;
 *  la de impresión de una región es arte/<id>/r-<clave del recorte>.webp */
export function claveR2(id, calidad, recorte = null) {
  if (typeof id !== 'string' || !ID_ARTE.test(id) || !CALIDADES.includes(calidad)) throw new Error('Obra o calidad no válida');
  if (calidad === 'impresion') return `arte/${id}/r-${claveRecorte(recorte)}.webp`;
  return `arte/${id}/${calidad}.${FORMATO_ARTE[calidad]}`;
}

/** «Obra: <obra>, <autor>, <año> · <institución>», con el crédito que pida la licencia si lo hay. */
export function creditoObra(obra) {
  if (!obra) return '';
  // Una obra puede traer su línea de crédito completa (autor, obra, año · institución · licencia)
  if (obra.credito) return obra.creditoExigido && !obra.credito.includes(obra.creditoExigido) ? `${obra.credito} · ${obra.creditoExigido}` : obra.credito;
  const linea = `Obra: ${[obra.obra, obra.autor, obra.anio].filter(Boolean).join(', ')} · ${obra.institucion}`;
  return obra.creditoExigido ? `${linea} · ${obra.creditoExigido}` : linea;
}

// Ids de obra que usa un elemento: la imagen (`arte`), el relleno de un texto (`rellenoArte.arte`)
// y las imágenes dentro de la receta de un lienzo o de unas letras (`{ arte, recorte }`).
function buscarEnReceta(v, salida, nivel = 0) {
  if (!v || typeof v !== 'object' || nivel > 6) return;
  if (Array.isArray(v)) { for (const x of v) buscarEnReceta(x, salida, nivel + 1); return; }
  if (typeof v.arte === 'string' && ID_ARTE.test(v.arte)) salida.add(v.arte);
  for (const x of Object.values(v)) if (x && typeof x === 'object') buscarEnReceta(x, salida, nivel + 1);
}

/** Ids de obra que usa una lista de elementos, en el orden en que aparecen. */
export function artesDe(elementos) {
  const salida = new Set();
  for (const el of Array.isArray(elementos) ? elementos : [elementos]) {
    if (!el || typeof el !== 'object') continue;
    if (typeof el.arte === 'string' && ID_ARTE.test(el.arte)) salida.add(el.arte);
    if (el.rellenoArte && typeof el.rellenoArte.arte === 'string' && ID_ARTE.test(el.rellenoArte.arte)) salida.add(el.rellenoArte.arte);
    if (el.receta) buscarEnReceta(el.receta, salida);
  }
  return [...salida];
}
