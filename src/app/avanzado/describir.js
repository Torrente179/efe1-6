// Describe la portada de la mesa de trabajo con todo ya resuelto (medidas en puntos, colores,
// tipografías, vectores) para reconstruirla en el modo avanzado como objetos editables.
//
// No repite las reglas del editor. Pinta los elementos fuera de pantalla con pintarElementos()
// y lee del DOM lo que el navegador calculó: tamaños ajustados, colores automáticos, saltos de
// línea. Así, si mañana cambia cómo se pinta una portada, esta descripción cambia con ella.

import { pintarElementos, FORMAS } from '../tres-pasos/editor.js';
import { ANCHO_PT, ALTO_PT } from './pagina.js';

const REF = 1480;                       // ancho de la portada de referencia, en píxeles
const ALTO_REF = (REF * 210) / 148;
const K = ANCHO_PT / REF;               // puntos por píxel de referencia
const PX_SVG = ANCHO_PT / 0.75;         // píxeles de SVG por ancho de página (el motor lee 1 px = 0,75 pt)
const ORO_PLANO = '#c9993a';            // la lámina dorada viaja como color plano

const n2 = (v) => +(+v).toFixed(2);
const n3 = (v) => +(+v).toFixed(3);

// Primer color de una cadena CSS (color calculado o degradado); null si es transparente
function primerColor(css) {
  const m = /rgba?\(([^)]+)\)|#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(String(css || ''));
  if (!m) return null;
  if (m[2]) return '#' + (m[2].length === 3 ? m[2].replace(/./g, '$&$&') : m[2]).toLowerCase();
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
  if (p.length > 3 && p[3] === 0) return null;
  return '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

const esOro = (el) => el.color === 'oro' && !el.color2;

// Degradado de dos colores de la mesa → colores y ángulo tal como se ven en la página.
// En CSS el ángulo se mide desde arriba y en el sentido del reloj; el motor lo mide desde la
// derecha y al contrario. El giro y el volteo del elemento van incluidos.
function degradadoDe(el, css) {
  if (!el.color2) return null;
  const colores = (String(css || '').match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi) || []).map(primerColor).filter(Boolean);
  if (colores.length < 2) return null;
  const t = ((el.ang == null ? 180 : +el.ang) * Math.PI) / 180;
  const r = ((+el.rot || 0) * Math.PI) / 180;
  const x = (el.vx ? -1 : 1) * Math.sin(t);
  const y = (el.vy ? -1 : 1) * -Math.cos(t);
  const gx = x * Math.cos(r) - y * Math.sin(r);
  const gy = x * Math.sin(r) + y * Math.cos(r);
  return { de: colores[0], a: colores[1], angulo: n2((Math.atan2(-gy, gx) * 180) / Math.PI) };
}

function sombraDe(el) {
  const s = +el.sombra || 0;
  if (s <= 0) return null;
  // La mesa usa drop-shadow(35s 100s 130s) en unidades de ancho de página
  return { dx: n2(0.35 * s * ANCHO_PT), dy: n2(s * ANCHO_PT), desenfoque: n2(1.3 * s * ANCHO_PT), opacidad: 0.4 };
}

function comun(el, nodo) {
  return {
    cx: n2(el.x * ANCHO_PT),
    cy: n2(el.y * ALTO_PT),
    an: n2(nodo.offsetWidth * K),
    al: n2(nodo.offsetHeight * K),
    rot: +el.rot || 0,
    vx: !!el.vx,
    vy: !!el.vy,
    opacidad: el.opacidad != null && el.opacidad < 1 ? Math.max(0, +el.opacidad) : 1,
    sombra: sombraDe(el)
  };
}

// ---------- Texto ----------
function leerTexto(t, el) {
  const cs = getComputedStyle(t);
  const px = parseFloat(cs.fontSize) || 16;
  const alto = parseFloat(cs.lineHeight) || px * 1.2;
  const trazo = parseFloat(cs.webkitTextStrokeWidth) || 0;
  const detras = /^stroke/.test(cs.paintOrder || '');
  let color = primerColor(cs.color);
  let contorno = null;
  if (trazo > 0) contorno = { grosor: n3(trazo * K), color: primerColor(cs.webkitTextStrokeColor) || '#151517', detras };
  // Texto transparente: o es de contorno, o se rellena con un degradado recortado
  if (!color && !(contorno && !detras)) color = esOro(el) ? ORO_PLANO : primerColor(cs.backgroundImage) || '#151517';
  const texto = t.textContent || '';
  return {
    texto,
    mayus: cs.textTransform === 'uppercase',
    familia: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''),
    peso: Math.round(parseFloat(cs.fontWeight)) || 400,
    ancho: parseFloat(cs.fontStretch) || 100,
    tam: n3(px * K),
    interlinea: n3(alto * K),
    espaciado: Math.round(((parseFloat(cs.letterSpacing) || 0) / px) * 1000), // milésimas de eme
    alin: cs.textAlign === 'center' ? 'centro' : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'der' : 'izq',
    color,
    contorno,
    // Con tantas líneas como párrafos el texto no se partió solo: el marco puede ceñirse al texto
    sinPartir: Math.round(t.offsetHeight / alto) <= texto.split('\n').length
  };
}

