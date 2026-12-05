// Pestaña «Piezas» del editor: kits para armar una portada por partes (src/contenido/kits.json).
// Cada kit trae fondos (van a sangre, debajo de todo), piezas (formas, láminas del catálogo y piezas
// generadas) y textos rápidos. Aquí se lee el archivo y se arman los elementos; la bandeja y el
// pintado son los del editor (editor.js).
//
// Claves de la bandeja: «<kit>/<sección>/<id>», por ejemplo «imprenta/piezas/cartela».

import datosKits from '../../contenido/kits.json';

const SECCIONES = ['fondos', 'piezas', 'textos'];
const TIPOS = ['forma', 'texto', 'imagen', 'lienzo'];
// Claves que solo usa la bandeja y no pasan al elemento
const SOLO_BANDEJA = ['dx', 'dy', 'inicial'];
const ALTO = 210 / 148;
const ID = /^[a-z0-9-]{1,40}$/;

const hayTexto = (v) => typeof v === 'string' && v.trim() !== '';
const hayNumero = (v) => typeof v === 'number' && Number.isFinite(v);
const hayObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clonar = (x) => JSON.parse(JSON.stringify(x));
const aviso = (donde, motivo) => console.warn(`[contenido] kits.json, ${donde}: ${motivo}. No se carga.`);

function falloElemento(e, fondo) {
  if (!hayObjeto(e) || !TIPOS.includes(e.tipo)) return `cada elemento necesita tipo (${TIPOS.join(', ')})`;
  if (fondo) return e.tipo === 'imagen' || e.tipo === 'lienzo' ? '' : 'un fondo es una imagen o un lienzo';
  if (!hayNumero(e.w)) return 'a un elemento le falta w';
  if (e.tipo === 'forma' && !hayTexto(e.forma)) return 'a una forma le falta forma';
  if (e.tipo === 'lienzo' && !hayTexto(e.motor)) return 'a un lienzo le falta motor';
  if (e.tipo === 'imagen' && !hayTexto(e.arte)) return 'una imagen tiene que nombrar una obra del catálogo (arte)';
  return '';
}

function leerKits(datos) {
  if (!Array.isArray(datos)) { aviso('el archivo', 'tiene que ser una lista'); return []; }
  const kits = [];
  datos.forEach((k, i) => {
    if (!hayObjeto(k) || !hayTexto(k.id) || !ID.test(k.id) || !hayTexto(k.nombre)) { aviso(`kit n.º ${i + 1}`, 'le falta id (letras minúsculas, cifras o guiones) o nombre'); return; }
    const kit = { id: k.id, letra: hayTexto(k.letra) ? k.letra : '', nombre: k.nombre };
    for (const sec of SECCIONES) {
      const vistos = new Set();
      kit[sec] = (Array.isArray(k[sec]) ? k[sec] : []).flatMap((p, j) => {
        const donde = `kit «${k.id}», ${sec} n.º ${j + 1}`;
        if (!hayObjeto(p) || !hayTexto(p.id) || !ID.test(p.id) || !hayTexto(p.nombre)) { aviso(donde, 'le falta id o nombre'); return []; }
        if (vistos.has(p.id)) { aviso(donde, `su id «${p.id}» está repetido`); return []; }
        const elementos = sec === 'fondos' ? [p.elemento] : p.elementos;
        const fallo = !Array.isArray(elementos) || !elementos.length ? 'no tiene elementos' : elementos.map((e) => falloElemento(e, sec === 'fondos')).find(Boolean);
        if (fallo) { aviso(donde, fallo); return []; }
        vistos.add(p.id);
        return [{ id: p.id, nombre: p.nombre, soloPortada: sec === 'fondos' || p.soloPortada === true, elementos: clonar(elementos) }];
      });
    }
    kits.push(kit);
  });
  return kits;
}

export const KITS = leerKits(datosKits);

/** La entrada de la bandeja que nombra una clave «kit/sección/id», o null. */
export function itemKit(clave) {
  const [k, sec, id] = String(clave).split('/');
  const kit = KITS.find((x) => x.id === k);
  const item = kit && SECCIONES.includes(sec) ? kit[sec].find((x) => x.id === id) : null;
  return item ? { kit, seccion: sec, item } : null;
}

// Iniciales del nombre (hasta dos), para el monograma
function iniciales(nombre) {
  const p = String(nombre || '').trim().split(/\s+/).filter(Boolean).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  return p || 'S';
}

// Alto de un elemento en fracción del ancho: el que trae o el de la proporción de su forma
function altoDe(e, proporcion) {
  if (hayNumero(e.h)) return e.h;
  if (e.tipo === 'forma') { const ar = proporcion(e.forma); return ar > 0 ? e.w / ar : e.w; }
  if (e.tipo === 'texto') return undefined;
  return e.w;
}

/**
 * Elementos nuevos para una entrada de la bandeja.
 * op: { donde?: [x, y], pagina: bool, nombre, nuevoId(), proporcion(forma) }
 * Devuelve { fondo, elementos } o null. Un fondo es un elemento a sangre para poner debajo de todo.
 * En las páginas (pliego de 296 × 210) las piezas salen a un 60 % de su tamaño en milímetros.
 */
