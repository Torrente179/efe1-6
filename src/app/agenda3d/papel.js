// Física de una hoja de papel: una rejilla de masas que no se estira, se dobla con la rigidez del
// papel de verdad, pesa, arrastra aire y choca con las pilas. Se resuelve por posiciones (XPBD) en
// subpasos cortos. No hay animaciones grabadas: la curva sale de dónde se agarra y cómo se mueve.
//
// Números de partida (papel de 100 g/m², 0,128 mm):
//   rigidez a la flexión  D = E·h³/12 ≈ 5·10⁻⁴ N·m, con E ≈ 3 GPa
//   aire que arrastra     una hoja de 15 cm mueve consigo ≈ 0,14 kg/m² de aire, más que lo que
//                         pesa ella (0,1): por eso cae a menos de la mitad de la gravedad
//   freno del aire        ½·ρ·Cd·v², solo en la dirección perpendicular al papel
import { ANCHO, ALTO, clamp } from './forma.js';

export const NC = 18;                 // columnas: del lomo (0) al canto (NC)
export const NF = 12;                 // filas: de la cabeza (0) al pie (NF)
const NCOL = NC + 1, NFIL = NF + 1, NP = NCOL * NFIL;
const DS = ANCHO / NC, DZ = ALTO / NF, DD = Math.hypot(DS, DZ);
const SUB = 12;                       // subpasos por cada 1/60 s
export const SUELO0 = -190, SUELON = 381;   // tabla de alturas de lo que hay debajo: un valor por milímetro
const HUELGO = 0.12;

export const idx = (f, c) => f * NCOL + c;

// constantes del papel según su gramaje (g/m²) y calibre (mm)
export function constantesPapel({ gramaje = 100, calibre = 0.128 } = {}) {
  const D = 3e9 * Math.pow(calibre / 1000, 3) / 12;                 // N·m
  const propia = gramaje / 1000, total = propia + 0.14;             // kg/m² sin y con el aire arrastrado
  const m = (v) => v / 1000;
  return {
    g: 9810 * propia / total,                                      // mm/s²
    aire: 0.72 / total / 1000,                                     // 1/mm: a = aire·v²
    flexS: 2.4 * D / total / Math.pow(m(DS), 4),                   // 1/s²; la rejilla gruesa ablanda, se compensa
    flexZ: 14 * D / total / Math.pow(m(DZ), 4)
  };
}

const alto = (t, x) => {
  const u = x - SUELO0;
  if (u <= 0) return t[0];
  if (u >= SUELON - 1) return t[SUELON - 1];
  const i = u | 0;
  return t[i] + (t[i + 1] - t[i]) * (u - i);
};

export class Hoja {
  constructor() {
    this.p = new Float32Array(NP * 3);
    this.q = new Float32Array(NP * 3);     // posición anterior
    this.v = new Float32Array(NP * 3);
    this.nor = new Float32Array(NP * 3);
    this.agarre = null;                    // { f, c, x, y, z }: adónde lleva la mano ese punto
    this.quieta = 0;
  }

  // Coloca la hoja sobre una curva de reposo (función s → [x, y]) y sin velocidad
  poner(punto) {
    const o = [0, 0];
    for (let c = 0; c < NCOL; c++) {
      punto(c * DS, o);
      for (let f = 0; f < NFIL; f++) {
        const k = idx(f, c) * 3;
        this.p[k] = o[0]; this.p[k + 1] = o[1]; this.p[k + 2] = f * DZ - ALTO / 2;
      }
    }
    this.v.fill(0); this.q.set(this.p); this.quieta = 0;
  }

  // Cuánto ha pasado: 0 en la pila derecha, 1 en la izquierda (por el ángulo del canto)
  avance(bx, by) {
    let x = 0, y = 0;
    for (let f = 0; f < NFIL; f++) { const k = idx(f, NC) * 3; x += this.p[k]; y += this.p[k + 1]; }
    const a = Math.atan2(Math.max(0, y / NFIL - by), x / NFIL - bx) / Math.PI;
    return clamp(a);
  }

  normales() {
    const { p, nor } = this;
    for (let f = 0; f < NFIL; f++) for (let c = 0; c < NCOL; c++) {
      const a = idx(f, Math.max(0, c - 1)) * 3, b = idx(f, Math.min(NC, c + 1)) * 3;
      const d = idx(Math.max(0, f - 1), c) * 3, e = idx(Math.min(NF, f + 1), c) * 3, k = idx(f, c) * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const wx = p[e] - p[d], wy = p[e + 1] - p[d + 1], wz = p[e + 2] - p[d + 2];
      let nx = wy * uz - wz * uy, ny = wz * ux - wx * uz, nz = wx * uy - wy * ux;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[k] = nx / l; nor[k + 1] = ny / l; nor[k + 2] = nz / l;
    }
  }