// ---------- Formas ----------
// Marcos y tramas que la mesa dibuja con CSS, aquí como trazos de SVG (t = grosor, c = color)
function trazosDeClase(clase, w, h, t, c) {
  const f = (v) => n2(v);
  const borde = (x, y, an, al, g) => (an > 0 && al > 0 ? `<rect x="${f(x)}" y="${f(y)}" width="${f(an)}" height="${f(al)}" fill="none" stroke="${c}" stroke-width="${f(g)}"/>` : '');
  const caja = (x, y, an, al) => (an > 0 && al > 0 ? `<rect x="${f(x)}" y="${f(y)}" width="${f(an)}" height="${f(al)}" fill="${c}"/>` : '');
  if (clase === 'marco') return borde(t / 2, t / 2, w - t, h - t, t);
  if (clase === 'marco-doble') return borde(t / 2, t / 2, w - t, h - t, t) + borde(t * 4.25, t * 4.25, w - t * 8.5, h - t * 8.5, t / 2);
  if (clase === 'marco-arco') {
    const r = Math.min(w / 2, h);
    return `<path d="M${f(t / 2)} ${f(h - t / 2)}V${f(r)}A${f(r - t / 2)} ${f(r - t / 2)} 0 0 1 ${f(w - t / 2)} ${f(r)}V${f(h - t / 2)}Z" fill="none" stroke="${c}" stroke-width="${f(t)}"/>`;
  }
  if (clase === 'esquinas') {
    const l = Math.min(t * 13, w / 2, h / 2);
    return [
      `M0 0H${f(l)}V${f(t)}H${f(t)}V${f(l)}H0Z`,
      `M${f(w)} 0H${f(w - l)}V${f(t)}H${f(w - t)}V${f(l)}H${f(w)}Z`,
      `M0 ${f(h)}H${f(l)}V${f(h - t)}H${f(t)}V${f(h - l)}H0Z`,
      `M${f(w)} ${f(h)}H${f(w - l)}V${f(h - t)}H${f(w - t)}V${f(h - l)}H${f(w)}Z`
    ].map((d) => `<path d="${d}" fill="${c}"/>`).join('');
  }
  let s = '';
  if (clase === 'rayas') {
    for (let x = 0, i = 0; x < w && i < 400; x += t * 2.6, i++) s += caja(x, 0, Math.min(t, w - x), h);
  } else if (clase === 'cuadricula') {
    for (let x = 0, i = 0; x < w && i < 400; x += t * 12, i++) s += caja(x, 0, Math.min(t, w - x), h);
    for (let y = 0, i = 0; y < h && i < 400; y += t * 12, i++) s += caja(0, y, w, Math.min(t, h - y));
  } else if (clase === 'trama') {
    const paso = t * 5.5;
    const r = t * 1.1;
    for (let y = paso / 2, j = 0; y + r <= h && j < 120; y += paso, j++) {
      for (let x = paso / 2, i = 0; x + r <= w && i < 120; x += paso, i++) s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}"/>`;
    }
  }
  return s;
}

