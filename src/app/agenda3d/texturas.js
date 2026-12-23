// Texturas hechas por código: trama de la tela, grano del cuero, fibra del papel,
// el estampado (oro, plata, tinta blanca o relieve en seco) y las páginas impresas.
// Nada se descarga: todo sale de estas funciones.
import * as THREE from 'three';
import ajustesAgenda from '../../contenido/agenda.json';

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

// ---------- páginas impresas ----------
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const may = (s) => s[0].toUpperCase() + s.slice(1);
const ANIO = ajustesAgenda.anio || 2027;
const diasDelMes = (m) => new Date(ANIO, m + 1, 0).getDate();
const primerDia = (m) => (new Date(ANIO, m, 1).getDay() + 6) % 7; // 0 = lunes

export function dibujarPagina(tipo, { nombre, papel, tinta = '#2b2a27', linea = 'rgba(60,50,35,0.16)', esc = 7, anchoMm = 148, altoMm = 210 }) {
  const w = Math.round(anchoMm * esc), h = Math.round(altoMm * esc);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = papel; g.fillRect(0, 0, w, h);
  const mm = (v) => v * esc;
  const fuente = (peso, tam) => { g.font = `${peso} ${mm(tam)}px Archivo`; };
  g.fillStyle = tinta; g.strokeStyle = linea; g.lineWidth = Math.max(1, esc * 0.18);
  g.textBaseline = 'alphabetic';
  // márgenes: el lomo queda a la izquierda en las páginas impares y a la derecha en las pares
  const izq = tipo.lado === 'izq';
  const mExt = 12, mLomo = 16, mSup = 14, mInf = 16;
  const x0 = mm(izq ? mExt : mLomo), x1 = w - mm(izq ? mLomo : mExt);
  const y0 = mm(mSup), y1 = h - mm(mInf);
  const linea_ = (xa, ya, xb, yb) => { g.beginPath(); g.moveTo(xa, ya); g.lineTo(xb, yb); g.stroke(); };
  const renglones = (ya, yb, paso = 7) => { for (let y = ya + mm(paso); y < yb - 2; y += mm(paso)) linea_(x0, y, x1, y); };

  if (tipo.t === 'portadilla') {
    g.textAlign = 'center';
    fuente(600, 9); g.fillText(nombre, w / 2, h * 0.46);
    fuente(400, 4.2); g.fillStyle = 'rgba(43,42,39,0.7)'; g.fillText(`Agenda ${ANIO}`, w / 2, h * 0.46 + mm(9));
  } else if (tipo.t === 'anio') {
    g.textAlign = 'left';
    fuente(600, 6); g.fillText(String(ANIO), x0, y0 + mm(5));
    const meses = tipo.meses;
    const colW = (x1 - x0) / 2, filaH = (y1 - y0 - mm(16)) / 3;
    meses.forEach((m, k) => {
      const cx = x0 + (k % 2) * colW, cy = y0 + mm(16) + Math.floor(k / 2) * filaH;
      g.fillStyle = tinta; fuente(600, 3.4); g.textAlign = 'left';
      g.fillText(may(MESES[m]), cx, cy + mm(4));
      const celda = (colW - mm(6)) / 7;
      fuente(500, 2.2); g.fillStyle = 'rgba(43,42,39,0.55)'; g.textAlign = 'center';
      'LMMJVSD'.split('').forEach((d, i) => g.fillText(d, cx + celda * (i + 0.5), cy + mm(10)));
      fuente(400, 2.5); g.fillStyle = tinta;
      const p = primerDia(m);
      for (let d = 1; d <= diasDelMes(m); d++) {
        const pos = p + d - 1, col = pos % 7, fila = Math.floor(pos / 7);
        if (col === 6) g.fillStyle = 'rgba(43,42,39,0.5)'; else g.fillStyle = tinta;
        g.fillText(String(d), cx + celda * (col + 0.5), cy + mm(16) + fila * mm(5.4));
      }
    });
  } else if (tipo.t === 'mes') {
    const m = tipo.mes;
    g.textAlign = 'left'; g.fillStyle = tinta;
    fuente(600, 10); g.fillText(may(MESES[m]), x0, y0 + mm(9));
    fuente(400, 4); g.fillStyle = 'rgba(43,42,39,0.6)'; g.fillText(String(ANIO), x0, y0 + mm(15));
    const top = y0 + mm(24), celda = (x1 - x0) / 7, filas = 6, alto = (y1 - top - mm(6)) / filas;
    fuente(500, 2.4); g.textAlign = 'left';
    DIAS.forEach((d, i) => { g.fillStyle = 'rgba(43,42,39,0.55)'; g.fillText(d.slice(0, 3).toUpperCase(), x0 + celda * i + mm(1), top - mm(2)); });
    for (let f = 0; f <= filas; f++) linea_(x0, top + f * alto + mm(2), x1, top + f * alto + mm(2));
    for (let c = 1; c < 7; c++) linea_(x0 + c * celda, top + mm(2), x0 + c * celda, top + filas * alto + mm(2));
    fuente(500, 3.2);
    const p = primerDia(m);
    for (let d = 1; d <= diasDelMes(m); d++) {
      const pos = p + d - 1, col = pos % 7, fila = Math.floor(pos / 7);
      g.fillStyle = col === 6 ? 'rgba(43,42,39,0.5)' : tinta;
      g.fillText(String(d), x0 + col * celda + mm(1.4), top + fila * alto + mm(6.6));
    }
  } else if (tipo.t === 'notas') {
    g.textAlign = 'left'; g.fillStyle = tinta;
    fuente(600, 4.2); g.fillText(tipo.titulo, x0, y0 + mm(4));
    renglones(y0 + mm(8), y1, 7);
  } else if (tipo.t === 'semana') {
    const { inicio, dias } = tipo; // inicio: Date del lunes; dias: índices 0..6 de esta página
    g.textAlign = 'left';
    const lunes = new Date(inicio), domingo = new Date(inicio); domingo.setDate(domingo.getDate() + 6);
    fuente(600, 4.2); g.fillStyle = tinta;
    g.fillText(izq ? `Semana ${tipo.numero}` : `${lunes.getDate()}–${domingo.getDate()} de ${MESES[domingo.getMonth()]}`, x0, y0 + mm(4));
    const top = y0 + mm(9), n = dias.length + (tipo.notas ? 1 : 0), alto = (y1 - top) / n;
    dias.forEach((k, i) => {
      const d = new Date(inicio); d.setDate(d.getDate() + k);
      const yy = top + i * alto;
      linea_(x0, yy, x1, yy);
      fuente(600, 3.4); g.fillStyle = k === 6 ? 'rgba(43,42,39,0.55)' : tinta;
      g.fillText(String(d.getDate()), x0, yy + mm(5.6));
      fuente(400, 2.6); g.fillStyle = 'rgba(43,42,39,0.6)';
      g.fillText(DIAS[k], x0 + mm(8), yy + mm(5.4));
      const sub = g.strokeStyle; g.strokeStyle = 'rgba(60,50,35,0.09)';
      for (let y = yy + mm(13); y < yy + alto - mm(3); y += mm(6.5)) linea_(x0, y, x1, y);
      g.strokeStyle = sub;
    });
    if (tipo.notas) {
      const yy = top + dias.length * alto;
      linea_(x0, yy, x1, yy);
      fuente(500, 2.6); g.fillStyle = 'rgba(43,42,39,0.6)'; g.fillText('Notas', x0, yy + mm(5.4));
    }
  } else if (tipo.t === 'guarda') {
    // guarda lisa: solo el papel
  }
  // número de página
  if (tipo.num) {
    fuente(400, 2.4); g.fillStyle = 'rgba(43,42,39,0.5)';
    g.textAlign = izq ? 'left' : 'right';
    g.fillText(String(tipo.num), izq ? x0 : x1, h - mm(8));
  }
  return cv;
}

