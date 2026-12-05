// Utilidades compartidas por los motores de portada generativa.
// Copiadas tal cual del muestrario (ideas/colecciones/util.js): el azar y el ruido tienen que dar
// exactamente los mismos números que allí para que la portada salga igual.

// Unidades internas de una portada (148 × 210 mm). Todo se dibuja en estas unidades y se escala.
export const A = 740;
export const H = 1050;

export const limitar = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

export function azar(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mezcla = (a, b, t) => {
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, '0')).join('');
};
export function escala(cs, t) {
  const v = limitar(t, 0, 1) * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(v));
  return mezcla(cs[i], cs[i + 1], v - i);
}

// Ruido de valor con interpolación suave, en 2D
export function ruido(s) {
  const p = new Uint8Array(512), r = azar(s);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (h, x, y) => { const u = (h & 7) * Math.PI / 4; return Math.cos(u) * x + Math.sin(u) * y; };
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y);
    const u = f(x), v = f(y), a = p[X] + Y, b = p[X + 1] + Y;
    return lerp(lerp(g(p[a], x, y), g(p[b], x - 1, y), u), lerp(g(p[a + 1], x, y - 1), g(p[b + 1], x - 1, y - 1), u), v) * 1.4;
  };
}

// ---------- Lectura prudente de la receta ----------
// La receta viene de un diseño guardado: se comprueba cada valor y, si no vale, se usa el de siempre.

const HEX = /^#[0-9a-f]{6}$/i;
export const esHex = (v) => typeof v === 'string' && HEX.test(v);
export const color = (v, porDefecto) => (esHex(v) ? v.toLowerCase() : porDefecto);
export function colores(lista, porDefecto, max = 12) {
  const l = Array.isArray(lista) ? lista.filter(esHex).slice(0, max).map((c) => c.toLowerCase()) : [];
  return l.length >= 2 ? l : porDefecto;
}
export function numero(v, porDefecto, min = -Infinity, max = Infinity) {
  return typeof v === 'number' && Number.isFinite(v) ? limitar(v, min, max) : porDefecto;
}
export const opcion = (v, lista, porDefecto) => (lista.includes(v) ? v : porDefecto);

// ---------- Tipografías ----------
// Familias que el sitio registra (Google Fonts, se descargan al usarlas). Un motor que dibuja texto
// espera a que la suya esté cargada; si tarda demasiado, sigue con la que haya.
export const FAMILIAS = ['Mona Sans', 'Hubot Sans', 'Instrument Sans', 'Anybody', 'Unbounded', 'Syne', 'Big Shoulders Stencil', 'Boldonse', 'Doto', 'Tektur', 'Martian Mono'];

const avisadas = new Set();
export async function cargarFuente(familia, peso = 400, texto = '', espera = 6000) {
  if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') return;
  const registrada = [...document.fonts].some((f) => f.family.replace(/^["']|["']$/g, '') === familia);
  if (!registrada && !avisadas.has(familia)) {
    avisadas.add(familia);
    console.warn(`[portadas] La tipografía «${familia}» no está registrada en la página: se dibuja con otra.`);
  }
  let reloj;
  await Promise.race([
    document.fonts.load(`${peso} 40px "${familia}"`, texto || 'AaÑ').catch(() => {}),
    new Promise((ok) => { reloj = setTimeout(ok, espera); })
  ]);
  clearTimeout(reloj);
}

// Lienzo 2D auxiliar del tamaño indicado en píxeles
export function lienzo2d(ancho, alto) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(ancho));
  c.height = Math.max(1, Math.round(alto));
  return [c, c.getContext('2d')];
}

// Devuelve la memoria de un lienzo que ya no hace falta (Safari la retiene hasta que pasa el recolector)
export function soltar(c) {
  if (c && 'width' in c) { c.width = 0; c.height = 0; }
}