// La mesa pinta cada forma de un solo color (el dibujo hace de máscara), tenga el SVG los
// colores que tenga: aquí todo relleno y todo trazo pasa a ese color.
const unColor = (marcado, color) => String(marcado)
  .replace(/\b(fill|stroke)\s*=\s*(["'])(?!none\b)[^"']*\2/gi, `$1="${color}"`)
  .replace(/\b(fill|stroke)\s*:\s*(?!none\b)[^;"']+/gi, `$1:${color}`);

function svgDeForma(el, relleno, anchoPt, altoPt) {
  const f = FORMAS[el.forma] || FORMAS.circulo;
  const w = anchoPt / 0.75;
  const h = altoPt / 0.75;
  const cs = getComputedStyle(relleno);
  let color;
  let dentro;
  if (f.libre && f.clase) {
    color = primerColor(relleno.style.getPropertyValue('--c')) || '#151517';
    dentro = trazosDeClase(f.clase, w, h, (el.trazo || f.trazo || 0.005) * PX_SVG, color);
  } else {
    color = esOro(el) ? ORO_PLANO : primerColor(cs.backgroundColor) || primerColor(cs.backgroundImage) || '#151517';
    if (f.libre) {
      const r = Math.min((el.radio || 0) * PX_SVG, w / 2, h / 2);
      dentro = `<rect width="${n2(w)}" height="${n2(h)}" rx="${n2(r)}" fill="${color}"/>`;
      // Borde: la mesa lo pinta por fuera de la caja
      const m = /(-?[\d.]+)px$/.exec(cs.boxShadow || '');
      const g = m ? (parseFloat(m[1]) / REF) * PX_SVG : 0;
      if (g > 0) dentro += `<rect x="${n2(-g / 2)}" y="${n2(-g / 2)}" width="${n2(w + g)}" height="${n2(h + g)}" rx="${n2(r + g / 2)}" fill="none" stroke="${primerColor(cs.boxShadow) || '#151517'}" stroke-width="${n2(g)}"/>`;
    } else {
      const [, , vw, vh] = f.vb.split(' ').map(Number);
      dentro = `<g fill="${color}" transform="scale(${n3(w / vw)} ${n3(h / vh)})">${unColor(f.c, color)}</g>`;
    }
  }
  const giro = `translate(${n2(w / 2)} ${n2(h / 2)}) rotate(${+el.rot || 0}) scale(${el.vx ? -1 : 1} ${el.vy ? -1 : 1}) translate(${n2(-w / 2)} ${n2(-h / 2)})`;
  // El degradado solo viaja en formas de una pieza: en un grupo cada trazo tendría el suyo
  const piezas = (dentro.match(/<(path|rect|circle|ellipse|line)\b/g) || []).length;
  return {
    nombre: f.nombre,
    w,
    h,
    degradado: piezas === 1 && !(f.libre && f.clase) ? degradadoDe(el, cs.backgroundImage) : null,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}" height="${n2(h)}" viewBox="0 0 ${n2(w)} ${n2(h)}"><g data-todo=""><g transform="${giro}">${dentro}</g></g></svg>`
  };
}

/**
 * Devuelve la lista de elementos de la portada, de atrás hacia delante, con medidas en puntos
 * sobre una página A5 (origen arriba a la izquierda). `contexto` es el mismo que recibe
 * pintarElementos(): { paleta, nombre, cita, fondo }.
 */
export async function describirPortada(elementos, contexto) {
  const lista = (elementos || []).filter(Boolean);
  const caja = document.createElement('div');
  caja.setAttribute('aria-hidden', 'true');
  caja.style.cssText = `position:fixed;left:-30000px;top:0;width:${REF}px;height:${ALTO_REF}px;visibility:hidden;pointer-events:none`;
  const medidor = document.createElement('div');
  medidor.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden';
  document.body.append(caja);
  try {
    let capa = pintarElementos(caja, lista, contexto);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
      capa = pintarElementos(caja, lista, contexto);
    }
    caja.append(medidor);
    const salida = [];
    lista.forEach((el, i) => {
      const nodo = capa.children[i];
      if (!nodo || el.oculto) return;
      const base = comun(el, nodo);
      if (el.tipo === 'texto') {
        salida.push({ tipo: 'texto', ...base, ...leerTexto(nodo.firstElementChild, el) });
      } else if (el.tipo === 'versiculo') {
        const [t, r] = nodo.children;
        salida.push({ tipo: 'versiculo', ...base, ...leerTexto(t, el), cita: leerTexto(r, el), separacion: n3((parseFloat(getComputedStyle(r).marginTop) || 0) * K) });
      } else if (el.tipo === 'forma') {
        const s = svgDeForma(el, nodo.firstElementChild, base.an, base.al);
        // El motor coloca el arte por el centro de su contorno, que no siempre es el de la caja
        medidor.replaceChildren(document.importNode(new DOMParser().parseFromString(s.svg, 'image/svg+xml').documentElement, true));
        const caja0 = medidor.querySelector('[data-todo]').getBBox();
        const dx = (caja0.x + caja0.width / 2 - s.w / 2) * 0.75;
        const dy = (caja0.y + caja0.height / 2 - s.h / 2) * 0.75;
        if (caja0.width <= 0 && caja0.height <= 0) return;
        salida.push({ tipo: 'forma', nombre: s.nombre, svg: s.svg, cx: n2(base.cx + dx), cy: n2(base.cy + dy), degradado: s.degradado, opacidad: base.opacidad, sombra: base.sombra });
      } else if (el.tipo === 'imagen' && typeof el.src === 'string' && el.src.startsWith('data:image/')) {
        const cs = getComputedStyle(nodo.firstElementChild);
        const m = /(-?[\d.]+)px$/.exec(cs.boxShadow || '');
        salida.push({
          tipo: 'imagen',
          ...base,
          src: el.src,
          mascara: el.mascara || 'rect',
          radio: n2(Math.min((el.radio || (el.mascara === 'redondo' ? 0.03 : 0)) * ANCHO_PT, base.an / 2, base.al / 2)),
          borde: m && parseFloat(m[1]) > 0 ? { grosor: n3(parseFloat(m[1]) * K), color: primerColor(cs.boxShadow) || '#151517' } : null
        });
      }
    });
    return salida;
  } finally {
    caja.remove();
  }
}
