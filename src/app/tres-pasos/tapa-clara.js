// Dónde cabe un versículo sin pelear con el dibujo de la portada.
//
// Pinta la portada en pequeño (sin sus textos), mide en cada zona cuánto dibujo hay y cuánta luz, y con eso el
// editor busca un sitio despejado y elige letra clara u oscura. Es una ayuda: si algo no se puede leer, no se cuenta.
const ANCHO = 111;
const ALTO = 158;

const cargar = (src, cors) => new Promise((si) => {
  const i = new Image();
  if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => si(i);
  i.onerror = () => si(null);
  i.src = src;
});
const region = (r) => (Array.isArray(r) && r.length === 4 ? r : [0, 0, 1, 1]);

/** Foto u obra dentro de su marco, recortada y encuadrada como en la mesa */
function ponerFoto(g, img, el, w, h) {
  const [rx, ry, rw, rh] = region(el.recorte);
  const [px, py] = Array.isArray(el.encuadre) ? el.encuadre : [0.5, 0.5];
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const k = Math.max(w / (rw * W), h / (rh * H));
  const cw = w / k;
  const ch = h / k;
  g.drawImage(img, rx * W + (rw * W - cw) * px, ry * H + (rh * H - ch) * py, cw, ch, -w / 2, -h / 2, w, h);
}

/**
 * @param {object[]} elementos  la portada, de abajo arriba
 * @param {object} o
 * @param {string} o.base                          color de la tapa
 * @param {(v: string) => string} o.plano          ficha de color → #rrggbb
 * @param {Record<string, object>} o.formas
 * @param {(id: string) => string} o.urlArte       copia pequeña de una obra, legible desde un lienzo
 * @param {(el: object) => HTMLElement} o.nodoDe   el nodo que la pinta en la mesa
 * @returns {Promise<(x0: number, y0: number, x1: number, y1: number) => { dibujo: number, luz: number }>}
 *   mide una zona dada en fracciones de la tapa: `dibujo` de 0 (liso) a 1, `luz` de 0 a 1
 */
export async function mapaTapa(elementos, { base, plano, formas, urlArte, nodoDe }) {
  const c = document.createElement('canvas');
  c.width = ANCHO;
  c.height = ALTO;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = base;
  g.fillRect(0, 0, ANCHO, ALTO);
  const visibles = elementos.filter((e) => !e.oculto && !['texto', 'versiculo', 'letras', 'modulo'].includes(e.tipo));
  const imagenes = await Promise.all(visibles.map((e) => {
    if (e.tipo === 'imagen') return e.arte ? cargar(urlArte(e.arte), true) : e.src ? cargar(e.src) : null;
    const f = e.tipo === 'forma' ? formas[e.forma] : null;
    if (!f || f.libre) return null;
    const [, , vw, vh] = f.vb.split(/[\s,]+/);
    return cargar('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f.vb}" width="${vw}" height="${vh}" color="${plano(e.color)}" fill="${plano(e.color)}">${f.c}</svg>`));
  }));
  // Sin la foto no se sabe qué hay debajo: mejor no opinar
  if (visibles.some((e, i) => e.tipo === 'imagen' && !imagenes[i])) throw new Error('falta una imagen');
  visibles.forEach((e, i) => {
    const w = e.w * ANCHO;
    const h = (e.h != null ? e.h : e.w) * ANCHO;
    g.save();
    g.globalAlpha = e.opacidad == null ? 1 : e.opacidad;
    g.translate(e.x * ANCHO, e.y * ALTO);
    g.rotate(((e.rot || 0) * Math.PI) / 180);
    g.scale(e.vx ? -1 : 1, e.vy ? -1 : 1);
    try {
      if (e.tipo === 'imagen') { if (imagenes[i]) ponerFoto(g, imagenes[i], e, w, h); }
      else if (e.tipo === 'lienzo') { const l = nodoDe(e)?.querySelector('canvas'); if (l && l.width) g.drawImage(l, -w / 2, -h / 2, w, h); }
      else if (imagenes[i]) g.drawImage(imagenes[i], -w / 2, -h / 2, w, h);
      else if (formas[e.forma]?.libre && !formas[e.forma].clase) { g.fillStyle = plano(e.color); g.fillRect(-w / 2, -h / 2, w, h); }
    } catch { /* esta pieza no se cuenta */ }
    g.restore();
  });
  const { data } = g.getImageData(0, 0, ANCHO, ALTO);
  const luces = new Float32Array(ANCHO * ALTO);
  for (let i = 0; i < luces.length; i++) luces[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
  return (x0, y0, x1, y1) => {
    const [a, b] = [Math.max(0, Math.floor(x0 * ANCHO)), Math.min(ANCHO - 1, Math.ceil(x1 * ANCHO))];
    const [s, t] = [Math.max(0, Math.floor(y0 * ALTO)), Math.min(ALTO - 1, Math.ceil(y1 * ALTO))];
    let n = 0;
    let suma = 0;
    let cambio = 0;
    for (let y = s; y < t; y++) for (let x = a; x < b; x++) {
      const v = luces[y * ANCHO + x];
      suma += v;
      cambio += Math.abs(v - luces[y * ANCHO + x + 1]) + Math.abs(v - luces[(y + 1) * ANCHO + x]);
      n += 1;
    }
    return n ? { dibujo: Math.min(1, cambio / n / 0.16), luz: suma / n } : { dibujo: 0, luz: 0 };
  };
}
