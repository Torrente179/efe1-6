// Familia «riso»: impresión risográfica a dos tintas (círculo, medio círculo, franjas y bloque), con el
// grano del tambor y la segunda tinta algo desplazada. Portado de riso() en ideas/colecciones/obras2.js.
// Cada tinta se pinta en su propia capa a la escala de la portada y se multiplica sobre el papel.

import { A, H, azar, lerp, color, lienzo2d, soltar } from './util.js';

// receta: { tintas: [primera, segunda], papel }
export function riso(x, r, semilla, hoja) {
  const t = Array.isArray(r.tintas) ? r.tintas : [];
  const t1 = color(t[0], '#2f5fb3'), t2 = color(t[1], '#e4472f');
  const az = azar(semilla);
  x.fillStyle = color(r.papel, '#f1ece2'); x.fillRect(0, 0, A, H);
  const capaTinta = (tinta, dibujar, dx, dy) => {
    const [k, y] = lienzo2d(hoja.ancho, hoja.alto);
    try {
      y.setTransform(hoja.s, 0, 0, hoja.s, 0, 0);
      y.fillStyle = tinta; y.strokeStyle = tinta; dibujar(y);
      // Grano de tambor: motas sin tinta
      y.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 26000; i++) { y.globalAlpha = 0.25 + az() * 0.6; y.fillRect(az() * A, az() * H, 0.7 + az() * 1.1, 0.7 + az() * 1.1); }
      y.globalAlpha = 1; y.globalCompositeOperation = 'source-over';
      x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = 0.92; x.drawImage(k, dx, dy, A, H); x.restore();
    } finally {
      soltar(k);
    }
  };
  const R = lerp(170, 250, az()), cx = lerp(250, 490, az()), cy = lerp(300, 460, az());
  capaTinta(t1, (y) => {
    y.beginPath(); y.arc(cx, cy, R, 0, 7); y.fill();
    const n = 5 + Math.floor(az() * 4);
    for (let i = 0; i < n; i++) y.fillRect(0, 640 + i * 44, A * lerp(0.35, 1, az()), 20);
  }, 0, 0);
  capaTinta(t2, (y) => {
    y.beginPath(); y.arc(cx + lerp(-140, 140, az()), cy + lerp(60, 200, az()), R * lerp(0.6, 0.95, az()), Math.PI, 0); y.fill();
    y.fillRect(lerp(60, 400, az()), 600, lerp(120, 260, az()), 420);
  }, 1.4, -1.1);
}
