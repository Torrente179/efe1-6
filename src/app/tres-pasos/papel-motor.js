/* papel-motor.js · hojas de la página y encuadernación.
   Módulo ES sin dependencias. Va con papel-motor.css (todo con prefijo pm-).

   import { crearPila, crearEncuadernacion } from './papel-motor.js';

   ───────────────────────── crearPila(opciones) ─────────────────────────
   Cada hoja ocupa la pantalla. Al desplazarse, una se desvanece en su sitio y después aparece la
   siguiente. Ninguna se dobla, se corre ni levanta las esquinas: a JP no le gusta.

   opciones
     hojas          HTMLElement[]  en orden; la primera queda arriba. El motor les pone
                                   position: fixed, inset: 0, z-index y la opacidad.
     contenedor     HTMLElement    dónde crear el espaciador de scroll (por defecto document.body).

   devuelve
     irA(n, { animado = true })    0-based; mueve el scroll. No lo frena el bloqueo.
     siguiente() / anterior()
     alCambiar(fn)                 fn({ activa, progreso, total }) al cambiar la hoja activa
                                   y cuando cambia el progreso continuo (0 … total − 1).
                                   Devuelve una función para dejar de escuchar.
     bloquear(modo)                false: libre.
                                   'adelante' (o true): scroll y teclas no pasan de la hoja
                                   actual; retroceder y volver hasta ella sí.
                                   irA y siguiente suben ese tope a la hoja pedida.
                                   'ambos': rueda, desplazamiento táctil y teclas no
                                   mueven nada; irA, siguiente y anterior siguen funcionando.
     estado()                      { activa, progreso, total, bloqueo, tope }
     destruir()

   La hoja activa lleva el atributo data-activa; las demás llevan inert.
   Teclas: flechas, Av Pág, Re Pág, Inicio y Fin pasan hoja solo si el foco no está en
   input, textarea, select, button, a, [contenteditable] ni dentro de [data-teclas-propias].
   La barra espaciadora nunca pasa hoja.

   ──────────────────── crearEncuadernacion(opciones) ────────────────────
   opciones
     contenedor     HTMLElement    la escena ocupa su 100 %.
     tapa           HTMLElement    se coloca tal cual como cara exterior de la tapa
                                   (proporción 148:210); al destruir vuelve a su sitio.
     color          string         color CSS de contratapa, lomo e interior de la tapa.
     duracion       number         milisegundos de reproducir() (por defecto 3200).
     paginas        () => HTMLElement[]  páginas interiores en orden de lectura, número par,
                                   proporción 148:210. La [0] es el reverso de la tapa, la [1]
                                   la primera página derecha, y la última el interior de la
                                   contratapa. Se piden al abrir y con refrescarPaginas().
                                   Se mueven, no se copian, y al cerrar vuelven a su sitio.
                                   También puede devolver una promesa de esa lista.
                                   Pintado perezoso: una página puede llevar las funciones
                                   _pintar() y _vaciar(). El motor llama a _pintar() cuando la
                                   página entra en la ventana de pliegos cercanos al que se ve
                                   y a _vaciar() cuando sale de ella o se cierra la agenda, y
                                   lleva la cuenta en la propiedad _pintada. Sin esas funciones
                                   la página se deja como llega.
     ventana        number         pliegos que se mantienen pintados a cada lado del actual
                                   (por defecto 3).
     alVentana      (datos) => void  se llama al mover la ventana: { pliego, destino, total }.
     abrirAlTocar   boolean        un toque en la tapa cerrada llama a abrir() (true).
     alTocarTapa    () => void     si se da, el toque en la tapa cerrada (o Intro con el foco
                                   en la agenda) llama a esta función en vez de a abrir().

   devuelve
     reproducir()                  Promise; se resuelve al terminar o si se interrumpe.
     fijar(t)                      0 … 1
     actualizar(cambios)           parte física, en vivo. Solo cambia lo que se nombra:
                                   color (contratapa, lomo e interior de la tapa),
                                   colorCubierta (tela o cuero: cubre también la tapa; null lo quita),
                                   encuadernacion 'libro' | 'argolla' | 'flexible', anillo, acabado,
                                   esEstampada, estampado, lamina, tieneLomo, lomoTexto, tintaLomo,
                                   cinta, elastico, colorDetalle, papelHex, cantoHex, fibra,
                                   tacoMm, cejaMm, radioMm y girar (grados de un vistazo al lomo).
     ladear(grados, ms)            gira la agenda cerrada un momento para enseñar el lomo.
     reiniciar()
     abrir()                       Promise<boolean>. La tapa gira sobre el lomo y queda el
                                   primer pliego. alHojear avisa al empezar, para que la
                                   página pueda dar sitio (la agenda abierta mide 296:210).
     cerrar()                      Promise<boolean>. Vuelve al primer pliego, cierra la tapa
                                   y devuelve las páginas. alHojear avisa al terminar.
     pasar(+1 | -1)                Promise<boolean> (true si llegó a pasar).
     irAPliego(n)                  Promise<boolean>; una sola hoja en el aire lleva hasta n.
     alHojear(fn)                  fn({ abierta, pliego, total }); devuelve cómo dejar de oír.
     refrescarPaginas()
     estado()                      { t, presentada, ancho, abierta, pliego, total }
     destruir()

   La raíz (.pm-enc) lleva data-hojeo desde que empieza a abrirse hasta que termina de
   cerrarse, y data-abierta mientras se puede hojear; cerrada y terminada, data-presentada.
   Reposo: el motor no pide cuadros si nada se mueve. El vaivén de la agenda terminada es una
   animación CSS que solo corre con data-viva, que el motor pone al moverse el puntero o cambiar
   algo y quita a los pocos segundos.
   Abierta, la raíz (.pm-enc) lleva data-abierta, admite foco y tiene data-teclas-propias:
   flechas izquierda y derecha (o Re Pág y Av Pág) pasan página, Inicio y Fin van a los
   extremos y Escape cierra. Cerrada y con foco, Intro o espacio la abren.
   Con el puntero: arrastrar el borde o la esquina de una página la pasa (sigue al dedo y
   se asienta con un muelle); un toque en ese margen pasa la página; un toque en el margen
   izquierdo del primer pliego cierra la agenda. Pasar el puntero por encima no levanta nada.
*/

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const mezcla = (a, b, t) => a + (b - a) * t;
const suave = (t) => t * t * (3 - 2 * t);
const tramo = (v, a, b) => limitar((v - a) / (b - a), 0, 1);
const cubica = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const crear = (etiqueta, clase) => {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  return el;
};

// Muelle amortiguado: o = { x, v }
function muelle(o, objetivo, rigidez, freno, dt) {
  const a = -rigidez * (o.x - objetivo) - freno * o.v;
  o.v += a * dt;
  o.x += o.v * dt;
}

// Recorta un polígono con el semiplano lado·((p−M)·n) ≤ 0
function recortar(poli, M, n, lado) {
  const sal = [];
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i], b = poli[(i + 1) % poli.length];
    const da = lado * ((a[0] - M[0]) * n[0] + (a[1] - M[1]) * n[1]);
    const db = lado * ((b[0] - M[0]) * n[0] + (b[1] - M[1]) * n[1]);
    if (da <= 0) sal.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      sal.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return sal;
}

