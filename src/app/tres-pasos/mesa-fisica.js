// Física de la mesa de trabajo: resortes, inercia, borde elástico y un solo bucle de animación que se
// duerme cuando nada se mueve. No sabe nada del modelo ni del DOM: quien lo usa (mesa-manos.js) le da
// tareas y pinta. Los números salen del diseño de interacción y se acercan a los de la agenda 3D
// (mano de 17 rad/s, giro de 19 rad/s), para que las dos se sientan iguales.
//
// Unidades: píxeles de pantalla, segundos y grados. Cada resorte se da como [respuesta, amortiguación]:
// respuesta = segundos de una oscilación entera; amortiguación 1 = llega sin rebotar.

export const FISICA = {
  // Cuánto pesa cada pieza: cómo se levanta, cómo se asienta, cuánto resbala y cuánto se inclina
  clases: {
    ligera: { levantar: [0.18, 0.8], asentar: [0.3, 0.8], escala: 0.03, tau: 0.13, inclina: 0.0025, tope: 3 },
    media: { levantar: [0.22, 0.8], asentar: [0.37, 0.92], escala: 0.02, tau: 0.1, inclina: 0.0014, tope: 2 },
    pesada: { levantar: [0.26, 0.85], asentar: [0.42, 1], escala: 0.01, tau: 0.075, inclina: 0.0007, tope: 1 }
  },
  inclinar: [0.33, 0.8],
  imanEntra: [0.16, 0.9],
  imanSale: [0.12, 1],
  borde: [0.36, 1],
  zoom: [0.34, 1],
  rueda: [0.16, 1],
  volver: [0.42, 1],
  deshacer: [0.3, 1],
  elastico: [0.22, 0.38],
  cinta: [0.55, 0.45],
  tauMesa: 0.3,
  lanzar: 450,        // px/s: por debajo, la pieza se queda donde se soltó
  velMax: 2800
};

const consulta = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** ¿Pide el visitante menos movimiento? Se lee cada vez: puede cambiar con la página abierta. */
export const reducido = () => !!(consulta && consulta.matches);

/**
 * Resorte con solución exacta: da igual que lleguen 60 o 120 cuadros por segundo, o que se pierda uno.
 */
export function resorte([resp, amort], x = 0, meta = x) {
  const r = {
    x, v: 0, meta, w: 0, z: 0,
    fijar([rs, am]) { r.w = (2 * Math.PI) / rs; r.z = am; return r; },
    poner(valor, v = 0) { r.x = valor; r.v = v; return r; },
    paso(t) {
      const { w, z } = r;
      const u = r.x - r.meta;
      const e = Math.exp(-z * w * t);
      if (z < 1) {
        const wd = w * Math.sqrt(1 - z * z);
        const B = (r.v + z * w * u) / wd;
        const c = Math.cos(wd * t);
        const s = Math.sin(wd * t);
        const u1 = e * (u * c + B * s);
        r.v = -z * w * u1 + e * wd * (B * c - u * s);
        r.x = r.meta + u1;
      } else {
        const B = r.v + w * u;
        const u1 = (u + B * t) * e;
        r.v = B * e - w * u1;
        r.x = r.meta + u1;
      }
      return r.x;
    },
    quieto: (dx, dv) => Math.abs(r.x - r.meta) < dx && Math.abs(r.v) < dv,
    acabar() { r.x = r.meta; r.v = 0; }
  };
  return r.fijar([resp, amort]);
}

/** Borde elástico: cuanto más se tira, menos cede. `d` es lo máximo que puede llegar a ceder. */
export const goma = (x, d) => (x <= 0 ? 0 : (1 - 1 / ((x * 0.55) / d + 1)) * d);
/** La inversa: cuánto hay que haber tirado para que haya cedido `y`. */
export const desgoma = (y, d) => (y <= 0 ? 0 : ((1 / (1 - Math.min(y, d * 0.98) / d) - 1) * d) / 0.55);
/** Lleva `v` dentro de [a, b], con borde elástico fuera. */
export const conGoma = (v, a, b, d) => (v < a ? a - goma(a - v, d) : v > b ? b + goma(v - b, d) : v);

