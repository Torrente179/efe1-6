// Agenda 3D: une forma, papel, cuerpo, luz, cámara y mano. Quien la crea le da el lienzo, las
// medidas y una función que pinta páginas.
//
// Cómo se maneja, con el mouse o con el dedo
//   cerrada   arrastrar la levanta y la gira como un objeto en la mano; se queda como la dejen.
//             Un clic la abre. Con el mouse, el borde de la tapa también se puede tomar y abrir
//   abierta   arrastrar a la izquierda o a la derecha pasa la hoja, desde cualquier punto; un clic
//             en una página pasa hacia ese lado. En la primera y la última, la cierra
//   de cerca  rueda, dos dedos o acercar(): arrastrar recorre la página en vez de pasar la hoja
//   fondo     abierta, arrastrar fuera de las páginas (o en vertical) ladea la vista
// Con todo quieto se revela la «foto» (estudio.js) y deja de pintar.
import * as THREE from 'three';
import { crearEstudio } from './estudio.js';
import { crearCuerpo, crearMateriales } from './cuerpo.js';
import { clamp, curvaHoja, enCurva, lerp, medidas, pintarSuelo, poseTapa, suave } from './forma.js';
import { caminoMano, constantesPapel, Hoja, idx, NC, NF, separar, SUELO0, SUELON } from './papel.js';
import { crearCamara, ZOOM_MAX } from './camara.js';
import { CajaRigida } from './cuerpo-rigido.js';
import { Cinta } from './cinta.js';

const PI = Math.PI, RAD = PI / 180;
const FIS_TAPA = { G: 97, amort: 1.2, aire: 0.12, fricEst: 3.5, fricDin: 0.8, rebAbre: 0.14, rebCierra: 0.07 };
const BLANCA = null;
// En la mano: cuánto se inclina al verla de frente, y el giro con que se enseña cada lado
const CASA = -13 * RAD, CARAS = { frente: 0, lomo: 74 * RAD, atras: PI, canto: -70 * RAD };
const ORDEN = ['frente', 'canto', 'atras', 'lomo'];
const vuelta = (a) => a - 2 * PI * Math.round(a / (2 * PI));       // el mismo giro, entre −π y π

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.lienzo
 * @param {HTMLElement} [o.zona]   quién recibe el puntero; por defecto, el lienzo
 * @param {object} [o.medidas]     tacoMm, cartonMm… (forma.js)
 * @param {number} [o.hojas]       hojas físicas, con la primera y la última en blanco
 * @param {(n: number, urge: boolean, fina: boolean) => (HTMLCanvasElement|ImageBitmap|null|Promise<HTMLCanvasElement|null>)} o.pagina
 *        cara n: 2i es el frente de la hoja i y 2i + 1 su dorso. null: en blanco. urge: ya está a la
 *        vista; si se había pedido sin prisa, se vuelve a llamar con urge. fina: con más puntos,
 *        para leerla de cerca
 * @param {(e: object) => void} [o.alCambiar]  estado visible: abierta, pasadas, cara, zoom…
 * @param {(zona: string|null) => void} [o.alApuntar]  sobre qué está el mouse: 'libro' (cerrada),
 *        'borde' (el de la tapa), 'sig', 'ant', 'cerrar', 'cerca' (acercada), 'fondo'
 * @param {(tipo: string, fuerza: number) => void} [o.alSonar]
 * @param {object} [o.encuadre]    az y pol cerrada, azAbierta y polAbierta (camara.js)
 */
