// Lo que el modo avanzado necesita de la mesa de trabajo:
//   · describirSuperficie: una superficie (la portada) con todo resuelto para reconstruirla en
//     el motor: medidas en puntos, colores, tipografías y cada forma como SVG.
//   · generarGuiaCalendarioBlob: la imagen de un pliego de interior (calendario, textos y lo que
//     el cliente tenga puesto) que el modo avanzado enseña de guía, en una capa bloqueada.

import { pintarElementos, FORMAS, inicialesPliego, inicialesPaginas } from '../tres-pasos/editor.js';
import { ANCHO_PT, ALTO_PT, mm } from './pagina.js';
import { entreComillas } from '../../comun/biblia.js';
import datosAgenda from '../../contenido/agenda.json';

const ORO_PLANO = '#c9993a';
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const n2 = (v) => +(+v).toFixed(2);
const n3 = (v) => +(+v).toFixed(3);

function primerColor(css) {
  const m = /rgba?\(([^)]+)\)|#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(String(css || ''));
  if (!m) return null;
  if (m[2]) return '#' + (m[2].length === 3 ? m[2].replace(/./g, '$&$&') : m[2]).toLowerCase();
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
  if (p.length > 3 && p[3] === 0) return null;
  return '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

const esOro = (el) => el.color === 'oro' && !el.color2;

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

function sombraDe(el, anchoPt) {
  const s = +el.sombra || 0;
  if (s <= 0) return null;
  return { dx: n2(0.35 * s * anchoPt), dy: n2(s * anchoPt), desenfoque: n2(1.3 * s * anchoPt), opacidad: 0.4 };
}

function comun(el, nodo, anchoPt, altoPt, kPtPorPx) {
  return {
    cx: n2(el.x * anchoPt),
    cy: n2(el.y * altoPt),
    an: n2(nodo.offsetWidth * kPtPorPx),
    al: n2(nodo.offsetHeight * kPtPorPx),
    rot: +el.rot || 0,
    vx: !!el.vx,
    vy: !!el.vy,
    opacidad: el.opacidad != null && el.opacidad < 1 ? Math.max(0, +el.opacidad) : 1,
    sombra: sombraDe(el, anchoPt)
  };
}

function leerTexto(t, el, kPtPorPx) {
  const cs = getComputedStyle(t);
  const px = parseFloat(cs.fontSize) || 16;
  const alto = parseFloat(cs.lineHeight) || px * 1.2;
  const trazo = parseFloat(cs.webkitTextStrokeWidth) || 0;
  const detras = /^stroke/.test(cs.paintOrder || '');
  let color = primerColor(cs.color);
  let contorno = null;
  if (trazo > 0) contorno = { grosor: n3(trazo * kPtPorPx), color: primerColor(cs.webkitTextStrokeColor) || '#151517', detras };
  if (!color && !(contorno && !detras)) color = esOro(el) ? ORO_PLANO : primerColor(cs.backgroundImage) || '#151517';
  const texto = t.textContent || '';
  return {
    texto,
    mayus: cs.textTransform === 'uppercase',
    familia: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''),
    peso: Math.round(parseFloat(cs.fontWeight)) || 400,
    ancho: parseFloat(cs.fontStretch) || 100,
    tam: n3(px * kPtPorPx),
    interlinea: n3(alto * kPtPorPx),
    espaciado: Math.round(((parseFloat(cs.letterSpacing) || 0) / px) * 1000),
    alin: cs.textAlign === 'center' ? 'centro' : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'der' : 'izq',
    color,
    contorno,
    sinPartir: Math.round(t.offsetHeight / alto) <= texto.split('\n').length
  };
}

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

