// Agenda 3D: une forma, papel, cuerpo, luz y mano. La usan el visor (/agenda-3d) y el paso
// «Tu agenda». Quien la crea le da el lienzo, las medidas y una función que pinta páginas.
//
// Cómo se maneja
//   tapa      se toma por el canto y gira en su bisagra; al soltarla sigue su impulso y su peso
//   hoja      se toma de cualquier punto; el papel se curva desde ahí (papel.js)
//   agenda    cerrada y tomada del centro se levanta, se ladea y se le da la vuelta
//   fondo     gira la vista; rueda o dos dedos, acercan
// Con todo quieto se revela la «foto» (estudio.js) y deja de pintar.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { crearEstudio } from './estudio.js';
import { crearCuerpo, crearMateriales } from './cuerpo.js';
import { clamp, curvaHoja, enCurva, lerp, medidas, pintarSuelo, poseTapa, suave } from './forma.js';
import { caminoMano, constantesPapel, Hoja, idx, NC, NF, separar, SUELO0, SUELON } from './papel.js';
import { CajaRigida } from './cuerpo-rigido.js';
import { Cinta } from './cinta.js';

const PI = Math.PI;
const FIS_TAPA = { G: 97, amort: 1.2, aire: 0.12, fricEst: 3.5, fricDin: 0.8, rebAbre: 0.14, rebCierra: 0.07 };
const BLANCA = null;

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.lienzo
 * @param {HTMLElement} [o.zona]   quién recibe el puntero; por defecto, el lienzo
 * @param {boolean} [o.mesa]       con mesa (visor) o apoyada en la propia página
 * @param {boolean} [o.orbita]     arrastrar el fondo gira la vista. Sin ella la cámara va sola, de
 *        encuadre { az, pol } cerrada a encuadre { azAbierta, polAbierta } abierta
 * @param {object} [o.medidas]     tacoMm, cartonMm… (forma.js)
 * @param {number} [o.hojas]       hojas físicas, con la primera y la última en blanco
 * @param {(n: number, urge: boolean) => (HTMLCanvasElement|ImageBitmap|null|Promise<HTMLCanvasElement|null>)} o.pagina
 *        cara n: 2i es el frente de la hoja i y 2i + 1 su dorso. null: en blanco. urge: ya está a la
 *        vista; si se había pedido sin prisa, se vuelve a llamar con urge
 * @param {(e: object) => void} [o.alCambiar]  estado visible: abierta, pasadas, base
 * @param {(tipo: string, fuerza: number) => void} [o.alSonar]
 */
