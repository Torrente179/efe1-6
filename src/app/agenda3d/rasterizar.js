// La portada de la mesa de trabajo convertida en una imagen, para el visor 3D.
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
