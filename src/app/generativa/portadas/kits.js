// Kits «armar por partes» (ideas/piezas): fondos y piezas generados del elemento «lienzo».
// Portado de ideas/piezas/kits.js. Kits A «Taller de imprenta», B «Gabinete natural» y
// D «Pigmento y papel»; el kit C se descartó y no tiene nada aquí.
//
// pintarKit(motor, canvas, receta, semilla, { anchoPx, altoPx, urlArte, calidadArte })
//   Pinta el motor en el canvas al tamaño pedido y devuelve true si salió bien. Nunca lanza: si algo
//   falla, el fondo sale liso (receta.base, papel o fondo) y la pieza, transparente.
//   - Fondos: se dibujan en unidades de portada (740 × 1050, como el muestrario) y se escalan; si
//     la caja no tiene la proporción de la portada, el dibujo la cubre centrado (como «cover»).
//   - Piezas (pincel, rasgado, mancha): se dibujan en su propia caja (la de la lista PIEZAS) y se
//     estiran a la caja del elemento, como las formas. Su fondo es transparente.
//   Todo el azar sale de la semilla, así que la misma receta y semilla dan el mismo dibujo en la
//   miniatura, en la mesa (~1100 px de ancho) y en la imprenta (1800 px por ancho de portada).
//
// Motores y receta (los colores van como #rrggbb; lo que falta o no vale toma el valor de siempre):
//   kit.verjurado  { base }                         papel verjurado: corondeles y puntizones
//   kit.tela       { base }                         tela de encuadernar: trama fina
//   kit.papel      { base, fuerza? }                papel liso con grano (fuerza 0–3)
//   kit.curvas     { papel, tinta, n? }             curvas de nivel (d3-contour), n = 8–60 líneas
//   kit.marmoleado { colores[2–9], veta, gotas?, peine? }
//                                                   marmoleado de cubeta: el primer color es el baño
//   kit.acuarela   { papel, colores[1–6] }          manchas de acuarela que sangran (p5.brush)
//   kit.grano      { fondo, colores[2–7], forma?, suave?, inten?, ruido?, cuadro? }
//                                                   degradado con grano (Paper Shaders, familia luz)
//   kit.pincel     { color, opacidad? }             trazo de pincel (caja 200 × 44)
//   kit.rasgado    { color, sombra? }               papel rasgado con sombra (caja 100 × 60)
//   kit.mancha     { color, opacidad? }             mancha de tinta (caja 100 × 100)

import { A, H, azar, ruido, lerp, color, colores, numero, opcion, lienzo2d, soltar } from './util.js';

const FONDOS = {
  'kit.verjurado': verjurado,
  'kit.tela': tela,
  'kit.papel': papel,
  'kit.curvas': curvas,
  'kit.marmoleado': marmoleado,
  'kit.acuarela': acuarela,
  'kit.grano': grano
};
// Piezas: [función, ancho y alto de su caja]
const PIEZAS = {
  'kit.pincel': [pincel, 200, 44],
  'kit.rasgado': [rasgado, 100, 60],
  'kit.mancha': [mancha, 100, 100]
};

export const MOTORES_KIT = [...Object.keys(FONDOS), ...Object.keys(PIEZAS)];

// Límite de un canvas en iPhone (≈ 16,7 Mpx); por encima se pinta más pequeño y se avisa
const MAX_PIXELES = 16_000_000;
const turnos = new WeakMap();

