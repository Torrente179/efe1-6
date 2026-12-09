/* Motor de «El año entero», incrustable.
   Dibuja los 365 días de 2027 en un <canvas> dentro de un contenedor y baja de
   año a mes, semana y día deformando la rejilla. No usa el scroll de la ventana,
   no crea elementos fijos y no retiene la rueda ni el desplazamiento vertical.

   import { crearAnio, instantanea } from '../anio/motor.js';
   const anio = crearAnio({ contenedor, titular: false, nombre: '', fiestas: true, marcas: [], guardar: false });
   anio.ir(nivel, fecha, { animado, ms }) · anio.p(valor) · anio.marcar(fecha, texto, color) · anio.quitar(fecha)
   anio.fijarNombre(nombre) · anio.alTocarDia(fn) · anio.resaltar(fecha | null) · anio.rectDia(fecha)
   anio.estado() · anio.entrar() · anio.destruir()
   const canvas = await instantanea({ nivel, fecha, ancho, nombre, marcas, fiestas, fondo }); // página fija 148:210
*/

import calendario from '../../contenido/calendario-2027.json';

const AÑO = 2027;
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DIAS_C = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const TINTA = '#151517', TINTA2 = '#55544f', TINTA3 = '#8f8d86', RAYA = 'rgba(21,21,23,0.13)';
const FAMILIA = 'Archivo, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
const ANCHOS = [[62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded']];
const GUARDADO = 'paca.anio.motor.v1';

export const COLORES = { cobalto: '#2747f0', bermellon: '#f04a2a', sol: '#ffbe1a', hoja: '#1f8a5b', rosa: '#f58fb0' };

// Fechas cristianas (disco de color y leyenda) y festivos de Colombia (número en rojo), de
// src/contenido/calendario-2027.json
const COLOR_FIESTA = [COLORES.sol, COLORES.bermellon, COLORES.cobalto, COLORES.hoja];
export const FIESTAS = calendario.fechasCristianas.map((f, k) => ({ fecha: f.fecha, texto: f.nombre, color: COLOR_FIESTA[k % COLOR_FIESTA.length] }));
export const FESTIVOS = new Map(calendario.festivos.map((f) => [f.fecha, f.nombre]));
export const ROJO_FESTIVO = '#c4381f';

// Reina-Valera 1909 (dominio público), con la ortografía de la preposición «a» actualizada.
const VERSOS = [
  ['Salmo 118:24', 'Este es el día que hizo Jehová: nos gozaremos y alegraremos en él.'],
  ['Proverbios 16:3', 'Encomienda a Jehová tus obras, y tus pensamientos serán afirmados.'],
  ['Salmo 119:105', 'Lámpara es a mis pies tu palabra, y lumbrera a mi camino.'],
  ['Lamentaciones 3:23', 'Nuevas son cada mañana; grande es tu fidelidad.'],
  ['Salmo 31:15', 'En tu mano están mis tiempos.'],
  ['Salmo 90:12', 'Enséñanos de tal modo a contar nuestros días, que traigamos al corazón sabiduría.']
];

const lerp = (a, b, t) => a + (b - a) * t;
const limitar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (t, a = 0, b = 1) => { const u = limitar((t - a) / (b - a)); return u * u * (3 - 2 * u); };
const dos = (n) => String(n).padStart(2, '0');
const claveDe = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const fechaDe = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function semanaISO(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));
  const enero4 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((t - enero4) / 864e5 - 3 + ((enero4.getUTCDay() + 6) % 7)) / 7);
}

// Meses: desfase del día 1 (lunes = 0), días y filas usadas
const MES = [];
const CELDAS = [];
for (let m = 0; m < 12; m++) {
  const desfase = (new Date(AÑO, m, 1).getDay() + 6) % 7;
  const dias = new Date(AÑO, m + 1, 0).getDate();
  const filas = Math.ceil((desfase + dias) / 7);
  MES.push({ desfase, dias, filas });
  const lista = [];
  for (let k = 0; k < filas * 7; k++) {
    const f = new Date(AÑO, m, 1 - desfase + k);
    lista.push({
      num: f.getDate(), mes: f.getMonth(), fecha: f, clave: claveDe(f),
      enMes: f.getMonth() === m && f.getFullYear() === AÑO,
      enAño: f.getFullYear() === AÑO,
      ordinal: Math.round((f - new Date(AÑO, 0, 1)) / 864e5)
    });
  }
  CELDAS.push(lista);
}

function ubicar(clave) {
  const f = fechaDe(clave);
  if (!(f instanceof Date) || isNaN(f) || f.getFullYear() !== AÑO) return null;
  const m = f.getMonth();
  const k = MES[m].desfase + f.getDate() - 1;
  return { m, fila: Math.floor(k / 7), col: k % 7 };
}

function colorDe(color) {
  if (COLORES[color]) return COLORES[color];
  return /^#[0-9a-f]{6}$/i.test(color || '') ? color.toLowerCase() : COLORES.cobalto;
}

