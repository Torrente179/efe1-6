// Texturas hechas por código: trama de la tela, grano del cuero, fibra del papel,
// y el estampado (oro, plata, tinta blanca o relieve en seco).
// Nada se descarga: todo sale de estas funciones.
import * as THREE from 'three';

// ---------- utilidades ----------
function azar(semilla) {
  let s = semilla >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const suave = (t) => t * t * (3 - 2 * t);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
// valores sRGB 0–255 tal cual (THREE.Color los pasaría a lineal y el lienzo saldría oscuro)

// Ruido de valor que se repite sin costuras: rejilla gx × gy dentro de una baldosa n × n
function ruidoBaldosa(n, gx, gy, semilla) {
  const r = azar(semilla);
  const rej = new Float32Array(gx * gy).map(() => r());
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * gy, y0 = Math.floor(fy), ty = suave(fy - y0);
    const ya = y0 % gy, yb = (y0 + 1) % gy;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * gx, x0 = Math.floor(fx), tx = suave(fx - x0);
      const xa = x0 % gx, xb = (x0 + 1) % gx;
      const a = rej[ya * gx + xa], b = rej[ya * gx + xb], c = rej[yb * gx + xa], d = rej[yb * gx + xb];
      out[y * n + x] = (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
    }
  }
  return out;
}

// Altura → mapa normal (convención OpenGL, fila 0 = v 0 en DataTexture). La altura va en el canal alfa.
function texturaDetalle(alt, n, fuerza) {
  const datos = new Uint8Array(n * n * 4);
  let min = Infinity, max = -Infinity;
  for (const v of alt) { if (v < min) min = v; if (v > max) max = v; }
  const rango = max - min || 1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = alt[y * n + ((x + 1) % n)] - alt[y * n + ((x - 1 + n) % n)];
      const dy = alt[((y + 1) % n) * n + x] - alt[((y - 1 + n) % n) * n + x];
      let nx = -dx * fuerza, ny = -dy * fuerza, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      datos[i * 4] = (nx * 0.5 + 0.5) * 255;
      datos[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      datos[i * 4 + 2] = (nz * 0.5 + 0.5) * 255;
      datos[i * 4 + 3] = ((alt[i] - min) / rango) * 255;
    }
  }
  const t = new THREE.DataTexture(datos, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

// ---------- tela de encuadernar: tafetán (un hilo arriba, uno abajo) ----------
// La baldosa mide `mm` milímetros y lleva `hilos` hilos por lado.
export function detalleTela({ n = 512, hilos = 18, semilla = 7 } = {}) {
  const r = azar(semilla);
  const grosUrd = Array.from({ length: hilos }, () => 0.78 + 0.22 * r());
  const grosTra = Array.from({ length: hilos }, () => 0.78 + 0.22 * r());
  const fibraU = ruidoBaldosa(n, hilos * 7, hilos, 11);   // fibras a lo largo de la urdimbre
  const fibraT = ruidoBaldosa(n, hilos, hilos * 7, 23);   // fibras a lo largo de la trama
  const nudos = ruidoBaldosa(n, 6, 6, 5);                 // irregularidad lenta del hilo
  const alt = new Float32Array(n * n);
  const p = n / hilos;
  const perfil = (a, g) => {
    const t = (a - 0.5) / g + 0.5;
    if (t <= 0 || t >= 1) return -1;
    return Math.sqrt(Math.sin(Math.PI * t));
  };
  for (let y = 0; y < n; y++) {
    const fy = y / p, j = Math.floor(fy) % hilos, ay = fy - Math.floor(fy);
    for (let x = 0; x < n; x++) {
      const fx = x / p, i = Math.floor(fx) % hilos, ax = fx - Math.floor(fx);
      const k = y * n + x;
      const ondU = 0.5 * Math.cos(Math.PI * (fy - 0.5 - i));
      const ondT = -0.5 * Math.cos(Math.PI * (fx - 0.5 - j));
      const pu = perfil(ax, grosUrd[i] * (0.9 + 0.2 * nudos[k]));
      const pt = perfil(ay, grosTra[j] * (0.9 + 0.2 * nudos[(k + n * 7) % (n * n)]));
      const hu = pu < 0 ? -1 : 0.42 * ondU + 0.58 * pu + 0.1 * (fibraU[k] - 0.5);
      const ht = pt < 0 ? -1 : 0.42 * ondT + 0.58 * pt + 0.1 * (fibraT[k] - 0.5);
      alt[k] = Math.max(hu, ht, -0.55);
    }
  }
  // la tela de encuadernar lleva apresto: suaviza un poco
  const suav = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += alt[((y + dy + n) % n) * n + ((x + dx + n) % n)];
    suav[y * n + x] = s / 9;
  }
  return texturaDetalle(suav, n, 3.2);
}

