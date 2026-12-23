// Forma de la agenda: dónde está cada pieza según lo abierta que esté la tapa y cuántas hojas
// hayan pasado al lado izquierdo. Solo cuentas, en milímetros y sin three.js.
//
// Ejes: x va del lomo al canto delantero, y sube, z va de la cabeza (−) al pie (+).
// La sección del libro (plano x-y) es la misma en todo el alto, así que aquí todo es 2D.
//
//   tapa trasera   apoyada en la mesa; su cara interior es y = C
//   tapa delantera gira `beta` (0 cerrada, π abierta sobre la mesa) y arrastra el lomo
//   taco           N hojas cosidas por el canto del lomo. Al abrir por la mitad ese canto se
//                  tumba, y cada hoja sale de él en perpendicular y se curva hasta su pila.

export const ANCHO = 148, ALTO = 210;
export const NX = 44;                   // tramos de una hoja, del lomo al canto
// Reparto de esos tramos (0…1): más juntos hacia el lomo, donde el papel se dobla
export const SQ = Float32Array.from({ length: NX + 1 }, (_, q) => Math.pow(q / NX, 1.65));

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const suave = (t) => t * t * (3 - 2 * t);
export const suaveEntre = (a, b, v) => suave(clamp((v - a) / (b - a)));

export function medidas({ tacoMm = 11.9, cartonMm = 2.2, cejaMm = 3, bisagraMm = 7, radioMm = 5, hojas = 74 } = {}) {
  const T = clamp(Number(tacoMm) || 11.9, 5, 40);
  const C = cartonMm, XS = -1.7, XQ = XS + bisagraMm;
  return {
    W: ANCHO, H: ALTO, T, C, CEJA: cejaMm, BIS: bisagraMm, R: radioMm, N: hojas, TP: T / hojas,
    HB: ALTO + 2 * cejaMm,              // alto de las tapas
    XS,                                 // plano medio del lomo con el libro cerrado
    XQ,                                 // borde interior de las tapas
    WB: ANCHO + cejaMm - XQ,            // ancho de cada cartón
    LS: C + T                           // del plano medio de una tapa al de la otra
  };
}

// Lomo y tapa delantera. El lomo empieza a tumbarse cuando la tapa pasa de unos 55°.
export function poseTapa(M, beta) {
  const e = clamp(beta / Math.PI);
  const ap = suave(clamp((e - 0.3) / 0.7));
  const alfa = Math.PI / 2 + (Math.PI / 2) * ap;
  const dir = [Math.cos(alfa), Math.sin(alfa)];
  const P0 = [M.XS, M.C / 2];
  const P1 = [M.XS + M.LS * dir[0], M.C / 2 + M.LS * dir[1]];
  const d = [Math.cos(beta), Math.sin(beta)];
  const w = 1 - ap;
  let hx = d[0] + dir[1] * w, hy = d[1] - dir[0] * w;
  const l = Math.hypot(hx, hy) || 1; hx /= l; hy /= l;
  const Q = [P1[0] + M.BIS * hx, P1[1] + M.BIS * hy];
  return { beta, dir, P0, P1, Q, d, ni: [Math.sin(beta), -Math.cos(beta)] };
}

/**
 * Canto cosido del taco y marcos de las dos pilas.
 * `pasadas` es cuántas hojas están a la izquierda (admite decimales, para que el paso sea continuo).
 */
export function poseTaco(M, tapa, pasadas) {
  const f = clamp(pasadas / M.N);
  const abre = suaveEntre(0.12, 0.95, tapa.beta / Math.PI);
  const g = f * abre;
  const phi = Math.PI / 2 + Math.PI * g;
  const u = [Math.cos(phi), Math.sin(phi)];
  const n = [Math.cos(Math.PI * g), Math.sin(Math.PI * g)];
  const der = { O: [0, M.C], d: [1, 0], ni: [0, 1] };
  // el mismo punto, visto desde la tapa delantera: el arranque del taco sobre su cara interior
  const izq = {
    O: [tapa.Q[0] - tapa.d[0] * M.XQ + tapa.ni[0] * M.C / 2, tapa.Q[1] - tapa.d[1] * M.XQ + tapa.ni[1] * M.C / 2],
    d: tapa.d, ni: tapa.ni
  };
  const w = (1 - Math.cos(Math.PI * g)) / 2;
  const c = Math.cos(Math.PI * g);
  // media altura del canto, con un mínimo para que no se aplaste al quedar tumbado
  const media = (M.T / 2) * Math.sqrt(c * c + 0.012) + 0.9 * Math.sin(Math.PI * g);
  const centro = [lerp(der.O[0], izq.O[0], w), lerp(der.O[1], izq.O[1], w) + media];
  return { g, u, n, centro, der, izq, pasadas };
}