/**
 * Las 144 páginas de una agenda de muestra: portadilla, el año, y cada mes con su calendario, sus
 * notas y sus semanas. La página 1 va a la derecha, como en el libro impreso.
 */
export function paginasAgenda(total = 144) {
  const p = [{ t: 'portadilla' }, { t: 'anio', meses: [0, 1, 2, 3, 4, 5] }, { t: 'anio', meses: [6, 7, 8, 9, 10, 11] }];
  const lunes = new Date(ANIO, 0, 1);
  lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  let numero = 1;
  for (let mes = 0; mes < 12; mes++) {
    p.push({ t: 'mes', mes }, { t: 'notas', titulo: `${may(MESES[mes])} · notas` });
    // la semana va en el mes en que cae su domingo
    for (;;) {
      const domingo = new Date(lunes); domingo.setDate(domingo.getDate() + 6);
      if (domingo.getFullYear() > ANIO || domingo.getMonth() !== mes) break;
      p.push({ t: 'semana', numero, inicio: new Date(lunes), dias: [0, 1, 2] }, { t: 'semana', numero, inicio: new Date(lunes), dias: [3, 4, 5, 6] });
      lunes.setDate(lunes.getDate() + 7); numero++;
    }
  }
  while (p.length < total) p.push({ t: 'notas', titulo: 'Notas' });
  p.length = total;
  p.forEach((q, i) => { q.lado = i % 2 ? 'izq' : 'der'; if (i) q.num = i + 1; });
  p.anio = ANIO;
  return p;
}