/** Velocidad de la mano: la de los últimos 70 ms, con los puntos que el navegador junta en cada evento. */
export function crearMuestras() {
  let m = [];
  return {
    vaciar() { m = []; },
    anotar(ev) {
      const todos = ev.getCoalescedEvents ? ev.getCoalescedEvents() : null;
      for (const e of todos && todos.length ? todos : [ev]) m.push([e.clientX, e.clientY, e.timeStamp]);
      if (m.length > 40) m = m.slice(-24);
    },
    velocidad(ahora) {
      const fin = m[m.length - 1];
      if (!fin || ahora - fin[2] > 80) return [0, 0];
      let ini = fin;
      for (let i = m.length - 1; i >= 0 && fin[2] - m[i][2] <= 70; i--) ini = m[i];
      const dt = (fin[2] - ini[2]) / 1000;
      if (dt < 0.008) return [0, 0];
      let vx = (fin[0] - ini[0]) / dt;
      let vy = (fin[1] - ini[1]) / dt;
      const n = Math.hypot(vx, vy);
      if (n > FISICA.velMax) { vx *= FISICA.velMax / n; vy *= FISICA.velMax / n; }
      return [vx, vy];
    }
  };
}

/**
 * Hasta dónde llega una pieza lanzada a `v` (px/s): nada por debajo del umbral y, desde ahí, crece poco a
 * poco. Devuelve el desplazamiento y la velocidad con la que tiene que arrancar el resorte.
 */
export function lanzamiento([vx, vy], clase, tope) {
  const n = Math.hypot(vx, vy);
  const largo = Math.min(tope, Math.max(0, n - FISICA.lanzar) * clase.tau);
  if (!largo) return { dx: 0, dy: 0 };
  return { dx: (vx / n) * largo, dy: (vy / n) * largo };
}

/**
 * El bucle. Una tarea es { paso(dt) → ¿sigue viva?, pintar(), acabar() }. En cada cuadro van primero todos
 * los pasos y después todas las pinturas. Sin tareas vivas no se pide otro cuadro.
 */
export function crearMotor() {
  const tareas = new Set();
  const intervalos = [];
  let id = 0;
  let antes = 0;
  function cuadro(ahora) {
    id = 0;
    const dt = antes ? Math.min(1 / 30, (ahora - antes) / 1000) : 1 / 60;
    if (antes) { intervalos.push(ahora - antes); if (intervalos.length > 10) intervalos.shift(); }
    antes = ahora;
    let vive = false;
    const ahoraMismo = [...tareas];
    for (const t of ahoraMismo) if (tareas.has(t)) { t._viva = t.paso(dt); if (t._viva) vive = true; }
    for (const t of ahoraMismo) if (tareas.has(t)) t.pintar();
    for (const t of ahoraMismo) if (tareas.has(t) && !t._viva && !t.enMano) { tareas.delete(t); t.acabar?.(); }
    if (vive || id) pedir(); else antes = 0;
  }
  function pedir() { if (!id) id = requestAnimationFrame(cuadro); }
  return {
    poner(t) { tareas.add(t); pedir(); return t; },
    quitar(t) { tareas.delete(t); },
    /** El puntero se movió: hay algo nuevo que calcular. */
    despertar: pedir,
    /** Lleva todo a su sitio ahora mismo (antes de deshacer, de guardar o de cambiar de superficie). */
    terminar() { for (const t of [...tareas]) if (!t.enMano) { tareas.delete(t); t.acabar?.(true); } },
    get activo() { return !!id; },
    /** Duración mediana de los últimos cuadros, en ms: dice si el equipo va justo. */
    get ritmo() { if (intervalos.length < 6) return 0; const o = [...intervalos].sort((a, b) => a - b); return o[o.length >> 1]; },
    destruir() { cancelAnimationFrame(id); id = 0; tareas.clear(); }
  };
}
