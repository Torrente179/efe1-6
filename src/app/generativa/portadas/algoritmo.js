// Familia «algoritmo»: dibujo propio en canvas 2D con d3-contour 4.0.3 y d3-delaunay 6.0.6 (ISC).
// Portado de ideas/colecciones/algoritmo.js. Se dibuja en unidades de portada (ctx ya viene escalado).
// Lo único que el canvas no escala con la transformación son las sombras (shadowBlur y su
// desplazamiento van en píxeles del lienzo): se multiplican por la escala, tomando como referencia
// la densidad 2 del muestrario.

import { contours } from 'd3-contour';
import { Delaunay } from 'd3-delaunay';
import { A, H, azar, ruido, lerp, escala, mezcla, limitar, color, colores } from './util.js';

const RELIEVE = ['#0c2b36', '#145a63', '#3b9a8f', '#a8d5ba', '#f6efd9', '#f2a65a'];
const VIDRIOS = ['#fff3c4', '#ffc24d', '#f2762e', '#c92a3a', '#6a1f6b', '#1c2a7a', '#0c1440'];
const TEJIDO = ['#f3e9d6', '#d94f30', '#17365c', '#e7a93a', '#17365c', '#f3e9d6'];

// receta: { colores[2–12] } — del fondo (primero) a la cumbre (último)
export function relieve(x, r, semilla, hoja) {
  const P = colores(r.colores, RELIEVE);
  const n = ruido(semilla), az = azar(semilla), gx = 186, gy = 264, v = new Float64Array(gx * gy), f = lerp(0.011, 0.017, az());
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const wx = n(i * f * 1.2 + 9, j * f * 1.2) * 26, wy = n(i * f * 1.2, j * f * 1.2 + 31) * 26;
    v[j * gx + i] = n((i + wx) * f, (j + wy) * f) + 0.42 * n((i + wx) * f * 2.1, (j + wy) * f * 2.1 + 50);
  }
  let a = Infinity, b = -Infinity;
  for (const k of v) { a = Math.min(a, k); b = Math.max(b, k); }
  const N = 30, k = hoja.s / 2;
  x.fillStyle = P[0]; x.fillRect(0, 0, A, H);
  x.save(); x.scale(A / (gx - 2), H / (gy - 2)); x.translate(-1, -1);
  contours().size([gx, gy]).thresholds(Array.from({ length: N }, (_, i) => a + (b - a) * (i + 0.5) / N))(v).forEach((m, i) => {
    x.beginPath();
    m.coordinates.forEach((po) => po.forEach((an) => { an.forEach(([px, py], q) => (q ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); }));
    x.save();
    x.shadowColor = 'rgba(0,0,0,.34)'; x.shadowBlur = 9 * k; x.shadowOffsetX = 4 * k; x.shadowOffsetY = 6 * k;
    x.fillStyle = escala(P, (i + 1) / N); x.fill('evenodd');
    x.restore();
    x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 0.16; x.stroke();
  });
  x.restore();
}

// receta: { plomo, vidrios[2–12] } — los vidrios van del centro de la luz hacia fuera
export function vitral(x, r, semilla) {
  const plomo = color(r.plomo, '#0d0d12'), vidrios = colores(r.vidrios, VIDRIOS);
  const az = azar(semilla), n = ruido(semilla);
  const cx = A * lerp(0.35, 0.65, az()), cy = H * lerp(0.26, 0.42, az());
  const pts = [];
  for (let k = 0; k < 460; k++) { const t = Math.sqrt(k / 460), an = k * 2.399963 + n(t * 3, 7) * 0.5, R = t * 1080; pts.push([cx + Math.cos(an) * R, cy + Math.sin(an) * R]); }
  const vo = Delaunay.from(pts).voronoi([-40, -40, A + 40, H + 40]);
  x.fillStyle = plomo; x.fillRect(0, 0, A, H);
  pts.forEach((p, i) => {
    const po = vo.cellPolygon(i); if (!po) return;
    const d = Math.hypot(p[0] - cx, p[1] - cy) / 900, g = n(p[0] * 0.006, p[1] * 0.006) * 0.28;
    const base = escala(vidrios, limitar(d + g + (az() - 0.5) * 0.14, 0, 1));
    const gr = x.createRadialGradient(p[0] - 8, p[1] - 10, 2, p[0], p[1], 62);
    gr.addColorStop(0, mezcla(base, '#ffffff', 0.3 + az() * 0.12)); gr.addColorStop(1, mezcla(base, '#000000', 0.1 + az() * 0.2));
    x.beginPath(); po.forEach(([a, b], k) => (k ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = gr; x.fill();
    x.lineJoin = 'round'; x.lineWidth = 5.4; x.strokeStyle = plomo; x.stroke();
  });
  // Filo de luz en el plomo
  pts.forEach((p, i) => {
    const po = vo.cellPolygon(i); if (!po) return;
    x.beginPath(); po.forEach(([a, b], k) => (k ? x.lineTo(a, b) : x.moveTo(a, b)));
    x.lineWidth = 0.9; x.strokeStyle = 'rgba(255,255,255,.2)'; x.stroke();
  });
}

// receta: { colores[2–12] } — se reparten al azar entre urdimbre y trama
export function tejido(x, r, semilla) {
  const P = colores(r.colores, TEJIDO);
  const az = azar(semilla), n = ruido(semilla), cols = [], fils = [];
  for (let w = -10; w < A + 20;) { const k = lerp(16, 62, az() * az()); cols.push([w, k, P[Math.floor(az() * P.length)]]); w += k; }
  for (let w = -10; w < H + 20;) { const k = lerp(16, 62, az() * az()); fils.push([w, k, P[Math.floor(az() * P.length)]]); w += k; }
  x.fillStyle = '#111'; x.fillRect(0, 0, A, H);
  const m = 1.1, paso = az() < 0.5 ? 3 : 4;
  cols.forEach(([X, w, a], i) => fils.forEach(([Y, h, b], j) => {
    const arriba = ((i + j) % paso) < paso / 2, col = arriba ? a : b, k = n(i * 0.31, j * 0.27) * 0.16;
    const g = arriba ? x.createLinearGradient(0, Y, 0, Y + h) : x.createLinearGradient(X, 0, X + w, 0);
    const o = mezcla(col, '#000000', 0.42), l = mezcla(col, '#ffffff', 0.1 + Math.max(0, k));
    g.addColorStop(0, o); g.addColorStop(0.24, col); g.addColorStop(0.5, l); g.addColorStop(0.76, col); g.addColorStop(1, o);
    x.fillStyle = g; x.fillRect(X + m, Y + m, w - 2 * m, h - 2 * m);
    x.globalAlpha = 0.1; x.strokeStyle = '#000'; x.lineWidth = 0.7;
    if (arriba) for (let q = X + 3; q < X + w; q += 4) { x.beginPath(); x.moveTo(q, Y); x.lineTo(q, Y + h); x.stroke(); }
    else for (let q = Y + 3; q < Y + h; q += 4) { x.beginPath(); x.moveTo(X, q); x.lineTo(X + w, q); x.stroke(); }
    x.globalAlpha = 1;
  }));
}
