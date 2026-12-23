// La portada de la mesa de trabajo convertida en una imagen, para la agenda 3D.
// Se pinta con el mismo editor (pintarElementos) en una caja fuera de la pantalla y se copia tal
// como la dibuja el navegador: cada nodo con su estilo calculado en línea, las letras de Google
// Fonts y las imágenes incrustadas, todo dentro de un SVG (foreignObject) que se dibuja en un
// lienzo. Así salen iguales las formas con máscara, los degradados, los filtros, los marcos y
// cualquier tipo de elemento, sin volver a programarlos.

import { pintarElementos, esperarGenerados } from '../tres-pasos/editor.js';
import letrasPropias from '../../estilos/letras.css?raw';

const ANCHO = 1184;   // 148 mm a 8 px/mm
const ALTO = 1680;    // 210 mm

const leerComoDataUrl = (blob) => new Promise((res) => {
  const fr = new FileReader();
  fr.onload = () => res(typeof fr.result === 'string' ? fr.result : '');
  fr.onerror = () => res('');
  fr.readAsDataURL(blob);
});
const cacheUrls = new Map();
async function aDataUrl(url) {
  if (!url || url.startsWith('data:')) return url;
  if (cacheUrls.has(url)) return cacheUrls.get(url);
  const p = fetch(url, { mode: 'cors', credentials: 'same-origin' })
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => (b ? leerComoDataUrl(b) : ''))
    .catch(() => '');
  cacheUrls.set(url, p);
  return p;
}

// Copia un nodo con todo su estilo calculado en línea (y los ::before/::after como hijos reales)
function clonar(nodo) {
  if (nodo.nodeType === Node.TEXT_NODE) return document.createTextNode(nodo.textContent);
  if (nodo.nodeType !== Node.ELEMENT_NODE) return null;
  if (nodo instanceof SVGElement) {
    const c = nodo.cloneNode(true);
    if (nodo.tagName.toLowerCase() === 'svg') c.setAttribute('style', estiloEnLinea(getComputedStyle(nodo)));
    return c;
  }
  if (nodo.tagName === 'CANVAS') {
    const img = document.createElement('img');
    try { img.setAttribute('src', nodo.toDataURL('image/png')); } catch { return null; }
    img.setAttribute('style', estiloEnLinea(getComputedStyle(nodo)));
    return img;
  }
  const copia = document.createElement(nodo.tagName.toLowerCase());
  copia.setAttribute('style', estiloEnLinea(getComputedStyle(nodo)));
  if (nodo.tagName === 'IMG') copia.setAttribute('src', nodo.currentSrc || nodo.src);
  for (const hijo of nodo.childNodes) {
    const h = clonar(hijo);
    if (h) copia.append(h);
  }
  for (const pseudo of ['::before', '::after']) {
    const cs = getComputedStyle(nodo, pseudo);
    const c = cs.content;
    if (!c || c === 'none' || c === 'normal') continue;
    const s = document.createElement('span');
    s.setAttribute('style', estiloEnLinea(cs));
    const texto = /^["'](.*)["']$/.exec(c);
    if (texto) s.textContent = texto[1];
    if (pseudo === '::before') copia.prepend(s); else copia.append(s);
  }
  return copia;
}
function estiloEnLinea(cs) {
  let t = '';
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i];
    // propiedades que no cambian el dibujo y alargan mucho el texto
    if (p.startsWith('transition') || p.startsWith('animation') || p === 'cursor' || p === 'will-change' || p === 'pointer-events' || p === 'user-select' || p === '-webkit-user-select') continue;
    t += `${p}:${cs.getPropertyValue(p)};`;
  }
  return t;
}