export async function pintarKit(motor, canvas, receta, semilla, { anchoPx, altoPx } = {}) {
  const turno = (turnos.get(canvas) || 0) + 1;
  turnos.set(canvas, turno);
  const r = receta && typeof receta === 'object' && !Array.isArray(receta) ? receta : {};
  const s = (Number(semilla) || 0) >>> 0;
  const pieza = Object.hasOwn(PIEZAS, motor);
  // La pieza deja ver lo de debajo: el canvas no lleva color de fondo
  if (pieza && canvas.style) canvas.style.background = 'transparent';
  let ancho = Math.max(1, Math.round(Number(anchoPx) || 300));
  let alto = Math.max(1, Math.round(Number(altoPx) || 426));
  if (ancho * alto > MAX_PIXELES) {
    const k = Math.sqrt(MAX_PIXELES / (ancho * alto));
    console.warn(`[kit] ${ancho} × ${alto} px es demasiado; se pinta a ${Math.floor(ancho * k)} × ${Math.floor(alto * k)}.`);
    ancho = Math.floor(ancho * k);
    alto = Math.floor(alto * k);
  }
  let hecho = null;
  try {
    const [c, ctx] = lienzo2d(ancho, alto);
    if (pieza) {
      const [f, w, h] = PIEZAS[motor];
      ctx.setTransform(ancho / w, 0, 0, alto / h, 0, 0);
      await f(ctx, r, s, { kx: ancho / w, ky: alto / h });
    } else if (Object.hasOwn(FONDOS, motor)) {
      const k = Math.max(ancho / A, alto / H);
      ctx.setTransform(k, 0, 0, k, (ancho - A * k) / 2, (alto - H * k) / 2);
      // hoja: la portada entera a esta escala (puede sobresalir de la caja), como en registro.js
      await FONDOS[motor](ctx, r, s, { s: k, ancho: Math.round(A * k), alto: Math.round(H * k) });
    } else {
      throw new Error('el motor no existe');
    }
    hecho = c;
  } catch (e) {
    console.warn(`[kit] No se pudo pintar «${motor}»: ${e && e.message ? e.message : e}. ${pieza ? 'Se deja vacío' : 'Se pinta liso'}.`);
  }
  // Si mientras tanto se pidió otra pintura del mismo canvas, esta ya no vale
  if (turnos.get(canvas) !== turno) { soltar(hecho); return false; }
  canvas.width = ancho;
  canvas.height = alto;
  const x = canvas.getContext('2d');
  x.clearRect(0, 0, ancho, alto);
  if (hecho) {
    x.drawImage(hecho, 0, 0);
    soltar(hecho);
    return true;
  }
  if (!pieza) {
    x.fillStyle = color(r.base, color(r.papel, color(r.fondo, Array.isArray(r.colores) ? color(r.colores[0], '#dddddd') : '#dddddd')));
    x.fillRect(0, 0, ancho, alto);
  }
  return false;
}

// ---------- Papel ----------

// Motas claras y oscuras sobre el papel, en unidades de portada
function granoPapel(x, s, fuerza = 1) {
  const r = azar(s);
  for (let i = 0; i < 9000 * fuerza; i++) {
    x.fillStyle = r() < 0.5 ? `rgba(0,0,0,${0.025 + r() * 0.04})` : `rgba(255,255,255,${0.05 + r() * 0.06})`;
    x.fillRect(r() * A, r() * H, 0.6 + r(), 0.6 + r());
  }
}

function liso(x, base) {
  x.fillStyle = base;
  x.fillRect(0, 0, A, H);
}

function verjurado(x, r, s) {
  liso(x, color(r.base, '#efe5cf'));
  x.strokeStyle = 'rgba(80,60,30,.05)';
  x.lineWidth = 0.5;
  for (let y = 0; y < H; y += 3.1) { x.beginPath(); x.moveTo(0, y); x.lineTo(A, y); x.stroke(); }
  x.strokeStyle = 'rgba(80,60,30,.07)';
  x.lineWidth = 1.1;
  for (let X = 24; X < A; X += 64) { x.beginPath(); x.moveTo(X, 0); x.lineTo(X, H); x.stroke(); }
  granoPapel(x, s);
}

function tela(x, r, s) {
  const a = azar(s);
  liso(x, color(r.base, '#24342c'));
  for (let y = 0; y < H; y += 1.6) { x.fillStyle = `rgba(0,0,0,${0.03 + a() * 0.05})`; x.fillRect(0, y, A, 0.5); }
  for (let X = 0; X < A; X += 1.6) { x.fillStyle = `rgba(255,255,255,${0.02 + a() * 0.035})`; x.fillRect(X, 0, 0.5, H); }
  granoPapel(x, s, 0.6);
}

function papel(x, r, s) {
  liso(x, color(r.base, '#efe8d8'));
  granoPapel(x, s, numero(r.fuerza, 1, 0, 3));
}

// ---------- Curvas de nivel ----------
// Campo de ruido deformado en una rejilla de 150 × 214 y sus isolíneas con d3-contour
async function curvas(x, r, s) {
  const { contours } = await import('d3-contour');
  const nz = ruido(s), a = azar(s), gx = 150, gy = 214, v = new Float64Array(gx * gy), f = lerp(0.012, 0.018, a());
  const n = Math.round(numero(r.n, 26, 8, 60));
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const wx = nz(i * f + 9, j * f) * 18, wy = nz(i * f, j * f + 31) * 18;
    v[j * gx + i] = nz((i + wx) * f, (j + wy) * f) + 0.45 * nz((i + wx) * f * 2.2, (j + wy) * f * 2.2 + 50);
  }
  let lo = Infinity, hi = -Infinity;
  for (const k of v) { lo = Math.min(lo, k); hi = Math.max(hi, k); }
  liso(x, color(r.papel, '#ece6d6'));
  granoPapel(x, s, 0.7);
  x.save();
  x.scale(A / (gx - 2), H / (gy - 2));
  x.translate(-1, -1);
  x.strokeStyle = color(r.tinta, '#7a5f40');
  contours().size([gx, gy]).thresholds(Array.from({ length: n }, (_, i) => lo + (hi - lo) * (i + 0.5) / n))(v).forEach((m, i) => {
    x.beginPath();
    m.coordinates.forEach((po) => po.forEach((an) => { an.forEach(([px, py], k) => (k ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); }));
    x.globalAlpha = i % 5 === 0 ? 0.55 : 0.3;
    x.lineWidth = i % 5 === 0 ? 0.32 : 0.18;
    x.stroke();
  });
  x.restore();
}