  /**
   * Avanza dt segundos.
   * E = { bx, by: bisagra, nx, ny: hacia dónde sale el papel, suelo: tabla de alturas (Float32Array de SUELON), K }
   */
  paso(dt, E) {
    const n = Math.max(4, Math.round(SUB * dt * 60)), h = dt / n, { p, q, v, nor } = this, { K, suelo } = E;
    this.normales();
    const aS = 1 / (K.flexS * h * h), aZ = 1 / (K.flexZ * h * h);
    const A = this.agarre;
    for (let s = 0; s < n; s++) {
      for (let k = 0; k < NP; k++) {
        const i = k * 3;
        if (k % NCOL === 0) {                    // cosida al lomo
          p[i] = E.bx; p[i + 1] = E.by; q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
          continue;
        }
        let vx = v[i], vy = v[i + 1] - K.g * h, vz = v[i + 2];
        // el aire frena solo lo que el papel se mueve de plano, y hace colchón cerca de la pila
        const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2];
        const vn = vx * nx + vy * ny + vz * nz;
        const hueco = Math.max(0, p[i + 1] - alto(suelo, p[i]));
        const colchon = vy < 0 && hueco < 40 ? 26 / (hueco + 1.4) : 0;
        const freno = 1 - 1 / (1 + (K.aire * Math.abs(vn) + colchon + 0.5) * h);
        vx -= vn * nx * freno; vy -= vn * ny * freno; vz -= vn * nz * freno;
        const roce = 1 - 0.6 * h; vx *= roce; vy *= roce; vz *= roce;
        q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
        p[i] += vx * h; p[i + 1] += vy * h; p[i + 2] += vz * h;
      }
      // sale del canto hacia (nx, ny), sin fuerza: el pliegue cede
      for (let f = 0; f < NFIL; f++) {
        const i = idx(f, 1) * 3;
        p[i] += (E.bx + E.nx * DS - p[i]) * 0.02; p[i + 1] += (E.by + E.ny * DS - p[i + 1]) * 0.02;
      }
      if (A) this.#mano(A);
      // flexión a lo largo de la hoja y a lo alto
      for (let f = 0; f < NFIL; f++) for (let c = 1; c < NC; c++) this.#doblar(idx(f, c - 1), idx(f, c), idx(f, c + 1), aS, c === 1);
      for (let c = 1; c < NCOL; c++) for (let f = 1; f < NF; f++) this.#doblar(idx(f - 1, c), idx(f, c), idx(f + 1, c), aZ, false);
      // el papel no se estira: primero a lo alto y en diagonal, y al final del lomo hacia fuera
      for (let c = 1; c < NCOL; c++) for (let f = 0; f < NF; f++) this.#unir(idx(f, c), idx(f + 1, c), DZ);
      for (let f = 0; f < NF; f++) for (let c = 0; c < NC; c++) { this.#unir(idx(f, c), idx(f + 1, c + 1), DD); this.#unir(idx(f + 1, c), idx(f, c + 1), DD); }
      for (let r = 0; r < 2; r++) for (let f = 0; f < NFIL; f++) for (let c = 0; c < NC; c++) this.#unir(idx(f, c), idx(f, c + 1), DS);
      // nada atraviesa la pila
      for (let k = 0; k < NP; k++) {
        if (k % NCOL < 2) continue;
        const i = k * 3, piso = alto(suelo, p[i]) + HUELGO;
        if (p[i + 1] < piso) { p[i + 1] = piso; p[i] += (q[i] - p[i]) * 0.12; p[i + 2] += (q[i + 2] - p[i + 2]) * 0.12; }
      }
      const inv = 1 / h;
      for (let k = 0; k < NP; k++) {
        const i = k * 3;
        let vx = (p[i] - q[i]) * inv, vy = (p[i + 1] - q[i + 1]) * inv, vz = (p[i + 2] - q[i + 2]) * inv;
        const l = vx * vx + vy * vy + vz * vz;
        if (l > 3.6e7) { const m = 6000 / Math.sqrt(l); vx *= m; vy *= m; vz *= m; }
        v[i] = vx; v[i + 1] = vy; v[i + 2] = vz;
      }
    }
  }