function area(poli) {
  let s = 0;
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i], b = poli[(i + 1) % poli.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

/* =====================================================================
   Pila de hojas
   ===================================================================== */

export function crearPila(opciones = {}) {
  const { contenedor = document.body } = opciones;
  const hojas = Array.from(opciones.hojas || []);
  const N = hojas.length;
  if (!N) throw new Error('crearPila: hace falta al menos una hoja');

  const raiz = document.documentElement;
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
  const corte = new AbortController();
  const pasivo = { passive: true, signal: corte.signal };
  const activo = { signal: corte.signal };

  /* ---------- Elementos propios ---------- */
  const tramos = crear('div', 'pm-tramos');
  tramos.setAttribute('aria-hidden', 'true');
  const vara = crear('i', 'pm-vara');
  tramos.append(vara);
  contenedor.append(tramos);

  const previos = hojas.map((h) => ({
    position: h.style.position, inset: h.style.inset, zIndex: h.style.zIndex,
    visibility: h.style.visibility, opacity: h.style.opacity, inert: h.inert
  }));
  hojas.forEach((h, i) => {
    h.classList.add('pm-hoja');
    h.style.position = 'fixed';
    h.style.inset = '0';
    h.style.zIndex = String(N - i);
  });
  raiz.classList.add('pm-activo');

  /* ---------- Estado ---------- */
  let ancho = 0, paso = 1, origen = 0;
  let pv = 0, pvObj = 0, pvAvisado = -1, activaAvisada = -1;
  let activa = -1;
  let firma = '', sucio = true;
  let scrollAuto = null;
  let ultimoScroll = 0, dirScroll = 1, tocando = false, yPrevio = 0;
  let limite = N - 1, bloqueo = false;
  let anterior = 0, raf = 0, vivo = true, cuadros = 0;
  const oyentes = new Set();

  /* ---------- Medidas ---------- */
  function medir() {
    ancho = raiz.clientWidth;
    paso = vara.offsetHeight || window.innerHeight;
    origen = tramos.getBoundingClientRect().top + window.scrollY;
    sucio = true;
  }

  /* ---------- De una hoja a la siguiente ---------- */

  // Primero se desvanece la que se va y luego aparece la que llega, sobre el color del papel: así
  // sus textos no se cruzan. El relevo cae donde cambia la hoja activa, y lo que eso cambia en
  // las portadas no se ve. Las hojas no se mueven: con un libro 3D saliéndose por arriba de la
  // pantalla, Chrome le corta la portada por abajo.
  function colocar() {
    const k = Math.min(Math.floor(pv + 1e-6), N - 1);
    const t = k >= N - 1 ? 0 : Math.max(0, pv - k);
    const sale = 1 - suave(tramo(t, 0.03, 0.46));
    const entra = t > 0.03 ? suave(tramo(t, 0.46, 0.88)) : 1;   // en reposo espera debajo, ya pintada
    const f = [k, sale.toFixed(3), entra.toFixed(3)].join('|');
    if (!sucio && f === firma) return;
    sucio = false;
    firma = f;
    hojas.forEach((h, i) => {
      const alfa = i === k ? sale : i === k + 1 ? entra : 0;
      h.style.visibility = alfa > 0 || i === k + 1 ? 'visible' : 'hidden';
      h.style.opacity = alfa < 1 && h.style.visibility === 'visible' ? alfa.toFixed(3) : '';
    });
  }

  function activar(i) {
    if (i === activa) return;
    activa = i;
    hojas.forEach((h, j) => {
      h.inert = j !== i;
      h.toggleAttribute('data-activa', j === i);
    });
  }

  function avisar() {
    if (!oyentes.size) return;
    if (activa === activaAvisada && Math.abs(pv - pvAvisado) < 0.001) return;
    activaAvisada = activa;
    pvAvisado = pv;
    const datos = { activa: Math.max(activa, 0), progreso: pv, total: N };
    oyentes.forEach((fn) => { try { fn(datos); } catch (e) { console.error(e); } });
  }

  function pedir() {
    if (!raf && vivo) {
      raf = requestAnimationFrame((t) => {
        if (!anterior || t - anterior > 200) anterior = t - 16;
        cuadro(t);
      });
    }
  }

  function fijarLimite(l) {
    limite = limitar(l, 0, N - 1);
    tramos.style.setProperty('--pm-n', String(limite + 1));
    sucio = true;
    pedir();
  }

  function autoScroll(a, dur, hoja) {
    if (quieto.matches) { window.scrollTo(0, a); sucio = true; pedir(); return; }
    scrollAuto = { de: window.scrollY, a, t0: performance.now(), dur, hoja };
    pedir();
  }

  // Movimiento pedido por la página: no lo frena el bloqueo
  function irA(n, { animado = true } = {}) {
    n = limitar(Math.round(Number(n) || 0), 0, N - 1);
    if (n > limite) fijarLimite(n);                        // el tope sube hasta la hoja pedida
    const y = origen + n * paso;
    if (!animado || quieto.matches) {
      scrollAuto = null;
      window.scrollTo(0, y);
      yPrevio = window.scrollY;
      pv = pvObj = n;
      sucio = true;
      pedir();
      return;
    }
    const dist = Math.abs(n - pvObj);
    autoScroll(y, 520 + 520 * Math.min(dist, 3), n);
  }

  // Hoja en la que se está, o a la que ya se va
  const hojaActual = () => (scrollAuto ? scrollAuto.hoja : limitar(Math.round(pvObj), 0, N - 1));

  // Movimiento pedido por la persona con teclas: respeta el bloqueo
  function teclaAvanza(n) {
    if (bloqueo === 'ambos') return;
    irA(Math.min(n, limite));
  }

  function teclaRetrocede(n) {
    if (bloqueo === 'ambos') return;
    irA(n);
  }

  /* ---------- Bucle ---------- */

  function cuadro(ahora) {
    raf = 0;
    if (!vivo) return;
    const dt = Math.min((ahora - anterior) / 1000, 0.05);
    anterior = ahora;

    if (scrollAuto) {
      const u = limitar((ahora - scrollAuto.t0) / scrollAuto.dur, 0, 1);
      window.scrollTo(0, mezcla(scrollAuto.de, scrollAuto.a, cubica(u)));
      if (u >= 1) scrollAuto = null;
    }

    // Si la página cambia de alto por encima de la pila, se vuelve a medir y se conserva la hoja
    if ((cuadros++ & 15) === 0) {
      const o = tramos.getBoundingClientRect().top + window.scrollY;
      const pz = vara.offsetHeight || window.innerHeight;
      if (Math.abs(o - origen) > 0.5 || Math.abs(pz - paso) > 0.5) {
        const hoja = hojaActual();
        origen = o;
        paso = pz;
        if (!scrollAuto) {
          window.scrollTo(0, origen + hoja * paso);
          yPrevio = window.scrollY;
          pv = pvObj = hoja;
        }
        sucio = true;
      }
    }

    pvObj = limitar((window.scrollY - origen) / paso, 0, limite);
    if (quieto.matches) pv = Math.round(pvObj);
    else {
      pv += (pvObj - pv) * (1 - Math.exp(-dt * 11));
      if (Math.abs(pvObj - pv) < 0.0005) pv = pvObj;
    }
    activar(limitar(Math.round(pv), 0, N - 1));

    // Imán: al quedar a medias, termina de pasar la hoja o la devuelve
    if (!scrollAuto && !tocando && !quieto.matches && ahora - ultimoScroll > 170) {
      const base = Math.floor(pvObj);
      const f = pvObj - base;
      if (f > 0.004 && f < 0.996) {
        let dest = dirScroll > 0 ? (f > 0.08 ? base + 1 : base) : (f < 0.92 ? base : base + 1);
        dest = Math.min(dest, limite);
        autoScroll(origen + dest * paso, 380 + 640 * Math.abs(dest - pvObj), dest);
      }
    }

    colocar();
    avisar();

    const frac = pvObj - Math.floor(pvObj);
    const imanPendiente = !scrollAuto && !quieto.matches && frac > 0.004 && frac < 0.996;
    if (scrollAuto || Math.abs(pv - pvObj) >= 0.0005 || imanPendiente || sucio) pedir();
  }

  /* ---------- Entrada ---------- */

  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (!scrollAuto) {
      if (y !== yPrevio) dirScroll = y > yPrevio ? 1 : -1;
      ultimoScroll = performance.now();
    }
    yPrevio = y;
    pedir();
  }, pasivo);

  window.addEventListener('wheel', () => {
    if (bloqueo === 'ambos') return;
    scrollAuto = null; ultimoScroll = performance.now();
    pedir();
  }, pasivo);
  window.addEventListener('touchstart', () => {
    tocando = true;
    if (bloqueo !== 'ambos') scrollAuto = null;
    pedir();
  }, pasivo);
  const finToque = () => { tocando = false; ultimoScroll = performance.now(); pedir(); };
  window.addEventListener('touchend', finToque, pasivo);
  window.addEventListener('touchcancel', finToque, pasivo);

  const SELECTOR_PROPIO = 'input, textarea, select, button, a, [contenteditable], [data-teclas-propias]';
  const TECLAS_SCROLL = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'PageDown', 'PageUp', 'Home', 'End'];

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    const el = e.target;
    if (el && el.closest && el.closest(SELECTOR_PROPIO)) {
      // El foco está en un control o en una zona con teclas propias: el motor no pasa hoja.
      // Además se evita que el navegador desplace la página por su cuenta con teclas que
      // en ese control no hacen nada (Av Pág en un campo de texto, flechas en un botón…).
      const tipo = (el.getAttribute && el.getAttribute('type') || 'text').toLowerCase();
      const campoTexto = el.matches('input') && ['text', 'search', 'email', 'url', 'tel', 'password'].includes(tipo);
      const edita = el.matches('input, textarea, select') || el.isContentEditable;
      const pagina = e.key === 'PageDown' || e.key === 'PageUp';
      const espacio = e.key === ' ' || e.key === 'Spacebar';
      if (pagina && (campoTexto || !edita)) e.preventDefault();
      else if (TECLAS_SCROLL.includes(e.key) && !edita) e.preventDefault();
      else if (espacio && !edita && !el.matches('button, [role="button"], summary')) e.preventDefault();
      return;
    }
    const destino = hojaActual();
    switch (e.key) {
      case 'ArrowDown': case 'ArrowRight': case 'PageDown':
        e.preventDefault(); teclaAvanza(destino + 1); break;
      case 'ArrowUp': case 'ArrowLeft': case 'PageUp':
        e.preventDefault(); teclaRetrocede(destino - 1); break;
      case 'Home':
        e.preventDefault(); teclaRetrocede(0); break;
      case 'End':
        e.preventDefault(); teclaAvanza(N - 1); break;
      case ' ': case 'Spacebar':
        e.preventDefault(); break;                         // la barra espaciadora nunca pasa hoja
      default:
    }
  }, activo);

  // Al cambiar el ancho se conserva la hoja; los cambios solo de alto (barra del navegador
  // en el móvil) no mueven el scroll
  window.addEventListener('resize', () => {
    const anchoPrevio = ancho;
    const hoja = hojaActual();
    medir();
    if (ancho !== anchoPrevio) {
      scrollAuto = null;
      window.scrollTo(0, origen + hoja * paso);
      pv = pvObj = hoja;
      yPrevio = window.scrollY;
    }
    pedir();
  }, pasivo);

  /* ---------- Arranque ---------- */
  fijarLimite(N - 1);
  medir();
  yPrevio = window.scrollY;
  pv = pvObj = limitar((window.scrollY - origen) / paso, 0, limite);
  pedir();

  /* ---------- API ---------- */
  return {
    irA,
    siguiente() { irA(hojaActual() + 1); },
    anterior() { irA(hojaActual() - 1); },

    // fn({ activa, progreso, total }); devuelve una función para dejar de escuchar
    alCambiar(fn) {
      oyentes.add(fn);
      pvAvisado = -1;
      activaAvisada = -1;
      return () => oyentes.delete(fn);
    },

    // false: libre · 'adelante' (o true): no se avanza con scroll ni teclas ·
    // 'ambos': el scroll, la rueda, el desplazamiento táctil y las teclas no mueven nada
    bloquear(valor) {
      bloqueo = valor === true ? 'adelante' : (valor === 'adelante' || valor === 'ambos' ? valor : false);
      raiz.classList.toggle('pm-fijo', bloqueo === 'ambos');
      fijarLimite(bloqueo === 'adelante' ? Math.max(Math.round(pvObj), scrollAuto ? scrollAuto.hoja : 0) : N - 1);
      return bloqueo;
    },

    estado() {
      return { activa: Math.max(activa, 0), progreso: pv, total: N, bloqueo, tope: limite };
    },

    destruir() {
      if (!vivo) return;
      vivo = false;
      cancelAnimationFrame(raf);
      corte.abort();
      oyentes.clear();
      tramos.remove();
      raiz.classList.remove('pm-activo', 'pm-fijo');
      hojas.forEach((h, i) => {
        const p = previos[i];
        h.classList.remove('pm-hoja');
        h.removeAttribute('data-activa');
        h.style.position = p.position;
        h.style.inset = p.inset;
        h.style.zIndex = p.zIndex;
        h.style.visibility = p.visibility;
        h.style.opacity = p.opacity;
        h.inert = p.inert;
      });
    }
  };
}

