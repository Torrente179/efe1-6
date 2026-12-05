// Familia «tinta»: p5.brush 3.3.2 (MIT), versión independiente (WebGL2).
// Portado de ideas/colecciones/tinta.js. El muestrario pintaba en un lienzo de 1110 × 1575 px (la
// portada a 1,5) con scaleBrushes(3,4). Aquí el lienzo lógico es ese mismo y lo que cambia es la
// densidad de píxeles: p5.brush escala con ella el trazo, el sangrado y el grano del papel, así que
// sale el mismo dibujo a cualquier tamaño. p5.brush no baja de densidad 1: por debajo de 1110 px
// de ancho se pinta a 1 y se reduce al copiar.
//
// p5.brush guarda un único lienzo activo y su estado es global: cada pintura es síncrona de
// principio a fin (no hay await entre cargar el lienzo y copiar el resultado), así que dos portadas
// no se pueden mezclar.

import * as B from 'p5.brush/standalone';
import { A, H, azar, ruido, lerp, color, colores } from './util.js';

const ESC = 1.5;
const LW = A * ESC, LH = H * ESC;

let pincel = null;      // lienzo WebGL2 de p5.brush
let densidad = 0;
let escalado = false;   // scaleBrushes multiplica: solo una vez por carga del módulo

function soltarPincel() {
  if (!pincel) return;
  try { pincel.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* da igual */ }
  pincel.width = 1;
  pincel.height = 1;
  pincel = null;
}

function prepararPincel(d) {
  if (!pincel || densidad !== d) {
    soltarPincel();
    pincel = B.createCanvas(LW, LH, { pixelDensity: d, parent: null });
    densidad = d;
  } else B.load(pincel);
  B.angleMode(B.DEGREES);
  if (!escalado) { B.scaleBrushes(3.4); escalado = true; }
}

// Pinta con p5.brush en unidades de portada y deja el resultado en ctx
function hoja(ctx, fondo, semilla, h, dibujar) {
  // Densidad que da la portada a la escala pedida; el tope evita lienzos absurdos si alguien pide más
  const d = Math.min(4, Math.max(1, h.s / ESC));
  prepararPincel(d);
  try {
    B.seed(semilla);
    B.noiseSeed(semilla);
    B.clear(fondo);
    B.push();
    B.translate(-LW / 2, -LH / 2);
    B.scale(ESC);
    dibujar(azar(semilla), ruido(semilla));
    B.pop();
    B.render();
    ctx.drawImage(pincel, 0, 0, A, H);
  } finally {
    B.noFill(); B.noHatch(); B.noField(); B.noStroke();
  }
}

const CAPAS_MONTES = ['#8fb7c4', '#5d93a8', '#3a6f8a', '#27506d', '#1c3850', '#122636'];
const CAPAS_RETAZOS = ['#1d3fbb', '#e8452c', '#f3b61f', '#0d7a5f', '#111111', '#f08bb0'];
const CAPAS_CORRIENTE = ['#f2e4c9', '#e76f51', '#8ecae6', '#2a9d8f', '#f4a261'];

// receta: { fondo, sol, capas[2–12] }
export function montes(ctx, r, semilla, h) {
  const sol = color(r.sol, '#e8663c'), capas = colores(r.capas, CAPAS_MONTES);
  hoja(ctx, color(r.fondo, '#f6f1e6'), semilla, h, (az, n) => {
    B.noStroke();
    B.fill(sol, 150); B.fillBleed(0.12, 'out'); B.fillTexture(0.5, 0.5);
    B.circle(lerp(220, 520, az()), lerp(230, 330, az()), lerp(80, 125, az()));
    B.render();
    for (let k = 0; k < 6; k++) {
      const y0 = lerp(400, 960, k / 5), f = lerp(0.0032, 0.006, az()), am = lerp(150, 60, k / 5), z = az() * 90;
      const pts = [[-60, H + 60]];
      for (let x = -60; x <= A + 60; x += 34) pts.push([x, y0 + n(x * f + z, k * 7.3) * am + n(x * f * 3 + z, k * 3.1) * am * 0.28]);
      pts.push([A + 60, H + 60]);
      B.fill(capas[k % capas.length], lerp(95, 215, k / 5)); B.fillBleed(0.1 + az() * 0.06, 'out'); B.fillTexture(0.55, 0.65);
      B.polygon(pts); B.render();
    }
  });
}

