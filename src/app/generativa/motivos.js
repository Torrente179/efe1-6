// Motor de portadas generativas.
// Cada motivo dibuja en un canvas 2D a partir de parámetros entre 0 y 1 que
// salen de una semilla (nombre + versículo + variación). Al cambiar la semilla
// los parámetros se interpolan, así que la portada se transforma sin saltos.

import datosPaletas from '../../contenido/paletas.json';

export const lerp = (a, b, t) => a + (b - a) * t;
export const limitar = (x, a, b) => Math.min(b, Math.max(a, x));
const TAU = Math.PI * 2;
const fr = (x) => x - Math.floor(x);
const h1 = (n) => fr(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const h2 = (a, b) => fr(Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453);
const ruidoRecto = (x) => {
  const i = Math.floor(x);
  return h1(i) + (h1(i + 1) - h1(i)) * (x - i);
};
const salida = (t) => 1 - Math.pow(1 - t, 3);

export function semilla(texto) {
  let h = 1779033703 ^ texto.length;
  for (let i = 0; i < texto.length; i++) {
    h = Math.imul(h ^ texto.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function azar(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function codigo(texto) {
  const s = semilla(texto).toString(36).toUpperCase().padStart(7, '0');
  return 'PA-' + s.slice(0, 4) + '-' + s.slice(4);
}

// ---------- Color ----------
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const css = (c, a = 1) => (a >= 1
  ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
  : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
const mez = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const luminancia = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

const paleta = (id, nombre, fondo, tonos, acento) => ({
  id, nombre, hex: { fondo, tonos, acento },
  c: { fondo: rgb(fondo), tonos: tonos.map(rgb), acento: rgb(acento) }
});

// Las paletas están en src/contenido/paletas.json. La que está mal formada no se carga
// y se avisa en la consola.
const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const hayTexto = (v) => typeof v === 'string' && v.trim() !== '';
function falloPaleta(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return 'no es un objeto';
  if (!hayTexto(p.id)) return 'le falta id';
  if (!hayTexto(p.nombre)) return 'le falta nombre';
  if (!esHex(p.fondo) || !esHex(p.acento)) return 'fondo y acento tienen que ser colores #rrggbb';
  if (!Array.isArray(p.tonos) || p.tonos.length !== 5 || !p.tonos.every(esHex)) return 'tonos tiene que ser una lista de cinco colores #rrggbb';
  return '';
}

export const PALETAS = [];
(Array.isArray(datosPaletas) ? datosPaletas : []).forEach((p, i) => {
  const fallo = falloPaleta(p) || (PALETAS.some((q) => q.id === p.id) ? 'su id está repetido' : '');
  if (fallo) { console.warn(`[contenido] paletas.json, paleta ${p && hayTexto(p.id) ? `«${p.id}»` : `n.º ${i + 1}`}: ${fallo}. No se carga.`); return; }
  PALETAS.push(paleta(p.id, p.nombre, p.fondo, p.tonos.slice(), p.acento));
});

function contexto(ctx, P, lam, fase) {
  const claroPrimero = luminancia(P.fondo) >= luminancia(P.tonos[4]);
  return {
    P,
    fondo: css(P.fondo),
    tonos: P.tonos.map((c) => css(c)),
    acento: css(P.acento),
    claro: css(claroPrimero ? P.fondo : P.tonos[4]),
    oscuro: css(claroPrimero ? P.tonos[4] : P.fondo),
    claroA: (a) => css(claroPrimero ? P.fondo : P.tonos[4], a),
    tono: (x, a = 1) => {
      const v = limitar(x, 0, 4);
      const i = Math.min(3, Math.floor(v));
      return css(mez(P.tonos[i], P.tonos[i + 1], v - i), a);
    },
    velo: (a) => css(P.fondo, a),
    // Acento: lámina dorada con brillo que se desplaza, o color plano
    oro: (x0, y0, x1, y1) => {
      if (lam < 0.5) return css(P.acento);
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      const b = 0.5 + 0.32 * Math.sin(fase);
      g.addColorStop(0, '#a8771f');
      g.addColorStop(Math.max(0.03, b - 0.26), '#d2a03a');
      g.addColorStop(b, '#fff2be');
      g.addColorStop(Math.min(0.97, b + 0.26), '#dcae45');
      g.addColorStop(1, '#946618');
      return g;
    }
  };
}

function redondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- Motivos ----------

const alba = {
  id: 'alba', nombre: 'Alba', cita: 'Lamentaciones 3:23', paleta: 'alba',
  texto: 'Nuevas son cada mañana; grande es tu fidelidad.',
  generar: (r) => ({ cx: r(), alt: r(), horiz: r(), rayos: r(), giro: r(), sol: r(), anillos: r(), bandas: r(), paso: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    const m = Math.min(w, h);
    const hy = h * lerp(0.6, 0.76, p.horiz);
    const cx = w * (lerp(0.3, 0.7, p.cx) + e.u * 0.2);
    const cy = hy - h * (lerp(-0.02, 0.2, p.alt) - e.v * 0.14);
    ctx.fillStyle = C.fondo;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, hy);
    ctx.clip();
    const n = Math.round(lerp(9, 22, p.rayos)) * 2;
    const giro = p.giro * TAU + t * 0.035;
    const R = Math.hypot(w, h) * 1.2;
    ctx.fillStyle = C.tonos[0];
    for (let i = 0; i < n; i += 2) {
      const a0 = giro + (i / n) * TAU;
      const a1 = giro + ((i + 1) / n) * TAU;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
      ctx.lineTo(cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
      ctx.closePath();
      ctx.fill();
    }
    const k = Math.round(lerp(3, 5, p.anillos));
    const r0 = m * lerp(0.13, 0.2, p.sol);
    const paso = m * lerp(0.07, 0.12, p.paso);
    for (let i = k - 1; i >= 0; i--) {
      const rr = (r0 + paso * i) * (1 + 0.012 * Math.sin(t * 0.9 + i * 1.3));
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, TAU);
      ctx.fillStyle = i === 0 ? C.oro(cx - rr, cy - rr, cx + rr, cy + rr) : C.tonos[Math.max(1, 4 - i)];
      ctx.fill();
    }
    ctx.restore();

    const nb = Math.round(lerp(4, 7, p.bandas));
    const total = h - hy;
    let suma = 0;
    for (let i = 0; i < nb; i++) suma += Math.pow(1.35, i);
    let y = hy;
    for (let i = 0; i < nb; i++) {
      const alto = (total * Math.pow(1.35, i)) / suma;
      ctx.fillStyle = C.tono(2 + (2 * i) / (nb - 1));
      ctx.fillRect(0, y, w, alto + 1);
      y += alto;
    }
    const nr = 7;
    ctx.fillStyle = C.oro(cx - r0, hy, cx + r0, h);
    for (let i = 0; i < nr; i++) {
      const f = i / (nr - 1);
      const yy = hy + total * (0.07 + f * 0.6);
      const ancho = r0 * 2 * (1 - f * 0.78) * (1 + 0.14 * Math.sin(t * 1.4 + i * 1.1));
      const alto = Math.max(2, m * 0.012 * (1 + f * 0.6));
      redondo(ctx, cx - ancho / 2, yy, ancho, alto, alto / 2);
      ctx.fill();
    }
  }
};

const aguas = {
  id: 'aguas', nombre: 'Aguas', cita: 'Salmo 23:2', paleta: 'mar',
  texto: 'Junto a aguas de reposo me pastoreará.',
  generar: (r) => ({ capas: r(), amp: r(), frec: r(), incl: r(), fase: r(), inicio: r(), sx: r(), sy: r(), sr: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    const m = Math.min(w, h);
    ctx.fillStyle = C.fondo;
    ctx.fillRect(0, 0, w, h);
    const sx = w * lerp(0.24, 0.76, p.sx);
    const sy = h * lerp(0.15, 0.26, p.sy);
    const sr = m * lerp(0.1, 0.17, p.sr);
    ctx.lineWidth = Math.max(1, m * 0.003);
    ctx.strokeStyle = C.tonos[1];
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(sx, sy, sr + i * m * 0.04 * (1 + 0.04 * Math.sin(t * 0.7 + i)), 0, TAU);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fillStyle = C.oro(sx - sr, sy - sr, sx + sr, sy + sr);
    ctx.fill();

    const n = Math.round(lerp(6, 11, p.capas));
    const y0 = h * lerp(0.3, 0.44, p.inicio);
    const amp = h * lerp(0.012, 0.04, p.amp) * (1 + e.v * 0.7);
    const frec = lerp(1.1, 2.6, p.frec);
    const incl = lerp(-0.1, 0.1, p.incl);
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0;
      const yb = y0 + (h - y0) * Math.pow(i / n, 1.2);
      const A = amp * (0.55 + 1.5 * f);
      const k = (frec * (1.5 - 0.8 * f) * TAU) / w;
      const ph = p.fase * TAU + i * 2.399 + e.u * 3 * (0.4 + f);
      const vel = (0.25 + 0.5 * f) * (i % 2 ? 1 : -0.7);
      const cresta = (x) => yb + incl * (x - w / 2) + A * Math.sin(k * x + ph + t * vel)
        + 0.35 * A * Math.sin(k * 2.7 * x - ph * 1.7 - t * vel * 1.3);
      ctx.beginPath();
      ctx.moveTo(0, h + 2);
      for (let x = 0; x <= w + 6; x += 6) ctx.lineTo(x, cresta(x));
      ctx.lineTo(w + 6, h + 2);
      ctx.closePath();
      ctx.fillStyle = C.tono(f * 4);
      ctx.fill();
      ctx.beginPath();
      for (let x = 0; x <= w + 6; x += 6) {
        const y = cresta(x) + m * 0.014;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = C.velo(0.42);
      ctx.lineWidth = Math.max(1, m * 0.0028);
      ctx.stroke();
    }
  }
};

const montes = {
  id: 'montes', nombre: 'Montes', cita: 'Salmo 121:1', paleta: 'rosal',
  texto: 'Alzaré mis ojos a los montes, de donde vendrá mi socorro.',
  generar: (r) => ({ capas: r(), desp: r(), aspereza: r(), sx: r(), sy: r(), sr: r(), base: r(), vetas: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    const m = Math.min(w, h);
    ctx.fillStyle = C.fondo;
    ctx.fillRect(0, 0, w, h);
    const sx = w * lerp(0.26, 0.74, p.sx) + e.u * w * 0.06;
    const sy = h * (lerp(0.17, 0.3, p.sy) + e.v * 0.06);
    const sr = m * lerp(0.11, 0.19, p.sr);
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 1.62, 0, TAU);
    ctx.fillStyle = C.tonos[0];
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fillStyle = C.oro(sx - sr, sy - sr, sx + sr, sy + sr);
    ctx.fill();

    const n = Math.round(lerp(4, 7, p.capas));
    const nv = Math.round(lerp(2, 5, p.vetas));
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const yb = h * lerp(lerp(0.42, 0.52, p.base), 0.92, f);
      const a = h * lerp(0.24, 0.12, f) * lerp(0.8, 1.2, p.aspereza);
      const frec = lerp(2.3, 1.2, f) * lerp(0.8, 1.4, p.aspereza);
      const off = p.desp * 30 + i * 17.31 + (e.u * 0.5 + t * 0.006) * (0.3 + f);
      const perfil = (x) => yb - a * (0.72 * ruidoRecto((x / w) * frec + off) + 0.28 * ruidoRecto((x / w) * frec * 2.63 + off * 1.7));
      ctx.beginPath();
      ctx.moveTo(0, h + 2);
      for (let x = 0; x <= w + 3; x += 3) ctx.lineTo(x, perfil(x));
      ctx.lineTo(w + 3, h + 2);
      ctx.closePath();
      ctx.fillStyle = C.tono(f * 4);
      ctx.fill();
      ctx.lineWidth = Math.max(1, m * 0.0024);
      for (let j = 1; j <= nv; j++) {
        ctx.beginPath();
        for (let x = 0; x <= w + 3; x += 3) {
          const y = perfil(x) + j * h * 0.02 * (1 + f);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = C.velo(Math.max(0.06, 0.3 - j * 0.05));
        ctx.stroke();
      }
    }
  }
};

const olivar = {
  id: 'olivar', nombre: 'Olivar', cita: 'Salmo 52:8', paleta: 'olivar',
  texto: 'Mas yo estoy como oliva verde en la casa de Dios.',
  generar: (r) => ({ dens: r(), tam: r(), ancho: r(), ang: r(), curva: r(), onda: r(), fase: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    ctx.fillStyle = C.fondo;
    ctx.fillRect(0, 0, w, h);
    const cols = Math.round(lerp(5, 9, p.dens));
    const celda = w / cols;
    const alto = celda * 0.8;
    const filas = Math.ceil(h / alto) + 2;
    const L = celda * lerp(0.7, 0.92, p.tam);
    const A = L * lerp(0.15, 0.22, p.ancho);
    const base = lerp(-1.1, 1.1, p.ang);
    const curva = lerp(0.25, 1.1, p.curva);
    const kx = (lerp(0.6, 1.8, p.onda) * TAU) / w;
    const dir = base + Math.PI / 2;
    const cd = Math.cos(dir);
    const sd = Math.sin(dir);
    for (let j = -1; j < filas; j++) {
      for (let i = -1; i <= cols; i++) {
        const x = (i + 0.5 + (j & 1 ? 0.5 : 0)) * celda;
        const y = (j + 0.5) * alto;
        const id = h2(i + 40, j + 40);
        let ang = base + curva * Math.sin(x * kx + y * kx * 0.7 + p.fase * TAU)
          + 0.28 * Math.sin(t * 0.9 - (x * cd + y * sd) * 0.012 + id * 0.8) + e.u * 0.9;
        if (e.px != null) {
          const dx = x - e.px;
          const dy = y - e.py;
          const inf = Math.exp(-(dx * dx + dy * dy) / (celda * celda * 5));
          const dif = Math.atan2(dy, dx) - ang;
          ang += (Math.atan2(Math.sin(dif * 2), Math.cos(dif * 2)) / 2) * inf;
        }
        const esc = 1 + e.v * 0.25 + 0.06 * Math.sin(t * 0.7 + id * 6);
        const dorada = id < 0.07;
        const ti = 1 + Math.floor(h2(i + 7, j + 91) * 3);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.scale(esc, esc);
        ctx.beginPath();
        ctx.moveTo(-L / 2, 0);
        ctx.quadraticCurveTo(0, -A * 2, L / 2, 0);
        ctx.quadraticCurveTo(0, A * 2, -L / 2, 0);
        ctx.fillStyle = dorada ? C.oro(-L / 2, -A, L / 2, A) : C.tonos[ti];
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-L / 2, 0);
        ctx.quadraticCurveTo(0, A * 2, L / 2, 0);
        ctx.closePath();
        ctx.fillStyle = dorada ? 'rgba(110,72,8,0.28)' : C.tonos[Math.min(4, ti + 1)];
        ctx.fill();
        ctx.restore();
      }
    }
  }
};

function destello(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x, y, x + s, y);
  ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s, y);
  ctx.quadraticCurveTo(x, y, x, y - s);
  ctx.closePath();
}

const estrellas = {
  id: 'estrellas', nombre: 'Estrellas', cita: 'Salmo 147:4', paleta: 'noche',
  texto: 'Él cuenta el número de las estrellas; a todas ellas llama por sus nombres.',
  generar: (r) => ({ ox: r(), oy: r(), orbitas: r(), paso: r(), giro: r(), dens: r(), campo: r(), cons: r(), lx: r(), ly: r(), lr: r(), fase: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    const m = Math.min(w, h);
    ctx.fillStyle = C.oscuro;
    ctx.fillRect(0, 0, w, h);

    const ox = w * lerp(-0.1, 1.1, p.ox) + e.u * w * 0.14;
    const oy = h * lerp(0.78, 1.12, p.oy) + e.v * h * 0.1;
    const no = Math.round(lerp(7, 12, p.orbitas));
    const paso = (Math.hypot(w, h) / (no + 1)) * lerp(0.85, 1.1, p.paso);
    for (let i = 1; i <= no + 2; i++) {
      const r = paso * i;
      ctx.lineWidth = Math.max(1, m * 0.002);
      ctx.strokeStyle = C.tono(2, 0.5);
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, TAU);
      ctx.stroke();
      const a0 = -Math.PI / 2 + (h1(i * 3.7) - 0.5) * 2.4 + (p.giro - 0.5) * 1.2 + t * 0.03 * (0.4 + h1(i));
      const largo = 0.12 + h1(i * 9.1) * 0.42;
      ctx.lineWidth = Math.max(1.4, m * 0.0042);
      ctx.strokeStyle = C.tono(1.4, 0.95);
      ctx.beginPath();
      ctx.arc(ox, oy, r, a0, a0 + largo);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ox + Math.cos(a0 + largo) * r, oy + Math.sin(a0 + largo) * r, m * 0.0075, 0, TAU);
      ctx.fillStyle = C.claro;
      ctx.fill();
    }

    const cols = Math.round(lerp(7, 10, p.dens));
    const filas = Math.max(4, Math.round((cols * h) / w));
    const cw = w / cols;
    const ch = h / filas;
    const grandes = [];
    for (let j = 0; j < filas; j++) {
      for (let i = 0; i < cols; i++) {
        const n = j * cols + i;
        const x = (i + 0.5 + Math.sin(n * 12.9898 + p.campo * 9) * 0.42) * cw - e.u * m * 0.02 * (1 + (n % 3));
        const y = (j + 0.5 + Math.cos(n * 78.233 + p.campo * 7) * 0.42) * ch;
        const clase = h1(n * 1.37 + 5);
        const tw = 0.6 + 0.4 * Math.sin(t * (0.8 + h1(n) * 1.6) + n);
        if (clase < 0.6) {
          ctx.beginPath();
          ctx.arc(x, y, m * 0.0032 * (0.7 + clase), 0, TAU);
          ctx.fillStyle = C.claroA(0.85 * tw);
          ctx.fill();
        } else if (clase < 0.88) {
          ctx.beginPath();
          ctx.arc(x, y, m * 0.0068, 0, TAU);
          ctx.fillStyle = C.claroA(0.5 + 0.5 * tw);
          ctx.fill();
          grandes.push([x, y]);
        } else {
          const s = m * lerp(0.02, 0.042, h1(n * 2.2)) * (0.85 + 0.15 * tw);
          destello(ctx, x, y, s);
          ctx.fillStyle = clase > 0.955 ? C.oro(x - s, y - s, x + s, y + s) : C.claro;
          ctx.fill();
          grandes.push([x, y]);
        }
      }
    }

    // Constelación: cadena de vecinas cercanas
    if (grandes.length > 4) {
      const usados = new Set();
      let idx = Math.min(grandes.length - 1, Math.floor(p.cons * grandes.length));
      const cadena = [idx];
      usados.add(idx);
      for (let k = 0; k < 5; k++) {
        let mejor = -1;
        let dm = Infinity;
        for (let q = 0; q < grandes.length; q++) {
          if (usados.has(q)) continue;
          const d = Math.hypot(grandes[q][0] - grandes[idx][0], grandes[q][1] - grandes[idx][1]);
          if (d < dm) { dm = d; mejor = q; }
        }
        if (mejor < 0) break;
        cadena.push(mejor);
        usados.add(mejor);
        idx = mejor;
      }
      ctx.lineWidth = Math.max(1, m * 0.0026);
      ctx.strokeStyle = C.claroA(0.7);
      ctx.beginPath();
      cadena.forEach((q, k) => (k ? ctx.lineTo(grandes[q][0], grandes[q][1]) : ctx.moveTo(grandes[q][0], grandes[q][1])));
      ctx.stroke();
      for (const q of cadena) {
        ctx.beginPath();
        ctx.arc(grandes[q][0], grandes[q][1], m * 0.017, 0, TAU);
        ctx.stroke();
      }
    }

    const lx = w * lerp(0.2, 0.8, p.lx);
    const ly = h * lerp(0.13, 0.28, p.ly);
    const lr = m * lerp(0.075, 0.12, p.lr);
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, TAU);
    ctx.clip();
    ctx.fillStyle = C.oro(lx - lr, ly - lr, lx + lr, ly + lr);
    ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
    const af = p.fase * TAU;
    ctx.beginPath();
    ctx.arc(lx + Math.cos(af) * lr * 0.46, ly + Math.sin(af) * lr * 0.46, lr * 0.92, 0, TAU);
    ctx.fillStyle = C.oscuro;
    ctx.fill();
    ctx.restore();
  }
};

const senda = {
  id: 'senda', nombre: 'Senda', cita: 'Proverbios 3:6', paleta: 'arcilla',
  texto: 'Reconócelo en todos tus caminos, y él enderezará tus veredas.',
  generar: (r) => ({ dens: r(), p1x: r(), p1y: r(), p1r: r(), p2x: r(), p2y: r(), p2r: r(), p3x: r(), p3y: r(), p3r: r(), onda: r(), fase: r(), senda: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    const m = Math.min(w, h);
    ctx.fillStyle = C.fondo;
    ctx.fillRect(0, 0, w, h);
    const piedras = [
      { x: w * lerp(0.2, 0.46, p.p1x), y: h * lerp(0.2, 0.34, p.p1y), r: m * lerp(0.09, 0.16, p.p1r) },
      { x: w * lerp(0.56, 0.82, p.p2x), y: h * lerp(0.44, 0.58, p.p2y), r: m * lerp(0.08, 0.15, p.p2r) },
      { x: w * lerp(0.22, 0.52, p.p3x), y: h * lerp(0.7, 0.84, p.p3y), r: m * lerp(0.06, 0.12, p.p3r) }
    ];
    piedras.forEach((s, i) => {
      s.x += Math.sin(t * 0.23 + i * 2.1) * m * 0.012;
      s.y += Math.cos(t * 0.19 + i * 1.3) * m * 0.01;
    });
    piedras[1].x += e.u * w * 0.26;
    piedras[1].y += e.v * h * 0.2;
    if (e.px != null) piedras.push({ x: e.px, y: e.py, r: m * 0.055, puntero: true });

    const N = Math.round(lerp(30, 50, p.dens));
    const amp = m * lerp(0, 0.03, p.onda);
    const k = (TAU / h) * lerp(0.8, 1.8, p.onda);
    const fase = p.fase * TAU + t * 0.25;
    const iSenda = Math.round(lerp(0.32, 0.68, p.senda) * (N - 1));

    const linea = (i) => {
      const c0 = lerp(-0.25 * w, 1.25 * w, i / (N - 1));
      const tramos = [];
      let tramo = null;
      let x = c0;
      for (let y = -10; y <= h + 10; y += 5) {
        const c = c0 + amp * Math.sin(y * k + fase + i * 0.08);
        for (let it = 0; it < 6; it++) {
          let f = x - c;
          let d = 1;
          for (const s of piedras) {
            const dx = x - s.x;
            const dy = y - s.y;
            const r2 = dx * dx + dy * dy + 1e-6;
            f -= (s.r * s.r * dx) / r2;
            d -= (s.r * s.r * (dy * dy - dx * dx)) / (r2 * r2);
          }
          if (Math.abs(d) < 0.25) d = d < 0 ? -0.25 : 0.25;
          x -= f / d;
        }
        let dentro = false;
        for (const s of piedras) {
          if ((x - s.x) * (x - s.x) + (y - s.y) * (y - s.y) < s.r * s.r * 0.98) { dentro = true; break; }
        }
        if (dentro || !Number.isFinite(x)) {
          tramo = null;
          if (!Number.isFinite(x)) x = c;
        } else {
          if (!tramo) { tramo = []; tramos.push(tramo); }
          tramo.push(x, y);
        }
      }
      return tramos;
    };
    const trazar = (tramos) => {
      ctx.beginPath();
      for (const tr of tramos) {
        ctx.moveTo(tr[0], tr[1]);
        for (let q = 2; q < tr.length; q += 2) ctx.lineTo(tr[q], tr[q + 1]);
      }
      ctx.stroke();
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1, m * 0.0026);
    ctx.strokeStyle = C.tono(3, 0.85);
    let camino = null;
    for (let i = 0; i < N; i++) {
      const tramos = linea(i);
      if (i === iSenda) camino = tramos; else trazar(tramos);
    }

    piedras.forEach((s, i) => {
      if (s.puntero) return;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.62, 0, TAU);
      ctx.fillStyle = C.tonos[[2, 4, 1][i]];
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.81, 0, TAU);
      ctx.lineWidth = Math.max(1, m * 0.0026);
      ctx.strokeStyle = C.tono(3, 0.85);
      ctx.stroke();
    });

    if (camino && camino.length) {
      ctx.lineWidth = Math.max(3, m * 0.013);
      ctx.strokeStyle = C.oro(0, 0, w, h);
      trazar(camino);
      // Caminante: un punto que sube por la senda
      const pts = camino.flat();
      const total = pts.length / 2;
      const f = 1 - ((t * 0.05) % 1);
      const q = Math.min(total - 1, Math.floor(f * total)) * 2;
      ctx.beginPath();
      ctx.arc(pts[q], pts[q + 1], m * 0.02, 0, TAU);
      ctx.fillStyle = C.oscuro;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, m * 0.006);
      ctx.strokeStyle = C.claro;
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
  }
};

export const MOTIVOS = [alba, aguas, montes, olivar, estrellas, senda];

// Fondo de un solo color: para quien quiere componer la portada por su cuenta
const liso = {
  id: 'liso', nombre: 'Liso', cita: '', paleta: 'arcilla', texto: '',
  generar: (r) => ({ grano: r() }),
  dibujar(ctx, w, h, p, C, t, e) {
    const i = e.liso | 0;
    ctx.fillStyle = i <= 0 ? C.fondo : C.tonos[Math.min(4, i - 1)];
    ctx.fillRect(0, 0, w, h);
  }
};

export const TODOS = [...MOTIVOS, liso];

// ---------- Lienzo ----------
const clonar = (c) => ({ fondo: [...c.fondo], tonos: c.tonos.map((x) => [...x]), acento: [...c.acento] });
const acercar = (a, b, k) => { a[0] += (b[0] - a[0]) * k; a[1] += (b[1] - a[1]) * k; a[2] += (b[2] - a[2]) * k; };

export class Lienzo {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 0; this.h = 0; this.dpr = 1;
    this.motivo = null; this.p = null; this.pObj = null;
    this.ant = null; this.mezcla = 1; this.origen = [0.5, 0.5];
    this.pal = null; this.palObj = null;
    this.lam = 1; this.lamObj = 1;
    this.u = 0; this.v = 0; this.uObj = 0; this.vObj = 0;
    this.px = null; this.py = null; this.incl = 0;
    this.liso = 0;
    this.dprMax = 2;
    this.filtro = null; // función opcional que transforma la paleta (rgb) antes de usarla
    this.t = 0;
  }

  medir() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprMax);
    const w = this.canvas.offsetWidth;
    const h = this.canvas.offsetHeight;
    if (!w || !h) return false;
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      return true;
    }
    return false;
  }

  fijar({ motivo, paleta: idPaleta, clave, lamina }, directo = false) {
    const M = TODOS.find((x) => x.id === motivo) || MOTIVOS[0];
    const P = PALETAS.find((x) => x.id === idPaleta) || PALETAS[0];
    const obj = M.generar(azar(semilla(clave)));
    if (!this.motivo || directo) {
      this.motivo = M; this.p = { ...obj }; this.pObj = obj; this.ant = null; this.mezcla = 1;
    } else if (M !== this.motivo) {
      this.ant = { motivo: this.motivo, p: { ...this.p } };
      this.motivo = M; this.p = { ...obj }; this.pObj = obj; this.mezcla = 0;
    } else {
      this.pObj = obj;
    }
    this.palObj = this.filtro ? this.filtro(P.c) : P.c;
    if (!this.pal || directo) this.pal = clonar(this.palObj);
    this.lamObj = lamina ? 1 : 0;
    if (directo) this.lam = this.lamObj;
  }

  paso(dt) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 5);
    for (const c in this.pObj) this.p[c] += (this.pObj[c] - this.p[c]) * k;
    const k2 = 1 - Math.exp(-dt * 6);
    acercar(this.pal.fondo, this.palObj.fondo, k2);
    acercar(this.pal.acento, this.palObj.acento, k2);
    for (let i = 0; i < 5; i++) acercar(this.pal.tonos[i], this.palObj.tonos[i], k2);
    this.lam += (this.lamObj - this.lam) * k2;
    const k3 = 1 - Math.exp(-dt * 7);
    this.u += (this.uObj - this.u) * k3;
    this.v += (this.vObj - this.v) * k3;
    if (this.mezcla < 1) {
      this.mezcla = Math.min(1, this.mezcla + dt / 0.9);
      if (this.mezcla >= 1) this.ant = null;
    }
  }

  pintar() {
    if (!this.motivo || !this.w) return;
    const { ctx, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    const C = contexto(ctx, this.pal, this.lam, this.t * 0.6 + this.incl * 4);
    const e = { u: this.u, v: this.v, px: this.px, py: this.py, liso: this.liso };
    if (this.ant) {
      this.ant.motivo.dibujar(ctx, w, h, this.ant.p, C, this.t, e);
      const f = salida(this.mezcla);
      const ox = this.origen[0] * w;
      const oy = this.origen[1] * h;
      const R = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy)) * f;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ox, oy, R, 0, TAU);
      ctx.clip();
      this.motivo.dibujar(ctx, w, h, this.p, C, this.t, e);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(ox, oy, R, 0, TAU);
      ctx.lineWidth = 2 + 14 * (1 - f);
      ctx.strokeStyle = C.velo(0.9 * (1 - f));
      ctx.stroke();
    } else {
      this.motivo.dibujar(ctx, w, h, this.p, C, this.t, e);
    }
  }
}