// Punto del canto cosido del que sale la hoja i; `junta` (0…1) los acerca al corte entre las dos
// pilas, donde el canto se dobla y las hojas de la pila delgada salen casi del mismo sitio
const puntoCanto = (M, B, i, junta = 0) => {
  const s = (M.T / 2) * (1 - (2 * lerp(i + 0.5, B.pasadas, junta)) / M.N);
  return [B.centro[0] + B.u[0] * s, B.centro[1] + B.u[1] * s];
};

const PASOS = 26;
const _px = new Float64Array(PASOS + 1), _py = new Float64Array(PASOS + 1), _s = new Float64Array(PASOS + 1);

/**
 * Hoja `i` en reposo en su pila: NX + 1 puntos (x, y) repartidos por igual a lo largo del papel.
 * lado: +1 pila derecha, −1 pila izquierda. `alto` separa la hoja de su sitio (mm).
 */
export function curvaHoja(M, B, i, lado, destino = new Float32Array((NX + 1) * 2), alto = 0) {
  const F = lado > 0 ? B.der : B.izq;
  const off = (lado > 0 ? M.N - i - 0.5 : i + 0.5) * M.TP + alto;
  let ca = B.n[0] * F.d[0] + B.n[1] * F.d[1], sa = B.n[0] * F.ni[0] + B.n[1] * F.ni[1];
  const b = puntoCanto(M, B, i, clamp(-ca * 2.5));
  // ninguna hoja sale hacia el lado contrario: el doblez queda dentro del cuadernillo
  if (ca < -0.1) { ca = -0.1; sa = 0.995; }
  const bx = b[0] - F.O[0], by = b[1] - F.O[1];
  const xb = bx * F.d[0] + by * F.d[1], yb = bx * F.ni[0] + by * F.ni[1];
  const sube = off - yb;
  const giro = 1 - ca;                                  // 0 si ya sale en su dirección
  const ext = giro < 1e-4 && Math.abs(sube) < 1e-3 ? 0 : 7 + 9 * giro + 1.35 * Math.abs(sube);
  let n = 0;
  if (ext > 0) {
    // sale perpendicular al canto cosido y se tiende con una comba suave, como hace el papel
    const a = 1.6 * giro + 0.62 * Math.max(0, sube) + 0.3 * ext * Math.max(0, ca);
    const comba = 0.1 * Math.max(0, sube) * Math.min(1, giro);
    const p0x = xb, p0y = yb, p1x = xb + ca * a, p1y = yb + sa * a;
    const p3x = xb + ext, p3y = off, p2x = p3x - ext * 0.55, p2y = off + comba;
    for (let k = 0; k <= PASOS; k++) {
      const t = k / PASOS, v = 1 - t;
      const c0 = v * v * v, c1 = 3 * v * v * t, c2 = 3 * v * t * t, c3 = t * t * t;
      _px[k] = c0 * p0x + c1 * p1x + c2 * p2x + c3 * p3x;
      _py[k] = c0 * p0y + c1 * p1y + c2 * p2y + c3 * p3y;
      _s[k] = k ? _s[k - 1] + Math.hypot(_px[k] - _px[k - 1], _py[k] - _py[k - 1]) : 0;
    }
    n = PASOS;
  }
  const largo = n ? _s[n] : 0;
  let k = 0;
  for (let q = 0; q <= NX; q++) {
    const s = SQ[q] * M.W;
    let x, y;
    if (s >= largo) { x = (n ? _px[n] : xb) + (s - largo); y = off; }
    else {
      while (k < n - 1 && _s[k + 1] < s) k++;
      const t = (s - _s[k]) / Math.max(1e-9, _s[k + 1] - _s[k]);
      x = lerp(_px[k], _px[k + 1], t); y = lerp(_py[k], _py[k + 1], t);
    }
    destino[q * 2] = F.O[0] + F.d[0] * x + F.ni[0] * y;
    destino[q * 2 + 1] = F.O[1] + F.d[1] * x + F.ni[1] * y;
  }
  return destino;
}