// ---------- cuero de grano fino: celdas redondeadas con pliegues ----------
export function detalleCuero({ n = 512, celdas = 44, semilla = 3 } = {}) {
  const r = azar(semilla);
  const pts = [];
  for (let j = 0; j < celdas; j++) for (let i = 0; i < celdas; i++) pts.push([(i + 0.15 + 0.7 * r()) / celdas, (j + 0.15 + 0.7 * r()) / celdas]);
  const fino = ruidoBaldosa(n, 64, 64, 17);
  const medio = ruidoBaldosa(n, 12, 12, 29);
  const alt = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = y / n, cj = Math.floor(v * celdas);
    for (let x = 0; x < n; x++) {
      const u = x / n, ci = Math.floor(u * celdas);
      let d1 = 9, d2 = 9;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const ii = (ci + di + celdas) % celdas, jj = (cj + dj + celdas) % celdas;
        const [px, py] = pts[jj * celdas + ii];
        let ddx = Math.abs(px - u), ddy = Math.abs(py - v);
        if (ddx > 0.5) ddx = 1 - ddx;
        if (ddy > 0.5) ddy = 1 - ddy;
        const d = Math.hypot(ddx, ddy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const borde = suave(clamp01((d2 - d1) * celdas * 1.5));
      const k = y * n + x;
      alt[k] = borde * (0.8 - 0.35 * d1 * celdas) + 0.18 * fino[k] + 0.35 * medio[k];
    }
  }
  return texturaDetalle(alt, n, 1.5);
}

// ---------- papel: fibra suave ----------
export function detallePapel({ n = 512, semilla = 9, fibra = false } = {}) {
  const a = ruidoBaldosa(n, 96, 96, semilla);
  const b = ruidoBaldosa(n, 24, 24, semilla + 1);
  const c = ruidoBaldosa(n, 160, 40, semilla + 2);
  const alt = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) alt[k] = 0.5 * a[k] + 0.35 * b[k] + (fibra ? 0.5 : 0.15) * c[k];
  return texturaDetalle(alt, n, fibra ? 1.4 : 0.8);
}

// Silueta blanca de la portada estampada: donde la mesa pinta algo (texto, forma, marco), oro;
// las fotos apagadas que la mesa enseña sobre tela no se estampan. `seco` (opcional) es la imagen de lo que
// va grabado en seco: queda en verde debajo del blanco, y el material de la tapa los lee por separado.
export function siluetaEstampado(imagen, seco = null) {
  if (seco) {
    const cv = siluetaEstampado(seco), g = cv.getContext('2d');
    g.globalCompositeOperation = 'source-in'; g.fillStyle = '#0f0'; g.fillRect(0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-over'; g.drawImage(siluetaEstampado(imagen), 0, 0);
    return cv;
  }
  const cv = document.createElement('canvas');
  cv.width = imagen.width; cv.height = imagen.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(imagen, 0, 0);
  const d = g.getImageData(0, 0, cv.width, cv.height);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3] / 255;
    const k = a <= 0.35 ? 0 : a >= 0.65 ? 1 : (a - 0.35) / 0.3;
    p[i] = p[i + 1] = p[i + 2] = 255;
    p[i + 3] = Math.round(k * 255);
  }
  g.putImageData(d, 0, 0);
  return cv;
}