export function crearAgenda({ lienzo, zona = lienzo, mesa = true, medidas: med = {}, hojas: N = 74, pagina, alCambiar = () => {}, alSonar = () => {}, tactil = matchMedia('(pointer: coarse)').matches, dprMax = tactil ? 1.75 : 2, puntosMax = tactil ? 3.2e6 : 9e6, orbita = true, encuadre = {} }) {
  const est = crearEstudio({ lienzo, mesa, tactil, dprMax });
  const { renderer, escena, camara } = est;
  const ANISO = Math.min(tactil ? 4 : 12, renderer.capabilities.getMaxAnisotropy());
  const M = medidas({ ...med, hojas: N });
  const mats = crearMateriales(est.taps, ANISO); mats.anisotropia();
  const cuerpo = crearCuerpo(M, mats), libro = cuerpo.grupo;
  libro.matrixAutoUpdate = true;
  escena.add(libro);
  const cinta = new Cinta(M, cuerpo.NCI);
  libro.add(cuerpo.cinta);
  let K = constantesPapel({});
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- estado ----------
  const tapa = { beta: 0, w: 0, agarre: null, auto: null, levanta: 0, levantaObj: 0 };
  let base = 1;                     // qué tapa descansa en la mesa: 1 la contraportada, −1 la portada
  let X = 0;                        // sitio de la agenda en la mesa
  let izq = 0;                      // hojas posadas a la izquierda
  let vuelo = [];                   // hojas en el aire, de izquierda a derecha
  let libre = null;                 // agenda en la mano o cayendo (cuerpo rígido)
  let marca = Math.min(12, N - 2), ladoCinta = -1, viajeCinta = null;
  let elast = 0, conElastico = true;
  let formaSucia = true, vistaSucia = true;
  const enAire = () => vuelo.reduce((n, h) => n + h.grupo, 0);
  const cerrada = () => tapa.beta < 1e-3 && !tapa.agarre && !tapa.auto;
  const abierta = () => tapa.beta > PI - 1e-3 && !tapa.agarre && !tapa.auto;
  let seAbrio = false;              // para la página: cambia al soltar la tapa o cuando pasa sola de la mitad

  // ---------- sitio de la agenda ----------
  const Qpi = poseTapa(M, PI).Q, Q0 = poseTapa(M, 0).Q;
  const c0 = new THREE.Vector3((M.XS - 1 + M.W + M.CEJA) / 2, M.C + M.T / 2, 0);   // centro de la agenda cerrada
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();
  const EJE_X = new THREE.Vector3(1, 0, 0), EJE_Z = new THREE.Vector3(0, 0, 1);
  /** Transformación del grupo con la tapa a `beta`; sirve también para saber dónde estaría un punto */
  function sitio(beta, pos, quat) {
    if (base > 0) { pos.set(X, 0, 0); quat.identity(); return; }
    const Q = poseTapa(M, beta).Q, r = PI - beta, c = Math.cos(r), s = Math.sin(r);
    pos.set(X + Qpi[0] - (c * Q[0] - s * Q[1]), Qpi[1] - (s * Q[0] + c * Q[1]), 0);
    quat.setFromAxisAngle(EJE_Z, r);
  }
  function colocarLibro() {
    if (libre) { libro.quaternion.copy(libre.q); libro.position.copy(c0).applyQuaternion(libre.q).negate().add(libre.p); }
    else sitio(tapa.beta, libro.position, libro.quaternion);
    libro.updateMatrixWorld(true);
  }
  const centroX = (e) => (base > 0 ? X + lerp(c0.x, -12, e) : X + lerp(Qpi[0] + Q0[0] - c0.x, -12, e));

  // ---------- hojas ----------
  let rafaga = null;
  const reserva = [];
  const nuevaMalla = () => { const m = reserva.pop() || cuerpo.crearHoja(); m.visible = true; return m; };
  const guardarMalla = (m) => { m.visible = false; m.userData.hoja = null; reserva.push(m); };
  const arribaDer = cuerpo.crearHoja(), arribaIzq = cuerpo.crearHoja();
  const curvas = { der: undefined, izq: undefined, tmp: undefined };
  const suelo = new Float32Array(SUELON);
  const E = { bx: 0, by: 0, nx: 0, ny: 0, suelo, K };

  // Texturas de las páginas: se piden cuando hacen falta y se guardan las últimas
  const paginas = new Map(); let turno = 0, version = 0;
  const TOPE = tactil ? 14 : 22;
  function textura(n, urge = true) {
    if (n < 0 || n >= 2 * N) return BLANCA;
    let p = paginas.get(n);
    if (!p) {
      p = { tex: null, uso: turno + 1, urge };
      paginas.set(n, p);
      const v = version, poner = (img) => {
        if (v !== version || !img || paginas.get(n) !== p) return;
        const t = img.isTexture ? img : new THREE.CanvasTexture(img);
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
        renderer.initTexture(t);
        p.tex = t; vestirHojas(); despertar();
      };
      const r = pagina?.(n, urge);
      if (r && typeof r.then === 'function') { p.falta = true; r.then(poner, () => {}); } else poner(r);
      if (paginas.size > TOPE) {
        const viejas = [...paginas].sort((a, b) => a[1].uso - b[1].uso);
        for (const [k, q] of viejas) { if (paginas.size <= TOPE || q.uso >= turno - 3) break; q.tex?.dispose(); paginas.delete(k); }
      }
    }
    // se había pedido sin prisa y ya se está viendo: pasa adelante
    if (urge && !p.urge) { p.urge = true; if (p.falta && !p.tex) pagina(n, true); }
    p.uso = ++turno;
    return p.tex;
  }
  const BL = arribaDer.material.userData.u.cara.value;
  // En una ráfaga nadie alcanza a leer las hojas que corren: llevan una página ya pintada en vez de
  // pintar catorce en medio segundo, que se notaría como un tirón
  const suplente = [null, null];
  const deMano = (n) => { const t = paginas.get(n)?.tex; if (t) { suplente[n & 1] = t; return t; } return suplente[n & 1]; };
  function vestir(malla, i, j = i, corre = false) {
    const u = malla.material.userData.u, cara = corre ? deMano : textura;
    u.cara.value = cara(2 * i) || BL; u.dorso.value = cara(2 * j + 1) || BL; u.semilla.value = (i * 7.31) % 5;
  }
  function vestirHojas() {
    const d = izq + enAire(), corre = !!rafaga || vuelo.some((h) => h.rapida);
    if (d < N) vestir(arribaDer, d, d, corre);
    if (izq > 0) vestir(arribaIzq, izq - 1, izq - 1, corre);
    for (const h of vuelo) vestir(h.malla, h.i, h.i + h.grupo - 1, !!h.rapida);
  }
  let previo = 0;
  function anticipar(iz = izq, d = izq + enAire(), urge = false) {
    // las vecinas se preparan con el hilo libre, de a una
    clearTimeout(previo);
    const lista = [2 * d, 2 * d + 1, 2 * d + 2, 2 * d + 3, 2 * iz - 1, 2 * iz - 2, 2 * iz - 3, 2 * d + 4].filter((n) => n >= 0 && n < 2 * N && !paginas.has(n));
    const una = () => { const n = lista.shift(); if (n === undefined) return; textura(n, urge); previo = setTimeout(una, 40); };
    previo = setTimeout(una, 60);
  }

  function levantarHoja(signo, grupo = 1) {
    // saca una hoja (o un grupo) de su pila y la deja lista para volar
    const d = izq + enAire();
    let h;
    if (signo > 0) {
      if (d >= N) return null;
      grupo = Math.min(grupo, N - d);
      h = { i: d, grupo }; vuelo.push(h);
    } else {
      if (izq <= 0) return null;
      grupo = Math.min(grupo, izq);
      izq -= grupo; h = { i: izq, grupo }; vuelo.unshift(h);
    }
    Object.assign(h, { signo, malla: nuevaMalla(), fis: null, rapida: null, auto: null, posando: 0, av: signo > 0 ? 0 : 1, curva: undefined });
    h.malla.userData.hoja = h;
    return h;
  }
  const curvaReposo = (h, lado) => curvaHoja(M, cuerpo.B, h.i + (lado > 0 ? 0 : h.grupo - 1), lado, h.curva, 0.12);
  function darFisica(h) {
    if (h.fis) return;
    h.fis = new Hoja();
    h.curva = curvaReposo(h, h.signo);
    h.fis.poner((s, o) => enCurva(M, h.curva, s, o));
  }
  function bisagraDe(h) {
    const B = cuerpo.B, s = (M.T / 2) * (1 - (2 * (h.i + 0.5)) / N);
    const j = clamp(Math.sin(PI * B.g));
    const s2 = (M.T / 2) * (1 - (2 * B.pasadas) / N), q = lerp(s, s2, j);
    E.bx = B.centro[0] + B.u[0] * q; E.by = B.centro[1] + B.u[1] * q; E.nx = B.n[0]; E.ny = B.n[1];
  }

  // ---------- manos automáticas: botones, teclado y toques ----------
  function pasarSola(signo) {
    const h = levantarHoja(signo);
    if (!h) return false;
    apartarCinta(signo, h);
    darFisica(h);
    h.auto = { t: 0, dur: 0.62, f: NF - 1, z: M.H / 2 - M.H / NF };
    alSonar('hoja', 1); vestirHojas(); anticipar(); despertar();
    return true;
  }
  // La cinta descansa en una de las dos páginas; antes de mover la hoja en la que está, se pasa a la otra
  function apartarCinta(signo, h) {
    const enMedio = signo > 0 ? marca === h.i : marca === h.i + 1;
    if (enMedio && ladoCinta === signo) { viajeCinta = { de: ladoCinta, t: 0 }; ladoCinta = -signo; }
  }

  function manoTapa(abrir) {
    const T = tapa;
    T.levantaObj = 0; T.levanta = 0; T.agarre = null;
    T.auto = { t: 0, dur: abrir ? 0.46 : 0.42, desde: T.beta, hasta: abrir ? 1.95 : 1.15, salida: abrir ? 1.8 : -1.8 };
    prepararTapa();
    despertar();
  }
  // Al empezar a abrir, las hojas quedan del lado de la tapa que no se mueve
  function prepararTapa() {
    if (tapa.beta < 0.02) { izq = base > 0 ? 0 : N; vestirHojas(); anticipar(); }
  }
  let cola = [];                    // lo que falta por hacer después de lo que se está moviendo
  const ocupada = () => !!(tapa.agarre || tapa.auto || tapa.w || vuelo.length || libre);
  function adelante() {
    if (cerrada()) { if (base > 0) manoTapa(true); return; }
    if (!abierta() || libre) return;
    if (izq + enAire() < N) pasarSola(1);
    else if (!vuelo.length) { base = -1; manoTapa(false); }
  }
  function atras() {
    if (cerrada()) { if (base < 0 && !libre) manoTapa(true); return; }
    if (!abierta() || libre) return;
    if (izq > 0) pasarSola(-1);
    else if (!vuelo.length) { base = 1; manoTapa(false); }
  }
  function cerrar() {
    if (cerrada() || tapa.auto || tapa.agarre) return;
    if (vuelo.length) { cola = [cerrar]; return; }
    if (abierta()) base = izq >= N ? -1 : 1;
    manoTapa(false);
  }
  function abrir() { if (libre) { cola = [abrir]; return; } if (cerrada()) manoTapa(true); }
  /** Le da la vuelta: de la portada a la contraportada y al revés. Abierta, primero la cierra. */
  function voltear() {
    if (libre) return;
    if (!cerrada()) { cola = [voltear]; cerrar(); return; }
    tomarLibro();
    libre.auto = { t: 0, dur: 0.95, desde: base > 0 ? 0 : PI, x: libre.caja.p.x };
    alSonar('tela', 0.6); despertar();
  }
  /** Va a un pliego: `n` hojas a la izquierda. Lejos, deja correr las hojas como con el pulgar */
  function irA(n, { suave: anim = true } = {}) {
    n = clamp(Math.round(n), 0, N);
    if (!anim || quieto.matches || !abierta()) {
      if (vuelo.length) { vuelo.forEach((h) => guardarMalla(h.malla)); vuelo = []; }
      izq = n; vestirHojas(); anticipar(); formaSucia = true; despertar(); alCambiar(estado());
      return;
    }
    const d = n - (izq + (vuelo.length ? enAire() : 0));
    if (!d) return;
    const signo = Math.sign(d), total = Math.abs(d);
    if (total === 1) { pasarSola(signo); return; }
    const cuantas = Math.min(total, 7), T = cuantas > 3 ? 0.44 : 0.52;
    let queda = total;
    const pasos = [];
    for (const n of [2, 3, 4, 5]) deMano(n);
    anticipar(n, n, true);                                       // el pliego de llegada, mientras corren
    for (let k = 0; k < cuantas; k++) { const g = Math.ceil(queda / (cuantas - k)); pasos.push(g); queda -= g; }
    pasos.sort((a, b) => b - a);
    rafaga = { signo, pasos, t: 0, cada: cuantas > 1 ? 0.075 : 0, dur: T };
    despertar();
  }

  // ---------- la agenda en la mano ----------
  function tomarLibro() {
    colocarLibro();
    const caja = new CajaRigida((M.W + M.CEJA - M.XS + 1) / 2, M.C + M.T / 2, M.HB / 2);
    caja.q.copy(libro.quaternion); caja.p.copy(c0).applyQuaternion(caja.q).add(libro.position);
    libre = { caja, get p() { return caja.p; }, get q() { return caja.q; }, auto: null, mano: null, ro: base > 0 ? 0 : PI };
    caja.mano = { p: caja.p.clone(), q: caja.q.clone(), wp: 17, wq: 19 };
    tapa.levanta = tapa.levantaObj = 0;
    return libre;
  }
  function llevar(ro, cab, x, alto) {
    const m = libre.caja.mano;
    m.q.setFromAxisAngle(EJE_X, cab).multiply(_q.setFromAxisAngle(EJE_Z, ro));
    m.p.set(x, alto + libre.caja.extension(m.q), cab * 14);
    libre.ro = ro;
  }
  /**
   * La pone en la mano, cerrada y mirando a quien la ve: centro (x, y) del lienzo, puntos por
   * milímetro y giro en grados con los ejes de CSS. `posar` la deja en su sitio.
   */
  function enMano({ x, y, escala, giro: [gx, gy, gz] }) {
    if (vuelo.length) { vuelo.forEach((h) => guardarMalla(h.malla)); vuelo = []; }
    Object.assign(tapa, { beta: 0, w: 0, agarre: null, auto: null, levanta: 0, levantaObj: 0 });
    base = 1; X = 0; izq = 0; rafaga = null; cola = []; eC = 0; lejos = 0; seAbrio = false; cx = centroX(0); vestirHojas();
    controles.target.x = cx; vistaAuto(); camara.updateMatrixWorld(true);
    if (!libre) tomarLibro();
    rect = { left: 0, top: 0, width: tamL.w, height: tamL.h };
    const c = libre.caja, D = tamL.H / 2 / (Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2) * escala);
    const d = THREE.MathUtils.degToRad, e = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(); camara.matrixWorld.extractBasis(e, a, b);
    apuntar(x, y); c.p.copy(rayo.ray.direction).multiplyScalar(-D / rayo.ray.direction.dot(b)).add(rayo.ray.origin);
    // ejes de CSS (x derecha, y abajo, z hacia quien mira) en el mundo; la agenda tiene su x a la
    // derecha, su cara de arriba hacia quien mira y su pie abajo
    const cs = [Math.cos(d(gx)), Math.sin(d(gx)), Math.cos(d(gy)), Math.sin(d(gy)), Math.cos(d(gz)), Math.sin(d(gz))];
    const gira = (v) => {
      let [p, q, r] = v; [p, q] = [p * cs[4] - q * cs[5], p * cs[5] + q * cs[4]]; [p, r] = [p * cs[2] + r * cs[3], -p * cs[3] + r * cs[2]]; [q, r] = [q * cs[0] - r * cs[1], q * cs[1] + r * cs[0]];
      return new THREE.Vector3().addScaledVector(e, p).addScaledVector(a, -q).addScaledVector(b, r);
    };
    c.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(gira([1, 0, 0]), gira([0, 0, 1]), gira([0, 1, 0])));
    c.v.set(0, 0, 0); c.w.set(0, 0, 0);
    c.mano = { p: c.p.clone(), q: c.q.clone(), wp: 26, wq: 26 };
    Object.assign(libre, { auto: null, posar: null, mano: null, ro: 0, sono: false, llega: null, espera: true, deMano: true });
    elast = 0; primera = formaSucia = vistaSucia = true;
    colocarLibro(); formar(0); cinta.puesta = false; for (let k = 0; k < 50; k++) moverCinta(1 / 60);
    est.dibujar(true); despertar();
  }
  /** De la mano a la página: baja, se endereza y se suelta a un par de milímetros */
  function posar(dur = 1.05) {
    if (!libre?.espera) return;
    const c = libre.caja;
    libre.espera = false;
    libre.llega = { t: 0, dur, p0: c.p.clone(), q0: c.q.clone(), p1: c0.clone().add(_v.set(0, 2.6, 0)), q1: new THREE.Quaternion() };
    despertar();
  }
  function pasoLibre(dt) {
    const L = libre, c = L.caja;
    if (L.espera && !L.mano) return;
    if (L.llega) {
      const A = L.llega; A.t += dt;
      const u = clamp(A.t / A.dur), k = u * u * u * (u * (6 * u - 15) + 10), g = clamp(u * 1.12), kg = g * g * (3 - 2 * g);
      if (c.mano) { c.mano.p.lerpVectors(A.p0, A.p1, k); c.mano.q.slerpQuaternions(A.q0, A.q1, kg); c.mano.p.y = Math.max(c.mano.p.y, c.extension(c.mano.q) + 1.5); }
      if (u >= 1 && c.p.y - c.extension() < 5) { c.mano = null; L.llega = null; }
    } else if (L.auto) {
      const A = L.auto; A.t += dt;
      const u = clamp(A.t / A.dur), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const alto = 46 * Math.pow(Math.sin(PI * clamp(u * 1.06)), 0.8);
      if (c.mano) llevar(A.desde + PI * e, -0.16 * Math.sin(PI * u), A.x, Math.max(1.5, alto));
      if (u >= 1 && c.mano && Math.abs(c.p.y - c.extension()) < 9) c.mano = null;
    } else if (L.posar && c.mano) {
      // la mano la acompaña hasta casi tocar la mesa y la suelta
      const P = L.posar; P.t += dt;
      const k = suave(clamp(P.t / P.dur));
      llevar(lerp(P.ro0, P.ro, k), lerp(P.cab0, 0, k), P.x, lerp(P.alto, 3, Math.pow(k, 1.6)));
      if (P.t >= P.dur && c.p.y - c.extension() < 11) c.mano = null;
    }
    const antes = c.v.y, toca = c.paso(dt);
    if (toca && !c.mano && antes < -40 && !L.sono) { L.sono = true; alSonar('mesa', Math.min(1, -antes / 260)); }
    const r = c.reposo();
    if (r) {
      base = r;
      X = r > 0 ? c.p.x - c0.x : c.p.x + c0.x - Qpi[0] - Q0[0];
      libre = null; formaSucia = true; alCambiar(estado());
    }
  }

  // ---------- avance de un cuadro ----------
  function pasoTapa(dt) {
    const T = tapa;
    if (T.agarre) { return; }
    if (T.auto) {
      const A = T.auto; A.t += dt;
      const k = clamp(A.t / A.dur), e = 1 - Math.pow(1 - k, 2.3) * (1 - k * 0.0);
      const e2 = e * suave(clamp(k * 3.2));                    // arranca con peso
      T.beta = lerp(A.desde, A.hasta, e2);
      if (k >= 1) { T.w = A.salida; T.auto = null; }
      return;
    }
    if (T.beta < 0.15 && T.w === 0 && (T.levantaObj > 0 || T.levanta > 1e-4)) {
      T.levanta += (T.levantaObj - T.levanta) * (1 - Math.exp(-dt / 0.09));
      if (T.levantaObj === 0 && T.levanta < 4e-4) T.levanta = 0;
      T.beta = T.levanta; formaSucia = true;
      return;
    }
    if (T.w === 0 && (T.beta === 0 || T.beta === PI)) return;
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let k = 0; k < n; k++) {
      const g = -FIS_TAPA.G * Math.cos(T.beta), dentro = T.beta > 0.02 && T.beta < PI - 0.02;
      if (dentro && Math.abs(T.w) < 0.05 && Math.abs(g) < FIS_TAPA.fricEst) { T.w = 0; return; }
      // el aire que queda entre la tapa y las hojas amortigua el final
      const hueco = T.beta < PI / 2 ? T.beta : PI - T.beta, colchon = Math.sign(T.w) === (T.beta < PI / 2 ? -1 : 1) ? 1.5 / (hueco + 0.05) : 0;
      T.w += (g - (FIS_TAPA.amort + colchon) * T.w - FIS_TAPA.aire * T.w * Math.abs(T.w) - Math.sign(T.w) * FIS_TAPA.fricDin) * h;
      T.beta += T.w * h;
      if (T.beta <= 0) { alSonar('tapa', Math.min(1, -T.w / 9)); T.beta = 0; T.w = T.w < -2.2 ? -T.w * FIS_TAPA.rebCierra : 0; }
      if (T.beta >= PI) { alSonar('mesa', Math.min(0.7, T.w / 12)); T.beta = PI; T.w = T.w > 2.2 ? -T.w * FIS_TAPA.rebAbre : 0; }
      if (T.w === 0) break;
    }
  }

  const _o = [0, 0];
  function pasoHojas(dt) {
    if (rafaga) {
      const R = rafaga; R.t += dt; let movido = false;
      while (R.pasos.length && R.t >= 0) {
        const h = levantarHoja(R.signo, R.pasos.shift());
        if (h) { apartarCinta(R.signo, h); movido = true; h.rapida = { t: 0, dur: R.dur, c: 0 }; alSonar('hoja', 0.5); }
        R.t -= R.cada;
      }
      if (movido) vestirHojas();
      if (!R.pasos.length) rafaga = null;
    }
    if (!vuelo.length) return;
    pintarSuelo(suelo, SUELO0, M.C + 0.2, [cuerpo.curvaDer(), cuerpo.curvaIzq()]);
    for (const h of vuelo) {
      bisagraDe(h);
      if (h.rapida) {
        const r = h.rapida; r.t += dt;
        const u = clamp(r.t / r.dur), e = suave(u);
        h.av = h.signo > 0 ? e : 1 - e; r.u = u;
        continue;
      }
      if (h.auto) {
        const A = h.auto; A.t += dt;
        const u = clamp(A.t / A.dur), e = suave(u * 0.93 + 0.07 * u);
        const a0 = A.desde || 0, pos = lerp(a0, 1, e);
        if (pos < 0.8) {
          caminoMano(pos, h.signo, M.W, E.bx, E.by, _o);
          manoEn(h, A.f, NC, _o[0], _o[1], A.z);
        } else { h.fis.agarre = null; h.auto = null; }
      }
      h.fis.paso(dt, E);
      h.av = h.fis.avance(E.bx, E.by);
    }
    for (let k = 1; k < vuelo.length; k++) if (vuelo[k - 1].fis && vuelo[k].fis) separar(vuelo[k - 1].fis, vuelo[k].fis, E.bx, E.by);
  }
  // Lleva un punto de la hoja a (x, y, z) sin pedirle que se estire
  function manoEn(h, f, c, x, y, z) {
    const r = (c / NC) * M.W * 0.985, zr = (f / NF - 0.5) * M.H, dz = clamp(z - zr, -r * 0.4, r * 0.4);
    let dx = x - E.bx, dy = Math.max(y - E.by, -M.T);
    const max = Math.sqrt(r * r - dz * dz), l = Math.hypot(dx, dy);
    if (l > max) { dx *= max / l; dy *= max / l; }
    h.fis.agarre = { f, c, x: E.bx + dx, y: E.by + dy, z: zr + dz };
  }

  function asentarHojas(dt) {
    for (const h of vuelo) {
      if (h.rapida) { if (h.rapida.u >= 1) h.lista = h.signo; continue; }
      if (h.auto || h.agarrada) { h.posando = 0; h.lista = 0; continue; }
      const lado = h.av > 0.5 ? -1 : 1;
      h.curva = curvaReposo(h, lado);
      const m = h.fis.medir((s, o) => enCurva(M, h.curva, s, o));
      if (!h.posando && (h.av < 0.03 || h.av > 0.97) && m.lejos < 9 && m.rapida < 170) { h.posando = 1e-6; h.haciaLado = lado; alSonar('posa', 0.4); }
      if (h.posando) { h.posando = Math.min(1, h.posando + dt / 0.16); if (h.posando >= 1) h.lista = -h.haciaLado; }
    }
    // solo se suman a la pila las que ya no tienen otra debajo
    let cambio = false;
    while (vuelo.length && vuelo[0].lista > 0) { const h = vuelo.shift(); izq += h.grupo; guardarMalla(h.malla); cambio = true; }
    while (vuelo.length && vuelo[vuelo.length - 1].lista < 0) { const h = vuelo.pop(); guardarMalla(h.malla); cambio = true; }
    if (cambio) { vestirHojas(); if (!vuelo.length) anticipar(); formaSucia = true; alCambiar(estado()); }
  }

  // Hoja de una ráfaga: se dibuja con una curva calculada, sin simular
  const _cr = new Float32Array(90);
  function curvaRapida(h, destino) {
    const u = h.av, th = PI * u, s = h.signo;
    const c = s * 1.25 * Math.sin(PI * u), cola2 = curvaReposo(h, u < 0.5 ? 1 : -1), w = Math.pow(Math.abs(2 * u - 1), 5);
    let x = E.bx, y = E.by, sa = 0;
    for (let q = 0; q < 45; q++) {
      const sq = Math.pow(q / 44, 1.65) * M.W, ds = sq - sa, m = (sq + sa) / 2 / M.W; sa = sq;
      const a = th - c * (Math.pow(m, 1.2) - 0.32);
      x += Math.cos(a) * ds; y += Math.sin(a) * ds;
      destino[q * 2] = lerp(x, cola2[q * 2], w); destino[q * 2 + 1] = Math.max(lerp(y, cola2[q * 2 + 1], w), M.C + 0.3);
    }
    h.curva = cola2;
    return destino;
  }

  // Cuánto cielo le tapa a cada página lo que tiene encima
  function ocluir() {
    const b = tapa.beta, der = (m, a, l = M.W) => m.material.userData.u.techo.value.set(a, l), izqU = (m, a, l = M.W) => m.material.userData.u.techoB.value.set(a, l);
    const thF = vuelo.length ? PI * vuelo[0].av : null, thU = vuelo.length ? PI * vuelo[vuelo.length - 1].av : null;
    der(arribaDer, thU ?? b); izqU(arribaIzq, thF === null ? b : PI - thF);
    vuelo.forEach((h, k) => {
      const t = PI * h.av;
      der(h.malla, k ? PI * vuelo[k - 1].av - t : PI - t); izqU(h.malla, k < vuelo.length - 1 ? t - PI * vuelo[k + 1].av : t);
    });
    const v = 0.5 * Math.sin(PI * cuerpo.B.g);
    for (const m of [arribaDer, arribaIzq, ...vuelo.map((h) => h.malla)]) m.material.userData.u.valle.value = 0.35 + v * 0.5;
    const g1 = cuerpo.matCgD.userData.u, g2 = cuerpo.matCgT.userData.u;
    g1.techo.value.set(izq > 0 || b < 0.02 ? 0.02 : thF === null ? b : PI - thF, M.W);
    g2.techo.value.set(izq + enAire() < N ? 0.02 : thU ?? b, M.W);
    cuerpo.matPl.userData.u.techo.value.set(b, M.W); cuerpo.matPlBajo.userData.u.techo.value.set(b, M.W);
  }

  function formar(dt) {
    const enV = vuelo.reduce((s, h) => s + h.av * h.grupo, 0), aire = enAire();
    cuerpo.pose(tapa.beta, izq + enV, izq, izq + aire);
    const B = cuerpo.B, d = izq + aire, abre = tapa.beta > 0.004;
    arribaDer.visible = d < N && (abre || false); arribaIzq.visible = izq > 0 && abre;
    if (arribaDer.visible) { curvas.der = curvaHoja(M, B, d - 0.5, 1, curvas.der, 0.05); cuerpo.formarHoja(arribaDer, curvas.der); }
    if (arribaIzq.visible) { curvas.izq = curvaHoja(M, B, izq - 0.5, -1, curvas.izq, 0.05); cuerpo.formarHoja(arribaIzq, curvas.izq); }
    for (const h of vuelo) {
      bisagraDe(h);
      if (h.rapida) cuerpo.formarHoja(h.malla, curvaRapida(h, _cr));
      else cuerpo.formarHoja(h.malla, h.curva, h.fis, suave(h.posando));
    }
    // elástico: suelto antes de que la tapa suba, y de vuelta cuando ya cerró
    const quiere = tapa.beta > 0.03 || !conElastico ? 1 : 0;
    const antes = elast;
    elast = quiere ? Math.max(elast + dt / 0.26, clamp(tapa.beta / 0.3)) : elast - dt / 0.3;
    elast = clamp(elast);
    if (antes > 0.5 && elast <= 0.5) alSonar('elastico', 0.5);
    if (elast !== antes || primera) cuerpo.actualizarElastico(suave(elast));
    cuerpo.elastico.visible = conElastico;
    ocluir();
    primera = false;
    return elast !== antes;
  }
  let primera = true;

  function moverCinta(dt) {
    if (!cuerpo.cinta.visible) return false;
    const pas = izq + enAire(), B = cuerpo.B;
    let lado = marca < izq ? -1 : marca > pas ? 1 : ladoCinta;
    if (tapa.beta < 0.02) lado = base > 0 ? 1 : -1;
    cinta.enMano = !!libre?.deMano; cinta.enEspera = cinta.enMano && libre.espera;
    // cuántas hojas tiene del lado de la mesa, que es hacia donde se hunde
    let mov = cinta.mover(dt, libro, B, marca, lado, cuerpo.T, marca < izq ? marca : marca > pas ? N - marca : 0);
    if (viajeCinta) {
      // de una página a la otra, en un arco bajo
      const V = viajeCinta; V.t += dt / 0.24;
      if (V.t >= 1) viajeCinta = null;
      else {
        const e = suave(V.t), fin = cinta.pts.map((p) => p.slice());
        cinta.dentro(B, marca, V.de);
        for (let k = 0; k < 14; k++) { const p = cinta.pts[k], f = fin[k]; for (let j = 0; j < 3; j++) p[j] = lerp(p[j], f[j], e); p[1] += Math.sin(PI * e) * 5; }
      }
      mov = true;
    }
    cuerpo.formarCinta(cinta.pts, cinta.anc, cinta.escondida);
    return mov;
  }

  // ---------- encuadre ----------
  // sin órbita la cámara va sola y el arrastre del fondo queda para la página
  const controles = orbita ? new OrbitControls(camara, lienzo) : { target: new THREE.Vector3(), update() { return false; }, addEventListener() {}, dispose() {} };
  if (orbita) Object.assign(controles, { enableDamping: true, dampingFactor: 0.075, enablePan: false, enableZoom: orbita, enableRotate: orbita, minDistance: 150, maxDistance: 1500, minPolarAngle: 0.02, maxPolarAngle: THREE.MathUtils.degToRad(86), rotateSpeed: 0.65, zoomSpeed: 0.8 });
  let lejos = 0;                                  // con la agenda en alto la cámara se aparta, para que quepa
  let libreV = 1, libreH = 1, eC = 0, cx = 0;     // parte de la vista que no tapan los mandos
  const tamL = { w: 1, h: 1, H: 1 };              // lienzo, y alto de la vista entera
  let marco = null, marcoObj = null;              // zona libre del lienzo donde va la agenda
  const holgura = encuadre.holgura || 1;
  function distancia(e) {
    // la esfera que contiene la agenda, algo achatada: vista desde arriba no necesita tanto
    const r = lerp(142, 196, e), t = Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2);
    // con la cámara fija se sabe cómo se ve: se ajusta a su silueta y aprovecha el sitio
    if (!orbita) { const k = suave(e); return (Math.max(lerp(104, 160, k) / (t * libreH), lerp(126, 118, k) / (t * libreV)) + 60) * holgura; }
    return (r / Math.sin(Math.min(Math.atan(t * libreV) * 1.06, Math.atan(t * libreH) * 0.93))) * 0.94 * holgura;
  }
  function escalar(k) {
    if (!isFinite(k) || Math.abs(k - 1) < 1e-6) return;
    camara.position.sub(controles.target).multiplyScalar(k).add(controles.target);
  }
  function correr(dx) { controles.target.x += dx; camara.position.x += dx; }
  function vistaAuto() {
    if (orbita) return;
    const e = suave(eC), a = THREE.MathUtils.degToRad(lerp(encuadre.az ?? -16, encuadre.azAbierta ?? 0, e)), p = THREE.MathUtils.degToRad(lerp(encuadre.pol ?? 42, encuadre.polAbierta ?? 24, e));
    const d = distancia(eC) + lejos, t = controles.target;
    t.y = (encuadre.y ?? 8) + lejos * 0.42;
    camara.position.set(t.x + d * Math.sin(p) * Math.sin(a), t.y + d * Math.cos(p), t.z + d * Math.sin(p) * Math.cos(a));
    camara.lookAt(t);
  }
  // La vista entera se abre alrededor del centro de la zona libre
  function encuadrar() {
    const { w, h } = tamL, mx = marco.x + marco.w / 2, my = marco.y + marco.h / 2, W = 2 * Math.max(mx, w - mx), H = 2 * Math.max(my, h - my);
    const antes = tamL.lista ? distancia(eC) : 0;
    tamL.H = H; camara.aspect = W / H;
    if (Math.abs(W - w) > 0.5 || Math.abs(H - h) > 0.5) camara.setViewOffset(W, H, W / 2 - mx, H / 2 - my, w, h); else camara.clearViewOffset();
    camara.updateProjectionMatrix();
    libreV = marco.h / H; libreH = marco.w / H;
    if (tamL.lista) { if (orbita) escalar(distancia(eC) / antes); else vistaAuto(); }
    tamL.lista = true; vistaSucia = true;
  }
  function seguirMarco(dt) {
    if (!marcoObj) return false;
    const k = 1 - Math.exp(-dt / 0.13); let falta = 0;
    for (const j of ['x', 'y', 'w', 'h']) { const d = marcoObj[j] - marco[j]; falta = Math.max(falta, Math.abs(d)); marco[j] += d * k; }
    if (falta < 0.4) { marco = marcoObj; marcoObj = null; }
    encuadrar();
    return true;
  }
  function seguir(dt) {
    let m0 = seguirMarco(dt);
    if (!orbita) {
      const quiere = libre && !libre.espera && !libre.llega ? Math.max(0, libre.p.y - c0.y) * 1.6 : 0;
      if (Math.abs(quiere - lejos) > 0.05 || lejos) { lejos += (quiere - lejos) * (1 - Math.exp(-dt / 0.16)); if (!quiere && lejos < 0.05) lejos = 0; vistaAuto(); m0 = true; }
    }
    if (tapa.agarre || libre) return m0;
    const e = tapa.beta / PI, m = centroX(e), k = 1 - Math.exp(-dt / 0.24);
    const de = e - eC, dx = m - cx;
    if (Math.abs(de) < 2e-4 && Math.abs(dx) < 0.05) return m0;
    const e2 = Math.abs(de) < 1e-3 ? e : eC + de * k, x2 = Math.abs(dx) < 0.1 ? m : cx + dx * k;
    if (orbita) { escalar(distancia(e2) / distancia(eC)); correr(x2 - cx); } else controles.target.x += x2 - cx;
    eC = e2; cx = x2; vistaAuto();
    est.seguir(cx - 40, 0); formaSucia = true;
    return true;
  }
  function vista(az, pol, k = 1) {
    const a = THREE.MathUtils.degToRad(az), p = THREE.MathUtils.degToRad(pol), d = distancia(eC) * k, t = controles.target;
    camara.position.set(t.x + d * Math.sin(p) * Math.sin(a), t.y + d * Math.cos(p), t.z + d * Math.sin(p) * Math.cos(a));
    controles.update(); despertar();
  }

  // ---------- la mano ----------
  const rayo = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let rect = { left: 0, top: 0, width: 1, height: 1 };
  const enLienzo = (ev) => { rect = lienzo.getBoundingClientRect(); return [ev.clientX - rect.left, ev.clientY - rect.top]; };
  function apuntar(px, py) { ndc.set((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1); rayo.setFromCamera(ndc, camara); return rayo; }
  function aPantalla(v) { v.project(camara); return [(v.x + 1) / 2 * rect.width, (1 - v.y) / 2 * rect.height]; }
  const tocables = () => [cuerpo.portada, cuerpo.tras, cuerpo.cgDel, cuerpo.cgTras, arribaDer, arribaIzq, cuerpo.der.o, cuerpo.izq.o, ...libro.children.filter((o) => o.userData.parte === 'lomo'), ...vuelo.map((h) => h.malla)].filter((o) => o.visible);
  function tocar(px, py) { return apuntar(px, py).intersectObjects(tocables(), false)[0] || null; }

  /** Qué se toma en este punto: { tipo: 'tapa' | 'hoja' | 'libro' } o null (se gira la vista) */
  function queAgarra(px, py) {
    if (libre?.espera) return null;
    if (libre) { const t = tocar(px, py); return t ? { tipo: 'libro', hit: t } : null; }
    const hit = tocar(px, py);
    if (!hit) return null;
    const p = libro.worldToLocal(_v.copy(hit.point)).clone(), parte = hit.object.userData.parte;
    if (hit.object.userData.hoja) return { tipo: 'hoja', h: hit.object.userData.hoja, p };
    if (abierta()) {
      const medio = cuerpo.B.centro[0], ladoDer = p.x > medio, d = izq + enAire();
      if (parte === 'pagina' || parte === 'taco') {
        if (ladoDer) return d < N ? { tipo: 'hoja', signo: 1, p } : null;
        return izq > 0 ? { tipo: 'hoja', signo: -1, p } : null;
      }
      if (vuelo.length) return null;
      if (parte === 'lomo') return null;
      return { tipo: 'tapa', base: ladoDer ? -1 : 1, p };
    }
    if (tapa.beta > 0.02 && !cerrada()) return { tipo: 'tapa', base, p };
    // cerrada: el borde de delante abre, el resto la toma entera
    const u = (p.x - M.XQ) / M.WB;
    if (parte === 'taco' || u > 0.66) return { tipo: 'tapa', base, p, canto: u };
    return { tipo: 'libro', hit, p };
  }

  // Dónde queda en pantalla el punto tomado de la tapa con la tapa a `beta`
  const _pos = new THREE.Vector3(), _qu = new THREE.Quaternion();
  function puntoTapa(beta, A) {
    sitio(beta, _pos, _qu);
    if (base > 0) { const T = poseTapa(M, beta), c = Math.cos(beta), s = Math.sin(beta); _v2.set(T.Q[0] + c * A.x - s * A.y, T.Q[1] + s * A.x + c * A.y, A.z); }
    else _v2.set(M.XQ + A.x, M.C / 2 + A.y, A.z);
    return aPantalla(_v2.applyQuaternion(_qu).add(_pos));
  }
  // El avance de la mano sobre la recta que va de cerrada a abierta se vuelve ángulo; subir la mano
  // también levanta la tapa
  function anguloMano(S0, S1, Sup, px, py) {
    const ax = S1[0] - S0[0], ay = S1[1] - S0[1], L = Math.hypot(ax, ay) || 1;
    const u = ((px - S0[0]) * ax + (py - S0[1]) * ay) / (L * L);
    let ux = Sup[0] - (S0[0] + S1[0]) / 2, uy = Sup[1] - (S0[1] + S1[1]) / 2;
    const alto = Math.hypot(ux, uy) || 1; ux /= alto; uy /= alto;
    const v = ((px - S0[0]) * ux + (py - S0[1]) * uy) / alto, lin = PI * clamp(u);
    if (v <= 0.02) return lin;
    const sube = Math.asin(clamp(v));
    return u < 0.5 ? Math.max(lin, sube) : Math.min(lin, PI - sube);
  }

  // La mano que lleva una hoja va por un arco sobre la agenda: se busca dónde lo corta la línea de
  // visión. Si eso la alejaría de su altura en la página, sube por esa misma línea.
  const _ro = new THREE.Vector3(), _rd = new THREE.Vector3(), _inv = new THREE.Matrix4();
  function manoHoja(h, px, py) {
    apuntar(px, py); _inv.copy(libro.matrixWorld).invert();
    _ro.copy(rayo.ray.origin).applyMatrix4(_inv); _rd.copy(rayo.ray.direction).transformDirection(_inv);
    bisagraDe(h);
    const A = h.agarrada, R = (A.c / NC) * M.W, yb = E.by + A.dy, alto = 0.62 * R, zg = A.z;
    // corte con el cilindro elíptico (x/R)² + (y/alto)² = 1, del lado de la cámara
    const ox = (_ro.x - E.bx) / R, dx = _rd.x / R, oy = (_ro.y - yb) / alto, dy = _rd.y / alto;
    const a = dx * dx + dy * dy, b = ox * dx + oy * dy, c = ox * ox + oy * oy - 1, disc = b * b - a * c;
    let t = null;
    if (disc > 0) { t = (-b - Math.sqrt(disc)) / a; if (oy + dy * t < 0) t = _rd.y < 0 ? (yb - _ro.y) / _rd.y : null; }
    const tz = (z) => (z - _ro.z) / (_rd.z || -1e-6);
    if (t === null) t = tz(zg - 18);
    const z = _ro.z + _rd.z * t;
    if (z > zg + 24) t = tz(zg + 24); else if (z < zg - 24) t = tz(zg - 24);
    const x = _ro.x + _rd.x * t, y = _ro.y + _rd.y * t;
    manoEn(h, A.f, A.c, x, Math.max(y, yb - 2), _ro.z + _rd.z * t);
  }

  let arrastre = null; const dedos = new Set();
  const ahora = () => performance.now();
  let atiende = true;                             // con la agenda escondida no toma nada
  function bajar(ev) {
    if (!atiende) return;
    dedos.add(ev.pointerId);
    if (dedos.size > 1) { if (arrastre) soltar({ pointerId: arrastre.id }, true); return; }
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const [px, py] = enLienzo(ev), q = queAgarra(px, py);
    if (!q) return;
    ev.stopImmediatePropagation(); ev.preventDefault?.();
    try { zona.setPointerCapture(ev.pointerId); } catch { /* puntero sintético */ }
    zona.classList.add('arrastrando');
    cola = [];
    arrastre = { ...q, id: ev.pointerId, x0: px, y0: py, x: px, y: py, t0: ahora(), movio: false, hist: [] };
    if (q.tipo === 'tapa') {
      if (q.base !== base && abierta()) base = q.base;
      // el punto, en coordenadas de la tapa que se mueve
      let A;
      if (base > 0) { const T = poseTapa(M, tapa.beta), dx = q.p.x - T.Q[0], dy = q.p.y - T.Q[1], c = Math.cos(tapa.beta), s = Math.sin(tapa.beta); A = { x: Math.max(40, dx * c + dy * s), y: clamp(-dx * s + dy * c, -M.C, M.C), z: q.p.z }; }
      else A = { x: Math.max(40, q.p.x - M.XQ), y: clamp(q.p.y - M.C / 2, -M.C, M.C), z: q.p.z };
      prepararTapa();
      Object.assign(tapa, { auto: null, w: 0, levanta: 0, levantaObj: 0, agarre: A });
      A.inicio = tapa.beta; A.desfase = tapa.beta - anguloMano(puntoTapa(0, A), puntoTapa(PI, A), puntoTapa(PI / 2, A), px, py);
    } else if (q.tipo === 'hoja') {
      let h = q.h;
      if (!h) { h = levantarHoja(q.signo); if (!h) { arrastre = null; return; } apartarCinta(q.signo, h); darFisica(h); vestirHojas(); anticipar(); alSonar('roce', 0.5); }
      if (h.rapida) { arrastre = null; zona.classList.remove('arrastrando'); return; }
      h.auto = null; h.posando = 0; h.lista = 0;
      arrastre.h = h;
      // el nudo de la rejilla más cercano al punto tomado
      let mejor = 1e9, f = 0, c = NC;
      for (let i = 0; i <= NF; i++) for (let j = 4; j <= NC; j++) { const k = idx(i, j) * 3, d = (h.fis.p[k] - q.p.x) ** 2 + (h.fis.p[k + 1] - q.p.y) ** 2 + (h.fis.p[k + 2] - q.p.z) ** 2; if (d < mejor) { mejor = d; f = i; c = j; } }
      bisagraDe(h);
      h.agarrada = { f, c, z: q.p.z, dy: Math.max(-M.T, q.p.y - E.by) }; arrastre.c0 = c;
      if (h.av > 0.03 && h.av < 0.97) h.agarrada.dy = 0;
    } else {
      if (!libre) tomarLibro();
      const L = libre;
      L.auto = L.posar = L.llega = null; L.sono = false;
      L.caja.mano ||= { p: L.caja.p.clone(), q: L.caja.q.clone(), wp: 17, wq: 19 };
      Object.assign(L.caja.mano, { wp: 17, wq: 19 });
      const r = L.ro;
      L.mano = { ro0: r, x: L.caja.p.x, ancho: Math.abs(aPantalla(_v.set(centroX(0) + M.W / 2, 0, 0))[0] - aPantalla(_v2.set(centroX(0) - M.W / 2, 0, 0))[0]) || 300, cab: 0 };
      alSonar('tela', 0.5);
    }
    despertar();
  }
  function mover(ev) {
    if (!atiende) return;
    const [px, py] = enLienzo(ev);
    if (!arrastre) { encima = ev.pointerType === 'mouse' ? [px, py] : null; if (encima) despertar(); return; }
    if (ev.pointerId !== arrastre.id) return;
    const a = arrastre;
    if (Math.hypot(px - a.x0, py - a.y0) > 5) a.movio = true;
    a.x = px; a.y = py;
    const n = a.hist.length; if (!n || ahora() - a.hist[n - 1][2] > 7) a.hist.push([px, py, ahora()]);
    while (a.hist.length > 2 && ahora() - a.hist[0][2] > 90) a.hist.shift();
    despertar();
  }
  // La mano se aplica una vez por cuadro, con la última posición del puntero
  function aplicarMano() {
    const a = arrastre;
    if (!a) return;
    if (a.tipo === 'tapa') {
      const A = tapa.agarre; if (!A) return;
      const b = anguloMano(puntoTapa(0, A), puntoTapa(PI, A), puntoTapa(PI / 2, A), a.x, a.y);
      // el pequeño desfase del punto tomado se va perdiendo: la tapa no salta al tocarla
      const obj = clamp(b + A.desfase * clamp(1 - Math.abs(b - A.inicio) * 1.5), 0, PI), prev = tapa.beta;
      tapa.beta = lerp(tapa.beta, obj, a.movio ? 0.6 : 0.25);
      (A.hist ||= []).push([tapa.beta, ahora()]); while (A.hist.length > 2 && ahora() - A.hist[0][1] > 90) A.hist.shift();
      if (tapa.beta !== prev) formaSucia = true;
    } else if (a.tipo === 'hoja') { if (a.movio || a.h.av > 0.03) manoHoja(a.h, a.x, a.y); }
    else if (libre?.mano) {
      const m = libre.mano, dx = a.x - a.x0, dy = a.y - a.y0, u = dx / m.ancho;
      // girarla cuesta un poco al principio: se siente el peso antes de que ceda
      const giro = -Math.sign(u) * PI * (Math.abs(u) < 0.12 ? u * u / 0.24 : Math.abs(u) - 0.06) * 0.95;
      m.cab = 0.95 * Math.tanh((dy / m.ancho) * 1.5); m.giro = giro;
      llevar(m.ro0 + (a.movio ? giro : 0), a.movio ? m.cab : 0, m.x + dx / m.ancho * 26, a.movio ? 30 : 9);
    }
  }
  const rapidez = (hist, k) => { if (!hist || hist.length < 2) return 0; const a = hist[0], b = hist[hist.length - 1], t = hist[0].length - 1; if (ahora() - b[t] > 80 || b[t] - a[t] < 6) return 0; return (b[k] - a[k]) / ((b[t] - a[t]) / 1000); };
  function soltar(ev, forzado = false) {
    dedos.delete(ev.pointerId);
    if (!arrastre || (!forzado && ev.pointerId !== arrastre.id)) return;
    const a = arrastre; arrastre = null; zona.classList.remove('arrastrando');
    if (a.movio && a.tipo === 'tapa') { arrastre = a; aplicarMano(); arrastre = null; }
    const toque = !a.movio && ahora() - a.t0 < 450, vx = rapidez(a.hist, 0), av = a.x - a.x0, gesto = ahora() - a.t0 < 320 && Math.abs(av) >= 32;
    if (a.tipo === 'tapa') {
      const w = clamp(rapidez(tapa.agarre?.hist, 0), -14, 14), A = tapa.agarre; tapa.agarre = null;
      const haciaAbrir = base > 0 ? av < 0 : av > 0;
      if (toque) manoTapa(A.inicio < PI / 2);
      else if (gesto) manoTapa(haciaAbrir);
      else {
        // con un tercio del camino hecho ya se entiende la intención: la mano termina el gesto
        const abria = A.inicio < PI / 2, hecho = abria ? tapa.beta : PI - tapa.beta, p = tapa.beta + w * 0.14;
        if (Math.abs(w) > 1.5 ? (p > PI / 2) !== (tapa.beta > PI / 2) || w > 0 === abria && hecho > PI * 0.2 : hecho > PI * 0.36) manoTapa(Math.abs(w) > 1.5 ? w > 0 : abria);
        else tapa.w = w || (tapa.beta < PI / 2 ? -0.01 : 0.01);
      }
    } else if (a.tipo === 'hoja') {
      const h = a.h; h.agarrada = null; h.fis.agarre = null;
      const sola = (haciaIzq) => { h.signo = haciaIzq ? 1 : -1; const t = haciaIzq ? h.av : 1 - h.av; h.auto = { t: 0, dur: 0.62 * (1 - 0.6 * t), f: NF - 1, z: M.H / 2 - M.H / NF, desde: Math.min(0.78, t) }; };
      const inicioDer = a.signo ? a.signo > 0 : h.av < 0.5;
      // el papel llega un poco después que la mano: cuenta lo que haya avanzado más de los dos
      if (a.movio) {
        bisagraDe(h); apuntar(a.x, a.y); _inv.copy(libro.matrixWorld).invert(); _ro.copy(rayo.ray.origin).applyMatrix4(_inv); _rd.copy(rayo.ray.direction).transformDirection(_inv);
        const x = _ro.x + _rd.x * ((M.C + M.T / 2 - _ro.y) / _rd.y), mano = Math.acos(clamp((x - E.bx) / Math.max(20, (a.c0 / NC) * M.W), -1, 1)) / PI;
        h.av = inicioDer ? Math.max(h.av, mano) : Math.min(h.av, mano);
      }
      if (toque) { if (a.signo) { sola(inicioDer); alSonar('hoja', 1); } }
      else {
        // hacia dónde iría con el impulso que lleva
        const ancho = Math.abs(aPantalla(_v.set(X + M.W, M.C, 0))[0] - aPantalla(_v2.set(X, M.C, 0))[0]) || 300;
        const pr = h.av - (vx / ancho) * 0.1;
        if ((gesto && (av < 0) === inicioDer) || (pr > 0.5) !== (h.av > 0.5)) { sola(gesto ? av < 0 : pr > 0.5); alSonar('hoja', 0.8); }
        else {
          // la misma idea en el papel: pasada una cuarta parte, sigue hacia donde iba
          const hecho = inicioDer ? h.av : 1 - h.av, atras_ = inicioDer ? vx > 60 : vx < -60;
          if (hecho > 0.24 && !atras_ && hecho < 0.94) sola(inicioDer); else if (h.av > 0.3 && h.av < 0.7) sola(!inicioDer);
          alSonar('hoja', 0.5);
        }
      }
    } else if (libre) {
      const L = libre, m = L.mano; L.mano = null;
      if (toque) {
        // un toque en la tapa cerrada la abre; la agenda no llega a despegarse
        L.posar = { t: 0, dur: 0.12, ro0: L.ro, ro: Math.round(L.ro / PI) * PI, cab0: 0, x: m.x, alto: 4 }; cola = [abrir];
      } else {
        const wr = clamp(-(vx / m.ancho) * PI, -16, 16), ro = Math.round((L.ro + wr * 0.15) / PI) * PI;
        const falta = Math.abs(ro - L.ro);
        L.posar = { t: 0, dur: 0.24 + 0.17 * falta, ro0: L.ro, ro, cab0: m.cab, x: L.caja.mano.p.x, alto: 30 };
      }
    }
    despertar();
  }

  // cursor, y la tapa que se despega un pelo al pasar por su canto
  let encima = null;
  function pasarPorEncima() {
    if (arrastre || !encima) return;
    const q = queAgarra(encima[0], encima[1]); encima = null;
    zona.style.cursor = q ? 'grab' : '';
    tapa.levantaObj = q?.tipo === 'tapa' && tapa.beta < 0.1 && !libre ? 0.028 : 0;
  }
  const fuera = () => { encima = null; tapa.levantaObj = 0; if (!arrastre) zona.style.cursor = ''; despertar(); };

  // ---------- bucle ----------
  // Solo corre mientras algo se mueve o la foto se está revelando
  let cuadro = 0, ultimo = 0, lentos = 0, dprPleno = 1, dprAhora = 1, detenido = false, visible = true;
  function despertar() { if (!cuadro && !detenido && visible) { ultimo = 0; cuadro = requestAnimationFrame(bucle); } }
  function avanzar(dt) {
    pasarPorEncima();
    if (arrastre) aplicarMano();
    const b0 = tapa.beta, l0 = !!libre;
    if (libre) pasoLibre(dt); else pasoTapa(dt);
    const seMueve = tapa.beta !== b0 || l0 || !!libre || vuelo.length > 0 || !!rafaga || !!tapa.agarre;
    if (vuelo.length || rafaga) pasoHojas(dt);
    if (seMueve || formaSucia || primera || (elast > 0 && elast < 1) || (elast === 1) !== (tapa.beta > 0.03 || !conElastico)) { colocarLibro(); formaSucia = formar(dt) || seMueve; if (vuelo.length) asentarHojas(dt); vistaSucia = true; sombra = true; }
    if (seMueve || cintaViva) { cintaViva = moverCinta(dt); if (cintaViva || seMueve) { vistaSucia = true; sombra = true; } }
    if (seMueve) cintaViva = true;
    if (cola.length && !ocupada()) { const f = cola.shift(); f(); }
    const ab = tapa.beta > PI / 2, gira = !tapa.agarre && ab !== seAbrio;
    if (gira) seAbrio = ab;
    if (seMueve !== movia || gira) { movia = seMueve; alCambiar(estado()); }
    return seMueve;
  }
  let cintaViva = true, sombra = true, movia = false, vieneDeQuieta = true;
  function bucle(t) {
    cuadro = 0;
    const dt = ultimo ? Math.min(0.034, Math.max(0.001, (t - ultimo) / 1000)) : 1 / 60, real = ultimo ? t - ultimo : 16;
    ultimo = t;
    const vivo = avanzar(dt);
    let mov = controles.update();
    mov = seguir(dt) || mov;
    if (mov || vistaSucia) {
      // si el equipo no da abasto en movimiento, se pinta con menos puntos; quieta vuelve a la nitidez plena
      if (!vieneDeQuieta) { lentos = real > 21 ? lentos + 1 : Math.max(0, lentos - 0.34); if (lentos > 5 && dprAhora > 1) { dprAhora = Math.max(1, dprAhora * 0.8); est.densidad(dprAhora); lentos = 0; } }
      vieneDeQuieta = false;
      est.dibujar(sombra); vistaSucia = false; sombra = false;
      cuadro = requestAnimationFrame(bucle);
      return;
    }
    if (vivo || cintaViva) { cuadro = requestAnimationFrame(bucle); return; }
    if (!vieneDeQuieta) { vieneDeQuieta = true; lentos = 0; if (dprAhora !== dprPleno) { dprAhora = dprPleno; est.densidad(dprPleno); est.dibujar(true); } }
    if (est.revelar(tactil ? 1 : 2)) cuadro = requestAnimationFrame(bucle);
  }

  // ---------- tamaño ----------
  let primerAjuste = true;
  /**
   * Medida del lienzo en puntos CSS y la zona donde va la agenda (el resto son márgenes para la
   * sombra y las hojas, o sitio de los mandos). Con `desde`, la zona pasa de esa a la nueva sin salto.
   */
  function tamano(w, h, zonaLibre = { x: 0, y: 0, w, h }, desde = null) {
    if (!w || !h || zonaLibre.w < 8 || zonaLibre.h < 8) return;
    dprPleno = Math.min(window.devicePixelRatio || 1, dprMax, Math.sqrt(puntosMax / (w * h))); dprAhora = dprPleno;
    if (tamL.w !== w || tamL.h !== h || primerAjuste || tamL.dpr !== dprPleno) est.tamano(w, h, dprPleno);
    Object.assign(tamL, { w, h, dpr: dprPleno });
    const nueva = { ...zonaLibre };
    if (desde && !primerAjuste && !quieto.matches) { marco = { ...desde }; marcoObj = nueva; } else { marco = nueva; marcoObj = null; }
    encuadrar();
    if (primerAjuste) {
      primerAjuste = false; cx = centroX(0); controles.target.set(cx, encuadre.y ?? 8, encuadre.z ?? 0);
      est.seguir(cx - 40, 0);
      if (orbita) vista(encuadre.az ?? -16, encuadre.pol ?? 42); else vistaAuto();
    }
    vistaSucia = true; formaSucia = true; despertar();
  }

  // con el dedo sobre la agenda la página no se desplaza; fuera de ella, sí
  const dedoEnAgenda = (ev) => { if (arrastre && ev.cancelable) ev.preventDefault(); };
  const oyentes = [[zona, 'pointerdown', bajar, { capture: true }], [zona, 'pointermove', mover], [zona, 'pointerup', soltar], [zona, 'pointercancel', soltar], [zona, 'pointerleave', fuera],
    ...(orbita ? [] : [[zona, 'touchstart', dedoEnAgenda, { passive: false }], [zona, 'touchmove', dedoEnAgenda, { passive: false }]]),
    [lienzo, 'webglcontextrestored', () => { formaSucia = vistaSucia = true; est.dibujar(true); despertar(); }]];
  for (const [o, e, f, op] of oyentes) o.addEventListener(e, f, op);
  controles.addEventListener('change', () => { vistaSucia = true; despertar(); });
  controles.addEventListener('start', despertar);

  function estado() {
    return { abierta: seAbrio, cerrada: tapa.beta < 0.02, base, pasadas: izq + enAire(), hojas: N, moviendo: movia, enMano: !!libre };
  }

  let texGuarda = null, texTono = null;
  function ponerGuardas(img, tono) {
    texGuarda?.dispose(); texTono?.dispose();
    const c = new THREE.Color(tono).convertLinearToSRGB();
    texTono = new THREE.DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255]), 1, 1); texTono.colorSpace = THREE.SRGBColorSpace; texTono.needsUpdate = true;
    texGuarda = img ? new THREE.CanvasTexture(img) : null;
    if (texGuarda) { texGuarda.colorSpace = THREE.SRGBColorSpace; texGuarda.anisotropy = ANISO; }
    cuerpo.matPl.userData.u.impresa.value = texTono;
    cuerpo.matCgD.userData.u.impresa.value = cuerpo.matCgT.userData.u.impresa.value = texGuarda || texTono;
    vistaSucia = formaSucia = true; despertar();
  }
  est.alLlegar = () => { vistaSucia = true; despertar(); };
  // ---------- vestido ----------
  colocarLibro();
  const api = {
    THREE, est, M, mats, cuerpo, controles, renderer, camara, escena, libro, ANISO, estado, despertar,
    adelante, atras, abrir, cerrar, voltear, irA, vista, tamano, enMano, posar,
    papel(p) { mats.papel(p); cuerpo.matCanto.userData.u.colorCanto.value.set(p.canto); K = constantesPapel(p); E.K = K; api.repintar(); },
    cinta(hex, si = true) { cuerpo.matCinta.userData.u.tinta.value.set(hex); cuerpo.cinta.visible = si; vistaSucia = sombra = true; despertar(); },
    elastico(hex, si = true) { cuerpo.matElastico.userData.u.tinta.value.set(hex); conElastico = si; formaSucia = true; despertar(); },
    marcar(n) { marca = clamp(n, 1, N - 1); formaSucia = cintaViva = true; despertar(); },
    /** Olvida las páginas pintadas (todas o las de una lista) y las vuelve a pedir */
    repintar(lista = null) {
      if (!lista) version++;
      for (const [n, p] of [...paginas]) if (!lista || lista.includes(n)) { p.tex?.dispose(); paginas.delete(n); }
      vestirHojas(); vistaSucia = formaSucia = true; despertar();
    },
    /** Inclina la luz (−1…1 en cada eje): el celular la mueve con el giroscopio */
    luz(x, z) {
      x = clamp(x, -1, 1); z = clamp(z, -1, 1);
      if (Math.hypot(x - est.ladeo.x, z - est.ladeo.z) < 0.03) return;
      est.ladeo.x += (x - est.ladeo.x) * 0.35; est.ladeo.z += (z - est.ladeo.z) * 0.35; est.moverLuz(); vistaSucia = true; despertar();
    },
    cambiado() { vistaSucia = formaSucia = sombra = true; despertar(); },
    pausa(si) { detenido = si; if (si) { cancelAnimationFrame(cuadro); cuadro = 0; } else despertar(); },
    atender(si) { atiende = si; if (!si) { zona.style.cursor = ''; if (arrastre) soltar({ pointerId: arrastre.id }, true); } },
    get marco() { return { ...marco }; },
    /** Deja listos los sombreadores antes de que haga falta pintar: la primera vez tardan */
    calentar: () => est.calentar(),
    /** Pinta en este mismo cuadro: al cambiar de tamaño el lienzo queda en blanco */
    pintarYa() { formar(0); est.dibujar(true); vistaSucia = false; despertar(); },
    /** Papel de las contraguardas: un lienzo con su dibujo y el tono con que sigue en la bisagra */
    guardas(img, tono = '#ffffff') { ponerGuardas(img, tono); },
    mostrar(si) { visible = si; if (!si) { cancelAnimationFrame(cuadro); cuadro = 0; } else despertar(); },
    /** Para pruebas: adelanta el tiempo sin esperar al navegador */
    simular(s, dt = 1 / 60) { for (let t = 0; t < s; t += dt) { avanzar(dt); controles.update(); seguir(dt); } est.dibujar(true); vistaSucia = false; },
    poner({ beta, pasadas, b }) { if (b) base = b; if (beta !== undefined) { tapa.beta = beta; tapa.w = 0; tapa.auto = null; elast = beta > 0.03 ? 1 : 0; primera = true; } if (pasadas !== undefined) izq = pasadas; vestirHojas(); formaSucia = true; cintaViva = true; avanzar(1 / 60); for (let k = 0; k < 40; k++) seguir(0.1); est.dibujar(true); },
    // para pruebas: por dentro
    _: { tapa, vuelo: () => vuelo, libre: () => libre, queAgarra, paginas, get izq() { return izq; } },
    destruir() {
      detenido = true; cancelAnimationFrame(cuadro); clearTimeout(previo);
      for (const [o, e, f, op] of oyentes) o.removeEventListener(e, f, op);
      controles.dispose(); for (const p of paginas.values()) p.tex?.dispose(); texGuarda?.dispose(); texTono?.dispose(); mats.destruir(); est.destruir();
    }
  };
  return api;
}