const unColor = (marcado, color) => String(marcado)
  .replace(/\b(fill|stroke)\s*=\s*(["'])(?!none\b)[^"']*\2/gi, `$1="${color}"`)
  .replace(/\b(fill|stroke)\s*:\s*(?!none\b)[^;"']+/gi, `$1:${color}`);

function svgDeForma(el, relleno, anchoPt, altoPt, anchoPaginaPt, refPx) {
  const pxSvg = anchoPaginaPt / 0.75;
  const w = anchoPt / 0.75;
  const h = altoPt / 0.75;
  const cs = relleno ? getComputedStyle(relleno) : { backgroundColor: '', backgroundImage: '', boxShadow: '' };
  let color;
  let dentro;
  let nombreForma = 'Vector';

  if (el.tipo === 'svg' && el.vb && el.svg) {
    color = esOro(el) ? ORO_PLANO : (relleno && (primerColor(cs.backgroundColor) || primerColor(cs.backgroundImage))) || '#151517';
    const [vx0, vy0, vw, vh] = String(el.vb).split(/[\s,]+/).map(Number);
    const escX = n3(w / (vw || 24));
    const escY = n3(h / (vh || 24));
    const trVb = vx0 || vy0 ? ` translate(${n2(-vx0)} ${n2(-vy0)})` : '';
    dentro = `<g fill="${color}" transform="scale(${escX} ${escY})${trVb}">${unColor(el.svg, color)}</g>`;
  } else {
    const f = FORMAS[el.forma] || FORMAS.circulo;
    nombreForma = f.nombre;
    if (f.libre && f.clase) {
      color = (relleno && primerColor(relleno.style.getPropertyValue('--c'))) || '#151517';
      dentro = trazosDeClase(f.clase, w, h, (el.trazo || f.trazo || 0.005) * pxSvg, color);
    } else {
      color = esOro(el) ? ORO_PLANO : primerColor(cs.backgroundColor) || primerColor(cs.backgroundImage) || '#151517';
      if (f.libre) {
        const r = Math.min((el.radio || 0) * pxSvg, w / 2, h / 2);
        dentro = `<rect width="${n2(w)}" height="${n2(h)}" rx="${n2(r)}" fill="${color}"/>`;
        const m = /(-?[\d.]+)px$/.exec(cs.boxShadow || '');
        const g = m ? (parseFloat(m[1]) / refPx) * pxSvg : 0;
        if (g > 0) dentro += `<rect x="${n2(-g / 2)}" y="${n2(-g / 2)}" width="${n2(w + g)}" height="${n2(h + g)}" rx="${n2(r + g / 2)}" fill="none" stroke="${primerColor(cs.boxShadow) || '#151517'}" stroke-width="${n2(g)}"/>`;
      } else {
        const [, , vw, vh] = f.vb.split(' ').map(Number);
        dentro = `<g fill="${color}" transform="scale(${n3(w / vw)} ${n3(h / vh)})">${unColor(f.c, color)}</g>`;
      }
    }
  }

  const giro = `translate(${n2(w / 2)} ${n2(h / 2)}) rotate(${+el.rot || 0}) scale(${el.vx ? -1 : 1} ${el.vy ? -1 : 1}) translate(${n2(-w / 2)} ${n2(-h / 2)})`;
  const piezas = (dentro.match(/<(path|rect|circle|ellipse|line|polygon|polyline)\b/g) || []).length;
  return {
    nombre: nombreForma,
    w,
    h,
    degradado: piezas === 1 ? degradadoDe(el, cs.backgroundImage) : null,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}" height="${n2(h)}" viewBox="0 0 ${n2(w)} ${n2(h)}"><g data-todo=""><g transform="${giro}">${dentro}</g></g></svg>`
  };
}

async function resolverMapaActivos(lista, ctxActivos) {
  const mapa = { ...(ctxActivos || {}) };
  const faltan = lista
    .filter((e) => e && e.tipo === 'imagen' && e.assetId && !mapa[e.assetId])
    .map((e) => e.assetId);
  if (faltan.length > 0) {
    try {
      const mod = await import('../tres-pasos/imagenes.js');
      if (mod?.cargarMapaActivos) {
        const cargados = await mod.cargarMapaActivos(faltan, { modo: 'maestro' });
        Object.assign(mapa, cargados);
      }
    } catch {}
  }
  return mapa;
}

// La región que el cliente dejó a la vista al acomodar su foto en el marco. En el modo avanzado la imagen
// llega ya recortada; sin reencuadre pasa entera, como siempre
async function recortarImagen(src, el) {
  const r = el.recorte;
  if (!src || !Array.isArray(r) || r.length !== 4 || !(el.ar > 0)) return src;
  try {
    const img = await imagenDeGuia(src);
    const w = Math.max(1, Math.round(r[2] * img.naturalWidth));
    const h = Math.max(1, Math.round(r[3] * img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = w;
    lienzo.height = h;
    lienzo.getContext('2d').drawImage(img, r[0] * img.naturalWidth, r[1] * img.naturalHeight, w, h, 0, 0, w, h);
    return /^data:image\/png/.test(src) ? lienzo.toDataURL('image/png') : lienzo.toDataURL('image/jpeg', 0.95);
  } catch {
    return src;
  }
}

async function srcAImagenData(urlOSrc) {
  if (typeof urlOSrc !== 'string' || !urlOSrc) return '';
  if (urlOSrc.startsWith('data:image/')) return urlOSrc;
  if (urlOSrc.startsWith('blob:') || urlOSrc.startsWith('/')) {
    try {
      const r = await fetch(urlOSrc);
      const blob = await r.blob();
      return await new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(typeof fr.result === 'string' ? fr.result : '');
        fr.onerror = () => res('');
        fr.readAsDataURL(blob);
      });
    } catch {}
  }
  return '';
}

export async function describirSuperficie(elementos, contexto, opciones = {}) {
  const anchoMm = Number(opciones.anchoMm) || 148;
  const altoMm = Number(opciones.altoMm) || 210;
  const anchoPt = mm(anchoMm);
  const altoPt = mm(altoMm);
  const refPx = anchoMm * 10;
  const altoRefPx = (refPx * altoMm) / anchoMm;
  const kPtPorPx = anchoPt / refPx;

  const lista = (elementos || []).filter(Boolean);
  const activos = await resolverMapaActivos(lista, contexto?.activos);
  const ctxConActivos = { ...(contexto || {}), activos };

  const caja = document.createElement('div');
  caja.setAttribute('aria-hidden', 'true');
  caja.style.cssText = `position:fixed;left:-30000px;top:0;width:${refPx}px;height:${altoRefPx}px;container-type:inline-size;visibility:hidden;pointer-events:none`;
  const medidor = document.createElement('div');
  medidor.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden';
  document.body.append(caja);
  try {
    let capa = pintarElementos(caja, lista, ctxConActivos);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
      capa = pintarElementos(caja, lista, ctxConActivos);
    }
    caja.append(medidor);
    const salida = [];
    for (let i = 0; i < lista.length; i++) {
      const el = lista[i];
      const nodo = capa.children[i];
      if (!nodo || el.oculto) continue;
      if (el.tipo === 'modulo') continue;

      const base = comun(el, nodo, anchoPt, altoPt, kPtPorPx);
      if (el.tipo === 'texto' && nodo.firstElementChild) {
        salida.push({ tipo: 'texto', ...base, ...leerTexto(nodo.firstElementChild, el, kPtPorPx) });
      } else if (el.tipo === 'versiculo' && nodo.children.length >= 2) {
        const [t, r] = nodo.children;
        salida.push({ tipo: 'versiculo', ...base, ...leerTexto(t, el, kPtPorPx), cita: leerTexto(r, el, kPtPorPx), separacion: n3((parseFloat(getComputedStyle(r).marginTop) || 0) * kPtPorPx) });
      } else if (el.tipo === 'forma' || el.tipo === 'svg') {
        const s = svgDeForma(el, nodo.firstElementChild, base.an, base.al, anchoPt, refPx);
        medidor.replaceChildren(document.importNode(new DOMParser().parseFromString(s.svg, 'image/svg+xml').documentElement, true));
        const todo = medidor.querySelector('[data-todo]');
        const caja0 = todo ? todo.getBBox() : { x: 0, y: 0, width: s.w, height: s.h };
        const dx = (caja0.x + caja0.width / 2 - s.w / 2) * 0.75;
        const dy = (caja0.y + caja0.height / 2 - s.h / 2) * 0.75;
        if (caja0.width <= 0 && caja0.height <= 0) continue;
        salida.push({ tipo: 'forma', nombre: s.nombre, svg: s.svg, cx: n2(base.cx + dx), cy: n2(base.cy + dy), degradado: s.degradado, opacidad: base.opacidad, sombra: base.sombra });
      } else if (el.tipo === 'imagen') {
        const origen = (el.assetId && activos[el.assetId]) || el.src || '';
        const dataSrc = await recortarImagen(await srcAImagenData(origen), el);
        if (!dataSrc) continue;
        const cs = nodo.firstElementChild ? getComputedStyle(nodo.firstElementChild) : { boxShadow: '' };
        const m = /(-?[\d.]+)px$/.exec(cs.boxShadow || '');
        salida.push({
          tipo: 'imagen',
          ...base,
          src: dataSrc,
          mascara: el.mascara || 'rect',
          radio: n2(Math.min((el.radio || (el.mascara === 'redondo' ? 0.03 : 0)) * anchoPt, base.an / 2, base.al / 2)),
          borde: m && parseFloat(m[1]) > 0 ? { grosor: n3(parseFloat(m[1]) * kPtPorPx), color: primerColor(cs.boxShadow) || '#151517' } : null
        });
      }
    }
    return salida;
  } finally {
    caja.remove();
  }
}

export async function describirPortada(elementos, contexto) {
  return describirSuperficie(elementos, contexto, { anchoMm: 148, altoMm: 210 });
}

// ---------- Guía del calendario ----------
const SRC_IMAGEN = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const LETRA = '"Archivo", system-ui, -apple-system, sans-serif';
const PESO = { 'ancha-negra': 800, 'estrecha-negra': 800, 'ancha-fina': 300, 'estrecha-fina': 300, contorno: 800, normal: 500 };

// Color de una ficha de la paleta para la guía; sin paleta, un gris
function colorDeGuia(ficha, paleta) {
  if (typeof ficha === 'string' && /^#[0-9a-f]{6}$/i.test(ficha)) return ficha;
  if (ficha === 'oro') return ORO_PLANO;
  if (!paleta || !Array.isArray(paleta.tonos)) return '#8f8d86';
  if (ficha === 'fondo') return paleta.fondo;
  if (ficha === 'acento') return paleta.acento;
  const m = /^tono([0-4])$/.exec(ficha || '');
  return m ? paleta.tonos[+m[1]] : '#151517';
}

async function imagenDeGuia(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

// Una forma o una imagen que el cliente tiene en el pliego, dibujada en su sitio como referencia
async function dibujarLibre(g, el, w, h, color) {
  if (el.tipo === 'imagen') {
    if (!SRC_IMAGEN.test(el.src || '')) { g.strokeRect(-w / 2, -h / 2, w, h); return; }
    const img = await imagenDeGuia(await recortarImagen(el.src, el));
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / k;
    const sh = h / k;
    g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
    return;
  }
  const f = FORMAS[el.forma];
  if (!f || f.libre) {
    g.fillStyle = color;
    g.strokeStyle = color;
    if (f && f.clase) { g.lineWidth = Math.max(2, (el.trazo || f.trazo || 0.005) * g.canvas.width); g.strokeRect(-w / 2, -h / 2, w, h); } else g.fillRect(-w / 2, -h / 2, w, h);
    return;
  }
  const dibujo = String(f.c).replace(/currentColor/g, color);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f.vb}" width="${Math.ceil(w)}" height="${Math.ceil(h)}" preserveAspectRatio="none" fill="${color}">${dibujo}</svg>`;
  g.drawImage(await imagenDeGuia('data:image/svg+xml,' + encodeURIComponent(svg)), -w / 2, -h / 2, w, h);
}

/**
 * La guía de una sección de interior: el pliego (296 × 210 mm) dibujado en un lienzo, con el
 * calendario de esa sección (el mes de verdad si la sección es un mes), los textos y, como
 * referencia, las formas y las imágenes que el cliente tiene puestas.
 *   elementos  el pliego del cliente; sin él, el pliego inicial de esa superficie
 *   opciones   { fechas: [{ fecha, texto }], nombre, paleta }
 * No es el calendario que se imprime (ese lo pinta la mesa con sus módulos): es una referencia
 * con las cajas en su sitio para dibujar alrededor.
 */
export async function generarGuiaCalendarioBlob(seccion, elementos, opciones = {}) {
  const anio = Number(datosAgenda.anio) || 2027;
  const mMes = /^m([0-9]|1[01])$/.exec(String(seccion || ''));
  const mesIdx = mMes ? Number(mMes[1]) : 0;
  const marcas = Array.isArray(opciones.fechas) ? opciones.fechas : [];
  const nombreCliente = opciones.nombre || 'tu nombre';
  const paleta = opciones.paleta && Array.isArray(opciones.paleta.tonos) ? opciones.paleta : null;
  if (document.fonts && document.fonts.load) await Promise.all([300, 500, 700, 800].map((p) => document.fonts.load(`${p} 20px "Archivo"`))).catch(() => {});

  const sup = mMes ? 'mes' : (['paginas', 'mes', 'dia', 'notas'].includes(seccion) ? seccion : 'paginas');
  const lista = Array.isArray(elementos) && elementos.length > 0
    ? elementos
    : (sup === 'paginas' ? inicialesPaginas() : inicialesPliego(sup));

  const W = 2368;
  const H = 1680;
  const lienzo = document.createElement('canvas');
  lienzo.width = W;
  lienzo.height = H;
  const g = lienzo.getContext('2d');

  g.fillStyle = '#faf8f4';
  g.fillRect(0, 0, W, H);

  // Eje de pliegue central y margen de encuadernación
  g.save();
  g.fillStyle = 'rgba(21, 21, 23, 0.035)';
  g.fillRect(W / 2 - 36, 0, 72, H);
  g.strokeStyle = 'rgba(21, 21, 23, 0.22)';
  g.setLineDash([10, 8]);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(W / 2, 0);
  g.lineTo(W / 2, H);
  g.stroke();
  g.restore();

  // Rótulo arriba: esta capa es una guía y no sale al guardar
  g.fillStyle = 'rgba(21, 21, 23, 0.42)';
  g.font = `600 20px ${LETRA}`;
  g.textAlign = 'center';
  g.fillText('Guía del calendario: no se imprime ni se guarda con tu diseño', W / 2, 34);

  const prefijoMes = `${anio}-${String(mesIdx + 1).padStart(2, '0')}-`;
  const marcasMes = marcas.filter((f) => typeof f.fecha === 'string' && f.fecha.startsWith(prefijoMes));

  for (const el of lista) {
    if (!el || el.oculto) continue;
    const cx = el.x * W;
    const cy = el.y * H;
    const w = (el.w || 0.2) * W;
    const h = (el.h || 0.18) * W; // h en fracción del ancho del pliego (cqw)
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;

    if (el.tipo === 'forma' || el.tipo === 'imagen') {
      g.save();
      g.translate(cx, cy);
      g.rotate(((+el.rot || 0) * Math.PI) / 180);
      g.globalAlpha = Math.min(1, el.opacidad == null ? 1 : +el.opacidad) * 0.85;
      try { await dibujarLibre(g, el, w, h, colorDeGuia(el.color, paleta)); } catch { /* una forma que no se puede dibujar no detiene la guía */ }
      g.restore();
      continue;
    }

    if (el.tipo === 'texto' || el.tipo === 'versiculo') {
      let tx = el.tipo === 'versiculo' ? entreComillas(el) : String(el.texto || '');
      if (el.ligado === 'agenda') tx = `Agenda de ${nombreCliente}`;
      else if (tx === 'Enero') tx = MESES[mesIdx];
      else if (tx === '2027') tx = String(anio);
      else if (tx === 'Enero 2027') tx = `${MESES[mesIdx]} ${anio}`;
      const px = Math.max(16, Math.round((el.tam || 0.02) * W));
      g.save();
      g.fillStyle = 'rgba(21, 21, 23, 0.65)';
      g.font = `${PESO[el.estilo] || 500} ${px}px ${LETRA}`;
      g.textAlign = el.alin === 'centro' ? 'center' : el.alin === 'der' ? 'right' : 'left';
      const ax = el.alin === 'centro' ? cx : el.alin === 'der' ? x0 + w : x0;
      g.fillText(el.mayus ? tx.toUpperCase() : tx, ax, cy + px * 0.34, w);
      g.restore();
      continue;
    }

    if (el.tipo !== 'modulo') continue;

    g.save();
    g.strokeStyle = 'rgba(21, 21, 23, 0.24)';
    g.lineWidth = 1.6;
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    g.fillRect(x0, y0, w, h);
    g.strokeRect(x0, y0, w, h);

    if (el.modulo === 'mes-rejilla') {
      const hueco = (new Date(anio, mesIdx, 1).getDay() + 6) % 7;
      const dias = new Date(anio, mesIdx + 1, 0).getDate();
      const filas = hueco + dias > 35 ? 6 : 5;
      const cabH = 42;
      const colW = w / 7;
      const filaH = (h - cabH) / filas;
      g.fillStyle = 'rgba(21, 21, 23, 0.62)';
      g.font = '700 20px "Archivo", system-ui, sans-serif';
      g.textAlign = 'center';
      for (let c = 0; c < 7; c++) g.fillText(DIAS_CORTOS[c], x0 + colW * (c + 0.5), y0 + 28);
      for (let r = 0; r < filas; r++) {
        for (let c = 0; c < 7; c++) {
          const cx0 = x0 + c * colW;
          const cy0 = y0 + cabH + r * filaH;
          g.strokeStyle = 'rgba(21, 21, 23, 0.14)';
          g.strokeRect(cx0, cy0, colW, filaH);
          const diaNum = r * 7 + c - hueco + 1;
          if (diaNum >= 1 && diaNum <= dias) {
            g.fillStyle = 'rgba(21, 21, 23, 0.72)';
            g.font = '600 21px "Archivo", system-ui, sans-serif';
            g.textAlign = 'left';
            g.fillText(String(diaNum), cx0 + 10, cy0 + 28);
            const iso = `${prefijoMes}${String(diaNum).padStart(2, '0')}`;
            const marca = marcasMes.find((mk) => mk.fecha === iso);
            if (marca) {
              g.fillStyle = '#c85a32';
              g.beginPath();
              g.arc(cx0 + colW - 16, cy0 + 20, 6, 0, Math.PI * 2);
              g.fill();
              g.font = '500 15px "Archivo", system-ui, sans-serif';
              g.fillText(marca.texto.slice(0, 14), cx0 + 8, cy0 + filaH - 10, colW - 14);
            }
          }
        }
      }
    } else if (el.modulo === 'semana' || el.modulo === 'lun-mie' || el.modulo === 'jue-dom') {
      const desde = el.modulo === 'jue-dom' ? 3 : 0;
      const hasta = el.modulo === 'lun-mie' ? 2 : 6;
      const totalCols = hasta - desde + 1;
      const colW = w / totalCols;
      for (let i = 0; i < totalCols; i++) {
        const cx0 = x0 + i * colW;
        g.strokeStyle = 'rgba(21, 21, 23, 0.15)';
        g.strokeRect(cx0, y0, colW, h);
        g.fillStyle = 'rgba(21, 21, 23, 0.68)';
        g.font = '700 21px "Archivo", system-ui, sans-serif';
        g.textAlign = 'left';
        g.fillText(`${4 + desde + i} ${DIAS_CORTOS[desde + i]}`, cx0 + 12, y0 + 32);
        for (let ry = y0 + 68; ry < y0 + h - 14; ry += 34) {
          g.beginPath();
          g.moveTo(cx0 + 10, ry);
          g.lineTo(cx0 + colW - 10, ry);
          g.stroke();
        }
      }
    } else {
      const etiquetas = {
        habitos: 'Hábitos', 'mes-fechas': 'Fechas del mes', 'mes-metas': 'Metas del mes',
        'dia-horario': 'Horario (6:00 – 21:00)', prioridades: 'Prioridades', oracion: 'Oración',
        gratitud: 'Gratitud', 'notas-renglones': 'Notas con renglones', 'notas-puntos': 'Notas con puntos',
        'notas-cuadricula': 'Notas con cuadrícula', sermon: 'Notas del sermón', 'versiculo-semana': 'Versículo del mes'
      };
      g.fillStyle = 'rgba(21, 21, 23, 0.62)';
      g.font = '700 20px "Archivo", system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(etiquetas[el.modulo] || el.modulo, x0 + 14, y0 + 30);
      g.strokeStyle = 'rgba(21, 21, 23, 0.12)';
      for (let ry = y0 + 58; ry < y0 + h - 12; ry += 32) {
        g.beginPath();
        g.moveTo(x0 + 12, ry);
        g.lineTo(x0 + w - 12, ry);
        g.stroke();
      }
    }
    g.restore();
  }

  return new Promise((resolver) => lienzo.toBlob(resolver, 'image/png'));
}