// ---------- Marmoleado ----------
// Como en la cubeta: cada gota de tinta empuja a las anteriores y luego, si se pide, un peine las
// arrastra (ecuaciones de marmoleado de Aubrey Jaffer: gota p' = c + (p − c)·√(1 + r²/|p − c|²);
// peine p' = p + z·u^d·M). Son polígonos, así que el dibujo no depende de la resolución.
function marmoleado(x, r, s) {
  const cs = colores(r.colores, ['#e9dfc8', '#1f3150', '#3d5d86', '#e9dfc8', '#b4552f', '#1f3150', '#d9c9a3'], 9);
  const a = azar(s), N = 220, G = [], gotas = Math.round(numero(r.gotas, 210, 20, 320));
  for (let k = 0; k < gotas; k++) {
    const cx = lerp(-40, A + 40, a()), cy = lerp(-40, H + 40, a()), R = lerp(16, 58, a()), R2 = R * R;
    for (const g of G) for (const p of g.pts) {
      const dx = p[0] - cx, dy = p[1] - cy, f = Math.sqrt(1 + R2 / (dx * dx + dy * dy || 1e-6));
      p[0] = cx + dx * f;
      p[1] = cy + dy * f;
    }
    const pts = [];
    for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2; pts.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R]); }
    G.push({ col: cs[1 + (k % (cs.length - 1))], pts });
  }
  if (r.peine === true) {
    const paso = lerp(64, 84, a()), z = lerp(34, 50, a()), c = lerp(20, 28, a()), u = Math.pow(0.5, 1 / c);
    for (let L = paso / 2, k = 0; L < A + paso; L += paso, k++) {
      const sg = k % 2 ? 1 : -1;
      for (const g of G) for (const p of g.pts) { const d = Math.abs(p[0] - L); if (d <= c * 8) p[1] += z * sg * Math.pow(u, d); }
    }
  }
  liso(x, cs[0]);
  x.strokeStyle = color(r.veta, '#0f1520');
  x.lineWidth = 0.6;
  for (const g of G) {
    x.beginPath();
    g.pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
    x.closePath();
    x.fillStyle = g.col;
    x.fill();
    x.globalAlpha = 0.35;
    x.stroke();
    x.globalAlpha = 1;
  }
  granoPapel(x, s, 0.6);
}

// ---------- Acuarela (p5.brush, MIT) ----------
// p5.brush dibuja en un canvas WebGL2 propio. Se usa uno solo para todas las acuarelas (cada canvas
// nuevo sería otro contexto WebGL) y las pinturas van de una en una porque la librería es global.
let pincelGL = null;
let colaAcuarela = Promise.resolve();
function acuarela(x, r, s, hoja) {
  const trabajo = colaAcuarela.then(() => pintarAcuarela(x, r, s, hoja));
  colaAcuarela = trabajo.catch(() => {});
  return trabajo;
}
async function pintarAcuarela(x, r, s, hoja) {
  const B = await import('p5.brush/standalone');
  const fondo = color(r.papel, '#f4eee1');
  const cs = Array.isArray(r.colores) ? r.colores.map((c) => color(c, '')).filter(Boolean).slice(0, 6) : [];
  const tintas = cs.length ? cs : ['#8fb0cf', '#2f4a6d', '#b7cbdb'];
  if (!pincelGL) pincelGL = document.createElement('canvas');
  // La portada entera a la escala pedida; el dibujo va en unidades de portada
  pincelGL.width = Math.max(1, hoja.ancho);
  pincelGL.height = Math.max(1, hoja.alto);
  B.load(pincelGL);
  B.angleMode(B.DEGREES);
  const a = azar(s), n = ruido(s);
  B.seed(s);
  B.noiseSeed(s);
  B.clear(fondo);
  B.push();
  B.translate(-pincelGL.width / 2, -pincelGL.height / 2);
  B.scale(hoja.s);
  B.noStroke();
  for (let k = 0; k < 7; k++) {
    const cx = lerp(-40, A + 40, a()), cy = lerp(-40, H + 40, a()), R = lerp(170, 360, a()), pts = [];
    for (let g = 0; g < 360; g += 24) {
      const t = (g * Math.PI) / 180;
      const q = R * (0.7 + 0.45 * (n(Math.cos(t) * 1.3 + k, Math.sin(t) * 1.3) * 0.5 + 0.5));
      pts.push([cx + Math.cos(t) * q, cy + Math.sin(t) * q]);
    }
    B.fill(tintas[k % tintas.length], lerp(70, 135, a()));
    B.fillBleed(lerp(0.18, 0.32, a()), 'out');
    B.fillTexture(0.6, 0.7);
    B.polygon(pts);
    B.render();
  }
  B.pop();
  B.render();
  x.drawImage(pincelGL, 0, 0, A, H);
}