/** Hasta dónde llega el papel a la altura z, por las esquinas redondeadas del canto delantero */
export function largoEnZ(M, z) {
  const d = Math.abs(z) - (M.H / 2 - M.R);
  return d <= 0 ? M.W : M.W - M.R + Math.sqrt(Math.max(0, M.R * M.R - d * d));
}

/** Contorno de la hoja (s, z) desde el lomo por la cabeza, el canto delantero y el pie */
export const ESQ = 8, MEDIO = 14;       // tramos de cada esquina y del canto delantero
export function contornoHoja(M, tramos = NX, esquina = ESQ) {
  const p = [];
  const recto = M.W - M.R;
  for (let k = 0; k <= tramos; k++) p.push([SQ[k] * recto, -M.H / 2, 0, -1]);
  for (let k = 1; k <= esquina; k++) { const a = (k / esquina) * Math.PI / 2; p.push([recto + Math.sin(a) * M.R, -M.H / 2 + M.R - Math.cos(a) * M.R, Math.sin(a), -Math.cos(a)]); }
  for (let k = 1; k <= MEDIO; k++) p.push([M.W, lerp(-M.H / 2 + M.R, M.H / 2 - M.R, k / MEDIO), 1, 0]);
  for (let k = 1; k <= esquina; k++) { const a = (k / esquina) * Math.PI / 2; p.push([recto + Math.cos(a) * M.R, M.H / 2 - M.R + Math.sin(a) * M.R, Math.cos(a), Math.sin(a)]); }
  for (let k = 1; k <= tramos; k++) p.push([SQ[tramos - k] * recto, M.H / 2, 0, 1]);
  return p;
}

/** Punto de una curva a la distancia s (mm) del lomo */
export function enCurva(M, curva, s, out = [0, 0]) {
  const q = Math.pow(clamp(s / M.W), 1 / 1.65) * NX, i = Math.min(NX - 1, Math.floor(q));
  const t = clamp((s / M.W - SQ[i]) / (SQ[i + 1] - SQ[i]));
  out[0] = lerp(curva[i * 2], curva[i * 2 + 2], t);
  out[1] = lerp(curva[i * 2 + 1], curva[i * 2 + 3], t);
  return out;
}

/** Altura de una pila en x: la de su hoja de arriba. Fuera de la hoja, null. */
export function alturaEn(curva, x, lado) {
  // la curva avanza hacia +x (derecha) o −x (izquierda); se busca desde el canto hacia el lomo
  let q = NX;
  while (q > 0 && (lado > 0 ? curva[(q - 1) * 2] > x : curva[(q - 1) * 2] < x)) q--;
  if (q === 0) return null;
  const ax = curva[(q - 1) * 2], bx = curva[q * 2];
  if (lado > 0 ? x > bx + 1 : x < bx - 1) return null;
  const t = clamp((x - ax) / (bx - ax || 1e-6));
  return lerp(curva[(q - 1) * 2 + 1], curva[q * 2 + 1], t);
}

/**
 * Tabla de alturas de lo que hay debajo de una hoja en el aire, un valor por milímetro desde x0:
 * la más alta de las dos pilas y, donde no hay papel, la tapa.
 */
export function pintarSuelo(tabla, x0, piso, curvas) {
  tabla.fill(piso);
  for (const c of curvas) {
    if (!c) continue;
    for (let q = 0; q < NX; q++) {
      let ax = c[q * 2] - x0, ay = c[q * 2 + 1], bx = c[q * 2 + 2] - x0, by = c[q * 2 + 3];
      if (ax > bx) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
      const i0 = Math.max(0, Math.ceil(ax)), i1 = Math.min(tabla.length - 1, Math.floor(bx));
      for (let i = i0; i <= i1; i++) {
        const y = bx > ax ? ay + (by - ay) * (i - ax) / (bx - ax) : ay;
        if (y > tabla[i]) tabla[i] = y;
      }
    }
  }
  return tabla;
}