export function crearAgenda({ lienzo, zona = lienzo, medidas: med = {}, hojas: N = 74, pagina, alCambiar = () => {}, alApuntar = () => {}, alSonar = () => {}, tactil = matchMedia('(pointer: coarse)').matches, dprMax = tactil ? 1.75 : 2, puntosMax = tactil ? 3.2e6 : 9e6, encuadre = {} }) {
  const est = crearEstudio({ lienzo, tactil, dprMax });
  const { renderer, escena, camara } = est;
  const vista = crearCamara(camara, encuadre);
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
  // con la tapa apenas despegada, porque el mouse pasa por su borde, sigue cerrada
  const cerrada = () => (tapa.beta < 1e-3 || tapa.levanta > 0) && !tapa.agarre && !tapa.auto;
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
  function estrenar(p, n, img) {
    const t = img.isTexture ? img : new THREE.CanvasTexture(img), antes = p.tex;
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    renderer.initTexture(t);
    p.tex = t; vestirHojas(); antes?.dispose(); despertar();
  }
  function textura(n, urge = true) {
    if (n < 0 || n >= 2 * N) return BLANCA;
    let p = paginas.get(n);
    if (!p) {
      p = { tex: null, uso: turno + 1, urge };
      paginas.set(n, p);
      const v = version, poner = (img) => { if (v === version && img && paginas.get(n) === p && !p.fina) estrenar(p, n, img); };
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
  // De cerca, las dos páginas que se ven se vuelven a pintar con más puntos. Pesan: al pasar la hoja
  // o alejarse se sueltan y vuelven a pedirse como las demás
  let relojFinas = 0;
  function afinar() {
    clearTimeout(relojFinas);
    const d = izq + enAire(), van = vista.zoom > 1.4 && !vuelo.length ? [2 * izq - 1, 2 * d] : [];
    let suelta = false;
    for (const [n, p] of [...paginas]) if (p.fina && p.tex && !van.includes(n)) { p.tex.dispose(); paginas.delete(n); suelta = true; }
    if (suelta) vestirHojas();
    if (!van.length) return;
    relojFinas = setTimeout(async () => {
      for (const n of van) {
        const p = paginas.get(n), v = version;
        if (!p?.tex || p.fina) continue;
        const img = await pagina(n, true, true);
        if (img && v === version && paginas.get(n) === p && vista.zoom > 1.4) { p.fina = true; estrenar(p, n, img); }
      }
    }, 220);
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
    if (!abrir) vista.enderezar();
    despertar();
  }
  // Al empezar a abrir, las hojas quedan del lado de la tapa que no se mueve
  function prepararTapa() {
    if (tapa.beta < 0.05) { izq = base > 0 ? 0 : N; vestirHojas(); anticipar(); }
  }
  let cola = [];                    // lo que falta por hacer después de lo que se está moviendo
  const ocupada = () => !!(tapa.agarre || tapa.auto || tapa.w || vuelo.length || rafaga || libre);
  function adelante() {
    if (cerrada()) { if (base > 0) abrir(); return; }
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
    if (vuelo.length || rafaga) { cola = [cerrar]; return; }
    if (abierta()) base = izq >= N ? -1 : 1;
    manoTapa(false);
  }
  /** Siempre por la portada: si está en la mano o boca abajo, primero la pone como debe ir */
  function abrir() {
    if (!cerrada()) return;
    if (!libre && base > 0) { manoTapa(true); return; }
    if (!libre?.espera && !libre?.llega) mirar('frente');
    cola = [abrir];
    despertar();
  }
  /** Va a un pliego: `n` hojas a la izquierda. Lejos, deja correr las hojas como con el pulgar */
  function irA(n, { suave: anim = true } = {}) {
    n = clamp(Math.round(n), 0, N);
    if (!anim || quieto.matches || !abierta()) {
      if (vuelo.length) { vuelo.forEach((h) => guardarMalla(h.malla)); vuelo = []; }
      izq = n; vestirHojas(); anticipar(); formaSucia = true; despertar();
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
    libre = { caja, get p() { return caja.p; }, get q() { return caja.q; }, giro: null, llega: null };
    caja.mano = { p: caja.p.clone(), q: caja.q.clone(), wp: 20, wq: 26 };
    tapa.beta = tapa.levanta = tapa.levantaObj = 0;
    return libre;
  }

  // Girarla: `y` da la vuelta alrededor del alto de la agenda y `p` la inclina, medidos desde quien
  // mira; con los dos en cero se ve la portada de frente. Al tomarla sale de como estaba (acostada,
  // de cualquier lado) y en un instante queda derecha en la mano: `dp` y `resto` son lo que falta.
  const DE_FRENTE = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)));
  const DE_VUELTA = DE_FRENTE.clone().invert(), EJE_Y = new THREE.Vector3(0, 1, 0), NADA = new THREE.Quaternion();
  const ENDEREZA = 0.36, INCLINA = 78 * RAD;
  function girar() {
    if (!libre) { tomarLibro(); alSonar('tela', 0.5); }
    const L = libre, c = L.caja;
    if (L.giro) { L.quieta = false; return L.giro; }
    const rel = camara.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(c.q).multiply(DE_VUELTA);
    const alto = new THREE.Vector3(0, 1, 0).applyQuaternion(rel), p = Math.atan2(alto.z, Math.max(alto.y, 1e-4));
    const cara = new THREE.Vector3(0, 0, 1).applyQuaternion(rel).applyAxisAngle(EJE_X, -p), y = Math.atan2(cara.x, cara.z);
    const resto = new THREE.Quaternion().setFromAxisAngle(EJE_X, p).multiply(_q.setFromAxisAngle(EJE_Y, y)).invert().multiply(rel);
    Object.assign(L, { espera: false, llega: null, deMano: false, sono: false, quieta: false });
    c.mano ||= { p: c.p.clone(), q: c.q.clone() };
    Object.assign(c.mano, { wp: 20, wq: 26 });
    return (L.giro = { y, p: CASA, dp: p - CASA, resto, falta: 1, vy: 0, vp: 0, obj: null, tomada: false });
  }
  const _qg = new THREE.Quaternion();
  function pasoGiro(dt) {
    const L = libre, G = L.giro, c = L.caja;
    if (G.obj) {
      // hacia la cara pedida, con un resorte que no se pasa
      const O = G.obj, w = O.w || 9;
      for (const [k, v, o] of [['y', 'vy', O.y], ['p', 'vp', O.p]]) { const d = G[k] - o, t = (G[v] + w * d) * dt, e = Math.exp(-w * dt); G[v] = (G[v] - w * t) * e; G[k] = o + (d + t) * e; }
      if (O.posar && Math.abs(G.y - O.y) < 0.55 && Math.abs(G.p - O.p) < 0.4) { aterrizar(); return; }
      if (Math.abs(G.y - O.y) + Math.abs(G.p - O.p) < 1e-3 && Math.abs(G.vy) < 0.01) { G.y = O.y; G.p = O.p; G.obj = null; G.vy = G.vp = 0; }
    }
    if (Math.abs(G.p) > INCLINA) { G.p = Math.sign(G.p) * INCLINA; G.vp = 0; }
    G.falta = Math.max(0, G.falta - dt / ENDEREZA);
    const k = suave(G.falta), m = c.mano;
    camara.getWorldQuaternion(m.q).multiply(_qg.setFromAxisAngle(EJE_X, G.p + G.dp * k)).multiply(_qg.setFromAxisAngle(EJE_Y, G.y)).multiply(_qg.copy(NADA).slerp(G.resto, k)).multiply(DE_FRENTE);
    m.p.set(vista.estado.x, c.extension(m.q) + 16, 0);
    c.paso(dt);
    const quieta = !G.tomada && !G.obj && !G.vy && !G.vp && !G.falta && c.v.length() < 0.6 && c.w.length() < 0.006 && c.p.distanceTo(m.p) < 0.05;
    if (quieta) { c.p.copy(m.p); c.q.copy(m.q); c.v.set(0, 0, 0); c.w.set(0, 0, 0); L.quieta = true; }
  }
  function aterrizar() {
    const L = libre, c = L.caja;
    base = 1; X = 0;
    L.giro = null; L.quieta = false;
    L.llega = { t: 0, dur: 0.46, p0: c.p.clone(), q0: c.q.clone(), p1: c0.clone().setY(c0.y + 2.2), q1: new THREE.Quaternion() };
  }
  /** Qué lado se ve: 'frente', 'lomo', 'canto' o 'atras' */
  function cara() {
    const G = libre?.giro;
    if (!G) return libre || base > 0 || !cerrada() ? 'frente' : 'atras';
    const y = vuelta(G.obj ? G.obj.y : G.y), a = Math.abs(y);
    return a < 0.6 ? 'frente' : a > 2.35 ? 'atras' : y > 0 ? 'lomo' : 'canto';
  }
  /** Enseña un lado de la agenda. Abierta, primero la cierra. De frente vuelve a su sitio */
  function mirar(lado) {
    if (!(lado in CARAS) || tapa.agarre) return;
    if (!cerrada()) { cerrar(); cola.push(() => mirar(lado)); return; }
    if (lado === 'frente' && (libre ? libre.llega || libre.espera : base > 0)) return;
    cola = [];
    const G = girar(), y = CARAS[lado];
    G.obj = { y: y + 2 * PI * Math.round((G.y - y) / (2 * PI)), p: CASA, posar: lado === 'frente' };
    despertar();
  }
  const siguienteCara = (n) => mirar(ORDEN[(ORDEN.indexOf(cara()) + n + 4) % 4]);

  /**
   * La pone en la mano, cerrada y mirando a quien la ve: centro (x, y) del lienzo, puntos por
   * milímetro y giro en grados con los ejes de CSS. `posar` la deja en su sitio.
   */
  function enMano({ x, y, escala, giro: [gx, gy, gz] }) {
    if (vuelo.length) { vuelo.forEach((h) => guardarMalla(h.malla)); vuelo = []; }
    Object.assign(tapa, { beta: 0, w: 0, agarre: null, auto: null, levanta: 0, levantaObj: 0 });
    base = 1; X = 0; izq = 0; rafaga = null; cola = []; seAbrio = false; mesaObj = est.ambiente = 0; vestirHojas();
    vista.fijar(0, centroX(0));
    if (!libre) tomarLibro();
    rect = { left: 0, top: 0, width: tamL.w, height: tamL.h };
    const c = libre.caja, D = vista.alto / 2 / (Math.tan(camara.fov * RAD / 2) * escala);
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
    Object.assign(libre, { giro: null, quieta: false, sono: false, llega: null, espera: true, deMano: true });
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
    if (L.espera || L.quieta) return;
    if (L.giro) { pasoGiro(dt); if (L.giro) return; }
    if (L.llega) {
      const A = L.llega; A.t += dt;
      const u = clamp(A.t / A.dur), k = u * u * u * (u * (6 * u - 15) + 10), g = clamp(u * 1.12), kg = g * g * (3 - 2 * g);
      if (c.mano) { c.mano.p.lerpVectors(A.p0, A.p1, k); c.mano.q.slerpQuaternions(A.q0, A.q1, kg); c.mano.p.y = Math.max(c.mano.p.y, c.extension(c.mano.q) + 1.5); }
      if (u >= 1 && c.p.y - c.extension() < 5) { c.mano = null; L.llega = null; }
    }
    const antes = c.v.y, toca = c.paso(dt);
    if (toca && !c.mano && antes < -40 && !L.sono) { L.sono = true; alSonar('mesa', Math.min(1, -antes / 260)); }
    const r = c.reposo();
    if (r) {
      base = r;
      X = r > 0 ? c.p.x - c0.x : c.p.x + c0.x - Qpi[0] - Q0[0];
      libre = null; formaSucia = true;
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
    if (cambio) { vestirHojas(); if (!vuelo.length) anticipar(); formaSucia = true; }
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
  const tamL = { w: 1, h: 1, dpr: 0 };
  function seguir(dt) {
    const e = tapa.beta / PI, x0 = vista.estado.x, espera = tapa.agarre || libre?.espera;
    const mov = vista.avanzar(dt, {
      e: espera ? undefined : e, x: espera || libre?.giro ? undefined : centroX(e),
      enMano: !!libre?.giro, alto: libre ? Math.max(0, libre.p.y - c0.y) : 0
    });
    if (vista.estado.x !== x0) { est.seguir(vista.estado.x - 40, 0); sombra = true; }
    est.enMano = vista.estado.alza;
    return mov;
  }
  // La mesa de roble aparece al abrirla y se va al cerrarla
  let mesaObj = 0;
  function pasoMesa(dt) {
    const d = mesaObj - est.ambiente;
    if (!d) return false;
    est.ambiente = quieto.matches || Math.abs(d) < 0.01 ? mesaObj : est.ambiente + Math.sign(d) * Math.min(Math.abs(d), dt / 0.6);
    return true;
  }

  // ---------- la mano ----------
  const rayo = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let rect = { left: 0, top: 0, width: 1, height: 1 };
  const enLienzo = (ev) => { rect = lienzo.getBoundingClientRect(); return [ev.clientX - rect.left, ev.clientY - rect.top]; };
  function apuntar(px, py) { ndc.set((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1); rayo.setFromCamera(ndc, camara); return rayo; }
  function aPantalla(v) { v.project(camara); return [(v.x + 1) / 2 * rect.width, (1 - v.y) / 2 * rect.height]; }
  const tocables = () => [cuerpo.portada, cuerpo.tras, cuerpo.cgDel, cuerpo.cgTras, arribaDer, arribaIzq, cuerpo.der.o, cuerpo.izq.o, ...libro.children.filter((o) => o.userData.parte === 'lomo'), ...vuelo.map((h) => h.malla)].filter((o) => o.visible);
  function tocar(px, py) { return apuntar(px, py).intersectObjects(tocables(), false)[0] || null; }
  const altoPagina = () => M.C + M.T / 2;

  /**
   * Qué hay en este punto. Cerrada: { zona: 'libro' | 'borde' }. Abierta: { zona: 'sig' | 'ant' |
   * 'cerrar' } con `lado` (1 la página derecha, −1 la izquierda) y si es la ceja de la tapa. Fuera
   * de la agenda, null.
   */
  function queHay(px, py) {
    if (libre?.espera) return null;
    const hit = tocar(px, py);
    if (!hit) return null;
    const p = libro.worldToLocal(_v.copy(hit.point)).clone(), parte = hit.object.userData.parte;
    if (abierta()) {
      const medio = vista.enPlano(px, py, altoPagina(), _v2).x - (libro.position.x + cuerpo.B.centro[0]), lado = medio > 0 ? 1 : -1;
      const deTapa = !hit.object.userData.hoja && parte !== 'pagina' && parte !== 'taco' && parte !== 'lomo';
      // donde ya no queda papel se ve la guarda: es parte de la página, no de la ceja
      const ceja = deTapa && (Math.abs(medio) > M.W + 0.5 || Math.abs(p.z) > M.H / 2 + 0.3);
      const fin = lado > 0 ? izq + enAire() >= N : izq <= 0;
      return { zona: ceja || fin ? 'cerrar' : lado > 0 ? 'sig' : 'ant', lado, ceja, p, r: Math.abs(medio), enPagina: parte === 'pagina' || parte === 'taco' };
    }
    if (!cerrada() || libre) return { zona: 'libro', p };
    return { zona: !tactil && (p.x - M.XQ) / M.WB > 0.9 ? 'borde' : 'libro', p };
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

  let arrastre = null; const dedos = new Map(); let pellizco = null;
  const ahora = () => performance.now();
  // la hora del gesto, no la del momento en que se atiende: si la página iba atrasada, un clic sigue
  // siendo un clic
  const hora = (ev) => ev.timeStamp || ahora();
  let atiende = true;                             // con la agenda escondida no toma nada
  const anchoPagina = () => Math.abs(aPantalla(_v.set(X + M.W, M.C, 0))[0] - aPantalla(_v2.set(X, M.C, 0))[0]) || 300;

  function bajar(ev) {
    if (!atiende || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const [px, py] = enLienzo(ev);
    dedos.set(ev.pointerId, [px, py]);
    if (dedos.size === 2 && seAbrio) { empezarPellizco(); return; }
    if (dedos.size > 1 || arrastre) return;
    // cerrada, el lienzo entero sirve para girarla; abierta, el fondo ladea la vista
    arrastre = { id: ev.pointerId, dedo: ev.pointerType !== 'mouse', tipo: null, q: queHay(px, py), x0: px, y0: py, x: px, y: py, t0: hora(ev), hist: [[px, py, hora(ev)]] };
    cola = [];
    const G = libre?.giro;
    if (G) { G.vy = G.vp = 0; G.obj = null; }
    vista.impulso(0, 0);
    if (!arrastre.dedo) zona.classList.add('arrastrando');
    despertar();
  }

  // Con el puntero ya en marcha se sabe qué quería hacer
  function decidir(a) {
    const dx = a.x - a.x0, dy = a.y - a.y0, ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.hypot(dx, dy) < (a.dedo ? 9 : 4)) return;
    if (cerrada() || libre) {
      // en la pantalla táctil, un gesto vertical desplaza la página
      if (a.dedo && !libre?.giro && ay > ax) return;
      if (a.q?.zona === 'borde' && !libre) { tomarTapa(a); return; }
      if (libre?.espera) return;
      const G = girar(); G.tomada = true; G.obj = null;
      Object.assign(a, { tipo: 'giro', g0: [G.y, G.p], x0: a.x, y0: a.y, paso: PI / clamp(vista.marco.w * 0.72, 220, 420) });
    } else if (!abierta()) return;                // va abriéndose o cerrándose sola: se espera
    else if (vista.zoom > 1) { a.tipo = 'pasear'; a.P = vista.enPlano(a.x, a.y, altoPagina()); a.x0 = a.x; a.y0 = a.y; }
    else if (!a.q || ay > ax * 1.8) { Object.assign(a, { tipo: 'ladear', x0: a.x, y0: a.y, v0: [vista.estado.azObj, vista.estado.polObj] }); }
    else empezarPaso(a, dx < 0 ? 1 : -1);
    if (a.tipo) { try { zona.setPointerCapture(a.id); } catch { /* puntero sintético */ } }
  }

  // El borde de la tapa cerrada sigue al puntero de verdad
  function tomarTapa(a) {
    let A;
    if (base > 0) { const T = poseTapa(M, tapa.beta), dx = a.q.p.x - T.Q[0], dy = a.q.p.y - T.Q[1], c = Math.cos(tapa.beta), s = Math.sin(tapa.beta); A = { x: Math.max(40, dx * c + dy * s), y: clamp(-dx * s + dy * c, -M.C, M.C), z: a.q.p.z }; }
    else A = { x: Math.max(40, a.q.p.x - M.XQ), y: clamp(a.q.p.y - M.C / 2, -M.C, M.C), z: a.q.p.z };
    prepararTapa();
    Object.assign(tapa, { auto: null, w: 0, levanta: 0, levantaObj: 0, agarre: A });
    A.inicio = tapa.beta; A.desfase = tapa.beta - anguloMano(puntoTapa(0, A), puntoTapa(PI, A), puntoTapa(PI / 2, A), a.x0, a.y0);
    a.tipo = 'tapa';
  }

  // Pasar la hoja: manda hacia dónde se arrastra, no de dónde se tomó. Si el puntero está sobre el
  // papel que se va a mover, lo lleva de ese punto; si no, lo lleva una mano que recorre lo mismo.
  function empezarPaso(a, signo) {
    const ancho = anchoPagina(), m = vista.marco;
    // lo que falta hasta la orilla alcanza para pasarla entera
    a.recorrido = clamp((signo > 0 ? a.x0 - m.x : m.x + m.w - a.x0) * 0.85, 120, ancho * 1.1);
    a.signo = signo; a.max = 0;
    const cierra = a.q.ceja ? (a.q.lado > 0 ? 1 : -1) === signo : signo > 0 ? izq + enAire() >= N : izq <= 0;
    if (cierra) {
      if (vuelo.length || rafaga) return;
      base = signo > 0 ? -1 : 1;
      Object.assign(tapa, { auto: null, w: 0, agarre: { inicio: PI } });
      a.tipo = 'cierre';
      return;
    }
    if (rafaga) return;
    const h = levantarHoja(signo);
    if (!h) return;
    apartarCinta(signo, h); darFisica(h); vestirHojas(); anticipar(); alSonar('roce', 0.5);
    Object.assign(h, { auto: null, posando: 0, lista: 0 });
    a.tipo = 'hoja'; a.h = h;
    let f = Math.round(clamp((a.q.p.z / M.H + 0.5)) * NF), c = NC, dy = 0;
    if (a.q.lado === signo && a.q.enPagina && a.q.r > M.W * 0.4) {
      // el nudo de la rejilla más cercano al punto tomado
      let mejor = 1e9;
      for (let i = 0; i <= NF; i++) for (let j = 4; j <= NC; j++) { const k = idx(i, j) * 3, d = (h.fis.p[k] - a.q.p.x) ** 2 + (h.fis.p[k + 1] - a.q.p.y) ** 2 + (h.fis.p[k + 2] - a.q.p.z) ** 2; if (d < mejor) { mejor = d; f = i; c = j; } }
      bisagraDe(h); dy = Math.max(-M.T, a.q.p.y - E.by);
    } else {
      const y = altoPagina(), z = clamp(a.q.p.z, -M.H / 2, M.H / 2), en = (x) => aPantalla(_v.set(libro.position.x + cuerpo.B.centro[0] + x, y, z).clone());
      a.de = en(signo * M.W * 0.985); a.a = en(-signo * M.W * 0.9);
    }
    h.agarrada = { f, c, z: a.q.p.z, dy }; a.c0 = c;
  }

  function empezarPellizco() {
    if (arrastre) soltar({ pointerId: arrastre.id }, true);
    const [A, B] = [...dedos.values()], mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    pellizco = { d: Math.max(30, Math.hypot(A[0] - B[0], A[1] - B[1])), z: vista.zoom, P: vista.enPlano(mx, my, altoPagina()) };
  }
  function pellizcar() {
    const [A, B] = [...dedos.values()], mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    vista.acercar(pellizco.z * Math.hypot(A[0] - B[0], A[1] - B[1]) / pellizco.d, mx, my, altoPagina(), { ya: true });
    vista.llevar(pellizco.P, mx, my);
    vistaSucia = true; despertar();
  }

  function mover(ev) {
    if (!atiende) return;
    const [px, py] = enLienzo(ev);
    if (dedos.has(ev.pointerId)) dedos.set(ev.pointerId, [px, py]);
    if (pellizco) { if (dedos.size === 2) pellizcar(); return; }
    if (!arrastre) { encima = ev.pointerType === 'mouse' ? [px, py] : null; if (encima) despertar(); return; }
    if (ev.pointerId !== arrastre.id) return;
    const a = arrastre, n = a.hist.length, t = hora(ev);
    a.x = px; a.y = py;
    if (!n || t - a.hist[n - 1][2] > 7) a.hist.push([px, py, t]);
    while (a.hist.length > 2 && t - a.hist[0][2] > 90) a.hist.shift();
    if (!a.tipo) decidir(a);
    despertar();
  }
  // La mano se aplica una vez por cuadro, con la última posición del puntero
  function aplicarMano() {
    const a = arrastre, dx = a.x - a.x0, dy = a.y - a.y0;
    if (a.tipo === 'giro') {
      const G = libre?.giro;
      if (!G) return;
      G.y = a.g0[0] + dx * a.paso; G.p = clamp(a.g0[1] + dy * a.paso, -INCLINA, INCLINA); libre.quieta = false;
    } else if (a.tipo === 'pasear') { vista.llevar(a.P, a.x, a.y); vistaSucia = true; }
    else if (a.tipo === 'ladear') vista.ladear(a.v0[0] - dx * 0.32, a.v0[1] - dy * 0.32);
    else if (a.tipo === 'tapa') {
      const A = tapa.agarre; if (!A) return;
      const b = anguloMano(puntoTapa(0, A), puntoTapa(PI, A), puntoTapa(PI / 2, A), a.x, a.y);
      // el pequeño desfase del punto tomado se va perdiendo: la tapa no salta al tocarla
      moverTapa(clamp(b + A.desfase * clamp(1 - Math.abs(b - A.inicio) * 1.5), 0, PI));
    } else if (a.tipo === 'cierre') { a.max = Math.max(a.max, -dx * a.signo); moverTapa(PI * (1 - clamp(-dx * a.signo / a.recorrido))); }
    else if (a.tipo === 'hoja') {
      a.max = Math.max(a.max, -dx * a.signo);
      if (!a.de) { manoHoja(a.h, a.x, a.y); return; }
      const u = clamp(-dx * a.signo / a.recorrido);
      manoHoja(a.h, lerp(a.de[0], a.a[0], u), lerp(a.de[1], a.a[1], u) + dy * 0.4);
    }
  }
  function moverTapa(obj) {
    const A = tapa.agarre, prev = tapa.beta;
    if (!A) return;
    tapa.beta = lerp(tapa.beta, obj, 0.6);
    (A.hist ||= []).push([tapa.beta, ahora()]); while (A.hist.length > 2 && ahora() - A.hist[0][1] > 90) A.hist.shift();
    if (tapa.beta !== prev) formaSucia = true;
  }
  const rapidez = (hist, k, fin = ahora()) => { if (!hist || hist.length < 2) return 0; const a = hist[0], b = hist[hist.length - 1], t = hist[0].length - 1; if (fin - b[t] > 80 || b[t] - a[t] < 6) return 0; return (b[k] - a[k]) / ((b[t] - a[t]) / 1000); };

  function soltar(ev, forzado = false) {
    const cancelado = forzado || ev.type === 'pointercancel';
    if (!forzado) dedos.delete(ev.pointerId);
    if (pellizco) { if (!dedos.size) { pellizco = null; if (vista.zoom < 1.08) vista.enderezar(); despertar(); } return; }
    const a = arrastre;
    if (!a || (!forzado && ev.pointerId !== a.id)) return;
    arrastre = null; zona.classList.remove('arrastrando');
    const fin = hora(ev), vx = rapidez(a.hist, 0, fin), vy = rapidez(a.hist, 1, fin);
    if (!a.tipo) { if (!cancelado && fin - a.t0 < 900 && Math.hypot(a.x - a.x0, a.y - a.y0) < 12) tocarla(a); }
    else if (a.tipo === 'giro') {
      const G = libre?.giro;
      if (G) {
        // sigue un poco con el impulso que llevaba, sin salir dando vueltas, y no queda tumbada: al
        // soltarla se endereza hasta donde se ve bien
        const W = 4.2, y = G.y + clamp(vx * a.paso / W, -0.9, 0.9), p = clamp(G.p + clamp(vy * a.paso / W, -0.3, 0.3), CASA - 0.5, CASA + 0.62);
        G.tomada = false; G.vy = (y - G.y) * W; G.vp = clamp(vy * a.paso, -1.3, 1.3); G.obj = { y, p, w: W };
        // si queda casi como estaba, vuelve a su sitio
        if (Math.abs(vuelta(y)) < 0.17 && Math.abs(p - CASA) < 0.4) mirar('frente');
      }
    } else if (a.tipo === 'pasear') {
      const k = vista.enPlano(a.x, a.y, altoPagina(), _v).x - vista.enPlano(a.x - 1, a.y, altoPagina(), _v2).x;
      vista.impulso(-vx * k, -vy * k);
    } else if (a.tipo === 'tapa') {
      const A = tapa.agarre; tapa.agarre = null;
      const w = clamp(rapidez(A?.hist, 0), -14, 14), hecho = tapa.beta;
      // con un poco del camino hecho ya se entiende la intención: la mano termina el gesto
      if (A) manoTapa(!cancelado && (w > 1.5 || (w > -1.5 && hecho > PI * 0.14)));
    } else if (a.tipo === 'hoja' || a.tipo === 'cierre') {
      // basta un arrastre corto; si al final se devolvió, no pasa nada
      const va = -(a.x - a.x0) * a.signo, v = -vx * a.signo;
      const pasa = !cancelado && v > -140 && va > 0 && (v > 260 || (va >= 22 && va > a.max * 0.6));
      if (a.tipo === 'cierre') { tapa.agarre = null; manoTapa(!pasa); }
      else {
        const h = a.h, izquierda = (a.signo > 0) === pasa, t = clamp(izquierda ? h.av : 1 - h.av);
        h.agarrada = null; h.fis.agarre = null; h.signo = izquierda ? 1 : -1;
        h.auto = { t: 0, dur: 0.58 * (1 - 0.6 * t), f: NF - 1, z: M.H / 2 - M.H / NF, desde: Math.min(0.78, t) };
        alSonar('hoja', pasa ? 1 : 0.4);
      }
    }
    despertar();
  }
  // Un clic, o un toque con el dedo
  function tocarla(a) {
    if (cerrada() || libre) { if (a.q) abrir(); return; }
    if (!a.q) { if (a.t0 - ultimoFondo < 420) vista.enderezar(); ultimoFondo = a.t0; return; }
    if (vista.zoom > 1 || !abierta()) return;
    if (a.q.ceja) cerrar(); else if (a.q.lado > 0) adelante(); else atras();
  }
  let ultimoFondo = 0;

  // Rueda y trackpad, con la agenda abierta: en vertical acerca hacia el puntero; en horizontal pasa
  // la hoja, o corre la página si se está viendo de cerca
  let corrida = 0, ultimaRueda = 0, gastada = false, valle = 0;
  function rodar(ev) {
    if (!atiende || !seAbrio) return;
    ev.preventDefault(); ev.stopPropagation();
    const u = ev.deltaMode === 1 ? 18 : ev.deltaMode === 2 ? 300 : 1, dx = ev.deltaX * u, dy = ev.deltaY * u, t = hora(ev);
    if (t - ultimaRueda > 170) { corrida = 0; gastada = false; }
    ultimaRueda = t;
    const [px, py] = enLienzo(ev);
    if (ev.ctrlKey || Math.abs(dy) >= Math.abs(dx)) {
      if (Math.abs(dy) < 0.01) return;
      vista.acercar(vista.zoom * Math.exp(-clamp(dy, -140, 140) * (ev.ctrlKey ? 0.011 : 0.0026)), px, py, altoPagina());
    } else if (vista.zoom > 1) {
      const k = vista.enPlano(px, py, altoPagina(), _v).x - vista.enPlano(px - 1, py, altoPagina(), _v2).x;
      vista.correr(dx * k, dy * k); vistaSucia = true;
    } else {
      // una hoja por gesto, sin contar la inercia del trackpad; si vuelve a empujar, es otro gesto
      const m = Math.abs(dx);
      if (gastada && m > valle * 2.5 + 10) { gastada = false; corrida = 0; }
      corrida += dx; valle = gastada ? Math.min(valle, m) : m;
      if (!gastada && Math.abs(corrida) > 44) { gastada = true; if (corrida > 0) adelante(); else atras(); }
    }
    despertar();
  }
  /** Se acerca (n > 0) o se aleja un paso, desde el centro */
  function acercar(n) {
    if (!seAbrio) return;
    const m = vista.marco, z = n > 0 ? vista.zoom * 1.6 : vista.zoom / 1.6;
    vista.acercar(z, m.x + m.w / 2, m.y + m.h / 2, altoPagina()); despertar();
  }

  // Sobre qué está el mouse: la tapa se despega un pelo al pasar por su borde
  let encima = null, apuntada = null;
  function pasarPorEncima() {
    if (arrastre || !encima || pellizco) return;
    const q = queHay(encima[0], encima[1]); encima = null;
    decirZona(seAbrio ? (vista.zoom > 1 ? 'cerca' : q?.zona || 'fondo') : q?.zona || (libre?.giro ? 'libro' : null));
    tapa.levantaObj = q?.zona === 'borde' ? 0.03 : 0;
  }
  function decirZona(z) { if (z !== apuntada) { apuntada = z; alApuntar(z); } }
  const fuera = () => { encima = null; tapa.levantaObj = 0; if (!arrastre) decirZona(null); despertar(); };

  // ---------- bucle ----------
  // Solo corre mientras algo se mueve o la foto se está revelando
  let cuadro = 0, ultimo = 0, lentos = 0, dprPleno = 1, dprTope = 1, factor = 1, detenido = false, visible = true, dentro = false, otra = false;
  function despertar() {
    if (dentro) { otra = true; return; }                       // ya está corriendo: que siga, sin un segundo bucle
    if (!cuadro && !detenido && visible) { ultimo = 0; cuadro = requestAnimationFrame(bucle); }
  }
  function avanzar(dt) {
    pasarPorEncima();
    if (arrastre) aplicarMano();
    const b0 = tapa.beta, l0 = !!libre && !libre.quieta;
    if (libre) pasoLibre(dt); else pasoTapa(dt);
    const seMueve = tapa.beta !== b0 || l0 || (!!libre && !libre.quieta) || vuelo.length > 0 || !!rafaga || !!tapa.agarre;
    if (vuelo.length || rafaga) pasoHojas(dt);
    if (seMueve || formaSucia || primera || (elast > 0 && elast < 1) || (elast === 1) !== (tapa.beta > 0.03 || !conElastico)) { colocarLibro(); formaSucia = formar(dt) || seMueve; if (vuelo.length) asentarHojas(dt); vistaSucia = true; sombra = true; }
    if (seMueve || cintaViva) { cintaViva = moverCinta(dt); if (cintaViva || seMueve) { vistaSucia = true; sombra = true; } }
    if (seMueve) cintaViva = true;
    if (cola.length && !ocupada()) { const f = cola.shift(); f(); }
    const ab = tapa.beta > PI / 2, gira = !tapa.agarre && ab !== seAbrio;
    if (gira) seAbrio = ab;
    movia = seMueve;
    avisar();
    return seMueve;
  }
  let cintaViva = true, sombra = true, movia = false, vieneDeQuieta = true, dicho = '', dichoFinas = '';
  function avisar() {
    const f = [seAbrio, izq + enAire(), movia, cara(), vista.zoom, est.ambiente > 0, !!libre].join();
    if (f !== dicho) { dicho = f; alCambiar(estado()); }
    const g = [vista.zoom > 1.4, izq, vuelo.length].join();
    if (g !== dichoFinas) { dichoFinas = g; afinar(); }
  }
  function bucle(t) {
    cuadro = 0; dentro = true; otra = false;
    let sigue = false;
    try { sigue = pintarCuadro(t); } finally { dentro = false; }
    if ((sigue || otra) && !detenido && visible) cuadro = requestAnimationFrame(bucle);
  }
  /** Un cuadro. Devuelve true mientras quede algo por mover o por revelar */
  function pintarCuadro(t) {
    const dt = ultimo ? Math.min(0.034, Math.max(0.001, (t - ultimo) / 1000)) : 1 / 60, real = ultimo ? t - ultimo : 16;
    ultimo = t;
    const vivo = avanzar(dt), luz = pasoMesa(dt), mov = seguir(dt) || luz;
    if (mov || vistaSucia) {
      // si el equipo no da abasto en movimiento, se queda con menos puntos. No va y viene: cambiar de
      // tamaño el lienzo traba más que un cuadro lento
      if (!vieneDeQuieta) { lentos = real > 34 ? lentos + 1 : Math.max(0, lentos - 0.34); if (lentos > 6 && dprPleno > 1) { dprPleno = Math.max(1, dprPleno * 0.78); factor = dprPleno / dprTope; est.densidad(dprPleno); lentos = 0; } }
      vieneDeQuieta = false;
      est.dibujar(sombra); vistaSucia = false; sombra = false;
      return true;
    }
    if (vivo || cintaViva) return true;
    if (!vieneDeQuieta) { vieneDeQuieta = true; lentos = 0; }
    // la foto se va sumando sin quitarle fluidez al siguiente gesto
    return est.revelar(tactil || real > 24 ? 1 : 2);
  }

  // ---------- tamaño ----------
  let primerAjuste = true;
  /**
   * Medida del lienzo en puntos CSS y la zona donde va la agenda (el resto son márgenes para la
   * sombra y las hojas, o sitio de los mandos). Con `desde`, la zona pasa de esa a la nueva sin salto;
   * con `recorte`, solo se pinta ese trozo. Devuelve si el lienzo quedó en blanco.
   */
  function tamano(w, h, zonaLibre = { x: 0, y: 0, w, h }, desde = null, recorte = null) {
    if (!w || !h || zonaLibre.w < 8 || zonaLibre.h < 8) return false;
    dprTope = Math.min(window.devicePixelRatio || 1, dprMax, Math.sqrt(puntosMax / (w * h))); dprPleno = Math.max(Math.min(1, dprTope), dprTope * factor);
    const otro = tamL.w !== w || tamL.h !== h || primerAjuste || tamL.dpr !== dprTope;
    if (otro) est.tamano(w, h, dprPleno);
    const limpio = est.recortar(recorte);
    Object.assign(tamL, { w, h, dpr: dprTope });
    vista.tamano(w, h, { ...zonaLibre }, primerAjuste || quieto.matches ? null : desde);
    if (primerAjuste) { primerAjuste = false; vista.fijar(0, centroX(0)); est.seguir(vista.estado.x - 40, 0); }
    vistaSucia = true; formaSucia = true; despertar();
    return otro || (limpio && !!recorte);
  }

  const oyentes = [[zona, 'pointerdown', bajar], [zona, 'pointermove', mover], [zona, 'pointerup', soltar], [zona, 'pointercancel', soltar], [zona, 'pointerleave', fuera], [zona, 'wheel', rodar, { passive: false }],
    [lienzo, 'webglcontextrestored', () => { formaSucia = vistaSucia = true; est.dibujar(true); despertar(); }]];
  for (const [o, e, f, op] of oyentes) o.addEventListener(e, f, op);

  function estado() {
    return { abierta: seAbrio, cerrada: tapa.beta < 0.02, base, pasadas: izq + enAire(), hojas: N, moviendo: movia, enMano: !!libre, cara: cara(), zoom: vista.zoom, zoomMax: ZOOM_MAX, enMesa: est.ambiente > 0 };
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
    THREE, est, M, mats, cuerpo, renderer, camara, escena, libro, ANISO, estado, despertar,
    adelante, atras, abrir, cerrar, irA, mirar, siguienteCara, acercar, tamano, enMano, posar,
    /** Vuelve a la vista de siempre, sin acercamiento ni ladeo */
    enderezar() { vista.enderezar(); despertar(); },
    /** Con `si`, debajo aparece la mesa de roble; sin ella, queda apoyada en la página */
    enMesa(si) { if (si) est.traerMesa(); mesaObj = si ? 1 : 0; despertar(); },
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
    atender(si) { atiende = si; if (!si) { if (arrastre) soltar({ pointerId: arrastre.id }, true); dedos.clear(); pellizco = null; decirZona(null); } },
    get marco() { return vista.marco; },
    /** Deja listos los sombreadores antes de que haga falta pintar: la primera vez tardan */
    calentar: () => est.calentar(() => {
      const vuela = nuevaMalla(), antes = [];
      escena.traverse((o) => { if (o.isMesh) { antes.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } });
      return () => { for (const [o, v, f] of antes) { o.visible = v; o.frustumCulled = f; } guardarMalla(vuela); vistaSucia = formaSucia = sombra = true; if (!detenido) despertar(); };
    }),
    /** Pinta en este mismo cuadro: al cambiar de tamaño el lienzo queda en blanco */
    pintarYa() { formar(0); est.dibujar(true); vistaSucia = false; despertar(); },
    /** Papel de las contraguardas: un lienzo con su dibujo y el tono con que sigue en la bisagra */
    guardas(img, tono = '#ffffff') { ponerGuardas(img, tono); },
    mostrar(si) { visible = si; if (!si) { cancelAnimationFrame(cuadro); cuadro = 0; } else despertar(); },
    /** Para pruebas: adelanta el tiempo sin esperar al navegador */
    simular(s, dt = 1 / 60) { for (let t = 0; t < s; t += dt) { avanzar(dt); pasoMesa(dt); seguir(dt); } est.dibujar(true); vistaSucia = false; },
    poner({ beta, pasadas, b }) { if (b) base = b; if (beta !== undefined) { tapa.beta = beta; tapa.w = 0; tapa.auto = null; elast = beta > 0.03 ? 1 : 0; primera = true; } if (pasadas !== undefined) izq = pasadas; vestirHojas(); formaSucia = true; cintaViva = true; avanzar(1 / 60); for (let k = 0; k < 40; k++) seguir(0.1); est.dibujar(true); },
    // para pruebas: por dentro
    _: { tapa, vista, vuelo: () => vuelo, libre: () => libre, queHay, paginas, get izq() { return izq; } },
    destruir() {
      detenido = true; cancelAnimationFrame(cuadro); clearTimeout(previo); clearTimeout(relojFinas);
      for (const [o, e, f, op] of oyentes) o.removeEventListener(e, f, op);
      for (const p of paginas.values()) p.tex?.dispose(); texGuarda?.dispose(); texTono?.dispose(); mats.destruir(); est.destruir();
    }
  };
  return api;
}