// receta: { fondo, capas[2–12] }
export function retazos(ctx, r, semilla, h) {
  const capas = colores(r.capas, CAPAS_RETAZOS);
  hoja(ctx, color(r.fondo, '#f7f3ea'), semilla, h, (az) => {
    const cajas = [];
    const partir = (x, y, w, alto, d) => {
      if (d <= 0 || (w < 150 && alto < 150) || (d < 3 && az() < 0.14)) { cajas.push([x, y, w, alto]); return; }
      const q = lerp(0.34, 0.66, az());
      if (w > alto * 0.95) { partir(x, y, w * q, alto, d - 1); partir(x + w * q, y, w * (1 - q), alto, d - 1); } else { partir(x, y, w, alto * q, d - 1); partir(x, y + alto * q, w, alto * (1 - q), d - 1); }
    };
    partir(0, 0, A, H, 5);
    const ang = [0, 45, 90, 135, 22, 68];
    B.noStroke(); B.noFill();
    cajas.forEach(([x, y, w, alto], i) => {
      const c = capas[Math.floor(az() * capas.length)];
      const m = 3.5;
      if (az() < 0.34) { B.noHatch(); B.fill(c, 190); B.fillBleed(0.03, 'out'); B.fillTexture(0.35, 0.5); B.rect(x + m, y + m, w - 2 * m, alto - 2 * m); B.noFill(); }
      else { B.noFill(); B.hatchStyle(['crayon', 'pastel', 'cpencil', 'marker'][i % 4], c, i % 4 === 3 ? 1.1 : 1.5); B.hatch(lerp(7, 13, az()), ang[Math.floor(az() * 6)], { rand: 0.06, continuous: false, gradient: az() < 0.3 ? 0.25 : false }); B.rect(x + m, y + m, w - 2 * m, alto - 2 * m); }
    });
    B.render();
  });
}

// receta: { fondo, capas[2–12] }
export function corriente(ctx, r, semilla, h) {
  const capas = colores(r.capas, CAPAS_CORRIENTE);
  hoja(ctx, color(r.fondo, '#12203a'), semilla, h, (az, n) => {
    const f = lerp(0.0015, 0.0024, az()), z = az() * 40, base = az() * 180;
    const ang = (x, y) => (n(x * f + z, y * f) * 150 + base) * Math.PI / 180;
    // Semillas repartidas por toda la hoja; cada trazo crece en los dos sentidos del campo
    const cols = 11, filas = 15;
    for (let i = 0; i < cols * filas; i++) {
      const x0 = ((i % cols) + az()) * (A / cols), y0 = (Math.floor(i / cols) + az()) * (H / filas), mitad = (d) => {
        let x = x0, y = y0; const l = [];
        for (let k = 0; k < 9; k++) { const a = ang(x, y); x += d * Math.cos(a) * 27; y += d * Math.sin(a) * 27; l.push([x, y, 0.7 + az() * 0.4]); }
        return l;
      };
      const c = capas[Math.floor((n(x0 * 0.004 + 60, y0 * 0.004) * 0.5 + 0.5) * capas.length + az() * 1.4) % capas.length];
      B.set(['crayon', 'crayon', 'pastel'][Math.floor(az() * 3)], c, lerp(2.2, 4, az()));
      B.spline([...mitad(-1).reverse(), [x0, y0, 0.9], ...mitad(1)], 0.5);
    }
  });
}