// ---------- Grano (Paper Shaders, familia luz) ----------
// Degradado con grano en las esquinas, como «Grano» del muestrario. Sin receta.cuadro, la semilla
// elige el fotograma, así cada semilla da otra versión.
async function grano(x, r, s, hoja) {
  const luz = await import('./luz.js');
  await luz.grano(x, {
    fondo: color(r.fondo, '#f1e9da'),
    colores: colores(r.colores, ['#c0563f', '#d9a441', '#2f4a6d'], 7),
    forma: opcion(r.forma, ['corners', 'wave', 'dots', 'truchet', 'ripple', 'blob', 'sphere'], 'corners'),
    suave: numero(r.suave, 0.6, 0, 1),
    inten: numero(r.inten, 0.45, 0, 1),
    ruido: numero(r.ruido, 0.42, 0, 1),
    tam: { u_scale: 1 },
    ...(typeof r.cuadro === 'number' ? { cuadro: r.cuadro } : {})
  }, s, hoja);
}

// ---------- Piezas de trazo irregular ----------

function poligono(x, pts) {
  x.beginPath();
  pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
  x.closePath();
}

// Trazo de pincel: un borde de arriba y otro de abajo que se ensanchan y se afinan
function pincel(x, r, s) {
  const a = azar(s), n = ruido(s), arriba = [], abajo = [], N = 60;
  for (let i = 0; i <= N; i++) {
    const t = i / N, px = 4 + t * 192, py = 22 + n(t * 2.5, 3) * 7;
    const w = (Math.sin(Math.PI * Math.min(1, t * 1.12)) ** 0.45) * (14 + n(t * 6, 9) * 3.5) + 1.5;
    arriba.push([px, py - w + (a() - 0.5) * 1.4]);
    abajo.unshift([px + (a() - 0.5), py + w + (a() - 0.5) * 1.8]);
  }
  x.globalAlpha = numero(r.opacidad, 0.92, 0.05, 1);
  x.fillStyle = color(r.color, '#2f4a6d');
  poligono(x, [...arriba, ...abajo]);
  x.fill();
}

// Papel rasgado: rectángulo de bordes temblorosos con una sombra corta
function rasgado(x, r, s, { ky }) {
  const a = azar(s), P = [];
  const lado = (x0, y0, x1, y1, m) => {
    for (let i = 0; i <= m; i++) {
      const t = i / m;
      P.push([x0 + (x1 - x0) * t + (y0 === y1 ? 0 : (a() - 0.5) * 2.6), y0 + (y1 - y0) * t + (y0 === y1 ? (a() - 0.5) * 2.6 : 0)]);
    }
  };
  lado(4, 4, 96, 4, 34); lado(96, 4, 96, 56, 20); lado(96, 56, 4, 56, 34); lado(4, 56, 4, 4, 20);
  // La sombra del canvas va en píxeles: se escala con la caja
  x.shadowColor = `rgba(0,0,0,${numero(r.sombra, 0.28, 0, 1)})`;
  x.shadowBlur = 2.2 * ky;
  x.shadowOffsetY = 1.2 * ky;
  x.fillStyle = color(r.color, '#f6f0e2');
  poligono(x, P);
  x.fill();
}

// Mancha de tinta: un círculo deformado por ruido fractal, como la gota que se extiende en el papel
function mancha(x, r, s) {
  const n = ruido(s), m = ruido(s + 101), N = 720, pts = [];
  const fbm = (f, X, Y) => f(X, Y) + 0.5 * f(X * 2.1 + 17, Y * 2.1) + 0.25 * f(X * 4.3, Y * 4.3 + 29);
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2, px = 50 + Math.cos(t) * 38, py = 50 + Math.sin(t) * 38;
    pts.push([px + fbm(n, px * 0.035, py * 0.035) * 6, py + fbm(m, px * 0.035, py * 0.035) * 6]);
  }
  x.globalAlpha = numero(r.opacidad, 0.9, 0.05, 1);
  x.fillStyle = color(r.color, '#1d2533');
  poligono(x, pts);
  x.fill();
}