// Cambia cada url(...) de los estilos y cada src por su contenido incrustado
async function incrustarImagenes(raiz) {
  const nodos = [raiz, ...raiz.querySelectorAll('*')];
  const tareas = [];
  for (const n of nodos) {
    const st = n.getAttribute && n.getAttribute('style');
    if (st && st.includes('url(')) {
      const urls = [...st.matchAll(/url\((["']?)([^"')]+)\1\)/g)].map((m) => m[2]).filter((u) => !u.startsWith('data:'));
      if (urls.length) {
        tareas.push((async () => {
          let s = n.getAttribute('style');
          for (const u of urls) {
            const d = await aDataUrl(new URL(u, location.href).href);
            s = s.split(u).join(d || 'about:blank');
          }
          n.setAttribute('style', s);
        })());
      }
    }
    if (n.tagName === 'IMG' && n.getAttribute('src') && !n.getAttribute('src').startsWith('data:')) {
      tareas.push(aDataUrl(n.getAttribute('src')).then((d) => n.setAttribute('src', d || '')));
    }
  }
  await Promise.all(tareas);
}

// Las letras que usa la portada, incrustadas (solo el subconjunto latino): las propias del sitio
// (letras.css) y las que se pidieron a Google Fonts
async function letrasIncrustadas(familias) {
  const hojas = [...document.querySelectorAll('link[rel="stylesheet"][href^="https://fonts.googleapis.com"]')].map((l) => l.href);
  const bloques = [];
  for (const href of ['', ...new Set(hojas)]) {
    let css = letrasPropias;
    if (href) { try { css = await (await fetch(href)).text(); } catch { continue; } }
    const partes = css.split(/(?=\/\* [a-z-]+ \*\/)/);
    for (const parte of partes) {
      if (!/^\/\* latin \*\//.test(parte)) continue;
      const fam = /font-family:\s*['"]?([^;'"]+)['"]?;/.exec(parte);
      if (!fam || !familias.has(fam[1].trim().toLowerCase())) continue;
      let bloque = parte;
      for (const m of parte.matchAll(/url\(([^)]+)\)/g)) {
        const d = await aDataUrl(m[1].replace(/["']/g, ''));
        if (d) bloque = bloque.split(m[1]).join(`"${d}"`);
      }
      bloques.push(bloque);
    }
  }
  return bloques.join('\n');
}

function familiasDe(raiz) {
  const f = new Set();
  for (const n of [raiz, ...raiz.querySelectorAll('*')]) {
    const fam = getComputedStyle(n).fontFamily;
    for (const x of fam.split(',')) f.add(x.trim().replace(/^["']|["']$/g, '').toLowerCase());
  }
  return f;
}

/**
 * Pinta la portada y la devuelve como imagen PNG (Blob) de 148 × 210 mm a 8 px/mm.
 * `fondo` (opcional) es un lienzo que va debajo de los elementos; sin él, el fondo queda
 * transparente (para sacar la máscara del estampado en tela o cuero).
 */
export async function rasterizarPortada(elementos, contexto, fondo = null) {
  const caja = document.createElement('div');
  caja.setAttribute('aria-hidden', 'true');
  caja.style.cssText = `position:fixed;left:-40000px;top:0;width:${ANCHO}px;height:${ALTO}px;container-type:inline-size;pointer-events:none;overflow:hidden`;
  document.body.append(caja);
  try {
    const ctx = { ...(typeof contexto === 'function' ? contexto() : contexto), calidadArte: 'impresion' };
    pintarElementos(caja, elementos || [], ctx);
    await esperarGenerados();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const capa = pintarElementos(caja, elementos || [], ctx);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const copia = clonar(capa);
    copia.style.position = 'absolute';
    copia.style.left = '0';
    copia.style.top = '0';
    copia.style.width = `${ANCHO}px`;
    copia.style.height = `${ALTO}px`;
    await incrustarImagenes(copia);
    const letras = await letrasIncrustadas(familiasDe(capa));
    const cuerpo = new XMLSerializer().serializeToString(copia);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${ALTO}"><foreignObject x="0" y="0" width="${ANCHO}" height="${ALTO}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${ANCHO}px;height:${ALTO}px;margin:0;padding:0">${letras ? `<style>${letras.replace(/</g, '\\3c ')}</style>` : ''}${cuerpo}</div></foreignObject></svg>`;
    const img = new Image();
    img.decoding = 'sync';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const lienzo = document.createElement('canvas');
    lienzo.width = ANCHO;
    lienzo.height = ALTO;
    const g = lienzo.getContext('2d');
    if (fondo) g.drawImage(fondo, 0, 0, ANCHO, ALTO);
    g.drawImage(img, 0, 0);
    // Safari a veces pinta las imágenes incrustadas del SVG en la segunda pasada
    await new Promise((r) => setTimeout(r, 30));
    if (fondo) g.drawImage(fondo, 0, 0, ANCHO, ALTO); else g.clearRect(0, 0, ANCHO, ALTO);
    g.drawImage(img, 0, 0);
    return await new Promise((res, rej) => lienzo.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo copiar la portada'))), 'image/png'));
  } finally {
    caja.remove();
  }
}

// ---------- páginas de dentro ----------
// Son muchas y se piden mientras se hojea: en vez de copiar los ~400 estilos de cada nodo se copian
// solo los que cambian respecto a un nodo vacío (o al padre, en los que se heredan).
const HEREDADAS = /^(color|cursor|direction|fill|fill-|font|hyphen|letter-spacing|line-|list-|orphans|overflow-wrap|paint-order|quotes|stroke|tab-size|text-(align|anchor|indent|rendering|shadow|transform|size|wrap|combine|emphasis|orientation|underline-offset|underline-position|autospace|spacing)|visibility|white-space|widows|word-|writing-mode|-webkit-(font|text|line|print|hyphen|rtl|user))/;
const SOBRAN = /^(transition|animation|cursor|will-change|pointer-events|user-select|-webkit-user|perspective-origin|inline-size|block-size|(min|max)-(inline|block)|(margin|padding|border|inset|overflow|overscroll|scroll|contain-intrinsic|corner)-(block|inline|start|end)|timeline|view-|app-region|interactivity|speak|anchor|position-(anchor|area|try|visibility)|offset|shape-|column-(rule|span|fill)|page|break-|ruby|math|touch|resize|zoom|caret|accent|appearance|field-sizing|forced-color|print-color|color-(scheme|interpolation|rendering)|contain|content-visibility|image-orientation|initial-letter|marker|flood|lighting|stop|vector|dominant|alignment|baseline-s|clip-rule|cx$|cy$|r$|rx$|ry$|x$|y$|d$|buffered|dynamic|reading|scrollbar|orphans|widows|hyphenate|object-view|backface|transform-(style|box)|-webkit-(locale|tap|user|rtl|app|print|border-image|box-reflect|mask-box))/;
const memoria = new Map();
const heredada = (p) => { let h = memoria.get(p); if (h === undefined) { h = HEREDADAS.test(p); memoria.set(p, h); } return h; };
let hojaPag = null, nombres = null, limpio = null; const bases = new Map();
function hojaDePaginas() {
  if (hojaPag) return hojaPag;
  hojaPag = document.createElement('div');
  hojaPag.setAttribute('aria-hidden', 'true');
  // el papel lo pone la escena: aquí solo cuenta la tinta
  hojaPag.style.cssText = 'position:fixed;left:-40000px;top:0;width:592px;height:840px;pointer-events:none;overflow:hidden;contain:strict;--pm-papel:transparent;--papel-int:transparent';
  document.body.append(hojaPag);
  return hojaPag;
}
function propias(cs) {
  nombres ||= [...cs].filter((p) => !SOBRAN.test(p) && !p.startsWith('--'));
  const m = new Map(); for (const p of nombres) m.set(p, cs.getPropertyValue(p));
  return m;
}
function baseDe(etiqueta) {
  let b = bases.get(etiqueta);
  if (!b) {
    // en un documento limpio: dentro del SVG tampoco están los estilos generales del sitio
    if (!limpio) {
      const m = document.createElement('iframe'); m.tabIndex = -1; m.style.cssText = 'position:absolute;width:592px;height:840px;border:0'; hojaPag.append(m);
      limpio = m.contentDocument; limpio.open(); limpio.write('<!doctype html><body style="margin:0">'); limpio.close();
    }
    const n = limpio.createElement(etiqueta); limpio.body.append(n); b = propias(limpio.defaultView.getComputedStyle(n)); n.remove(); bases.set(etiqueta, b);
  }
  return b;
}
function diferencia(actual, etiqueta, padre) {
  const base = baseDe(etiqueta), llana = baseDe('div'); let t = '';
  for (const [p, v] of actual) {
    // lo heredado se omite si es lo mismo que en el padre, salvo que la etiqueta traiga lo suyo (b, i…)
    if (heredada(p) ? padre && padre.get(p) === v && base.get(p) === llana.get(p) : base.get(p) === v) continue;
    t += `${p}:${v};`;
  }
  return t;
}
function clonarCorto(nodo, padre) {
  if (nodo.nodeType === Node.TEXT_NODE) return document.createTextNode(nodo.textContent);
  if (nodo.nodeType !== Node.ELEMENT_NODE) return null;
  if (nodo instanceof SVGElement) return clonar(nodo);
  const cs = getComputedStyle(nodo), et = nodo.tagName.toLowerCase();
  if (cs.display === 'none') return null;
  const mio = propias(cs), copia = document.createElement(et === 'canvas' ? 'img' : et);
  copia.setAttribute('style', diferencia(mio, et === 'canvas' ? 'img' : et, padre));
  if (et === 'canvas') { try { copia.setAttribute('src', nodo.toDataURL('image/png')); } catch { return null; } return copia; }
  if (et === 'img') copia.setAttribute('src', nodo.currentSrc || nodo.src);
  for (const hijo of nodo.childNodes) { const h = clonarCorto(hijo, mio); if (h) copia.append(h); }
  for (const ps of ['::before', '::after']) {
    const c2 = getComputedStyle(nodo, ps), c = c2.content;
    if (!c || c === 'none' || c === 'normal') continue;
    const s = document.createElement('span'), texto = /^["'](.*)["']$/.exec(c);
    s.setAttribute('style', diferencia(propias(c2), 'span', mio));
    if (texto) s.textContent = texto[1];
    if (ps === '::before') copia.prepend(s); else copia.append(s);
  }
  return copia;
}
const letrasPorFamilias = new Map(), cede = () => new Promise((r) => setTimeout(r));
/**
 * Pinta una página de la agenda (las de `prepararPaginas`: saben pintarse y vaciarse) y la devuelve
 * en un lienzo blanco de 148 × 210 mm a `esc` puntos por milímetro.
 */
export async function rasterizarPagina(d, esc = 8) {
  const hoja = hojaDePaginas();
  hoja.append(d);
  try {
    d._pintada = true; d._pintar?.();
    if (d._espera) await d._espera;
    await esperarGenerados();
    if (document.fonts?.status !== 'loaded') { await document.fonts.ready; d._pintar?.(); }
    await cede();                                  // pintarla y copiarla, en dos turnos: así cabe entre dos cuadros
    const familias = familiasDe(d), clave = [...familias].sort().join('|');
    const copia = clonarCorto(d, null);
    copia.style.background = 'none';
    await incrustarImagenes(copia);
    if (!letrasPorFamilias.has(clave)) letrasPorFamilias.set(clave, letrasIncrustadas(familias));
    const letras = await letrasPorFamilias.get(clave), cuerpo = new XMLSerializer().serializeToString(copia);
    const w = Math.round(148 * esc), h = Math.round(210 * esc);
    const img = new Image();
    img.decoding = 'async';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 592 840"><foreignObject x="0" y="0" width="592" height="840"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:592px;height:840px;margin:0">${letras ? `<style>${letras.replace(/</g, '\\3c ')}</style>` : ''}${cuerpo}</div></foreignObject></svg>`);
    await img.decode();
    const lienzo = document.createElement('canvas');
    lienzo.width = w; lienzo.height = h;
    const g = lienzo.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    return lienzo;
  } finally {
    d._vaciar?.(); d._pintada = false; d.remove();
  }
}
