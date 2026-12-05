// Familia «trama»: trama ordenada (Bayer 8 × 8) a dos o más tintas sobre papel, como una serigrafía
// o una risografía. Portado de tramar() en ideas/colecciones/obras3.js.
// La rejilla de puntos se calcula en unidades de portada (A / punto × H / punto celdas) y se amplía
// sin suavizar, así que la trama es la misma a cualquier tamaño: a 300 ppp solo crecen los puntos.

import { A, H, rgb, colores, numero, lienzo2d, soltar } from './util.js';

const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

// receta: { imagen: { arte, recorte? }, tintas[2–6] (de la sombra a la luz), pos?: [x, y], esc?, punto?,
//           contraste?, brillo?, invertir?, contener? }
// pos sitúa la imagen como object-position (0..1); esc la amplía; contener la deja entera sobre blanco.
export async function trama(ctx, r, semilla, hoja) {
  const tintas = colores(r.tintas, ['#1b2a6b', '#e4477a', '#f3eee4'], 6);
  const punto = numero(r.punto, 2.4, 1, 20);
  const esc = numero(r.esc, 1, 0.1, 10);
  const contraste = numero(r.contraste, 1.25, 0, 5);
  const brillo = numero(r.brillo, 0, -1, 1);
  const invertir = r.invertir === true, contener = r.contener === true;
  const pos = Array.isArray(r.pos) && r.pos.length === 2 ? r.pos.map((v) => numero(v, 0.5, -1, 2)) : [0.5, 0.5];
  const w = Math.round(A / punto), h = Math.round(H / punto);
  // La trama solo necesita unos cientos de puntos: con la calidad «pantalla» sobra (como en el muestrario,
  // que usaba la imagen de 1500–2000 px y la reducía de golpe)
  const im = await hoja.cargarArte(r.imagen, 1200, 1700);
  const [k, y] = lienzo2d(w, h);
  try {
    const iw = im.width, ih = im.height;
    const s = (contener ? Math.min : Math.max)(w / iw, h / ih) * esc, dw = iw * s, dh = ih * s;
    if (contener) { y.fillStyle = '#fff'; y.fillRect(0, 0, w, h); }
    y.drawImage(im, (w - dw) * pos[0], (h - dh) * pos[1], dw, dh);
    const d = y.getImageData(0, 0, w, h), p = d.data, cs = tintas.map(rgb), niveles = cs.length - 1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4;
      let l = (0.3 * p[o] + 0.59 * p[o + 1] + 0.11 * p[o + 2]) / 255;
      if (invertir) l = 1 - l;
      l = Math.min(1, Math.max(0, (l - 0.5) * contraste + 0.5 + brillo));
      const t = (BAYER[(j & 7) * 8 + (i & 7)] + 0.5) / 64, v = l * niveles, base = Math.min(niveles - 1, Math.floor(v));
      const c = cs[v - base > t ? base + 1 : base];
      p[o] = c[0]; p[o + 1] = c[1]; p[o + 2] = c[2]; p[o + 3] = 255;
    }
    y.putImageData(d, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(k, 0, 0, A, H);
    ctx.imageSmoothingEnabled = true;
  } finally {
    soltar(k);
    soltar(im);
  }
}