// Tinta que se lee mejor sobre un color: oscura en los claros, blanca en los demás
const cacheSobre = new Map();
function sobre(hex) {
  if (cacheSobre.has(hex)) return cacheSobre.get(hex);
  const canal = (i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
  const r = lum > 0.25 ? '#151517' : '#ffffff';
  cacheSobre.set(hex, r);
  return r;
}

let estilosPuestos = false;
function ponerEstilos() {
  if (estilosPuestos) return;
  estilosPuestos = true;
  const st = document.createElement('style');
  st.textContent = `
.anio-miga{position:absolute;left:var(--anio-m,16px);top:4px;z-index:2;display:flex;align-items:center;margin:0 0 0 -8px;padding:0;list-style:none;font-family:${FAMILIA};opacity:0;visibility:hidden}
.anio-miga li{display:flex;align-items:center}
.anio-miga li+li::before{content:"";width:7px;height:7px;margin:0 6px 0 1px;border-top:1.5px solid ${TINTA3};border-right:1.5px solid ${TINTA3};transform:rotate(45deg)}
.anio-miga button{min-height:40px;padding:0 8px;border:0;border-radius:10px;background:none;font:500 14px ${FAMILIA};color:${TINTA2};white-space:nowrap;cursor:pointer}
.anio-miga button:hover{color:${TINTA};background:rgba(21,21,23,.06)}
.anio-miga button[aria-current]{color:${TINTA};font-weight:800}`;
  document.head.appendChild(st);
}

export function crearAnio(opciones = {}) {
  // `_estatico` es de uso interno (instantanea): dibuja una página fija sin contenedor, bucle ni oyentes
  const estatico = opciones._estatico || null;
  const contenedor = opciones.contenedor;
  if (!estatico && !(contenedor instanceof HTMLElement)) throw new Error('crearAnio: falta «contenedor»');
  const titular = estatico ? !!estatico.titular : !!opciones.titular;
  const conMiga = !estatico && !!opciones.miga;
  const usarGuardado = !estatico && !!opciones.guardar;
  // Festivos de Colombia: el número del día va en rojo y la página del año lo explica en su leyenda
  const conFestivos = opciones.festivos !== false;
  const esFestivo = (d) => conFestivos && d.enAño && FESTIVOS.has(d.clave);
  const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Estado ---------- */
  let nombre = String(opciones.nombre || '').trim();
  let marcas = {};
  let W = 0, H = 0, dpr = 1, L = null, regs = null;
  let foco = ubicar('2027-03-28');
  let cam = null;
  let pAct = 0;
  let viaje = null;
  let pendientes = [];
  let oyente = null;
  let version = 0;
  let teclado = false;
  let ignorarClic = false;
  let firmaPrevia = '';
  let migaPintada = '';
  let inicio = performance.now(), tIntro = 0, previo = performance.now();
  let introHecha = !!estatico || reducido.matches || opciones.entrada === false;
  let resalte = null, resalteF = 0, resalteObj = 0;
  let cuadroId = 0;
  let vivo = true;
  const raton = { x: -1, y: -1, dentro: false, fuerza: 0 };
  const hovMes = new Float32Array(12);
  const presencia = new Float32Array(12).fill(1);
  const pulsos = [];
  const V = { a: 0, b: 0, c: 0 };

  if (usarGuardado) {
    try { const crudo = localStorage.getItem(GUARDADO); if (crudo) marcas = JSON.parse(crudo); } catch (e) { /* sin almacenamiento */ }
  }
  if (!Object.keys(marcas).length) {
    if (opciones.fiestas !== false) for (const f of FIESTAS) marcas[f.fecha] = { texto: f.texto, color: f.color };
    for (const mk of opciones.marcas || []) {
      if (mk && ubicar(mk.fecha)) marcas[mk.fecha] = { texto: String(mk.texto || 'Fecha marcada'), color: colorDe(mk.color) };
    }
  }
  const guardar = () => {
    if (!usarGuardado) return;
    try { localStorage.setItem(GUARDADO, JSON.stringify(marcas)); } catch (e) { /* sin almacenamiento */ }
  };

  /* ---------- Elementos ---------- */
  const lienzo = document.createElement('canvas');
  if (!estatico) {
    if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
    contenedor.setAttribute('data-teclas-propias', '');
    lienzo.tabIndex = 0;
    lienzo.setAttribute('role', 'application');
    lienzo.setAttribute('aria-label', 'Calendario de 2027. Flechas para moverte entre días y Enter para elegir el día.');
    Object.assign(lienzo.style, {
      position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', display: 'block',
      touchAction: 'pan-y', outline: 'none', webkitTapHighlightColor: 'transparent'
    });
    contenedor.appendChild(lienzo);
  }
  const ctx = lienzo.getContext('2d');

  let miga = null;
  if (conMiga) {
    ponerEstilos();
    miga = document.createElement('ol');
    miga.className = 'anio-miga';
    miga.setAttribute('aria-label', 'Nivel del calendario');
    contenedor.appendChild(miga);
  }

  const celdaFoco = () => CELDAS[foco.m][foco.fila * 7 + foco.col];
  const nivelActual = () => Math.round(pAct);

  /* ---------- Texto en canvas ---------- */
  let estirado = 'normal';
  // El ancho del canvas solo admite seis pasos: devuelve el factor que falta (como mucho ±6 %)
  function fijarFuente(peso, px, wdth = 100) {
    let mejor = ANCHOS[3];
    for (const o of ANCHOS) if (Math.abs(o[0] - wdth) < Math.abs(mejor[0] - wdth)) mejor = o;
    ctx.font = `${Math.round(limitar(peso, 100, 900))} ${Math.max(1, px).toFixed(2)}px ${FAMILIA}`;
    ctx.fontStretch = mejor[1];
    estirado = mejor[1];
    return wdth / mejor[0];
  }

  function escribir(s, x, y, res = 1) {
    if (Math.abs(res - 1) < 0.003) { ctx.fillText(s, x, y); return; }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(res, 1);
    ctx.fillText(s, 0, 0);
    ctx.restore();
  }

  function caja(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function linea(x1, y1, x2, y2, color, grosor) {
    ctx.strokeStyle = color;
    ctx.lineWidth = grosor;
    ctx.beginPath();
    if (y1 === y2) { const y = Math.round(y1) + (grosor % 2 ? 0.5 : 0); ctx.moveTo(x1, y); ctx.lineTo(x2, y); }
    else if (x1 === x2) { const x = Math.round(x1) + (grosor % 2 ? 0.5 : 0); ctx.moveTo(x, y1); ctx.lineTo(x, y2); }
    else { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
    ctx.stroke();
  }

  const cacheTexto = new Map();
  function recortar(texto, max) {
    const k = 'r|' + ctx.font + estirado + '|' + texto + '|' + Math.round(max / 3);
    if (cacheTexto.has(k)) return cacheTexto.get(k);
    let s = texto;
    if (ctx.measureText(s).width > max) {
      while (s.length > 1 && ctx.measureText(s.trimEnd() + '…').width > max) s = s.slice(0, -1);
      s = s.length > 1 ? s.trimEnd() + '…' : '';
    }
    if (cacheTexto.size > 900) cacheTexto.clear();
    cacheTexto.set(k, s);
    return s;
  }

  // `holgura` deja pasar sin recortar una línea que se sale por poco (quien dibuja la estrecha un poco)
  function envolver(texto, max, maxLineas, holgura = 1) {
    const k = 'e|' + ctx.font + estirado + '|' + texto + '|' + Math.round(max / 3) + '|' + maxLineas + '|' + holgura;
    if (cacheTexto.has(k)) return cacheTexto.get(k);
    const lineas = [];
    let actual = '';
    for (const p of texto.split(' ')) {
      const prueba = actual ? actual + ' ' + p : p;
      if (ctx.measureText(prueba).width <= max || !actual) actual = prueba;
      else { lineas.push(actual); actual = p; }
    }
    if (actual) lineas.push(actual);
    let recortada = lineas.length > maxLineas;
    if (recortada) lineas.length = maxLineas;
    for (let i = 0; i < lineas.length; i++) {
      const ultima = i === lineas.length - 1;
      if (ctx.measureText(lineas[i]).width > max * holgura || (ultima && recortada)) {
        let s = lineas[i];
        while (s.length > 1 && ctx.measureText(s.trimEnd() + '…').width > max) s = s.slice(0, -1);
        lineas[i] = s.trimEnd() + '…';
      }
    }
    if (cacheTexto.size > 900) cacheTexto.clear();
    cacheTexto.set(k, lineas);
    return lineas;
  }

  /* ---------- Disposición ---------- */
  function medir() {
    if (estatico) {
      W = estatico.ancho; H = estatico.alto; dpr = estatico.dpr;
    } else {
      W = contenedor.clientWidth;
      H = contenedor.clientHeight;
      if (W < 60 || H < 60) { L = null; return; }
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    }
    lienzo.width = Math.round(W * dpr);
    lienzo.height = Math.round(H * dpr);

    const vertical = estatico ? true : W < 560;
    const cols = vertical ? 3 : 4, filasG = 12 / cols;
    // En una página (instantánea) el margen es el de una hoja impresa
    const m = estatico ? Math.round(W * 0.068) : vertical ? limitar(W * 0.03, 8, 14) : limitar(W * 0.024, 14, 40);
    const arriba = estatico && nombre ? 28 : 0; // renglón de «Agenda de …» en las páginas de año y mes

    let cabH = 0, titulo = null;
    if (titular) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      fijarFuente(900, 100, 125);
      ctx.letterSpacing = '-4.5px';
      const w100 = ctx.measureText('2027').width;
      ctx.letterSpacing = '0px';
      let fs, yBase;
      if (vertical) {
        fs = Math.min(((W - 2 * m) / w100) * 100, H * 0.3);
        cabH = arriba + fs * 0.7 + (estatico ? 22 : 12);
        yBase = m + arriba + fs * 0.7;
      } else {
        cabH = limitar(H * 0.27, 90, 250);
        fs = Math.min(cabH * 1.2, ((W * 0.56) / w100) * 100);
        yBase = m + cabH * 0.5 + fs * 0.35 - 8;
      }
      titulo = { x: m - fs * 0.047, yBase, fs, w: (w100 * fs) / 100 };
    }

    const gridY0 = m + cabH, gridY1 = H - m - (estatico ? estatico.pie : 0);
    const hx = estatico ? 24 : vertical ? limitar(W * 0.03, 8, 12) : limitar(W * 0.02, 12, 32);
    const hy = estatico ? 14 : vertical ? limitar(H * 0.014, 4, 10) : limitar(H * 0.02, 6, 18);
    const bw = (W - 2 * m - (cols - 1) * hx) / cols;
    const bh = Math.max(40, (gridY1 - gridY0 - (filasG - 1) * hy) / filasG);
    const nh = vertical ? limitar(bh * 0.17, 12, 20) : limitar(bh * 0.2, 16, 34);
    const cw = bw / 7, ch = (bh - nh) / 6;
    const bloques = MES.map((_, i) => ({
      x: m + (i % cols) * (bw + hx),
      y: gridY0 + Math.floor(i / cols) * (bh + hy)
    }));

    const top1 = m + (conMiga ? 40 : 0);
    const alto1 = H - top1 - m;
    const panel = vertical ? 0 : limitar(W * 0.2, 160, 280);
    const franja = vertical ? 52 : 0;
    const anchoDia = vertical ? W * 0.86 : Math.min(760, W * 0.58);

    L = {
      vertical, cols, m, cabH, bw, bh, nh, cw, ch, bloques, titulo, top1, alto1, panel, franja,
      etapa1: { x: m, y: top1, w: W - 2 * m, h: alto1 },
      etapa2: { x: m + panel, y: top1 + franja, w: W - 2 * m - panel, h: alto1 - franja },
      etapa3: { x: (W - anchoDia) / 2, y: top1, w: anchoDia, h: alto1 },
      colsVis: vertical ? 3.15 : 7
    };
    if (estatico) {
      // Página: el mes ocupa la hoja con sus márgenes y el día la llena entera
      L.etapa1 = { x: m, y: m + arriba, w: W - 2 * m, h: H - 2 * m - arriba };
      L.etapa2 = { x: m, y: m + arriba, w: W - 2 * m, h: H - 2 * m - arriba };
      L.etapa3 = { x: 0, y: 0, w: W, h: H };
    } else {
      contenedor.style.setProperty('--anio-m', m + 'px');
    }
    regs = regiones();
    cacheTexto.clear();
  }

  // Región de la hoja que, llevada a todo el contenedor, deja `rect` dentro de `etapa`
  function regionDe(rect, etapa) {
    const w = (rect.w * W) / etapa.w, h = (rect.h * H) / etapa.h;
    return { x: rect.x - (etapa.x * w) / W, y: rect.y - (etapa.y * h) / H, w, h };
  }

  function regiones() {
    const b = L.bloques[foco.m], info = MES[foco.m];
    const filaY = b.y + L.nh + foco.fila * L.ch;
    const r1 = { x: b.x, y: b.y, w: L.bw, h: L.nh + info.filas * L.ch };
    let x2 = b.x, w2 = L.bw;
    if (L.colsVis < 7) {
      w2 = L.colsVis * L.cw;
      x2 = limitar(b.x + (foco.col + 0.5) * L.cw - w2 / 2, b.x, b.x + L.bw - w2);
    }
    const r2 = { x: x2, y: filaY, w: w2, h: L.ch };
    const r3 = { x: b.x + foco.col * L.cw, y: filaY, w: L.cw, h: L.ch };
    return [{ x: 0, y: 0, w: W, h: H }, regionDe(r1, L.etapa1), regionDe(r2, L.etapa2), regionDe(r3, L.etapa3)];
  }

  // Tamaño en escala logarítmica; el centro del destino se desliza en línea recta por la pantalla
  function eje(a0, aw, b0, bw, t) {
    const w = aw * Math.pow(bw / aw, t);
    const q = b0 + bw / 2;
    const u = lerp((q - a0) / aw, 0.5, t);
    return [q - u * w, w];
  }

  function regionEn(p) {
    p = limitar(p, 0, 3);
    const k = Math.min(2, Math.floor(p));
    const u = p - k;
    const t = lerp(u, suave(u), 0.3);
    const A = regs[k], B = regs[k + 1];
    const [x, w] = eje(A.x, A.w, B.x, B.w, t);
    const [y, h] = eje(A.y, A.h, B.y, B.h, t);
    return { x, y, w, h };
  }

  function fijarFoco(nuevo) {
    foco = { m: nuevo.m, fila: nuevo.fila, col: nuevo.col };
    if (L) regs = regiones();
    pedir();
  }

  function moverDias(delta) {
    const d = celdaFoco().fecha;
    const u = ubicar(claveDe(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta)));
    if (u) fijarFoco(u);
  }

  /* ---------- Dibujo ---------- */
  function dibujar() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (estatico) { ctx.fillStyle = estatico.fondo; ctx.fillRect(0, 0, W, H); }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    const sx = W / cam.w, sy = H / cam.h;
    const cwS = L.cw * sx, chS = L.ch * sy;
    const ch1 = (L.ch * H) / regs[1].h, ch2 = (L.ch * H) / regs[2].h, ch3 = (L.ch * H) / regs[3].h;
    const cw1 = (L.cw * W) / regs[1].w, cw2 = (L.cw * W) / regs[2].w, cw3 = (L.cw * W) / regs[3].w;
    const cwRef = Math.max(cw1, cw2) * 1.04;
    const a = limitar(Math.log(chS / L.ch) / Math.log(ch1 / L.ch));
    const b = limitar(Math.log(chS / ch1) / Math.log(ch2 / ch1));
    const c = limitar(Math.log(cwS / cwRef) / Math.log(cw3 / cwRef));
    const mez = (v0, v1, v2, v3) => lerp(lerp(lerp(v0, v1, a), v2, b), v3, c);
    V.a = a; V.b = b; V.c = c;

    // Cuerpos y márgenes de cada nivel
    // Renglón superior de la página del día con «Agenda de …». En páginas anchas la etiqueta de la
    // marca comparte ese renglón; en estrechas el nombre lo ocupa entero y la etiqueta baja junto al número.
    const estrecha = cw3 < 420;
    const banda = nombre ? (estrecha ? 30 : 38) : 0;
    const chipEnBanda = !!nombre && !estrecha;
    const s0 = limitar(L.ch * (estatico ? 0.62 : 0.54), 8.5, 14);
    const s1 = limitar(Math.min(ch1 * 0.27, cw1 * 0.52), 16, 40);
    const s2 = limitar(Math.min(cw2 * 0.36, ch2 * 0.14), 26, 58);
    const s3 = Math.max(60, Math.min(limitar(cw3 * (cw3 < 420 ? 0.3 : 0.27), 84, 200), (ch3 - banda) * 0.26));
    const tam = mez(s0, s1, s2, s3);
    const pad1 = limitar(cw1 * 0.07, 5, 14), pad2 = limitar(cw2 * 0.09, 8, 16), pad3 = estatico ? L.m : limitar(cw3 * 0.05, 14, 40);
    const hdr2 = pad2 + 20 + s2 * 0.74 + 14;
    const hdr3 = pad3 + banda + s3 * 0.74 + 22;
    const X = (x) => (x - cam.x) * sx, Y = (y) => (y - cam.y) * sy;

    // Celda bajo el ratón
    const hov = raton.dentro ? celdaEn(raton.x, raton.y) : null;
    const hovValida = hov && !hov.enCabecera && (hov.d.enMes || a > 0.5) ? hov : null;
    lienzo.style.cursor = hovValida ? 'pointer' : 'default';

    /* ---- 2027 ---- */
    if (L.titulo) {
      const T = L.titulo;
      const fs = T.fs * sy;
      const yT = Y(T.yBase);
      if (a < 0.97 && yT > -40) {
        const res = fijarFuente(900, fs, lerp(125, 86, suave(a)));
        ctx.letterSpacing = (-fs * 0.045).toFixed(2) + 'px';
        let al = 1 - suave(a, 0.55, 0.95), dy = 0;
        if (!introHecha) { const u = suave(tIntro, 0, 700); al *= u; dy = (1 - u) * 28; }
        const k = suave(a, 0, 0.3); // al empezar el zoom pasa de tinta a marca de agua
        ctx.globalAlpha = al;
        ctx.fillStyle = `rgb(${Math.round(lerp(21, 236, k))},${Math.round(lerp(21, 231, k))},${Math.round(lerp(23, 219, k))})`;
        escribir('2027', X(T.x), yT + dy, res);
        ctx.letterSpacing = '0px';
      }
    }

    /* ---- Solo en instantáneas: «Agenda de …» arriba (año y mes) y lista de fechas marcadas (año) ---- */
    if (estatico && c < 0.5) {
      ctx.globalAlpha = 1;
      if (nombre) {
        const x = L.m + (a > 0.5 ? pad1 : 0), y = L.m + 12;
        fijarFuente(500, 14);
        ctx.fillStyle = TINTA2;
        const wA = ctx.measureText('Agenda de ').width;
        ctx.fillText('Agenda de ', x, y);
        fijarFuente(700, 14);
        ctx.fillStyle = TINTA;
        ctx.fillText(recortar(nombre, W - L.m - x - wA), x + wA, y);
      }
      const claves = Object.keys(marcas).sort();
      // La última entrada de la leyenda explica el rojo de los festivos
      const total = claves.length + (conFestivos ? 1 : 0);
      if (a < 0.5 && estatico.pie > 0 && total) {
        const filasP = Math.min(4, Math.ceil(Math.min(total, 8) / 2));
        const yTop = H - L.m - estatico.pie + 12;
        const hueco = 26, colW = (W - 2 * L.m - hueco) / 2;
        const sitio = (k) => [L.m + Math.floor(k / filasP) * (colW + hueco), yTop + 24 + (k % filasP) * 21];
        linea(L.m, yTop, W - L.m, yTop, TINTA, 1.5);
        const huecos = 8 - (conFestivos ? 1 : 0);
        const sobran = claves.length - huecos;
        const visibles = sobran > 0 ? claves.slice(0, huecos - 1) : claves;
        visibles.forEach((clave, k) => {
          const f = fechaDe(clave), mk = marcas[clave];
          const [x, y] = sitio(k);
          ctx.fillStyle = mk.color;
          ctx.beginPath();
          ctx.arc(x + 5, y - 4.5, 4.5, 0, Math.PI * 2);
          ctx.fill();
          fijarFuente(700, 12.5);
          ctx.fillStyle = TINTA;
          ctx.fillText(`${f.getDate()} ${MESES_C[f.getMonth()]}`, x + 18, y);
          fijarFuente(500, 12.5);
          ctx.fillStyle = TINTA2;
          ctx.fillText(recortar(mk.texto, colW - 70), x + 70, y);
        });
        if (sobran > 0) {
          const [x, y] = sitio(visibles.length);
          fijarFuente(500, 12.5);
          ctx.fillStyle = TINTA3;
          ctx.fillText(`y ${sobran + 1} fechas más`, x + 18, y);
        }
        if (conFestivos) {
          const [x, y] = sitio(visibles.length + (sobran > 0 ? 1 : 0));
          fijarFuente(800, 12.5);
          ctx.fillStyle = ROJO_FESTIVO;
          const cifra = String(FESTIVOS.size);
          // Alineado con las fechas de las otras entradas: la cifra en la columna de la fecha
          ctx.fillText(cifra, x + 18, y);
          fijarFuente(500, 12.5);
          ctx.fillStyle = TINTA2;
          ctx.fillText(recortar('festivos de Colombia', colW - 70), x + 70, y);
        }
      }
    }

    /* ---- Celdas visibles ---- */
    const vis = [];
    const bloquesVis = [];
    const sigma = limitar(L.cw * 0.95, 24, 42);
    // En semana y día solo cuenta la fila que está dentro de la etapa
    const eTop = L.etapa2.y, eFondo = L.etapa2.y + L.etapa2.h, pesoFila = suave(b, 0.2, 0.8);
    const dentro = (cy) => {
      if (pesoFila <= 0) return 1;
      const frac = limitar((Math.min(cy + chS, eFondo) - Math.max(cy, eTop)) / chS);
      return lerp(1, suave(frac, 0.05, 0.6), pesoFila);
    };
    for (let i = 0; i < 12; i++) {
      const bl = L.bloques[i];
      const x0 = X(bl.x), y0 = Y(bl.y), wS = L.bw * sx, nhS = L.nh * sy;
      const filas = MES[i].filas;
      const pb = presencia[i];
      if (pb < 0.01) continue;
      if (x0 > W + 60 || x0 + wS < -60 || y0 > H + 60 || y0 + nhS + 6 * chS < -60) continue;
      bloquesVis.push({ i, x0, y0, wS, nhS, filas, pb });
      for (let fila = 0; fila < filas; fila++) {
        const cy = y0 + nhS + fila * chS;
        if (cy > H || cy + chS < 0) continue;
        const pf = pb * dentro(cy);
        if (pf < 0.01) continue;
        for (let col = 0; col < 7; col++) {
          const cx = x0 + col * cwS;
          if (cx > W || cx + cwS < 0) continue;
          const d = CELDAS[i][fila * 7 + col];
          if (!d.enMes && a <= 0.01) continue;
          const esFoco = i === foco.m && fila === foco.fila && col === foco.col;
          if (estatico && c > 0.5 && !esFoco) continue; // la página del día va sola
          const esHov = !!hovValida && hovValida.m === i && hovValida.fila === fila && hovValida.col === col;
          let al = pf * (d.enMes ? 1 : lerp(lerp(0, 0.3, a), 1, b));
          if (c > 0 && !esFoco) al *= lerp(1, esHov ? 0.6 : 0.24, c);
          if (!introHecha) al *= limitar((tIntro - 260 - d.ordinal * 2.2) / 260);
          let lupa = 0;
          // Los días marcados no crecen: así dos discos contiguos nunca se pisan
          if (a < 0.95 && raton.fuerza > 0.01 && d.enMes && !marcas[d.clave]) {
            const dx = cx + cwS / 2 - raton.x, dy = cy + chS / 2 - raton.y;
            lupa = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma)) * raton.fuerza * (1 - a);
          }
          vis.push({ i, fila, col, cx, cy, d, al, esFoco, esHov, lupa, marca: marcas[d.clave] });
        }
      }
    }
    // En la vista de día, lunes y domingo enseñan también el día vecino de la otra semana
    let hovFantasma = false;
    if (c > 0.02 && !estatico && (foco.col === 0 || foco.col === 6)) {
      const dir = foco.col === 0 ? -1 : 1;
      const f = celdaFoco().fecha;
      const fv = new Date(f.getFullYear(), f.getMonth(), f.getDate() + dir);
      const bl = L.bloques[foco.m];
      const cxF = X(bl.x + foco.col * L.cw), cyF = Y(bl.y + L.nh + foco.fila * L.ch);
      hovFantasma = raton.dentro && raton.y > cyF && raton.y < cyF + chS &&
        (dir < 0 ? raton.x < cxF && raton.x > cxF - cwS : raton.x > cxF + cwS && raton.x < cxF + 2 * cwS);
      const clave = claveDe(fv);
      vis.push({
        i: foco.m, fila: foco.fila, col: dir < 0 ? 6 : 0, cx: cxF + dir * cwS, cy: cyF,
        d: { num: fv.getDate(), mes: fv.getMonth(), fecha: fv, clave, enMes: true, enAño: fv.getFullYear() === AÑO, ordinal: 0 },
        al: presencia[foco.m] * suave(c, 0.3, 1) * (hovFantasma ? 0.6 : 0.24),
        esFoco: false, esHov: false, lupa: 0, marca: marcas[clave], fantasma: true
      });
    }
    if (hovFantasma) lienzo.style.cursor = 'pointer';

    /* ---- Hoja blanca: la fila de la semana y luego la página del día ---- */
    if (b > 0.02 && !estatico) {
      const bl = L.bloques[foco.m];
      const fy = Y(bl.y + L.nh + foco.fila * L.ch);
      const rx = lerp(X(bl.x), X(bl.x + foco.col * L.cw), c);
      const rw = lerp(7 * cwS, cwS, c);
      const alH = suave(b, 0.1, 0.75);
      const radio = lerp(10, 14, c);
      // Tres capas: sombra amplia hacia abajo, halo alrededor y sombra de contacto
      const capas = [
        ['rgba(21,21,23,0.17)', limitar(L.m * 1.4, 12, 46), limitar(L.m * 0.45, 4, 16)],
        ['rgba(21,21,23,0.10)', limitar(L.m * 0.7, 8, 20), 0],
        ['rgba(21,21,23,0.12)', 5, 2]
      ];
      for (const [color, desenfoque, baja] of capas) {
        ctx.save();
        ctx.globalAlpha = alH;
        ctx.shadowColor = color;
        ctx.shadowBlur = desenfoque;
        ctx.shadowOffsetY = baja;
        ctx.fillStyle = '#ffffff';
        caja(rx, fy, rw, chS, radio);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = alH;
      ctx.strokeStyle = 'rgba(21,21,23,0.11)';
      ctx.lineWidth = 1;
      caja(rx + 0.5, fy + 0.5, rw - 1, chS - 1, radio);
      ctx.stroke();
    }

    /* ---- Nombres de mes, días de la semana y líneas ---- */
    const alFilas = suave(a, 0.55, 1) * (1 - suave(b, 0, 0.5));
    const alCols = suave(b, 0.35, 1) * (1 - suave(c, 0, 0.7));
    for (const B of bloquesVis) {
      const { i, x0, y0, wS, nhS, filas, pb } = B;
      const h = hovMes[i];
      let px = nhS * lerp(L.vertical ? 0.72 : 0.6, 0.64, a);
      let wd = lerp(lerp(100, 125, h), 125, a);
      const peso = lerp(lerp(760, 900, h), 900, a);
      const padN = lerp(L.cw * 0.24, pad1, a);
      const disp = wS - padN - 4;
      ctx.letterSpacing = (-px * 0.03).toFixed(2) + 'px';
      let res = fijarFuente(peso, px, wd);
      let tw = ctx.measureText(MESES[i]).width * res;
      if (tw > disp) {
        wd = Math.max(62.5, (wd * disp) / tw);
        res = fijarFuente(peso, px, wd);
        tw = ctx.measureText(MESES[i]).width * res;
        if (tw > disp) { px *= disp / tw; ctx.letterSpacing = (-px * 0.03).toFixed(2) + 'px'; res = fijarFuente(peso, px, wd); tw = ctx.measureText(MESES[i]).width * res; }
      }
      let alN = pb * (1 - suave(b, 0, 0.6));
      if (!introHecha) alN *= suave(tIntro - i * 45, 120, 560);
      const yN = y0 + nhS * lerp(0.76, 0.6, a);
      if (alN > 0.01 && yN > -px && yN < H + px) {
        ctx.globalAlpha = alN;
        ctx.fillStyle = TINTA;
        escribir(MESES[i], x0 + padN, yN, res);
        if (a > 0.25) {
          const r2 = fijarFuente(250, px, 75);
          const w27 = ctx.measureText('2027').width * r2;
          const xA = x0 + padN + tw + px * 0.2;
          if (xA + w27 < x0 + wS) {
            ctx.globalAlpha = alN * suave(a, 0.25, 0.9);
            ctx.fillStyle = TINTA3;
            escribir('2027', xA, yN, r2);
          }
        }
      }
      ctx.letterSpacing = '0px';
      if (alFilas > 0.01) {
        const tf = limitar(cwS * 0.09, 10, 13.5);
        for (let col = 0; col < 7; col++) {
          fijarFuente(col === 6 ? 800 : 600, tf);
          ctx.globalAlpha = alFilas * pb;
          ctx.fillStyle = col === 6 ? TINTA : TINTA2;
          ctx.fillText(DIAS_C[col], x0 + col * cwS + pad1, y0 + nhS - Math.min(10, nhS * 0.1));
        }
        ctx.globalAlpha = alFilas * pb;
        for (let f = 0; f <= filas; f++) {
          const y = y0 + nhS + f * chS;
          if (y < -2 || y > H + 2) continue;
          if (f === 0) linea(x0, y, x0 + wS, y, TINTA, 1.5);
          else linea(x0, y, x0 + wS, y, RAYA, 1);
        }
      }
      if (alCols > 0.01) {
        for (let f = 0; f < filas; f++) {
          const y = y0 + nhS + f * chS;
          if (y > H || y + chS < 0) continue;
          ctx.globalAlpha = alCols * pb * dentro(y);
          for (let col = 1; col < 7; col++) linea(x0 + col * cwS, y + 12, x0 + col * cwS, y + chS - 12, 'rgba(21,21,23,0.1)', 1);
        }
      }
    }

    /* ---- Resaltado bajo el ratón ---- */
    if (hovValida && raton.fuerza > 0.01) {
      const v = vis.find((o) => o.esHov);
      if (v) {
        if (a < 0.5 && !v.marca) {
          ctx.globalAlpha = raton.fuerza * (1 - suave(a, 0, 0.5));
          ctx.fillStyle = '#ebe5d8';
          ctx.beginPath();
          ctx.arc(v.cx + cwS / 2, v.cy + chS / 2, s0 * 1.35, 0, Math.PI * 2);
          ctx.fill();
        } else if (a < 0.5) {
          ctx.globalAlpha = raton.fuerza * (1 - suave(a, 0, 0.5));
          ctx.strokeStyle = TINTA;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(v.cx + cwS / 2, v.cy + chS / 2, Math.min(L.cw, L.ch) * 0.47 + 2.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        const al1 = raton.fuerza * suave(a, 0.6, 1) * (1 - c);
        if (al1 > 0.01) {
          ctx.globalAlpha = al1;
          ctx.fillStyle = b > 0.5 ? 'rgba(21,21,23,0.04)' : 'rgba(21,21,23,0.055)';
          caja(v.cx + 3, v.cy + 3, cwS - 6, chS - 6, 10);
          ctx.fill();
        }
      }
    }

    /* ---- Día resaltado por la página (anio.resaltar): fondo suave y anillo, en año y en mes ---- */
    if (resalte && resalteF > 0.01) {
      const v = vis.find((o) => o.d.clave === resalte && o.d.enMes && !o.fantasma);
      const alR = resalteF * (1 - suave(b, 0, 0.6)) * (v ? v.al : 0);
      if (v && alR > 0.01) {
        // En el año el anillo no llega a tocar los números vecinos; en el mes ocupa la celda
        const lado = Math.min(L.cw, L.ch);
        const rr0 = Math.min(Math.max(s0 * 1.5, lado * 0.47 + 4), Math.max(lado * 0.47 + 2, lado * 0.62));
        const borde = cw1 < 60 ? 1 : 2.5;
        const ccx = v.cx + cwS / 2, ccy = v.cy + chS / 2;
        const x = lerp(ccx - rr0, v.cx + borde, a), y = lerp(ccy - rr0, v.cy + borde, a);
        const w = lerp(2 * rr0, cwS - 2 * borde, a), h = lerp(2 * rr0, chS - 2 * borde, a);
        ctx.globalAlpha = alR;
        ctx.fillStyle = '#ece6d9';
        caja(x, y, w, h, lerp(rr0, 10, a));
        ctx.fill();
        ctx.strokeStyle = TINTA;
        ctx.lineWidth = 1.6;
        caja(x, y, w, h, lerp(rr0, 10, a));
        ctx.stroke();
      }
    }

    /* ---- Posición y ancho de cada número (lo usan las columnas de semana y la página del día) ---- */
    const posNumero = (v, tw, cuerpo) => [
      mez(v.cx + cwS / 2 - tw / 2, v.cx + pad1, v.cx + pad2, v.cx + pad3),
      mez(v.cy + chS / 2 + cuerpo * 0.355, v.cy + pad1 + cuerpo * 0.74, v.cy + pad2 + 20 + cuerpo * 0.74, v.cy + pad3 + banda + cuerpo * 0.74)
    ];
    const wdNum = mez(100, 106, 112, 125);
    const pesoNum = [mez(480, 700, 800, 900), mez(820, 900, 900, 900)];
    const resNum = [1, 1];
    for (let dom = 0; dom < 2; dom++) {
      resNum[dom] = fijarFuente(pesoNum[dom], tam, wdNum);
      ctx.letterSpacing = (-tam * 0.035).toFixed(2) + 'px';
      const anchos = new Float32Array(32);
      for (let n = 1; n <= 31; n++) anchos[n] = ctx.measureText(String(n)).width * resNum[dom];
      for (const v of vis) {
        if ((v.col === 6 ? 1 : 0) !== dom) continue;
        const tw = anchos[v.d.num];
        const [x, y] = posNumero(v, tw, tam);
        v.nx = x; v.ny = y; v.nw = tw;
      }
    }
    ctx.letterSpacing = '0px';

    /* ---- Columnas de la semana ---- */
    const alSem = suave(b, 0.3, 1) * (1 - suave(c, 0, 0.3));
    const alDiaSem = suave(b, 0.72, 1);
    if (alSem > 0.01) {
      const tfD = cw2 < 110 ? 11.5 : 13;
      for (const v of vis) {
        const al = v.al * alSem;
        if (al <= 0.004) continue;
        const { cx, cy, d, col } = v;
        ctx.globalAlpha = al * alDiaSem;
        fijarFuente(col === 6 ? 800 : 600, tfD);
        ctx.fillStyle = col === 6 ? TINTA : TINTA2;
        ctx.fillText(recortar(DIAS[col], cwS - 2 * pad2), cx + pad2, cy + pad2 + 12);
        fijarFuente(500, tfD);
        ctx.fillStyle = TINTA3;
        if (v.nx + v.nw + 5 + tfD * 2 < cx + cwS - 3) ctx.fillText(MESES_C[d.mes], v.nx + v.nw + 5, v.ny);
        ctx.globalAlpha = al;
        const yr = cy + hdr2;
        linea(cx + pad2, yr, cx + cwS - pad2, yr, TINTA, 1.5);
        const paso = limitar((chS - hdr2) / 14, 22, 32);
        let y = yr + (v.marca ? 60 + paso : paso + 2);
        if (col === 6) {
          fijarFuente(600, 11);
          ctx.fillStyle = TINTA3;
          ctx.fillText(cwS - 2 * pad2 < 96 ? 'Sermón' : 'Notas del sermón', cx + pad2, y - 10);
        }
        for (; y < cy + chS - 10; y += paso) linea(cx + pad2, y, cx + cwS - pad2, y, RAYA, 1);
      }
    }

    /* ---- Fechas marcadas: disco → píldora → bloque → etiqueta ---- */
    const r0 = Math.min(L.cw, L.ch) * 0.47;
    const pasoMarca = 1 - suave(c, 0.04, 0.3) + suave(c, 0.68, 0.96);
    // Nivel mes: cuerpo y ancho de letra según lo que mide la celda; hasta tres renglones si caben
    const tf1 = cw1 < 60 ? 9.5 : cw1 < 100 ? 10.5 : 12;
    const wd1 = cw1 < 60 ? 62.5 : cw1 < 100 ? 75 : 100;
    const lh1 = tf1 * 1.2;
    const ins1 = cw1 < 60 ? 2 : cw1 < 100 ? 3 : pad1;
    const mar1 = cw1 < 60 ? 3 : cw1 < 100 ? 5 : 9;
    const y1m = pad1 + s1 * 0.86 + 6;
    const maxL1 = limitar(Math.floor((ch1 - y1m - 5 - 8) / lh1), 1, 3);
    const hChip = estrecha ? 26 : 30;
    const tn = estrecha ? 12.5 : 14;
    const cont3 = cw3 - 2 * pad3;
    let wNombre = 0;
    if (nombre) {
      fijarFuente(500, tn);
      wNombre = ctx.measureText('Agenda de ').width;
      fijarFuente(700, tn);
      wNombre += ctx.measureText(nombre).width;
    }
    fijarFuente(600, estrecha ? 12.5 : 13.5);
    for (const v of vis) {
      if (!v.marca || v.al <= 0.004) continue;
      const wTexto = ctx.measureText(v.marca.texto).width;
      const numW3 = s3 * (v.d.num >= 10 ? 1.6 : 0.84);
      // En el renglón del nombre, la etiqueta se queda con lo que el nombre deja libre (al menos un 30 %)
      const maxChip = chipEnBanda ? Math.max(cont3 * 0.3, cont3 - wNombre - 14) : cont3 - numW3 - (estrecha ? 6 : 16);
      const chipW = Math.min(wTexto + (estrecha ? 22 : 26), Math.max(56, maxChip));
      const f0 = [v.cx + cwS / 2 - r0, v.cy + chS / 2 - r0, 2 * r0, 2 * r0, r0];
      let nL1 = 1;
      if (a > 0.3 && b < 0.9) {
        fijarFuente(600, tf1, wd1);
        nL1 = envolver(v.marca.texto, cw1 - 2 * ins1 - 2 * mar1, maxL1, 1.14).length;
        fijarFuente(600, estrecha ? 12.5 : 13.5);
      }
      const h1 = nL1 * lh1 + 8;
      const f1 = [v.cx + ins1, v.cy + y1m, cwS - 2 * ins1, h1, nL1 > 1 ? 7 : h1 / 2];
      const f2 = [v.cx + pad2, v.cy + hdr2 + 10, cwS - 2 * pad2, 46, 9];
      const f3 = [v.cx + cwS - pad3 - chipW, v.cy + pad3 + (chipEnBanda ? 0 : banda), chipW, hChip, hChip / 2];
      const r = [0, 1, 2, 3, 4].map((k) => mez(f0[k], f1[k], f2[k], f3[k]));
      ctx.globalAlpha = v.al * pasoMarca;
      ctx.fillStyle = v.marca.color;
      caja(r[0], r[1], r[2], r[3], r[4]);
      ctx.fill();
      v.rm = r;
    }

    /* ---- Números ---- */
    const pintarNumero = (v, texto, x, y, res) => {
      if (v.marca && a < 0.45) {
        const k = suave(a, 0.1, 0.45);
        ctx.globalAlpha = v.al * (1 - k);
        ctx.fillStyle = sobre(v.marca.color);
        escribir(texto, x, y, res);
        ctx.globalAlpha = v.al * k;
        ctx.fillStyle = esFestivo(v.d) ? ROJO_FESTIVO : TINTA;
        escribir(texto, x, y, res);
      } else {
        ctx.globalAlpha = v.al;
        ctx.fillStyle = esFestivo(v.d) ? ROJO_FESTIVO : TINTA;
        escribir(texto, x, y, res);
      }
    };
    for (let dom = 0; dom < 2; dom++) {
      const res = fijarFuente(pesoNum[dom], tam, wdNum);
      ctx.letterSpacing = (-tam * 0.035).toFixed(2) + 'px';
      for (const v of vis) {
        if ((v.col === 6 ? 1 : 0) !== dom || v.al <= 0.004 || v.lupa > 0.02) continue;
        pintarNumero(v, String(v.d.num), v.nx, v.ny, res);
      }
    }
    // Lupa: los días cercanos al puntero crecen y engordan
    for (const v of vis) {
      if (v.lupa <= 0.02 || v.al <= 0.004) continue;
      const cuerpo = tam * (1 + 0.95 * v.lupa);
      const base = pesoNum[v.col === 6 ? 1 : 0];
      const res = fijarFuente(base + (900 - base) * Math.min(1, v.lupa * 1.3), cuerpo, wdNum + 14 * v.lupa);
      ctx.letterSpacing = (-cuerpo * 0.035).toFixed(2) + 'px';
      const tw = ctx.measureText(String(v.d.num)).width * res;
      const [x, y] = posNumero(v, tw, cuerpo);
      pintarNumero(v, String(v.d.num), x, y, res);
    }
    ctx.letterSpacing = '0px';

    /* ---- Texto de las marcas ---- */
    const alRotulo = suave(a, 0.65, 1);
    if (alRotulo > 0.01) {
      const tf = mez(11, cw1 < 90 ? 10.5 : 12, cw2 < 110 ? 11 : 12.5, cw3 < 420 ? 12.5 : 13.5);
      for (const v of vis) {
        if (!v.rm || v.al <= 0.004) continue;
        const [rx, ry, rw, rh] = v.rm;
        if (rw < 26) continue;
        ctx.globalAlpha = v.al * alRotulo * pasoMarca;
        ctx.fillStyle = sobre(v.marca.color);
        if (b < 0.5 && c < 0.5) {
          // Nivel mes: letra estrecha en celdas pequeñas y tantos renglones como quepan
          fijarFuente(600, tf1, wd1);
          const util = rw - 2 * mar1;
          const ls = envolver(v.marca.texto, util, limitar(Math.floor((rh - 4) / lh1), 1, 3), 1.14);
          const y1 = ry + rh / 2 + tf1 * 0.36 - ((ls.length - 1) * lh1) / 2;
          ls.forEach((ln, k) => {
            // Una palabra que se sale por muy poco se estrecha en vez de cortarse
            const wl = ctx.measureText(ln).width;
            escribir(ln, rx + mar1, y1 + k * lh1, wl > util ? util / wl : 1);
          });
          continue;
        }
        fijarFuente(600, tf);
        const margen = rh > 38 ? Math.min(10, rw * 0.09) : Math.min(estrecha ? 11 : 12, rh * 0.5);
        if (rh > 38) {
          const ls = envolver(v.marca.texto, rw - 2 * margen, 2);
          const y1 = ry + rh / 2 + tf * 0.35 - ((ls.length - 1) * tf * 1.2) / 2;
          ls.forEach((ln, k) => ctx.fillText(ln, rx + margen, y1 + k * tf * 1.2));
        } else {
          ctx.fillText(recortar(v.marca.texto, rw - 2 * margen), rx + margen, ry + rh / 2 + tf * 0.35);
        }
      }
    }

    /* ---- Panel de la semana (dibujado en el propio lienzo) ---- */
    const alPanel = suave(b, 0.75, 1) * (1 - suave(c, 0, 0.2));
    if (alPanel > 0.01) {
      const lunes = CELDAS[foco.m][foco.fila * 7].fecha, domingo = CELDAS[foco.m][foco.fila * 7 + 6].fecha;
      const n = semanaISO(lunes);
      const verso = VERSOS[n % VERSOS.length];
      ctx.globalAlpha = alPanel;
      if (L.vertical) {
        const x = L.m + 2, y = L.top1;
        const r1 = fijarFuente(800, 21, 112);
        ctx.letterSpacing = '-0.6px';
        ctx.fillStyle = TINTA;
        escribir('Semana ' + n, x, y + 20, r1);
        const wS1 = ctx.measureText('Semana ' + n).width * r1;
        ctx.letterSpacing = '0px';
        fijarFuente(600, 12.5);
        ctx.fillStyle = TINTA2;
        const rango = lunes.getMonth() === domingo.getMonth()
          ? `${lunes.getDate()} – ${domingo.getDate()} ${MESES_C[domingo.getMonth()]}`
          : `${lunes.getDate()} ${MESES_C[lunes.getMonth()]} – ${domingo.getDate()} ${MESES_C[domingo.getMonth()]}`;
        ctx.fillText(recortar(rango, W - 2 * L.m - wS1 - 14), x + wS1 + 10, y + 20);
        const disp = W - 2 * L.m - 4;
        if (nombre) {
          fijarFuente(500, 12.5);
          const wA = ctx.measureText('Agenda de ').width;
          ctx.fillText('Agenda de ', x, y + 40);
          fijarFuente(700, 12.5);
          ctx.fillStyle = TINTA;
          ctx.fillText(recortar(nombre, disp - wA), x + wA, y + 40);
        } else {
          fijarFuente(700, 12.5);
          ctx.fillStyle = TINTA;
          const wR = ctx.measureText(verso[0] + '  ').width;
          ctx.fillText(verso[0], x, y + 40);
          fijarFuente(400, 12.5);
          ctx.fillStyle = TINTA2;
          ctx.fillText(recortar(verso[1], disp - wR), x + wR, y + 40);
        }
      } else {
        const x = L.m + 2, wP = L.panel - 24;
        const fondo = L.top1 + L.alto1;
        let y = L.top1 + 6;
        if (nombre) {
          fijarFuente(500, 13);
          ctx.fillStyle = TINTA2;
          const wA = ctx.measureText('Agenda de ').width;
          ctx.fillText('Agenda de ', x, y + 11);
          fijarFuente(700, 13);
          ctx.fillStyle = TINTA;
          ctx.fillText(recortar(nombre, wP - wA), x + wA, y + 11);
          y += 32;
        }
        fijarFuente(700, 17);
        ctx.fillStyle = TINTA;
        ctx.fillText('Semana', x, y + 14);
        y += 20;
        let numS = limitar(L.panel * 0.44, 56, 124);
        let rN = fijarFuente(900, numS, 125);
        ctx.letterSpacing = (-numS * 0.05).toFixed(2) + 'px';
        const wN = ctx.measureText(String(n)).width * rN;
        if (wN > wP) { numS *= wP / wN; rN = fijarFuente(900, numS, 125); ctx.letterSpacing = (-numS * 0.05).toFixed(2) + 'px'; }
        escribir(String(n), x - numS * 0.04, y + numS * 0.74, rN);
        ctx.letterSpacing = '0px';
        y += numS * 0.74 + 24;
        fijarFuente(600, 14);
        const mesL = MESES[lunes.getMonth()].toLowerCase(), mesD = MESES[domingo.getMonth()].toLowerCase();
        const rango = lunes.getMonth() === domingo.getMonth()
          ? `${lunes.getDate()} – ${domingo.getDate()} de ${mesD}`
          : `${lunes.getDate()} de ${mesL} – ${domingo.getDate()} de ${mesD}`;
        envolver(rango, wP, 2).forEach((ln, k) => { ctx.fillText(ln, x, y + k * 18); if (k) y += 18; });
        y += 34;
        if (y + 40 < fondo) {
          fijarFuente(700, 13);
          ctx.fillStyle = TINTA;
          ctx.fillText(verso[0], x, y);
          fijarFuente(400, 13);
          ctx.fillStyle = TINTA2;
          const maxL = Math.max(1, Math.min(5, Math.floor((fondo - y - 8) / 18)));
          const ls = envolver(verso[1], wP, maxL);
          ls.forEach((ln, k) => ctx.fillText(ln, x, y + 20 + k * 18));
          y += 20 + ls.length * 18 + 20;
        }
        if (y + 110 < fondo) {
          fijarFuente(700, 12.5);
          ctx.fillStyle = TINTA;
          ctx.fillText('Prioridades de la semana', x, y);
          for (let k = 1; k <= 3; k++) linea(x, y + k * 32 + 6, x + wP, y + k * 32 + 6, RAYA, 1);
        }
      }
    }

    /* ---- Página del día ---- */
    const alDia = suave(c, 0.55, 1);
    if (alDia > 0.01) {
      for (const v of vis) {
        const al = v.al * alDia;
        if (al <= 0.004) continue;
        const { cx, cy, d, col } = v;
        const w = cwS, h = chS, p = pad3;
        ctx.globalAlpha = al;
        // Renglón superior: «Agenda de …» a la izquierda (la etiqueta de la marca va a la derecha)
        if (nombre) {
          const libre = (chipEnBanda && v.rm ? v.rm[0] - 10 : cx + w - p) - (cx + p);
          fijarFuente(500, tn);
          ctx.fillStyle = TINTA2;
          const wA = ctx.measureText('Agenda de ').width;
          const yB = chipEnBanda ? cy + p + hChip / 2 + tn * 0.35 : cy + p + tn * 0.85;
          if (libre > wA + 20) {
            ctx.fillText('Agenda de ', cx + p, yB);
            fijarFuente(700, tn);
            ctx.fillStyle = TINTA;
            ctx.fillText(recortar(nombre, libre - wA), cx + p + wA, yB);
          } else {
            fijarFuente(700, tn);
            ctx.fillStyle = TINTA;
            ctx.fillText(recortar(nombre, libre), cx + p, yB);
          }
        }
        // Cabecera: día de la semana y mes a la derecha del número
        const xr = v.nx + v.nw + tam * 0.14;
        const hueco = cx + w - p - xr;
        let t1 = limitar(s3 * 0.17, 15, 32);
        const t2 = limitar(s3 * 0.08, 11.5, 15.5);
        ctx.letterSpacing = (-t1 * 0.02).toFixed(2) + 'px';
        let r1 = fijarFuente(800, t1, 112);
        const wDia = ctx.measureText(DIAS[col]).width * r1;
        if (wDia > hueco) { t1 *= hueco / wDia; ctx.letterSpacing = (-t1 * 0.02).toFixed(2) + 'px'; r1 = fijarFuente(800, t1, 112); }
        ctx.fillStyle = TINTA;
        escribir(DIAS[col], xr, v.ny - t2 - 9, r1);
        ctx.letterSpacing = '0px';
        fijarFuente(500, t2);
        ctx.fillStyle = TINTA2;
        const pie = hueco < 200
          ? `${MESES[d.mes].toLowerCase()} · sem. ${semanaISO(d.fecha)}`
          : `${MESES[d.mes].toLowerCase()} de ${d.fecha.getFullYear()} · semana ${semanaISO(d.fecha)}`;
        ctx.fillText(recortar(pie, hueco), xr, v.ny);
        const yr = cy + hdr3;
        linea(cx + p, yr, cx + w - p, yr, TINTA, 1.5);
        // Cuerpo: horas a la izquierda; prioridades, oración y gratitud a la derecha
        const top = yr + 10, fondo = cy + h - p;
        const N = 16, rh = (fondo - top) / N;
        const xs = cx + p + (w - 2 * p) * 0.6;
        const tf = limitar(rh * 0.42, 9.5, 12.5);
        const wl = tf * 3.4;
        for (let k = 0; k < N; k++) {
          const y = top + (k + 1) * rh;
          fijarFuente(500, tf);
          ctx.fillStyle = TINTA3;
          ctx.fillText(`${6 + k}:00`, cx + p, y - rh * 0.3);
          linea(cx + p + wl, y, xs - (w > 500 ? 24 : 12), y, RAYA, 1);
        }
        const titulo = (t, fila) => {
          fijarFuente(700, tf + 0.5);
          ctx.fillStyle = TINTA;
          ctx.fillText(t, xs, top + fila * rh + rh * 0.7);
        };
        const renglon = (fila, cajita) => {
          const y = top + (fila + 1) * rh;
          if (cajita) {
            const s = Math.min(13, rh * 0.46);
            ctx.strokeStyle = TINTA;
            ctx.lineWidth = 1.3;
            ctx.strokeRect(Math.round(xs) + 0.5, Math.round(y - s - 5) + 0.5, s, s);
          }
          linea(xs + (cajita ? 22 : 0), y, cx + w - p, y, RAYA, 1);
        };
        titulo('Prioridades', 0); renglon(1, true); renglon(2, true); renglon(3, true);
        titulo('Oración', 5); renglon(6); renglon(7); renglon(8);
        titulo('Gratitud', 10); renglon(11); renglon(12);
        const verso = VERSOS[semanaISO(d.fecha) % VERSOS.length];
        const yv = top + 13.5 * rh + rh * 0.35;
        fijarFuente(700, tf);
        ctx.fillStyle = TINTA;
        ctx.fillText(recortar(verso[0], cx + w - p - xs), xs, yv);
        fijarFuente(400, tf);
        ctx.fillStyle = TINTA2;
        const maxL = Math.max(1, Math.floor((fondo - yv + 2) / (tf * 1.36)));
        envolver(verso[1], cx + w - p - xs, Math.min(4, maxL)).forEach((ln, k) => ctx.fillText(ln, xs, yv + (k + 1) * tf * 1.36));
      }
    }

    /* ---- Pulsos al marcar y anillo de foco del teclado ---- */
    const ahora = performance.now();
    for (let k = pulsos.length - 1; k >= 0; k--) {
      const pu = pulsos[k];
      const u = (ahora - pu.t0) / 800;
      if (u >= 1) { pulsos.splice(k, 1); continue; }
      const v = vis.find((o) => o.d.clave === pu.clave && o.rm);
      if (!v) continue;
      const [rx, ry, rw, rh, rr] = v.rm;
      const g = 5 + 26 * (1 - Math.pow(1 - u, 3));
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.strokeStyle = v.marca.color;
      ctx.lineWidth = 2.5;
      caja(rx - g, ry - g, rw + 2 * g, rh + 2 * g, rr + g);
      ctx.stroke();
    }
    if (teclado && document.activeElement === lienzo) {
      const v = vis.find((o) => o.esFoco);
      if (v) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = COLORES.cobalto;
        ctx.lineWidth = 2;
        const g = a < 0.5 ? 1 : -3;
        caja(v.cx - g, v.cy - g, cwS + 2 * g, chS + 2 * g, a < 0.5 ? 6 : 12);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Miga opcional ---------- */
  function pintarMiga() {
    if (!miga) return;
    const o = suave(V.a, 0.45, 0.9);
    miga.style.opacity = o.toFixed(3);
    miga.style.visibility = o < 0.02 ? 'hidden' : 'visible';
    miga.style.pointerEvents = o > 0.6 ? '' : 'none';
    const n = nivelActual();
    const firma = n + '|' + foco.m + '|' + foco.fila + '|' + foco.col + '|' + (L && L.vertical);
    if (firma === migaPintada) return;
    migaPintada = firma;
    const d = celdaFoco();
    const corto = L && L.vertical;
    const partes = [
      String(AÑO),
      corto ? mayus(MESES_C[foco.m]) : MESES[foco.m],
      (corto ? 'Sem ' : 'Semana ') + semanaISO(CELDAS[foco.m][foco.fila * 7].fecha),
      mayus(DIAS_C[foco.col]) + ' ' + d.num + (d.mes !== foco.m ? ' ' + MESES_C[d.mes] : '')
    ];
    miga.textContent = '';
    partes.slice(0, n + 1).forEach((t, k) => {
      const li = document.createElement('li');
      const bt = document.createElement('button');
      bt.type = 'button';
      bt.textContent = t;
      if (k === n) bt.setAttribute('aria-current', 'true');
      bt.addEventListener('click', () => api.ir(k));
      li.appendChild(bt);
      miga.appendChild(li);
    });
  }

  /* ---------- Puntero y teclado ---------- */
  function celdaEn(px, py) {
    if (!L || !cam) return null;
    const x = cam.x + (px / W) * cam.w, y = cam.y + (py / H) * cam.h;
    for (let i = 0; i < 12; i++) {
      const bl = L.bloques[i];
      if (presencia[i] < 0.5) continue;
      if (x < bl.x || x >= bl.x + L.bw || y < bl.y || y >= bl.y + L.nh + MES[i].filas * L.ch) continue;
      const col = limitar(Math.floor((x - bl.x) / L.cw), 0, 6);
      const filaCruda = Math.floor((y - bl.y - L.nh) / L.ch);
      const fila = limitar(filaCruda, 0, MES[i].filas - 1);
      return { m: i, fila, col, enCabecera: filaCruda < 0, d: CELDAS[i][fila * 7 + col] };
    }
    return null;
  }

  function rectCelda(m, fila, col) {
    const bl = L.bloques[m];
    const sx = W / cam.w, sy = H / cam.h;
    return {
      x: (bl.x + col * L.cw - cam.x) * sx, y: (bl.y + L.nh + fila * L.ch - cam.y) * sy,
      w: L.cw * sx, h: L.ch * sy
    };
  }

  // En el nivel año, una celda vacía o la cabecera llevan al día válido más cercano
  function ajustarAlMes(c) {
    if (c.d.enMes && !c.enCabecera) return c;
    const info = MES[c.m];
    const k = limitar(c.fila * 7 + c.col, info.desfase, info.desfase + info.dias - 1);
    return { m: c.m, fila: Math.floor(k / 7), col: k % 7, enCabecera: false, d: CELDAS[c.m][k] };
  }

  function alMover(e) {
    if (e.pointerType !== 'mouse') return;
    raton.x = e.offsetX;
    raton.y = e.offsetY;
    raton.dentro = true;
    pedir();
  }
  function alSalir() { raton.dentro = false; pedir(); }

  let toque = null;
  function alBajar(e) {
    teclado = false;
    if (e.pointerType !== 'mouse') toque = { x: e.clientX, y: e.clientY };
    pedir();
  }
  function alSubir(e) {
    if (!toque || e.pointerType === 'mouse') return;
    const dx = e.clientX - toque.x, dy = e.clientY - toque.y;
    toque = null;
    const n = nivelActual();
    if (!L || n < 2 || Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    // Deslizar en horizontal cambia de día (en semana estrecha, de dos en dos)
    ignorarClic = true;
    setTimeout(() => { ignorarClic = false; }, 350);
    moverDias((dx < 0 ? 1 : -1) * (n === 2 ? (L.vertical ? 2 : 7) : 1));
  }

  function alClic(e) {
    if (ignorarClic || !L || !cam) return;
    let c = celdaEn(e.offsetX, e.offsetY);
    const n = nivelActual();
    if (!c && n === 3 && (foco.col === 0 || foco.col === 6)) {
      // El día vecino de la otra semana, que en la vista de día se dibuja junto al lunes o al domingo
      const r = rectCelda(foco.m, foco.fila, foco.col);
      const dir = foco.col === 0 ? -1 : 1;
      const enLado = dir < 0 ? e.offsetX < r.x && e.offsetX > r.x - r.w : e.offsetX > r.x + r.w && e.offsetX < r.x + 2 * r.w;
      if (!enLado || e.offsetY < r.y || e.offsetY > r.y + r.h) return;
      const f = celdaFoco().fecha;
      const clave = claveDe(new Date(f.getFullYear(), f.getMonth(), f.getDate() + dir));
      const u = ubicar(clave);
      if (!u) return;
      if (oyente) oyente({ fecha: clave, nivel: n, preciso: true, rect: { x: r.x + dir * r.w, y: r.y, w: r.w, h: r.h } });
      else fijarFoco(u);
      return;
    }
    if (!c) return;
    const directo = c.d.enMes && !c.enCabecera;
    if (n === 0) c = ajustarAlMes(c);
    else if (c.enCabecera) return;
    if (!c.d.enAño) return;
    if (oyente) {
      const r = rectCelda(c.m, c.fila, c.col);
      oyente({ fecha: c.d.clave, nivel: n, preciso: directo && r.w >= 22, rect: r });
      return;
    }
    fijarFoco(c);
    if (n < 3) api.ir(n + 1);
  }

  function alTecla(e) {
    const pasos = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const n = nivelActual();
    if (pasos[e.key]) {
      e.preventDefault();
      teclado = true;
      moverDias(pasos[e.key]);
      pedir();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      teclado = true;
      pedir();
      const d = celdaFoco();
      if (oyente) oyente({ fecha: d.clave, nivel: n, preciso: true, rect: api.rectDia(d.clave), teclado: true });
      else if (n < 3) api.ir(n + 1);
    } else if (e.key === 'Escape' && !oyente && n > 0) {
      api.ir(n - 1);
    }
  }

  if (!estatico) {
    lienzo.addEventListener('pointermove', alMover);
    lienzo.addEventListener('pointerleave', alSalir);
    lienzo.addEventListener('pointerdown', alBajar);
    lienzo.addEventListener('pointerup', alSubir);
    lienzo.addEventListener('click', alClic);
    lienzo.addEventListener('keydown', alTecla);
    // El anillo de foco del teclado depende de quién tiene el foco
    lienzo.addEventListener('focus', pedir);
    lienzo.addEventListener('blur', pedir);
  }

  /* ---------- Bucle ---------- */
  function resolver(interrumpido) {
    const lista = pendientes;
    pendientes = [];
    for (const fn of lista) fn(Object.assign(api.estado(), interrumpido ? { interrumpido: true } : null));
  }

  // El bucle solo corre mientras algo se mueve: un viaje de la cámara, la entrada, un pulso o
  // un valor que todavía no llegó a su sitio. Quieto, no pide más cuadros; lo despierta `pedir`
  // (puntero, teclado, cambio de tamaño, tipografías y cualquier llamada de la API).
  function pedir() {
    if (!cuadroId && vivo && !estatico) cuadroId = requestAnimationFrame(cuadro);
  }

  function cuadro(ahora) {
    cuadroId = 0;
    if (!vivo) return;
    // Tras un descanso, el primer cuadro cuenta como uno normal
    if (ahora - previo > 200) previo = ahora - 16;
    const dt = Math.min((ahora - previo) / 1000, 0.05);
    previo = ahora;
    if (!L || !cam) return;
    tIntro = ahora - inicio;
    if (!introHecha && tIntro > 365 * 2.2 + 700) introHecha = true;

    if (viaje) {
      const u = limitar((ahora - viaje.t0) / viaje.ms);
      pAct = lerp(viaje.p0, viaje.p1, suave(u));
      if (u >= 1) { pAct = viaje.p1; viaje = null; }
    }

    // La cámara sigue a la región objetivo con amortiguación independiente de los cuadros
    const T = regionEn(pAct);
    const k = reducido.matches ? 1 : 1 - Math.exp(-dt * (viaje || pendientes.length ? 12 : 9));
    const cx = lerp(cam.x + cam.w / 2, T.x + T.w / 2, k), cy = lerp(cam.y + cam.h / 2, T.y + T.h / 2, k);
    cam.w = Math.exp(lerp(Math.log(cam.w), Math.log(T.w), k));
    cam.h = Math.exp(lerp(Math.log(cam.h), Math.log(T.h), k));
    cam.x = cx - cam.w / 2;
    cam.y = cy - cam.h / 2;
    const asentada = Math.abs(cam.w - T.w) / T.w < 2e-4 && Math.abs(cam.h - T.h) / T.h < 2e-4 &&
      Math.abs(cam.x - T.x) < T.w * 2e-4 && Math.abs(cam.y - T.y) < T.h * 2e-4;
    const llegada = asentada || (Math.abs(cam.w - T.w) / T.w < 4e-3 && Math.abs(cam.h - T.h) / T.h < 4e-3 &&
      Math.abs(cam.x - T.x) < T.w * 4e-3 && Math.abs(cam.y - T.y) < T.h * 4e-3);
    if (asentada) cam = T;
    if (llegada && !viaje && pendientes.length) resolver(false);

    // Cada valor amortiguado se acerca a su destino y, a un paso de él, se queda exactamente en él:
    // así se sabe cuándo ya no queda nada por mover
    let moviendo = !asentada;
    const acercar = (valor, destino, k) => {
      const v = lerp(valor, destino, k);
      if (Math.abs(destino - v) < 0.004) return destino;
      moviendo = true;
      return v;
    };
    const kf = 1 - Math.exp(-dt * 12);
    raton.fuerza = acercar(raton.fuerza, raton.dentro ? 1 : 0, kf);
    const sobreCelda = raton.dentro ? celdaEn(raton.x, raton.y) : null;
    let sumaHov = 0, sumaPres = 0;
    const ocultar = suave(V.b, 0, 0.5);
    for (let i = 0; i < 12; i++) {
      hovMes[i] = acercar(hovMes[i], sobreCelda && sobreCelda.m === i ? 1 : 0, kf);
      sumaHov += hovMes[i] * (i + 1);
      presencia[i] = acercar(presencia[i], i === foco.m ? 1 : 1 - ocultar, reducido.matches ? 1 : kf);
      sumaPres += presencia[i] * (i + 1);
    }

    resalteF = reducido.matches ? resalteObj : acercar(resalteF, resalteObj, kf);
    if (resalteObj === 0 && resalteF === 0) resalte = null;

    const firma = resalte + ':' + resalteF.toFixed(3) + '|' + sumaPres.toFixed(3) + '|' + [cam.x, cam.y, cam.w, cam.h].map((v) => v.toFixed(3)).join(',') + '|' +
      raton.x + ',' + raton.y + '|' + raton.fuerza.toFixed(3) + '|' + sumaHov.toFixed(3) + '|' + version + '|' +
      foco.m + ',' + foco.fila + ',' + foco.col + '|' + teclado + '|' + (document.activeElement === lienzo) + '|' + W + 'x' + H;
    let dibujado = false;
    if (firma !== firmaPrevia || !introHecha || pulsos.length) {
      firmaPrevia = firma;
      dibujar();
      dibujado = true;
    }
    pintarMiga();
    // Tras dibujar se pide un cuadro más: el dibujo fija valores (qué meses se ocultan) que el
    // siguiente cuadro todavía tiene que leer
    if (dibujado || moviendo || viaje || pendientes.length || !introHecha || pulsos.length) pedir();
  }

  /* ---------- Tamaño y fuentes ---------- */
  function ajustar() {
    medir();
    if (!L) return;
    cam = regionEn(pAct);
    firmaPrevia = '';
    migaPintada = '';
    pedir();
  }

  const observador = estatico ? null : new ResizeObserver(() => {
    if (!vivo) return;
    const primera = !L;
    if (contenedor.clientWidth === W && contenedor.clientHeight === H && L) return;
    ajustar();
    if (primera && L && !introHecha) inicio = performance.now();
    pedir();
  });
  if (observador) observador.observe(contenedor);

  const alCargarFuentes = () => { if (vivo) ajustar(); };
  if (document.fonts && !estatico) {
    Promise.all([
      document.fonts.load('900 40px Archivo', '2027 Enero'),
      document.fonts.load('500 14px Archivo', '0123456789 áéíóúñ')
    ]).then(alCargarFuentes, alCargarFuentes);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', alCargarFuentes);
  }

  /* ---------- API ---------- */
  const api = {
    // nivel 0 año, 1 mes, 2 semana, 3 día. Devuelve una promesa que se cumple cuando la cámara ha llegado.
    ir(nivel, fecha, { animado = true, ms = 900 } = {}) {
      nivel = limitar(Number(nivel) || 0, 0, 3);
      if (fecha) { const u = ubicar(fecha); if (u) fijarFoco(u); }
      introHecha = true;
      if (viaje || pendientes.length) { viaje = null; resolver(true); }
      pedir();
      if (!animado || reducido.matches || !L || !cam) {
        pAct = nivel;
        if (L) cam = regionEn(pAct);
        firmaPrevia = '';
        return Promise.resolve(api.estado());
      }
      return new Promise((res) => {
        pendientes.push(res);
        // La línea de tiempo acaba un poco antes para que, con el asentamiento de la cámara, el total sea ≈ ms
        if (Math.abs(nivel - pAct) > 0.001) viaje = { p0: pAct, p1: nivel, t0: performance.now(), ms: Math.max(1, ms * 0.6, ms - 220) };
      });
    },
    // Fija el progreso continuo 0..3 sin animar. Con { suave: true } la cámara lo alcanza amortiguada.
    p(valor, { suave: amortiguar = false } = {}) {
      if (viaje || pendientes.length) { viaje = null; resolver(true); }
      introHecha = true;
      pAct = limitar(Number(valor) || 0, 0, 3);
      if (!amortiguar && L) cam = regionEn(pAct);
      firmaPrevia = '';
      pedir();
      return api;
    },
    marcar(fecha, texto, color) {
      if (!ubicar(fecha)) return false;
      marcas[fecha] = { texto: String(texto == null ? '' : texto).trim().slice(0, 40) || 'Fecha marcada', color: colorDe(color) };
      version++;
      cacheTexto.clear();
      if (!reducido.matches) pulsos.push({ clave: fecha, t0: performance.now() });
      guardar();
      pedir();
      return true;
    },
    quitar(fecha) {
      if (!marcas[fecha]) return false;
      delete marcas[fecha];
      version++;
      guardar();
      pedir();
      return true;
    },
    fijarNombre(nuevo) {
      const limpio = String(nuevo == null ? '' : nuevo).trim().slice(0, 40);
      // El mismo nombre no cambia nada: no hace falta volver a dibujar el año
      if (limpio === nombre) return api;
      nombre = limpio;
      version++;
      pedir();
      return api;
    },
    // fn({ fecha, nivel, preciso, rect }). Con oyente, el motor no baja de nivel por su cuenta.
    alTocarDia(fn) {
      oyente = typeof fn === 'function' ? fn : null;
      return () => { if (oyente === fn) oyente = null; };
    },
    // Rectángulo del día en px relativos al contenedor, en el estado actual de la cámara
    rectDia(fecha) {
      const u = ubicar(fecha);
      if (!u || !L || !cam) return null;
      return rectCelda(u.m, u.fila, u.col);
    },
    estado() {
      return {
        nivel: nivelActual(),
        p: +pAct.toFixed(4),
        foco: celdaFoco().clave,
        marcas: Object.keys(marcas).sort().map((f) => ({ fecha: f, texto: marcas[f].texto, color: marcas[f].color })),
        nombre,
        animando: !!viaje || pendientes.length > 0
      };
    },
    // Fondo suave y anillo sobre un día (en año y en mes), por ejemplo mientras se le pone nombre. null lo quita.
    resaltar(fecha) {
      if (fecha && ubicar(fecha)) { resalte = fecha; resalteObj = 1; }
      else resalteObj = 0;
      pedir();
      return api;
    },
    // Uso interno de instantanea(): coloca la cámara en un nivel y dibuja una sola vez
    _pintar(nivel, fecha) {
      const u = ubicar(fecha);
      if (u) foco = u;
      medir();
      pAct = nivel;
      cam = regionEn(pAct);
      for (let i = 0; i < 12; i++) presencia[i] = nivel >= 1 && i !== foco.m ? 0 : 1;
      dibujar();
      return lienzo;
    },
    // Repite la onda de entrada de los días (por ejemplo, cuando la hoja queda a la vista)
    entrar() {
      if (reducido.matches) return api;
      inicio = performance.now();
      introHecha = false;
      pedir();
      return api;
    },
    destruir() {
      if (!vivo) return;
      vivo = false;
      cancelAnimationFrame(cuadroId);
      if (observador) observador.disconnect();
      if (document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener('loadingdone', alCargarFuentes);
      lienzo.removeEventListener('pointermove', alMover);
      lienzo.removeEventListener('pointerleave', alSalir);
      lienzo.removeEventListener('pointerdown', alBajar);
      lienzo.removeEventListener('pointerup', alSubir);
      lienzo.removeEventListener('click', alClic);
      lienzo.removeEventListener('keydown', alTecla);
      lienzo.removeEventListener('focus', pedir);
      lienzo.removeEventListener('blur', pedir);
      viaje = null;
      resolver(true);
      oyente = null;
      lienzo.remove();
      if (miga) miga.remove();
      contenedor.removeAttribute('data-teclas-propias');
      contenedor.style.removeProperty('--anio-m');
    },
    lienzo
  };

  if (estatico) return api;
  ajustar();
  pedir();
  return api;
}

/* Instantánea: una página fija (148:210) de una de las vistas, para meterla en el DOM.
   nivel 0 = año (rejilla 3×4 con «2027» arriba y la lista de fechas marcadas), 1 = mes, 3 = día.
   Devuelve una promesa con un <canvas> ya dibujado a doble densidad; no tiene interacción. */
const PAGINA_W = 592, PAGINA_H = 840;
export async function instantanea({ nivel = 0, fecha = '2027-01-01', ancho = PAGINA_W, nombre = '', marcas = [], fiestas = true, festivos = true, fondo = '#ffffff' } = {}) {
  if (document.fonts) {
    try {
      await Promise.all([
        document.fonts.load('900 40px Archivo', '2027 Enero'),
        document.fonts.load('500 14px Archivo', '0123456789 áéíóúñ – · …'),
        document.fonts.load('250 40px Archivo', '2027')
      ]);
    } catch (e) { /* se dibuja con la fuente del sistema */ }
  }
  nivel = nivel >= 2.5 ? 3 : nivel >= 0.5 ? 1 : 0;
  if (!ubicar(fecha)) fecha = '2027-01-01';
  ancho = Math.max(120, Number(ancho) || PAGINA_W);
  const claves = new Set(fiestas !== false ? FIESTAS.map((f) => f.fecha) : []);
  for (const mk of marcas || []) if (mk && ubicar(mk.fecha)) claves.add(mk.fecha);
  const entradas = claves.size + (festivos !== false ? 1 : 0);
  const filasPie = nivel === 0 && entradas ? Math.min(4, Math.ceil(Math.min(entradas, 8) / 2)) : 0;
  const motor = crearAnio({
    _estatico: {
      ancho: PAGINA_W, alto: PAGINA_H, dpr: (ancho * 2) / PAGINA_W, fondo,
      titular: nivel === 0, pie: filasPie ? filasPie * 21 + 24 : 0
    },
    nombre, marcas, fiestas, festivos
  });
  const lienzo = motor._pintar(nivel, fecha);
  const f = fechaDe(fecha);
  lienzo.setAttribute('role', 'img');
  lienzo.setAttribute('aria-label', nivel === 0 ? 'Página del año 2027'
    : nivel === 1 ? `Página de ${MESES[f.getMonth()].toLowerCase()} de 2027`
      : `Página del ${f.getDate()} de ${MESES[f.getMonth()].toLowerCase()} de 2027`);
  Object.assign(lienzo.style, { display: 'block', width: ancho + 'px', height: 'auto' });
  return lienzo;
}