/* =====================================================================
   Encuadernación
   ===================================================================== */

export function crearEncuadernacion(opciones = {}) {
  const { contenedor, tapa = null, duracion = 3200, abrirAlTocar = true } = opciones;
  if (!contenedor) throw new Error('crearEncuadernacion: falta el contenedor');
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hojeable = typeof opciones.paginas === 'function' || Array.isArray(opciones.paginas);
  const VENTANA = Math.max(1, Number(opciones.ventana) || 3);
  const PARES_ANILLO = 14;
  const PLIEGOS = 4;
  const ALTO = 210 / 148;
  const RX0 = 54, RZ0 = -24;          // vista de la mesa mientras se arma
  const RX1 = 14, RY1 = -20, RZ1 = -2; // agenda terminada, de frente y algo inclinada

  function poblarAnillos(caja) {
    for (let i = 0; i < PARES_ANILLO; i++) caja.append(crear('i', 'pm-par'));
    return caja;
  }

  /* ---------- Escena ---------- */
  const escena = crear('div', 'pm-enc');
  escena.dataset.enc = 'libro';
  escena.dataset.anillo = 'laton';
  escena.dataset.acabado = 'mate';
  const camara = crear('div', 'pm-camara');
  const vaiven = crear('div', 'pm-vaiven');
  const libro = crear('div', 'pm-libro');
  const sombra = crear('div', 'pm-sombra');
  const tablaDer = crear('div', 'pm-tabla pm-der');
  const lomoEl = crear('div', 'pm-lomo');
  const lomoTextoEl = crear('span', 'pm-lomo-texto');
  lomoEl.append(lomoTextoEl);
  const anillosEspina = poblarAnillos(crear('div', 'pm-anillos-espina'));
  anillosEspina.setAttribute('aria-hidden', 'true');
  const cintaEl = crear('i', 'pm-cinta');
  cintaEl.setAttribute('aria-hidden', 'true');
  const tablaIzq = crear('div', 'pm-tabla pm-izq');
  const interior = crear('div', 'pm-cara pm-frente');
  const exterior = crear('div', 'pm-cara pm-reverso pm-tapa');
  const brillo = crear('i', 'pm-brillo');
  const anillosTapa = poblarAnillos(crear('div', 'pm-anillos-tapa'));
  anillosTapa.setAttribute('aria-hidden', 'true');
  const elasticoEl = crear('i', 'pm-elastico');
  elasticoEl.setAttribute('aria-hidden', 'true');
  const guarda = crear('div', 'pm-guarda');     // hueco de la primera página, en el interior de la tapa
  interior.append(guarda);
  tablaIzq.append(interior, exterior, anillosTapa, elasticoEl);
  libro.append(sombra, tablaDer, lomoEl, anillosEspina, cintaEl);
  const pliegos = [];
  for (let i = 0; i < PLIEGOS; i++) {
    const pliegoEl = crear('div', 'pm-pliego');
    const der = crear('div', 'pm-mitad pm-der');
    const izq = crear('div', 'pm-mitad pm-izq');
    const frente = crear('div', 'pm-cara pm-frente');
    const reverso = crear('div', 'pm-cara pm-reverso');
    if (i === PLIEGOS - 1) { der.classList.add('pm-trazada'); frente.classList.add('pm-trazada'); }
    izq.append(frente, reverso);
    pliegoEl.append(der, izq);
    pliegoEl.style.setProperty('--pm-z', `calc(var(--pm-g) * ${(0.1 * (i + 1)).toFixed(2)})`);
    libro.append(pliegoEl);
    pliegos.push({ pliego: pliegoEl, izq });
  }
  // Bloque de páginas de la agenda cerrada: capas paralelas a las tapas. Vistas de lado dan
  // el canto de páginas sin planos perpendiculares, que dejarían costuras sobre la tapa.
  const CAPAS = 14;
  for (let i = 0; i < CAPAS; i++) {
    const capa = crear('div', 'pm-capa');
    capa.style.setProperty('--pm-zc', `calc(var(--pm-g) * ${(0.05 + (0.9 * i) / (CAPAS - 1)).toFixed(3)})`);
    libro.append(capa);
  }
  // Agenda abierta: una capa plana sobre el libro con las páginas, la hoja que se pasa,
  // sus sombras y las zonas de agarre
  const vuelo = crear('div', 'pm-vuelo');
  const bloqueIzq = crear('div', 'pm-bloque pm-izq');
  const bloqueDer = crear('div', 'pm-bloque pm-der');
  const canal = crear('div', 'pm-canal');
  const perforacionesEl = poblarAnillos(crear('div', 'pm-perforaciones'));
  perforacionesEl.setAttribute('aria-hidden', 'true');
  const anillosAbierto = poblarAnillos(crear('div', 'pm-anillos-abierto'));
  anillosAbierto.setAttribute('aria-hidden', 'true');
  const luz = crear('canvas', 'pm-luz');
  const ctx = luz.getContext('2d');
  const zonaIzq = crear('div', 'pm-borde pm-izq');
  const zonaDer = crear('div', 'pm-borde pm-der');
  vuelo.append(bloqueIzq, bloqueDer, canal, perforacionesEl, anillosAbierto, luz, zonaIzq, zonaDer);
  libro.append(tablaIzq, vuelo);
  vaiven.append(libro);
  camara.append(vaiven);
  escena.append(camara);

  if (hojeable) {
    escena.tabIndex = 0;
    escena.setAttribute('role', 'group');
    escena.setAttribute('aria-label', 'Agenda. Con las flechas izquierda y derecha se pasan las páginas.');
    escena.setAttribute('data-teclas-propias', '');
    escena.setAttribute('data-abrible', '');
  } else {
    escena.setAttribute('aria-hidden', 'true');
  }

  // La tapa que entrega la página: se coloca tal cual, sin tocar su contenido
  const sitioTapa = tapa ? { padre: tapa.parentNode, siguiente: tapa.nextSibling } : null;
  if (tapa) exterior.append(tapa);
  exterior.append(brillo);

  const posicionPrevia = contenedor.style.position;
  if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
  contenedor.append(escena);
  if (opciones.color) escena.style.setProperty('--pm-color', opciones.color);

  /* ---------- Estado ---------- */
  let t = 0, bw = 200, bh = 284, sMesa = 1, cw = 0, ch = 0;
  let gBase = 16, m = 3.5, pw = 190, ph = 270, mv = 7, pad = 60, luzQ = 1, D = 4;
  let anim = null, raf = 0, vivo = true, presentada = false;
  let objX = 0, objY = 0, incX = 0, incY = 0;   // inclinación que sigue al puntero (−1…1)
  let impulsoGiro = 0, impulsoObj = 0, relojImpulso = 0;
  let relojViva = 0;
  let ultimo = 0;
  const fis = {
    encuadernacion: 'libro',
    anillo: 'laton',
    acabado: 'mate',
    papelHex: '#faf8f2',
    cantoHex: '#f2ede2',
    fibra: false,
    tacoMm: 11.9,
    cejaMm: 3,
    radioMm: 5,
    tieneLomo: true,
    lomoTexto: '',
    estampado: 'oro',
    esEstampada: false,
    cinta: true,
    elastico: true
  };
  // Hojear
  let ap = 0, apAnim = null;                    // apertura 0…1
  let abierta = false;                          // desde que empieza a abrirse hasta que termina de cerrarse
  let pliego = 0, total = 0;
  let pags = [], porta = [];                    // páginas entregadas y sus portadores
  const sitios = new Map();                     // de dónde vino cada página
  let v = null;                                 // hoja que se está pasando
  let toque = null;
  let turno = 0, espera = null;                 // para no abrir con páginas que llegan tarde
  let fBloque = 0;                              // reparto del bloque de páginas (0 todo a la derecha … 1 todo a la izquierda)
  const oyentes = new Set();
  // Cambios de tamaño o de sitio del contenedor, compensados para que no haya saltos
  const flip = { dx: 0, dy: 0, s: 1 };
  let medido = false, centroPrevio = [0, 0];

  function medir() {
    const r = contenedor.getBoundingClientRect();
    cw = contenedor.clientWidth || r.width || 320;
    ch = contenedor.clientHeight || r.height || 320;
    const cerradaBw = Math.max(56, Math.min(cw * 0.62, (ch * 0.8) / ALTO));
    const abiertaBw = Math.max(48, Math.min(cw * 0.47, (ch * 0.84) / ALTO));
    const nuevo = abierta ? abiertaBw : cerradaBw;
    const k = r.width && cw ? r.width / cw : 1;
    const centro = [r.left + r.width / 2, r.top + r.height / 2];
    if (medido && t >= 1 && r.width > 0 && !quieto.matches) {
      if (Math.abs(nuevo - bw) > 0.5) flip.s = limitar((flip.s * bw) / nuevo, 0.2, 5);
      const dx = (centroPrevio[0] - centro[0]) / k, dy = (centroPrevio[1] - centro[1]) / k;
      const salto = Math.hypot(dx, dy);
      if (salto > 0.5 && salto < 2.5 * Math.max(cw, ch)) { flip.dx += dx; flip.dy += dy; }
    }
    centroPrevio = centro;
    medido = true;
    const pwPrevio = pw;
    bw = nuevo;
    bh = bw * ALTO;
    const taco = limitar(Number(fis.tacoMm) || 11.9, 6, 26);
    const escalaTapa = limitar(bw / 220, 0.65, 1.25);
    gBase = Math.max(8, bw * (taco / 148) * 1.32); // grosor real proporcional a tacoMm
    m = fis.encuadernacion === 'flexible'
      ? 0
      : fis.encuadernacion === 'argolla'
        ? +(2 * escalaTapa).toFixed(2)
        : +(3.5 * escalaTapa).toFixed(2);
    const mCss = fis.encuadernacion === 'flexible' ? 0 : fis.encuadernacion === 'argolla' ? 2 : 3.5;
    pw = Math.max(40, bw - m * 1.42);           // página de la agenda abierta manteniendo 148:210
    ph = pw * ALTO;
    if (v && pwPrevio > 0 && Math.abs(pw - pwPrevio) > 0.01) {
      // Una hoja en el aire cambia de escala con la agenda
      const kv = pw / pwPrevio;
      for (const clave of ['P', 'obj', 'agarre', 'P0', 's0', 'vel']) {
        if (v[clave]) v[clave] = [v[clave][0] * kv, v[clave][1] * kv];
      }
      v.yc = v.yc > 0 ? ph : 0;
    }
    mv = Math.max(0, (bh - ph) / 2);
    D = bw * (taco / 148) * 0.28;               // ancho máximo del canto visto desde arriba según gramaje
    pad = bw * 0.3;
    const radioExterior = ((Number(fis.radioMm) || 5) / 148) * bw;
    const radioLomo = fis.encuadernacion === 'libro' ? bw * 0.014 : bw * 0.008;
    escena.style.setProperty('--pm-bw', bw.toFixed(2) + 'px');
    escena.style.setProperty('--pm-bh', bh.toFixed(2) + 'px');
    escena.style.setProperty('--pm-m', mCss + 'px');
    escena.style.setProperty('--pm-m-real', m.toFixed(2) + 'px');
    escena.style.setProperty('--pm-pw', pw.toFixed(2) + 'px');
    escena.style.setProperty('--pm-ph', ph.toFixed(2) + 'px');
    escena.style.setProperty('--pm-mv', mv.toFixed(2) + 'px');
    escena.style.setProperty('--pm-pad', pad.toFixed(1) + 'px');
    escena.style.setProperty('--pm-rr', radioExterior.toFixed(1) + 'px');
    escena.style.setProperty('--pm-rl', radioLomo.toFixed(1) + 'px');
    escena.style.setProperty('--pm-persp', Math.max(900, Math.max(cw, ch) * 2.4).toFixed(0) + 'px');
    // Escala para que la agenda abierta sobre la mesa de armado quepa en el contenedor
    const rz = (Math.abs(RZ0) * Math.PI) / 180, rx = (RX0 * Math.PI) / 180;
    const ancho = 2 * (bw * Math.cos(rz) + (bh / 2) * Math.sin(rz));
    const alto = 2 * (bw * Math.sin(rz) + (bh / 2) * Math.cos(rz)) * Math.cos(rx);
    sMesa = Math.min(1, (0.97 * cw) / ancho, (0.86 * ch) / alto);
    // Lienzo de luces y sombras de la hoja que se pasa
    if (abierta) {
      const anchoCss = 2 * bw + 2 * pad, altoCss = bh + 2 * pad;
      let q = Math.min(window.devicePixelRatio || 1, 2);
      if (anchoCss * altoCss * q * q > 5e6) q = Math.sqrt(5e6 / (anchoCss * altoCss));
      luzQ = q;
      const lw = Math.round(anchoCss * q), lh = Math.round(altoCss * q);
      if (luz.width !== lw || luz.height !== lh) { luz.width = lw; luz.height = lh; }
    }
  }

  // El vaivén de la agenda terminada (animación CSS) corre unos segundos después de la última
  // actividad y luego se detiene donde esté: en reposo no se mueve nada
  function avivar(ms = 9000) {
    if (!vivo || quieto.matches) return;
    if (!escena.hasAttribute('data-viva')) escena.setAttribute('data-viva', '');
    clearTimeout(relojViva);
    relojViva = setTimeout(() => { escena.removeAttribute('data-viva'); }, ms);
  }

  function poner() {
    const entra = suave(tramo(t, 0, 0.08));
    tablaDer.style.setProperty('--pm-op', entra.toFixed(3));
    tablaIzq.style.setProperty('--pm-op', entra.toFixed(3));
    escena.style.setProperty('--pm-so', entra.toFixed(3));

    pliegos.forEach(({ pliego: el, izq }, i) => {
      const ini = 0.06 + i * 0.075;
      const c = tramo(t, ini, ini + 0.2);
      const cae = 1 - Math.pow(1 - c, 3);
      el.style.setProperty('--pm-dz', ((1 - cae) * bw * 1.5).toFixed(1) + 'px');
      el.style.setProperty('--pm-dx', ((1 - cae) * bw * (i % 2 ? 0.2 : -0.15)).toFixed(1) + 'px');
      el.style.setProperty('--pm-dy', ((1 - cae) * bw * -0.11).toFixed(1) + 'px');
      el.style.setProperty('--pm-vuelta', ((1 - cae) * (i % 2 ? 10 : -8)).toFixed(2) + 'deg');
      el.style.setProperty('--pm-op', c <= 0 ? '0' : c >= 0.25 ? '1' : (c * 4).toFixed(3));
      const f0 = 0.48 + (PLIEGOS - 1 - i) * 0.035;
      const giro = 180 * suave(tramo(t, f0, f0 + 0.2));
      izq.style.setProperty('--pm-giro', giro.toFixed(2) + 'deg');
      izq.style.setProperty('--pm-som', (0.13 * Math.sin((giro * Math.PI) / 180)).toFixed(3));
    });

    // Apertura: la tapa vuelve a girar sobre el lomo y la cámara pasa a mirar desde arriba
    const eCam = suave(ap);
    const giroTapa = 180 * suave(tramo(t, 0.64, 0.86)) * (1 - suave(tramo(ap, 0, 0.9)));
    tablaIzq.style.setProperty('--pm-giro', giroTapa.toFixed(2) + 'deg');
    tablaIzq.style.setProperty('--pm-som', (0.16 * Math.sin((giroTapa * Math.PI) / 180)).toFixed(3));

    const pose = cubica(tramo(t, 0.72, 1));
    const ryCerrada = limitar(RY1 + incX * 26 + impulsoGiro, -44, 34);
    const rxCerrada = RX1 - incY * 8;
    const ryActual = mezcla(0, ryCerrada, pose) * (1 - eCam);
    const rxActual = mezcla(RX0, rxCerrada, pose) * (1 - eCam);
    escena.style.setProperty('--pm-rx', rxActual.toFixed(2) + 'deg');
    escena.style.setProperty('--pm-ry', ryActual.toFixed(2) + 'deg');
    escena.style.setProperty('--pm-rz', (mezcla(RZ0, RZ1, pose) * (1 - eCam)).toFixed(2) + 'deg');
    escena.style.setProperty('--pm-s', (mezcla(sMesa, 1, pose) * flip.s).toFixed(4));
    escena.style.setProperty('--pm-fx', flip.dx.toFixed(1) + 'px');
    escena.style.setProperty('--pm-fy', flip.dy.toFixed(1) + 'px');
    escena.style.setProperty('--pm-tx', (-bw * 0.5 * suave(tramo(t, 0.6, 0.94)) * (1 - eCam)).toFixed(1) + 'px');
    escena.style.setProperty('--pm-sx', mezcla(mezcla(1, 0.5, suave(tramo(t, 0.64, 0.86))), 1, eCam).toFixed(3));
    escena.style.setProperty('--pm-cantos', tramo(t, 0.83, 0.9).toFixed(3));
    const desplazamientoLuz = limitar(50 - (incX * 42 + impulsoGiro * 1.15), 4, 96);
    escena.style.setProperty('--pm-bx', desplazamientoLuz.toFixed(1) + '%');
    escena.style.setProperty('--oro-pos', limitar(50 + incX * 34 + impulsoGiro * 1.25 - incY * 14, 0, 100).toFixed(1) + '%');
    escena.style.setProperty('--oro-ang', (118 + incY * 18 - incX * 16).toFixed(1) + 'deg');

    // Opacidad de elementos de libro cerrado (lomo, argolla exterior, elástico)
    const opCerrado = suave(tramo(t, 0.78, 0.94)) * (1 - suave(tramo(ap, 0, 0.32)));
    escena.style.setProperty('--pm-cerrado-op', opCerrado.toFixed(3));
    escena.style.setProperty('--pm-cinta-op', suave(tramo(t, 0.82, 0.95)).toFixed(3));

    // Al abrirse, el bloque de páginas se aplana y toma las medidas de la agenda abierta
    const g = gBase * (1 - suave(tramo(ap, 0.45, 1)));
    const eBloque = suave(tramo(ap, 0, 0.6));
    const dR = (fis.encuadernacion === 'flexible' ? 0.5 : 1.5) + (1 - fBloque) * D;
    const dL = (fBloque > 0.001 ? (fis.encuadernacion === 'flexible' ? 0.5 : 1.5) : 0) + fBloque * D;
    escena.style.setProperty('--pm-g', g.toFixed(2) + 'px');
    escena.style.setProperty('--pm-ct', mezcla(m, mv, eBloque).toFixed(2) + 'px');
    escena.style.setProperty('--pm-ci', Math.max(0, mezcla(m, bw - pw - dR, eBloque)).toFixed(2) + 'px');
    escena.style.setProperty('--pm-dr', dR.toFixed(2) + 'px');
    escena.style.setProperty('--pm-dl', dL.toFixed(2) + 'px');
    escena.style.setProperty('--pm-zv', (g * 0.97 + 1.2 * tramo(ap, 0.9, 1)).toFixed(2) + 'px');
    escena.style.setProperty('--pm-canal', suave(tramo(ap, 0.75, 1)).toFixed(3));

    const ahoraPresentada = t >= 1 && !abierta;
    if (ahoraPresentada !== presentada) {
      presentada = ahoraPresentada;
      escena.toggleAttribute('data-presentada', presentada);
      if (presentada) avivar();
    }
  }

  /* ---------- Páginas ---------- */

  function devolver(el) {
    const s = sitios.get(el);
    sitios.delete(el);
    if (s && s.padre) {
      const antes = s.siguiente && s.siguiente.parentNode === s.padre ? s.siguiente : null;
      s.padre.insertBefore(el, antes);
    } else if (el.parentNode) {
      el.remove();
    }
  }

  // Pide las páginas a quien las entrega: una lista o una promesa de lista
  function pedirPaginas() {
    try {
      return typeof opciones.paginas === 'function' ? opciones.paginas() : opciones.paginas;
    } catch (e) {
      console.error(e);
      return [];
    }
  }

  // Mete las páginas en sus portadores (se mueven, no se copian)
  function tomarPaginas(dadas) {
    let lista = [];
    try { lista = Array.from(dadas || []); } catch (e) { console.error(e); }
    lista = lista.filter((el) => el instanceof HTMLElement);
    if (lista.length % 2) lista.pop();
    pags.forEach((el, i) => {
      if (!lista.includes(el)) { devolver(el); porta[i].remove(); }
    });
    const nuevos = lista.map((el) => {
      const i = pags.indexOf(el);
      if (i >= 0) return porta[i];
      if (!sitios.has(el)) sitios.set(el, { padre: el.parentNode, siguiente: el.nextSibling });
      const p = crear('div', 'pm-pagina');
      p._oculto = true;
      p.append(el);
      return p;
    });
    pags = lista;
    porta = nuevos;
    porta.forEach((p) => { if (p.parentNode !== vuelo && p.parentNode !== guarda) vuelo.insertBefore(p, canal); });
    total = pags.length / 2;
    pliego = limitar(pliego, 0, Math.max(0, total - 1));
  }

  // Pintado perezoso: solo se mantienen pintados los pliegos de la ventana (±VENTANA alrededor
  // de `centro`, más los vecinos de `extra`). Los dos pliegos que se van a ver (`centro` y
  // `extra`) se pintan en el acto; el resto de la ventana espera a un rato libre, del más
  // cercano al más lejano, para no cargar el cuadro en que se abre la agenda o se pasa la hoja.
  let colaPintar = [], relojCola = 0;

  function pintarPagina(el) {
    if (el._pintada || typeof el._pintar !== 'function') return;
    el._pintada = true;
    try { el._pintar(); } catch (err) { console.error(err); }
  }

  function atenderCola(plazo) {
    relojCola = 0;
    let hechas = 0;
    // Al menos una por turno; más si al navegador le sobra tiempo en este cuadro
    while (colaPintar.length && (hechas === 0 || (plazo && typeof plazo.timeRemaining === 'function' && plazo.timeRemaining() > 6))) {
      const el = colaPintar.shift();
      if (pags.includes(el)) { pintarPagina(el); hechas++; }
    }
    programarCola();
  }

  function programarCola() {
    if (relojCola || !colaPintar.length || !vivo) return;
    relojCola = window.requestIdleCallback
      ? window.requestIdleCallback(atenderCola, { timeout: 500 })
      : setTimeout(atenderCola, 60);
  }

  function sincronizarVentana(centro = pliego, extra = -1) {
    if (!pags.length) return;
    const espera = [];
    for (let s = 0; s < total; s++) {
      const cerca = Math.abs(s - centro) <= VENTANA || (extra >= 0 && Math.abs(s - extra) <= 1);
      const yaSeVe = s === centro || s === extra;
      for (let d = 0; d < 2; d++) {
        const el = pags[2 * s + d];
        if (!el) continue;
        if (cerca) {
          if (yaSeVe) pintarPagina(el);
          else if (!el._pintada && typeof el._pintar === 'function') espera.push([Math.abs(s - centro), el]);
        } else if (el._pintada && typeof el._vaciar === 'function') {
          el._pintada = false;
          try { el._vaciar(); } catch (err) { console.error(err); }
        }
      }
    }
    colaPintar = espera.sort((a, b) => a[0] - b[0]).map((par) => par[1]);
    programarCola();
    if (typeof opciones.alVentana === 'function') {
      try { opciones.alVentana({ pliego: centro, destino: extra >= 0 ? extra : centro, total }); } catch (err) { console.error(err); }
    }
  }

  function soltarPaginas() {
    colaPintar = [];
    pags.forEach((el) => {
      if (el._pintada && typeof el._vaciar === 'function') {
        el._pintada = false;
        try { el._vaciar(); } catch {}
      }
      devolver(el);
    });
    porta.forEach((p) => p.remove());
    pags = [];
    porta = [];
  }

  // Coloca un portador: 'izq' | 'der' | 'izq-bajo' | 'der-bajo' | 'solapa' | null (oculto)
  function papel(i, rol) {
    const p = porta[i];
    if (!p) return;
    if (!rol && p._oculto && p.parentNode === vuelo && !p.dataset.papel) return;
    if (p.parentNode !== vuelo) vuelo.insertBefore(p, canal);
    p.style.clipPath = '';
    p.style.transform = rol === 'izq' || rol === 'izq-bajo' ? 'translateX(-100%)' : '';
    p.style.zIndex = rol === 'solapa' ? '5' : rol === 'izq' || rol === 'der' ? '3' : '2';
    const vis = Boolean(rol && rol !== 'solapa');
    p.style.visibility = vis ? 'visible' : 'hidden';
    p._oculto = !rol;
    if (rol) p.dataset.papel = rol; else delete p.dataset.papel;
  }

  function limpiarLuz() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, luz.width, luz.height);
  }

  // Reparte las páginas del pliego actual, sin ninguna hoja en el aire
  function colocar() {
    sincronizarVentana(pliego);
    for (let i = 0; i < porta.length; i++) papel(i, i === 2 * pliego ? 'izq' : i === 2 * pliego + 1 ? 'der' : null);
    fBloque = total > 1 ? pliego / (total - 1) : 0;
    zonaDer.hidden = pliego >= total - 1;
    limpiarLuz();
  }

  function avisar() {
    const datos = { abierta, pliego, total };
    oyentes.forEach((fn) => { try { fn(datos); } catch (e) { console.error(e); } });
    // Quien escucha suele cambiar el diseño de la página (dar sitio a la agenda abierta).
    // Si el contenedor cambió de tamaño sin que el observador llegue a avisar, se mide aquí.
    requestAnimationFrame(() => {
      if (!vivo) return;
      if (contenedor.clientWidth !== cw || contenedor.clientHeight !== ch) { medir(); poner(); pedir(); }
    });
  }

  /* ---------- La hoja que se pasa ---------- */
  // Todo se calcula como si la hoja que se pasa estuviera a la derecha del lomo
  // (x de 0 a pw); al pasar hacia atrás se refleja en x.

  // La hoja sigue cosida al lomo: su esquina no puede alejarse más de lo que mide
  function sujetar(p, yc) {
    let x = p[0], y = p[1];
    let dx = x, dy = y - yc, d = Math.hypot(dx, dy);
    if (d > pw) { x = (dx / d) * pw; y = yc + (dy / d) * pw; }
    const yo = ph - yc, diag = Math.hypot(pw, ph);
    dx = x; dy = y - yo; d = Math.hypot(dx, dy);
    if (d > diag) { x = (dx / d) * diag; y = yo + (dy / d) * diag; }
    return [x, y];
  }

  const poligono = (pts) => (pts.length < 3
    ? 'polygon(0 0, 0 0, 0 0)'
    : 'polygon(' + pts.map((q) => q[0].toFixed(1) + 'px ' + q[1].toFixed(1) + 'px').join(',') + ')');

  function trazar(poli) {
    for (let i = 0; i < poli.length; i++) {
      if (i === 0) ctx.moveTo(poli[i][0], poli[i][1]);
      else ctx.lineTo(poli[i][0], poli[i][1]);
    }
    ctx.closePath();
  }

  // Termina de golpe la hoja que esté en el aire, en el lado al que iba
  function asentar() {
    if (v) acabarVuelta(v.modo === 'auto' || (v.modo === 'suelta' && v.completa));
  }

  function empezarVuelta(dir, destino, modo, yc) {
    asentar();
    sincronizarVentana(destino, pliego);
    v = {
      dir, de: pliego, a: destino, yc, modo,
      P: [pw, yc], vel: [0, 0], obj: [pw, yc],
      completa: false, avance: 0,
      t0: performance.now(), dur: 760, res: []
    };
    for (let i = 0; i < porta.length; i++) papel(i, null);
    if (dir > 0) {
      papel(2 * v.de, 'izq'); papel(2 * v.de + 1, 'der');
      papel(2 * v.a + 1, 'der-bajo'); papel(2 * v.a, 'solapa');
    } else {
      papel(2 * v.de + 1, 'der'); papel(2 * v.de, 'izq');
      papel(2 * v.a, 'izq-bajo'); papel(2 * v.a + 1, 'solapa');
    }
    pedir();
    return v;
  }

  function acabarVuelta(completa) {
    const x = v;
    if (!x) return;
    v = null;
    if (completa) pliego = x.a;
    colocar();
    if (completa) avisar();
    x.res.forEach((r) => r(completa));
  }

  function pasoVuelta(dt, ahora) {
    const fin = [-pw, v.yc];
    const dentro = v.yc > 0 ? -1 : 1;                      // hacia el interior de la página, en vertical
    if (v.modo === 'suelta') {
      const rig = v.completa ? 46 : 120, fre = v.completa ? 11.5 : 17;
      for (let i = 0; i < 2; i++) {
        const o = { x: v.P[i], v: v.vel[i] };
        muelle(o, v.obj[i], rig, fre, dt);
        v.P[i] = o.x;
        v.vel[i] = o.v;
      }
      if (Math.hypot(v.P[0] - v.obj[0], v.P[1] - v.obj[1]) < 0.9 && Math.hypot(v.vel[0], v.vel[1]) < 14) acabarVuelta(v.completa);
      return;
    }
    let obj, ritmo;
    if (v.modo === 'arrastre') {
      obj = v.agarre;
      ritmo = 30;
    } else {
      const u = limitar((ahora - v.t0) / v.dur, 0, 1), e = cubica(u);
      obj = [pw - 2 * pw * e, v.yc + dentro * Math.sin(Math.PI * e) * ph * 0.17];
      ritmo = 24;
      if (u >= 1 && Math.hypot(v.P[0] - fin[0], v.P[1] - fin[1]) < 1.2) { acabarVuelta(true); return; }
    }
    obj = sujetar(obj, v.yc);
    const l = 1 - Math.exp(-dt * ritmo);
    v.P[0] += (obj[0] - v.P[0]) * l;
    v.P[1] += (obj[1] - v.P[1]) * l;
  }

  function pintarVuelta() {
    const dir = v.dir, q = luzQ;
    limpiarLuz();
    const yace = porta[dir > 0 ? 2 * v.de + 1 : 2 * v.de];   // la página que se levanta
    const solapa = porta[dir > 0 ? 2 * v.a : 2 * v.a + 1];   // la cara que aparece al doblar
    if (!yace || !solapa) return;
    const p = sujetar(v.P, v.yc);
    const C = [pw, v.yc];
    const dx = C[0] - p[0], dy = C[1] - p[1];
    const dist = Math.hypot(dx, dy);
    const rect = [[0, 0], [pw, 0], [pw, ph], [0, ph]];
    let n, M, K, R;
    if (dist >= 0.6) {
      n = [dx / dist, dy / dist];
      M = [(C[0] + p[0]) / 2, (C[1] + p[1]) / 2];
      K = recortar(rect, M, n, 1);
      R = recortar(rect, M, n, -1);
    }
    if (dist < 0.6 || R.length < 3) {
      yace.style.clipPath = '';
      solapa.style.visibility = 'hidden';
      v.avance = 0;
      return;
    }
    v.avance = area(R) / (pw * ph);

    // La página que se levanta se recorta por el doblez
    yace.style.clipPath = poligono(K.map((c) => (dir > 0 ? c : [pw - c[0], c[1]])));

    // La solapa es la otra cara de la hoja: la misma página real, girada y recortada
    const nM = n[0] * M[0] + n[1] * M[1];
    const a11 = 1 - 2 * n[0] * n[0], a12 = -2 * n[0] * n[1], a22 = 1 - 2 * n[1] * n[1];
    const mt = dir > 0
      ? [-a11, -a12, a12, a22, a11 * pw + 2 * nM * n[0], a12 * pw + 2 * nM * n[1]]
      : [-a11, a12, -a12, a22, -2 * nM * n[0], 2 * nM * n[1]];
    solapa.style.transform = 'matrix(' + mt.map((x) => x.toFixed(5)).join(',') + ')';
    solapa.style.clipPath = poligono(R.map((c) => (dir > 0 ? [pw - c[0], c[1]] : c)));
    solapa.style.visibility = 'visible';

    // Luces y sombras, en las mismas coordenadas (reflejadas si se pasa hacia atrás)
    ctx.setTransform(q * dir, 0, 0, q, q * (pad + bw), q * (pad + mv));
    const reflejar = (c) => {
      const d = c[0] * n[0] + c[1] * n[1] - nM;
      return [c[0] - 2 * d * n[0], c[1] - 2 * d * n[1]];
    };
    const F = R.map(reflejar);
    let queda = 0;
    for (const c of rect) queda = Math.max(queda, nM - (c[0] * n[0] + c[1] * n[1]));
    const prof = Math.min(dist / 2, queda * 1.25 + 4);
    const r = limitar(prof * 0.085, 1, 13);                // radio aparente de la curva
    const Mr = [M[0] + n[0] * r, M[1] + n[1] * r];
    const banda = recortar(recortar(rect, Mr, n, 1), [M[0] - n[0] * 1.2, M[1] - n[1] * 1.2], n, -1);
    const resto = recortar(R, Mr, n, -1);

    // 1 · Sombra de la hoja levantada sobre la página de abajo
    if (resto.length >= 3) {
      const S = limitar(prof * 0.7, 10, pw * 0.42);
      const g = ctx.createLinearGradient(Mr[0], Mr[1], Mr[0] + n[0] * S, Mr[1] + n[1] * S);
      g.addColorStop(0, 'rgba(46, 34, 10, 0.32)');
      g.addColorStop(0.3, 'rgba(46, 34, 10, 0.12)');
      g.addColorStop(1, 'rgba(46, 34, 10, 0)');
      ctx.beginPath();
      trazar(resto);
      ctx.fillStyle = g;
      ctx.fill();
    }

    // 2 · Sombra de la solapa sobre lo que tiene debajo (todo menos la propia solapa)
    const libroEntero = [[-bw, -mv], [bw, -mv], [bw, ph + mv], [-bw, ph + mv]];
    const lado = recortar(libroEntero, M, n, 1);
    if (lado.length >= 3) {
      ctx.save();
      ctx.beginPath();
      trazar(lado);
      trazar(F);
      ctx.clip('evenodd');
      const lejos = limitar(prof * 0.07, 1, 16);
      ctx.shadowColor = 'rgba(46, 34, 10, 0.36)';
      ctx.shadowBlur = limitar(prof * 0.2, 3, 40) * q;
      ctx.shadowOffsetX = -n[0] * lejos * q * dir;
      ctx.shadowOffsetY = (-n[1] * lejos + lejos * 0.4) * q;
      ctx.beginPath();
      trazar(F);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    }

    // 3 · Curva del papel junto al doblez
    if (banda.length >= 3) {
      const gb = ctx.createLinearGradient(Mr[0], Mr[1], M[0], M[1]);
      gb.addColorStop(0, '#b5aa95');
      gb.addColorStop(0.45, fis.cantoHex || '#e9e4d8');
      gb.addColorStop(1, fis.papelHex || '#fbf8f1');
      ctx.beginPath();
      trazar(banda);
      ctx.fillStyle = gb;
      ctx.fill();
    }

    // 4 · Luz sobre la solapa: sombra en la curva, brillo y un velo leve hasta el borde
    const G = limitar(prof * 0.95, 20, pw * 0.7);
    const todo = r + G;
    const en = (d) => limitar((r - d) / todo, 0, 1);
    const gl = ctx.createLinearGradient(Mr[0], Mr[1], M[0] - n[0] * G, M[1] - n[1] * G);
    gl.addColorStop(en(r), 'rgba(46, 34, 10, 0)');
    gl.addColorStop(en(0), 'rgba(46, 34, 10, 0.2)');
    gl.addColorStop(en(-r * 0.7), 'rgba(46, 34, 10, 0.05)');
    gl.addColorStop(en(-r * 1.7 - G * 0.05), 'rgba(255, 255, 255, 0.42)');
    gl.addColorStop(en(-G * 0.45), 'rgba(46, 34, 10, 0.05)');
    gl.addColorStop(1, 'rgba(46, 34, 10, 0.025)');
    ctx.beginPath();
    trazar(F);
    ctx.fillStyle = gl;
    ctx.fill();

    // 5 · Canto del papel
    ctx.lineWidth = 1 / q;
    ctx.strokeStyle = 'rgba(46, 34, 10, 0.22)';
    ctx.beginPath();
    trazar(F);
    ctx.stroke();
  }

  /* ---------- Bucle ---------- */

  function terminarAnim() {
    if (!anim) return;
    const { res } = anim;
    anim = null;
    res();
  }

  function terminarApertura() {
    if (!apAnim) return;
    const x = apAnim;
    apAnim = null;
    ap = x.a;
    x.fin();
  }

  function bucle(ahora) {
    raf = 0;
    if (!vivo) return;
    const dt = Math.min((ahora - ultimo) / 1000, 0.05);
    ultimo = ahora;
    let sigue = false;
    if (anim) {
      t = limitar((ahora - anim.t0) / duracion, 0, 1);
      sigue = true;
      if (t >= 1) terminarAnim();
    }
    if (apAnim) {
      const u = limitar((ahora - apAnim.t0) / apAnim.dur, 0, 1);
      ap = mezcla(apAnim.de, apAnim.a, cubica(u));
      sigue = true;
      if (u >= 1) terminarApertura();
    }
    // Compensación de cambios de tamaño y de sitio: se desvanece sola
    if (flip.dx || flip.dy || flip.s !== 1) {
      const c = Math.exp(-dt * 7);
      flip.dx *= c;
      flip.dy *= c;
      flip.s = 1 + (flip.s - 1) * c;
      if (Math.abs(flip.dx) < 0.3 && Math.abs(flip.dy) < 0.3 && Math.abs(flip.s - 1) < 0.0015) {
        flip.dx = flip.dy = 0;
        flip.s = 1;
      } else sigue = true;
    }
    // La agenda cerrada sigue al puntero con suavidad
    const sigueAlPuntero = t >= 1 && !abierta;
    const mx = sigueAlPuntero ? objX : 0, my = sigueAlPuntero ? objY : 0;
    const l = 1 - Math.exp(-dt * 5);
    incX += (mx - incX) * l;
    incY += (my - incY) * l;
    if (Math.abs(mx - incX) > 0.002 || Math.abs(my - incY) > 0.002) sigue = true;
    const objImp = sigueAlPuntero ? impulsoObj : 0;
    const li = 1 - Math.exp(-dt * 5.5);
    impulsoGiro += (objImp - impulsoGiro) * li;
    if (Math.abs(objImp - impulsoGiro) > 0.04) sigue = true;
    else impulsoGiro = objImp;
    if (v) pasoVuelta(dt, ahora);
    if (v) {
      // el canto de páginas pasa de un lado al otro con la hoja
      const reparto = (k) => (total > 1 ? k / (total - 1) : 0);
      fBloque = mezcla(reparto(v.de), reparto(v.a), v.avance);
      sigue = true;
    }
    poner();
    if (v) pintarVuelta();
    if (sigue) pedir();
  }

  function pedir() {
    if (!raf && vivo) {
      raf = requestAnimationFrame((a) => { if (!ultimo || a - ultimo > 200) ultimo = a - 16; bucle(a); });
    }
  }

  /* ---------- Abrir, cerrar y pasar ---------- */

  const interactiva = () => vivo && abierta && ap >= 1 && !apAnim;
  const puedePasar = (dir) => (dir > 0 ? pliego < total - 1 : pliego > 0);

  function animarApertura(a, dur, fin) {
    if (apAnim) { const x = apAnim; apAnim = null; x.fin(true); }
    if (quieto.matches || dur <= 0) { ap = a; fin(); poner(); return; }
    apAnim = { de: ap, a, t0: performance.now(), dur, fin };
    pedir();
  }

  function desplegar() {
    return new Promise((res) => {
      animarApertura(1, 1100, (cortada) => {
        if (!cortada && abierta) {
          colocar();
          escena.setAttribute('data-abierta', '');
          poner();
          avisar();
        }
        res(!cortada);
      });
    });
  }

  function abrirCon(dadas) {
    terminarAnim();
    t = 1;
    pliego = 0;
    tomarPaginas(dadas);
    if (!total) { soltarPaginas(); poner(); return Promise.resolve(false); }
    sincronizarVentana(0);
    abierta = true;
    escena.setAttribute('data-hojeo', '');
    // La primera página viaja en el interior de la tapa mientras esta se abre
    for (let i = 0; i < porta.length; i++) papel(i, i === 1 ? 'der' : null);
    const p0 = porta[0];
    p0._oculto = false;
    p0.style.transform = '';
    p0.style.clipPath = '';
    p0.style.visibility = 'visible';
    guarda.append(p0);
    fBloque = 0;
    zonaDer.hidden = total < 2;
    // Primero se avisa: quien escucha da sitio a la agenda abierta. Así se mide una sola vez,
    // ya con ese sitio, y el cambio de tamaño y de lugar lo absorbe la compensación de medir().
    avisar();
    medir();
    poner();
    return desplegar();
  }

  function abrir() {
    if (!hojeable || !vivo) return Promise.resolve(false);
    if (abierta) {
      if (apAnim && apAnim.a === 1) {                        // ya se está abriendo
        return new Promise((res) => { const previo = apAnim.fin; apAnim.fin = (c) => { previo(c); res(!c); }; });
      }
      if (ap < 1) return desplegar();                        // se estaba cerrando o quedó a medias
      return Promise.resolve(true);
    }
    if (espera) return espera;
    const dadas = pedirPaginas();
    if (dadas && typeof dadas.then === 'function') {         // las páginas se están preparando
      const mio = turno;
      espera = Promise.resolve(dadas).then(
        (lista) => { espera = null; return vivo && !abierta && mio === turno ? abrirCon(lista) : false; },
        (e) => { espera = null; console.error(e); return false; }
      );
      return espera;
    }
    return abrirCon(dadas);
  }

  function cerrarDeGolpe() {
    if (!abierta && !apAnim) return;
    if (v) { const x = v; v = null; x.res.forEach((r) => r(false)); }
    if (apAnim) { const x = apAnim; apAnim = null; x.fin(true); }
    ap = 0;
    abierta = false;
    pliego = 0;
    fBloque = 0;
    toque = null;
    escena.removeAttribute('data-abierta');
    escena.removeAttribute('data-hojeo');
    limpiarLuz();
    soltarPaginas();
    medir();
    poner();
    avisar();
  }

  function cerrar() {
    if (!abierta) return Promise.resolve(false);
    if (apAnim && apAnim.a === 0) return new Promise((res) => { const previo = apAnim.fin; apAnim.fin = (c) => { previo(c); res(!c); }; });
    const plegar = () => new Promise((res) => {
      if (!abierta) { res(false); return; }
      escena.removeAttribute('data-abierta');
      limpiarLuz();
      for (let i = 0; i < porta.length; i++) papel(i, i === 1 ? 'der' : null);
      const p0 = porta[0];
      if (p0) { p0._oculto = false; p0.style.transform = ''; p0.style.clipPath = ''; p0.style.visibility = 'visible'; guarda.append(p0); }
      fBloque = 0;
      animarApertura(0, 950, (cortada) => {
        if (!cortada) {
          abierta = false;
          escena.removeAttribute('data-hojeo');
          soltarPaginas();
          medir();
          poner();
          avisar();
          pedir();
        }
        res(!cortada);
      });
    });
    asentar();
    if (ap < 1 || pliego === 0 || quieto.matches) { pliego = 0; return plegar(); }
    // Primero vuelve al primer pliego y después cierra la tapa
    return irAPliego(0, 520).then(plegar);
  }

  function irAPliego(n, dur = 760) {
    if (!abierta || ap < 1 || !total) return Promise.resolve(false);
    n = limitar(Math.round(Number(n) || 0), 0, total - 1);
    asentar();
    if (n === pliego) return Promise.resolve(false);
    if (quieto.matches) {
      pliego = n;
      colocar();
      poner();
      avisar();
      return Promise.resolve(true);
    }
    return new Promise((res) => {
      const x = empezarVuelta(n > pliego ? 1 : -1, n, 'auto', ph);
      x.dur = dur;
      x.res.push(res);
    });
  }

  function pasar(dir) {
    const paso = dir < 0 ? -1 : 1;
    const base = v && (v.modo === 'auto' || (v.modo === 'suelta' && v.completa)) ? v.a : pliego;
    return irAPliego(base + paso);
  }

  /* ---------- Puntero y teclado ---------- */

  // Posición del puntero respecto al lomo (x) y al borde superior de la página (y)
  function aLibro(e) {
    const r = vuelo.getBoundingClientRect();
    if (!r.width || !r.height) return [0, 0];
    return [((e.clientX - r.left) / r.width) * 2 * bw - bw, ((e.clientY - r.top) / r.height) * bh - mv];
  }

  function bajar(e, dir) {
    if (!interactiva() || (e.button !== undefined && e.button !== 0)) return;
    const zona = dir > 0 ? zonaDer : zonaIzq;
    try { zona.setPointerCapture(e.pointerId); } catch (err) { /* sin captura */ }
    if (escena.focus) escena.focus({ preventScroll: true });
    toque = { dir, id: e.pointerId, x: e.clientX, y: e.clientY, movido: false };
    if (quieto.matches) return;
    asentar();                                             // una hoja en el aire se asienta
    if (!puedePasar(dir)) return;
    const [x, y] = aLibro(e);
    empezarVuelta(dir, pliego + dir, 'arrastre', y < ph / 2 ? 0 : ph);
    v.id = e.pointerId;
    v.s0 = [x * dir, y];
    v.P0 = v.P.slice();
    v.agarre = v.P.slice();
    v.velP = [0, 0];
    v.tUlt = performance.now();
    pedir();
  }

  function mover(e, dir) {
    if (toque && e.pointerId === toque.id && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 6) toque.movido = true;
    if (!v || v.modo !== 'arrastre' || v.id !== e.pointerId) return;
    const [x, y] = aLibro(e);
    const nuevo = [v.P0[0] + (x * dir - v.s0[0]), v.P0[1] + (y - v.s0[1])];
    const ahora = performance.now();
    const dtm = Math.max(1, ahora - v.tUlt);
    v.velP = [mezcla(v.velP[0], (nuevo[0] - v.agarre[0]) / dtm, 0.5), mezcla(v.velP[1], (nuevo[1] - v.agarre[1]) / dtm, 0.5)];
    v.tUlt = ahora;
    v.agarre = nuevo;
    pedir();
  }

  function soltar(e, dir, cancelado) {
    const tq = toque;
    if (!tq || e.pointerId !== tq.id) return;
    toque = null;
    if (!tq.movido && !cancelado) {                        // toque sin arrastrar
      if (dir < 0 && pliego === 0) { if (v) acabarVuelta(false); cerrar(); return; }
      if (quieto.matches) { pasar(dir); return; }
      if (v && v.modo === 'arrastre') { v.modo = 'auto'; v.t0 = performance.now(); v.dur = 720; pedir(); }
      return;
    }
    if (!v || v.modo !== 'arrastre') return;
    const p = sujetar(v.P, v.yc);
    const completa = !cancelado && (p[0] < pw * 0.12 || v.velP[0] < -0.5);
    v.modo = 'suelta';
    v.completa = completa;
    v.obj = completa ? [-pw, v.yc] : [pw, v.yc];
    v.vel = [v.velP[0] * 1000, v.velP[1] * 1000];
    pedir();
  }

  const corte = new AbortController();
  const escucha = { signal: corte.signal };
  for (const [zona, dir] of [[zonaDer, 1], [zonaIzq, -1]]) {
    zona.addEventListener('pointerdown', (e) => bajar(e, dir), escucha);
    zona.addEventListener('pointermove', (e) => mover(e, dir), escucha);
    zona.addEventListener('pointerup', (e) => soltar(e, dir, false), escucha);
    zona.addEventListener('pointercancel', (e) => soltar(e, dir, true), escucha);
  }

  // El contorno de foco solo se enseña cuando el foco llega con el teclado
  let conTeclado = false;
  window.addEventListener('keydown', () => { conTeclado = true; }, { capture: true, passive: true, signal: corte.signal });
  window.addEventListener('pointerdown', () => { conTeclado = false; }, { capture: true, passive: true, signal: corte.signal });
  escena.addEventListener('focus', () => { escena.toggleAttribute('data-foco', conTeclado); }, escucha);
  escena.addEventListener('blur', () => { escena.removeAttribute('data-foco'); }, escucha);

  // Con la agenda cerrada, un toque en la tapa la abre
  exterior.addEventListener('click', () => {
    if (!hojeable || t < 1 || abierta || anim) return;
    if (typeof opciones.alTocarTapa === 'function') opciones.alTocarTapa();
    else if (abrirAlTocar) abrir();
  }, escucha);

  escena.addEventListener('keydown', (e) => {
    if (!hojeable || e.altKey || e.metaKey || e.ctrlKey) return;
    const el = e.target;
    if (el !== escena && el.closest && el.closest('input, textarea, select, [contenteditable]')) return;
    if (abierta && ap >= 1) {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); pasar(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); pasar(-1); }
      else if (e.key === 'Home') { e.preventDefault(); irAPliego(0); }
      else if (e.key === 'End') { e.preventDefault(); irAPliego(total - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); cerrar(); }
    } else if (!abierta && t >= 1 && el === escena && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (typeof opciones.alTocarTapa === 'function') opciones.alTocarTapa();
      else if (abrirAlTocar) abrir();
    }
  }, escucha);

  window.addEventListener('pointermove', (e) => {
    if (!presentada || quieto.matches) return;
    const r = contenedor.getBoundingClientRect();
    if (!r.width || !r.height) return;
    objX = limitar((e.clientX - (r.left + r.width / 2)) / (r.width * 0.75), -1, 1);
    objY = limitar((e.clientY - (r.top + r.height / 2)) / (r.height * 0.75), -1, 1);
    avivar();
    pedir();
  }, { passive: true, signal: corte.signal });

  const observador = 'ResizeObserver' in window ? new ResizeObserver(() => { medir(); poner(); pedir(); }) : null;
  if (observador) observador.observe(contenedor);

  medir();
  poner();

  function ladear(grados = 24, ms = 1150) {
    if (!vivo || abierta || quieto.matches) return;
    clearTimeout(relojImpulso);
    impulsoObj = limitar(Number(grados) || 0, -34, 42);
    avivar();
    pedir();
    relojImpulso = setTimeout(() => {
      impulsoObj = 0;
      if (vivo) pedir();
    }, ms);
  }

  return {
    // Arma la agenda de principio a fin. La promesa se resuelve al terminar
    // (también si otra llamada la interrumpe).
    reproducir() {
      turno++;
      terminarAnim();
      cerrarDeGolpe();
      if (quieto.matches) {
        t = 1;
        poner();
        return Promise.resolve();
      }
      t = 0;
      incX = incY = 0;
      impulsoGiro = impulsoObj = 0;
      poner();
      return new Promise((res) => {
        anim = { t0: performance.now(), res };
        pedir();
      });
    },

    // Coloca la escena en un punto 0…1 sin animar
    fijar(valor) {
      terminarAnim();
      const nuevo = limitar(Number(valor) || 0, 0, 1);
      if (nuevo < 1) { turno++; cerrarDeGolpe(); }
      t = nuevo;
      poner();
      pedir();
    },

    ladear,

    actualizar(cambios = {}) {
      if (!cambios || typeof cambios !== 'object') return;
      if (cambios.color) escena.style.setProperty('--pm-color', cambios.color);
      if (cambios.colorCubierta !== undefined) {
        if (cambios.colorCubierta) escena.style.setProperty('--pm-cubierta', cambios.colorCubierta);
        else escena.style.removeProperty('--pm-cubierta');
      }
      if (cambios.tintaLomo) escena.style.setProperty('--pm-lomo-tinta', cambios.tintaLomo);
      if (cambios.colorDetalle) escena.style.setProperty('--pm-detalle', cambios.colorDetalle);
      if (cambios.anilloHex) escena.style.setProperty('--pm-anillo-hex', cambios.anilloHex);

      let cambioGeo = false;
      if (cambios.encuadernacion && cambios.encuadernacion !== fis.encuadernacion) {
        fis.encuadernacion = cambios.encuadernacion;
        cambioGeo = true;
      }
      if (cambios.encuadernacion) escena.dataset.enc = fis.encuadernacion;
      if (cambios.anillo) { fis.anillo = cambios.anillo; escena.dataset.anillo = cambios.anillo; }
      if (cambios.acabado) { fis.acabado = cambios.acabado; escena.dataset.acabado = cambios.acabado; }
      if (cambios.estampado) { fis.estampado = cambios.estampado; escena.dataset.estampado = cambios.estampado; }
      if (cambios.esEstampada !== undefined) {
        fis.esEstampada = !!cambios.esEstampada;
        escena.toggleAttribute('data-estampada', fis.esEstampada);
      }
      if (cambios.papelHex) {
        fis.papelHex = cambios.papelHex;
        escena.style.setProperty('--pm-papel', cambios.papelHex);
      }
      if (cambios.cantoHex) {
        fis.cantoHex = cambios.cantoHex;
        escena.style.setProperty('--pm-canto', cambios.cantoHex);
      }
      if (cambios.fibra !== undefined) {
        fis.fibra = !!cambios.fibra;
        escena.toggleAttribute('data-fibra', fis.fibra);
      }
      if (cambios.cinta !== undefined) {
        fis.cinta = !!cambios.cinta;
        escena.toggleAttribute('data-cinta', fis.cinta);
      }
      if (cambios.elastico !== undefined) {
        fis.elastico = !!cambios.elastico;
        escena.toggleAttribute('data-elastico', fis.elastico);
      }
      if (cambios.tieneLomo !== undefined) {
        fis.tieneLomo = !!cambios.tieneLomo;
        escena.toggleAttribute('data-tiene-lomo', fis.tieneLomo);
      }
      if (cambios.lomoTexto !== undefined) {
        fis.lomoTexto = String(cambios.lomoTexto || '');
        lomoTextoEl.textContent = fis.tieneLomo ? fis.lomoTexto : '';
      }
      if (cambios.lamina !== undefined) {
        escena.toggleAttribute('data-lamina', !!cambios.lamina);
      }
      if (cambios.tacoMm != null && Math.abs(Number(cambios.tacoMm) - fis.tacoMm) > 0.05) {
        fis.tacoMm = Number(cambios.tacoMm);
        cambioGeo = true;
      }
      if (cambios.cejaMm != null && Number(cambios.cejaMm) !== fis.cejaMm) {
        fis.cejaMm = Number(cambios.cejaMm);
        cambioGeo = true;
      }
      if (cambios.radioMm != null && Number(cambios.radioMm) !== fis.radioMm) {
        fis.radioMm = Number(cambios.radioMm);
        cambioGeo = true;
      }
      if (cambioGeo) medir();
      poner();
      if (cambios.girar) ladear(typeof cambios.girar === 'number' ? cambios.girar : 24);
    },

    reiniciar() {
      turno++;
      clearTimeout(relojImpulso);
      terminarAnim();
      cerrarDeGolpe();
      t = 0;
      objX = objY = incX = incY = 0;
      impulsoGiro = impulsoObj = 0;
      poner();
    },

    // Hojear: solo si se entregó `paginas`
    abrir,
    cerrar,
    pasar,
    irAPliego: (n) => irAPliego(n),

    // fn({ abierta, pliego, total }); devuelve una función para dejar de escuchar
    alHojear(fn) {
      oyentes.add(fn);
      return () => oyentes.delete(fn);
    },

    // Vuelve a pedir las páginas (por si cambió el contenido o el número de páginas)
    refrescarPaginas() {
      if (!abierta) return;
      const aplicar = (dadas) => {
        if (!vivo || !abierta) return;
        if (v) acabarVuelta(false);
        const enGuarda = porta[0] && porta[0].parentNode === guarda;
        tomarPaginas(dadas);
        if (!total) { cerrarDeGolpe(); return; }
        sincronizarVentana(pliego);
        if (enGuarda || ap < 1) {
          for (let i = 0; i < porta.length; i++) papel(i, i === 1 ? 'der' : null);
          const p0 = porta[0];
          p0._oculto = false;
          p0.style.transform = '';
          p0.style.visibility = 'visible';
          guarda.append(p0);
        } else colocar();
        poner();
        avisar();
      };
      const dadas = pedirPaginas();
      if (dadas && typeof dadas.then === 'function') Promise.resolve(dadas).then(aplicar, (e) => console.error(e));
      else aplicar(dadas);
    },

    estado() { return { t, presentada, ancho: bw, abierta, pliego, total }; },

    // Para capturas y pruebas: deja la tapa a medio abrir (0 cerrada … 1 abierta), sin animar
    _apertura(valor) {
      if (!abierta) return;
      if (apAnim) { const x = apAnim; apAnim = null; x.fin(true); }
      ap = limitar(Number(valor) || 0, 0, 0.999);
      poner();
    },

    destruir() {
      if (!vivo) return;
      turno++;
      clearTimeout(relojImpulso);
      clearTimeout(relojViva);
      terminarAnim();
      cerrarDeGolpe();
      vivo = false;
      cancelAnimationFrame(raf);
      corte.abort();
      oyentes.clear();
      if (observador) observador.disconnect();
      if (tapa && sitioTapa && sitioTapa.padre) sitioTapa.padre.insertBefore(tapa, sitioTapa.siguiente);
      escena.remove();
      contenedor.style.position = posicionPrevia;
    }
  };
}