  #mano(A) {
    // los dedos sujetan una zona pequeña, no un punto
    for (let df = -1; df <= 1; df++) for (let dc = -1; dc <= 1; dc++) {
      const f = A.f + df, c = A.c + dc;
      if (f < 0 || f > NF || c < 1 || c > NC) continue;
      const i = idx(f, c) * 3, p = this.p, fuerza = df || dc ? 0.02 : 0.45;
      if (df || dc) {
        // los vecinos solo siguen a la mano; la hoja ya los lleva a su distancia
        const j = idx(A.f, A.c) * 3;
        p[i + 1] += (p[j + 1] - p[i + 1]) * fuerza;
      } else {
        p[i] += (A.x - p[i]) * fuerza; p[i + 1] += (A.y - p[i + 1]) * fuerza; p[i + 2] += (A.z - p[i + 2]) * fuerza;
      }
    }
  }

  #unir(a, b, largo) {
    const p = this.p, i = a * 3, j = b * 3;
    const dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    const wa = a % NCOL === 0 ? 0 : 1, wb = b % NCOL === 0 ? 0 : 1;
    if (wa + wb === 0) return;
    const e = (l - largo) / l / (wa + wb);
    p[i] += dx * e * wa; p[i + 1] += dy * e * wa; p[i + 2] += dz * e * wa;
    p[j] -= dx * e * wb; p[j + 1] -= dy * e * wb; p[j + 2] -= dz * e * wb;
  }

  #doblar(a, b, c, alfa, fija) {
    const p = this.p, i = a * 3, j = b * 3, k = c * 3;
    const wa = fija ? 0 : 1, den = 1 / (wa + 5 + alfa);
    for (let e = 0; e < 3; e++) {
      const d = (p[i + e] - 2 * p[j + e] + p[k + e]) * den;
      p[i + e] -= d * wa; p[j + e] += 2 * d; p[k + e] -= d;
    }
  }

  // Lejanía máxima a una curva de reposo y rapidez media, para saber cuándo ya se posó
  medir(punto) {
    let lejos = 0, rapida = 0; const o = [0, 0];
    for (let c = 1; c < NCOL; c += 1) {
      punto(c * DS, o);
      for (let f = 0; f < NFIL; f += 3) {
        const i = idx(f, c) * 3;
        lejos = Math.max(lejos, Math.hypot(this.p[i] - o[0], this.p[i + 1] - o[1]));
        rapida += Math.hypot(this.v[i], this.v[i + 1], this.v[i + 2]);
      }
    }
    return { lejos, rapida: rapida / (NC * (Math.floor(NF / 3) + 1)) };
  }

  /** Punto (x, y, z) de la hoja en s ∈ [0, W], z ∈ [−H/2, H/2]: interpolación suave de la rejilla */
  punto(s, z, out) {
    const u = clamp(s / DS, 0, NC), w = clamp((z + ALTO / 2) / DZ, 0, NF);
    const c = Math.min(NC - 1, Math.floor(u)), f = Math.min(NF - 1, Math.floor(w));
    pesos(u - c, _wu); pesos(w - f, _ww);
    let x = 0, y = 0, zz = 0;
    const p = this.p;
    for (let a = 0; a < 4; a++) {
      const ff = f + a - 1;
      for (let b = 0; b < 4; b++) {
        const cc = c + b - 1, m = _ww[a] * _wu[b];
        // fuera de la rejilla se prolonga la recta de los dos últimos puntos
        const f0 = clamp(ff, 0, NF), c0 = clamp(cc, 0, NC);
        const i = idx(f0, c0) * 3;
        let px = p[i], py = p[i + 1], pz = p[i + 2];
        if (ff !== f0) { const j = idx(ff < 0 ? 1 : NF - 1, c0) * 3; px = 2 * px - p[j]; py = 2 * py - p[j + 1]; pz = 2 * pz - p[j + 2]; }
        if (cc !== c0) { const j = idx(f0, cc < 0 ? 1 : NC - 1) * 3; px += p[i] - p[j]; py += p[i + 1] - p[j + 1]; pz += p[i + 2] - p[j + 2]; }
        x += px * m; y += py * m; zz += pz * m;
      }
    }
    out[0] = x; out[1] = y; out[2] = zz;
    return out;
  }
}
const _wu = new Float32Array(4), _ww = new Float32Array(4);
function pesos(t, w) {
  const t2 = t * t, t3 = t2 * t;
  w[0] = -0.5 * t3 + t2 - 0.5 * t; w[1] = 1.5 * t3 - 2.5 * t2 + 1; w[2] = -1.5 * t3 + 2 * t2 + 0.5 * t; w[3] = 0.5 * t3 - 0.5 * t2;
}

/** Dos hojas en el aire no se cruzan: `a` va por delante (más a la izquierda) de `b` */
export function separar(a, b, bx, by) {
  const A = a.p, B = b.p;
  for (let k = 0; k < NP; k++) {
    if (k % NCOL < 2) continue;
    const i = k * 3;
    const ax = A[i] - bx, ay = A[i + 1] - by, cx = B[i] - bx, cy = B[i + 1] - by;
    const r = Math.max(8, Math.hypot(cx, cy)), falta = 0.6 - (cx * ay - cy * ax) / r;
    if (falta <= 0) continue;
    const e = Math.min(6, falta) * 0.5, px = -cy / r, py = cx / r;
    A[i] += px * e; A[i + 1] += py * e; B[i] -= px * e; B[i + 1] -= py * e;
  }
}

/** Camino de la mano al pasar una hoja sola (botones, teclado, un toque). t ∈ [0, 1] */
export function caminoMano(t, signo, r, bx, by, out) {
  const a = Math.PI * t;
  out[0] = bx + signo * r * Math.cos(a) * (1 - 0.07 * Math.sin(a));
  out[1] = by + r * 0.72 * Math.pow(Math.sin(a), 0.85) + 0.4;
  return out;
}