export function elementosKit(clave, op) {
  const hallado = itemKit(clave);
  if (!hallado) return null;
  const { seccion, item } = hallado;
  const pg = !!op.pagina;
  if (pg && item.soloPortada) return null;
  const ids = item.elementos.map(() => op.nuevoId());
  const grupo = item.elementos.length > 1 ? 'g' + ids[0] : null;
  if (seccion === 'fondos') {
    const e = clonar(item.elementos[0]);
    for (const k of SOLO_BANDEJA) delete e[k];
    const el = { ...e, id: ids[0], x: 0.5, y: 0.5, w: 1, h: Number(ALTO.toFixed(4)), rot: 0 };
    if (el.tipo === 'lienzo') el.semilla = Math.floor(Math.random() * 4294967295);
    return { fondo: true, elementos: [el] };
  }
  const k = pg ? 0.3 : 1; // tamaños en fracción del ancho de la superficie
  const ky = pg ? 0.6 : 1; // desplazamientos en fracción del alto (el alto es el mismo, 210 mm)
  const cx = op.donde ? op.donde[0] : pg ? 0.75 : 0.5;
  const cy = op.donde ? op.donde[1] : pg ? 0.5 : 0.42;
  const elementos = item.elementos.map((e0, i) => {
    const e = clonar(e0);
    const h = altoDe(e, op.proporcion);
    const dx = hayNumero(e.dx) ? e.dx : 0;
    const dy = hayNumero(e.dy) ? e.dy : 0;
    if (e.inicial && e.tipo === 'texto') {
      e.texto = iniciales(op.nombre);
      if (e.texto.length > 1 && hayNumero(e.tam)) e.tam *= 0.7;
    }
    for (const c of SOLO_BANDEJA) delete e[c];
    const el = { ...e, id: ids[i], rot: 0 };
    el.x = hayNumero(e0.x) && !pg ? e0.x : Math.min(0.98, Math.max(0.02, cx + dx * k));
    el.y = hayNumero(e0.y) && !pg ? e0.y : Math.min(0.98, Math.max(0.02, cy + dy * ky));
    el.w = e.w * k;
    if (h != null) el.h = h * k;
    if (hayNumero(e.tam)) el.tam = e.tam * k;
    if (el.borde && hayNumero(el.borde.g)) el.borde = { ...el.borde, g: el.borde.g * k };
    if (el.tipo === 'lienzo') el.semilla = Math.floor(Math.random() * 4294967295);
    if (grupo) el.grupo = grupo;
    return el;
  });
  return { fondo: false, elementos };
}

/**
 * Elementos para la miniatura de una entrada: el fondo a sangre en una caja de portada; la pieza
 * centrada y encogida para caber en una caja cuadrada. Semilla fija, para que la miniatura no cambie.
 */
export function miniKit(clave, proporcion) {
  const hallado = itemKit(clave);
  if (!hallado || hallado.seccion === 'textos') return null;
  const { seccion, item } = hallado;
  if (seccion === 'fondos') {
    const e = clonar(item.elementos[0]);
    return [{ ...e, id: 'mini-0', x: 0.5, y: 0.5, w: 1, h: ALTO, rot: 0, semilla: 11 }];
  }
  // Caja que ocupan las piezas, en fracción del ancho (los textos, una línea aproximada)
  const cajas = item.elementos.map((e) => {
    const h = altoDe(e, proporcion) ?? (hayNumero(e.tam) ? e.tam * 1.3 : 0.05);
    return { e, w: e.w, h, cx: hayNumero(e.dx) ? e.dx : 0, cy: (hayNumero(e.dy) ? e.dy : 0) * ALTO };
  });
  const x0 = Math.min(...cajas.map((c) => c.cx - c.w / 2)), x1 = Math.max(...cajas.map((c) => c.cx + c.w / 2));
  const y0 = Math.min(...cajas.map((c) => c.cy - c.h / 2)), y1 = Math.max(...cajas.map((c) => c.cy + c.h / 2));
  const k = 0.84 / Math.max(x1 - x0, y1 - y0, 0.01);
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return cajas.map(({ e: e0, w, h, cx, cy }, i) => {
    const e = clonar(e0);
    if (e.inicial) e.texto = 'S';
    for (const c of SOLO_BANDEJA) delete e[c];
    const el = { ...e, id: 'mini-' + i, rot: 0, semilla: 7, x: 0.5 + (cx - mx) * k, y: 0.5 + (cy - my) * k, w: w * k };
    if (h != null && e.tipo !== 'texto') el.h = h * k;
    if (hayNumero(e.tam)) el.tam = e.tam * k;
    if (el.borde && hayNumero(el.borde.g)) el.borde = { ...el.borde, g: el.borde.g * k };
    if (el.sombra) delete el.sombra;
    return el;
  });
}

/** ¿Es este elemento un fondo a sangre que se puede cambiar por el de un kit? (lienzo, obra del catálogo o caja de color) */
export function esFondoKit(el) {
  return !!el && (el.tipo === 'lienzo' || (el.tipo === 'imagen' && hayTexto(el.arte)) || (el.tipo === 'forma' && el.forma === 'caja' && !el.grupo))
    && hayNumero(el.w) && el.w >= 0.98 && hayNumero(el.h) && el.h >= ALTO - 0.02
    && Math.abs(el.x - 0.5) < 0.03 && Math.abs(el.y - 0.5) < 0.03 && !el.rot;
}

/** Familias de letra que usan los textos de los kits (para pedirlas antes de enseñar la bandeja). */
export const FAMILIAS_KIT = [...new Set(KITS.flatMap((k) => k.textos.flatMap((t) => t.elementos.map((e) => e.familia)).filter(hayTexto)))];
