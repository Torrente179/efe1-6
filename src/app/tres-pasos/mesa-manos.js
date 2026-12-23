// Las manos sobre la mesa: agarrar, lanzar, escalar, girar, reencuadrar, el lazo, sacar piezas de la agenda,
// tirar del elástico y de la cinta, y la cámara (acercar y mover). Lo crea editor.js con crearManos(e).
//
// Tres reglas que explican todo lo demás:
//  1. Mientras la mano manda, la pieza va con ella sin resorte. El resorte solo lleva lo que la mano soltó.
//  2. El diseño recibe el destino en cuanto se suelta; la animación solo lleva la vista hasta allí. Guardar,
//     deshacer o pasar al paso siguiente es correcto en cualquier instante.
//  3. En cada cuadro solo cambia `transform`. Los tamaños y sitios de verdad se escriben una vez, al soltar.
import { FISICA, reducido, crearMotor, resorte, conGoma, goma, crearMuestras, lanzamiento } from './mesa-fisica.js';
import { ventanaDe, zonaUtil, limitesVentana, estirarVentana, moverVentana, acercarVentana, sujetarVentana, redondearVentana, aEjesDelMarco, pppVentana } from './encuadre.js';

const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const RAD = Math.PI / 180;
const ZMIN = 0.5;
const ZMAX = 6;
const angulo = (g) => ((g + 540) % 360) - 180;

export function crearManos(e) {
  const { S, raiz, escenario, mesa, cajaSup, superficieEl, capaEl, marco, grados, guiaV, guiaH, lazo, roce, nodos, lista, porId } = e;
  const motor = crearMotor();
  const limpiezas = [];
  const oir = (obj, tipo, fn, opc) => { obj.addEventListener(tipo, fn, opc); limpiezas.push(() => obj.removeEventListener(tipo, fn, opc)); };
  const crear = (clase, padre) => { const n = document.createElement('div'); n.className = clase; padre.append(n); return n; };
  // Lo que se saca de la agenda va en esta capa, que no se corta en el borde de la tapa
  const viajera = crear('ed-viajera', cajaSup);
  const chapa = crear('ed-chapa', cajaSup);
  chapa.hidden = true;
  const vibrar = (ms) => { if (g && g.tactil && navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* sin vibración */ } } };

  let g = null;            // gesto en curso
  const dedos = new Map(); // dedos apoyados
  let centro = [0, 0];     // centro de la agenda en la ventana cuando no está movida

  // ---------- Coordenadas ----------
  // Se lee el sitio de la agenda una vez por gesto; después, de la ventana a la agenda va por cuentas
  function anclar() {
    const r = superficieEl.getBoundingClientRect();
    centro = [r.left + r.width / 2 - S.pan[0], r.top + r.height / 2 - S.pan[1]];
  }
  const escalaVista = () => S.zoom / S.zl;
  const aAgenda = (x, y) => { const k = escalaVista(); return [(x - centro[0] - S.pan[0]) / k + S.W / 2, (y - centro[1] - S.pan[1]) / k + S.H / 2]; };

  // ---------- Piezas en movimiento ----------
  const vivas = new Map();
  const quietoEn = (p) => p.X.quieto(0.3, 6) && p.Y.quieto(0.3, 6) && p.E.quieto(0.001, 0.02) && p.I.quieto(0.05, 2) && p.G.quieto(0.05, 2);
  const tareaPiezas = {
    paso(dt) {
      let viva = false;
      for (const p of vivas.values()) {
        if (p.mano) continue;       // la lleva su gesto
        p.t += dt;
        for (const r of [p.X, p.Y, p.E, p.I, p.G]) r.paso(dt);
        if (p.t > 1.2 || quietoEn(p)) p.fin = true; else viva = true;
      }
      return viva;
    },
    pintar() {
      for (const p of [...vivas.values()]) if (!p.mano) { if (p.fin) posar(p); else pintarPieza(p); }
      seguirMarco();
    },
    acabar() { for (const p of [...vivas.values()]) if (!p.mano) posar(p); reposo(); }
  };

  /** Cuánto pesa lo que se agarra. Una pieza grande sube una clase. */
  function claseDe(els) {
    const C = FISICA.clases;
    const orden = [C.ligera, C.media, C.pesada];
    let i = els.length >= 4 || els.some((x) => x.tipo === 'modulo') ? 2 : els.length > 1 || !['texto', 'versiculo', 'forma'].includes(els[0].tipo) ? 1 : 0;
    const el = els[0];
    const area = els.length === 1 ? (el.w * (el.h != null ? el.h : (nodos.get(el.id)?.offsetHeight || 0) / S.W)) / (S.H / S.W) : 0;
    if (area >= 0.45) i = Math.min(2, i + 1);
    return { ...orden[i], grande: area >= 0.45 };
  }

  function tomar(el, clase) {
    const n = nodos.get(el.id);
    if (!n) return null;
    let p = vivas.get(el.id);
    if (!p) {
      const x = el.x * S.W;
      const y = el.y * S.H;
      p = { id: el.id, n, bx: x, by: y, X: resorte(clase.asentar, x), Y: resorte(clase.asentar, y), E: resorte(clase.levantar, 1), I: resorte(FISICA.inclinar, 0), G: resorte(FISICA.deshacer, 0), filtro: null };
      vivas.set(el.id, p);
      n.style.willChange = 'transform';
    }
    base(p, el);
    p.clase = clase; p.mano = false; p.fin = false; p.t = 0;
    motor.poner(tareaPiezas);
    return p;
  }
  const base = (p, el) => { p.rot = el.rot || 0; p.vx = el.vx ? -1 : 1; p.vy = el.vy ? -1 : 1; };
  function pintarPieza(p) {
    p.n.style.transform = `translate3d(${(p.X.x - p.bx).toFixed(2)}px, ${(p.Y.x - p.by).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${(p.rot + p.G.x + p.I.x).toFixed(3)}deg) scale(${(p.E.x * p.vx).toFixed(4)}, ${(p.E.x * p.vy).toFixed(4)})`;
  }
  /** La pieza llegó: queda como la pinta el editor, sin rastro de la animación. */
  function posar(p) {
    vivas.delete(p.id);
    bajar(p);
    p.n.style.willChange = '';
    const el = porId(p.id);
    if (p.n.parentNode === viajera) capaEl.append(p.n);
    if (el) e.colocar(p.n, el);
  }
  function levantar(p) {
    if (p.filtro != null || p.clase.grande || e.ctx().estampa || reducido()) return;
    p.filtro = p.n.style.filter;
    p.n.style.filter = `${p.filtro} drop-shadow(calc(var(--luz-x) * 5px) calc(var(--luz-y) * 11px) 10px rgba(var(--fis-sombra), 0.32))`;
  }
  function bajar(p) { if (p.filtro != null) { p.n.style.filter = p.filtro; p.filtro = null; } }

  // El sitio de una pieza cambió en la página (render, soltar): la postura que se ve no salta
  function rebasar(el) {
    const p = vivas.get(el.id);
    if (!p) return;
    p.bx = el.x * S.W;
    p.by = el.y * S.H;
    base(p, el);
    if (!p.mano) { p.X.meta = p.bx; p.Y.meta = p.by; }
    pintarPieza(p);
  }

  /** Lleva la vista de donde estaba a donde dice el diseño. `antes`: Map id → { x, y, esc, rot } en px. */
  function viajar(antes, ritmo = FISICA.deshacer) {
    if (reducido()) return;
    let algo = false;
    for (const [id, a] of antes) {
      const el = porId(id);
      if (!el || !nodos.get(id)) continue;
      const x = el.x * S.W;
      const y = el.y * S.H;
      const giro = angulo((a.rot || 0) - (el.rot || 0));
      if (Math.abs(a.x - x) < 0.3 && Math.abs(a.y - y) < 0.3 && Math.abs((a.esc || 1) - 1) < 0.001 && Math.abs(giro) < 0.05) continue;
      const p = tomar(el, { ...FISICA.clases.media, asentar: ritmo });
      if (!p) continue;
      p.bx = x; p.by = y;
      p.X.fijar(ritmo).poner(a.x); p.X.meta = x;
      p.Y.fijar(ritmo).poner(a.y); p.Y.meta = y;
      p.E.fijar(ritmo).poner(a.esc || 1); p.E.meta = 1;
      p.G.fijar(ritmo).poner(giro); p.G.meta = 0;
      p.I.poner(0); p.I.meta = 0;
      pintarPieza(p);
      algo = true;
    }
    if (algo) { enMovimiento(true); fijarMarco(); seguirMarco(); }
  }
  /** Postura que se ve ahora de unas piezas, para llevarlas luego con viajar(). */
  function posturas(els) {
    const m = new Map();
    for (const el of els) { const p = vivas.get(el.id); m.set(el.id, p ? { x: p.X.x, y: p.Y.x, esc: p.E.x, rot: p.rot + p.G.x } : { x: el.x * S.W, y: el.y * S.H, esc: 1, rot: el.rot || 0 }); }
    return m;
  }

  // El marco de la selección acompaña a la pieza con su propio transform
  let mx = 0; let my = 0;
  const fijarMarco = () => { e.pintarMarco(); mx = parseFloat(marco.style.left) || 0; my = parseFloat(marco.style.top) || 0; };
  function seguirMarco() {
    if (!S.sel.length || marco.hidden) return;
    const p = vivas.get(S.sel[0]);
    if (!p || (g && g.marcoPropio)) return;
    if (S.sel.length === 1) marco.style.transform = `translate3d(${(p.X.x - mx).toFixed(2)}px, ${(p.Y.x - my).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${(p.rot + p.G.x + p.I.x).toFixed(3)}deg) scale(${p.E.x.toFixed(4)})`;
    else if (S.sel.every((id) => vivas.has(id))) marco.style.transform = `translate3d(${(p.X.x - (p.mano ? p.x0 : p.bx)).toFixed(2)}px, ${(p.Y.x - (p.mano ? p.y0 : p.by)).toFixed(2)}px, 0) translate(-50%, -50%)`;
  }
  const enMovimiento = (si) => raiz.classList.toggle('ed-moviendo', si);
  function reposo() {
    if (g && g.en) return;
    enMovimiento(false);
    marco.classList.remove('ed-marco-fuera');
    e.alReposar();
  }

  // ---------- Imán ----------
  // La diferencia entre la mano y la línea la recorre un resorte: en el marco de la línea si está enganchado
  // y en el de la mano si está suelto. `v` es siempre lo que se ve.
  function crearIman(entra, sale, fino = 0.05) {
    const s = resorte(FISICA.imanSale, 0, 0);
    let fijo = null;
    const im = {
      v: 0,
      get linea() { return fijo; },
      partir(desde, mano) { fijo = null; im.v = desde; s.fijar(FISICA.imanSale).poner(desde - mano); },
      /** `mano`: valor libre; `buscar(mano, radio)` → { meta, linea } o null. Devuelve si sigue moviéndose. */
      paso(mano, buscar, dt) {
        const cerca = buscar ? buscar(mano, fijo ? sale : entra) : null;
        if (cerca && (!fijo || Math.abs(cerca.meta - fijo.meta) > 0.01)) {
          if (!fijo || Math.abs(cerca.meta - mano) + 1 < Math.abs(fijo.meta - mano)) { fijo = cerca; s.fijar(FISICA.imanEntra).poner(im.v - fijo.meta, 0); vibrar(5); }
        }
        if (fijo && (!buscar || Math.abs(fijo.meta - mano) > sale)) { fijo = null; s.fijar(FISICA.imanSale).poner(im.v - mano, 0); }
        if (reducido()) s.poner(0); else s.paso(dt);
        const ref = fijo ? fijo.meta : mano;
        im.v = ref + s.x;
        return Math.abs(s.x) > fino || Math.abs(s.v) > fino * 80;
      }
    };
    return im;
  }
  // Línea más cercana a los bordes o al centro de una caja que se desplaza
  // `largo`: lado de la agenda. Una línea que dejaría el centro de la pieza fuera no llama
  const buscadorDe = (a, b, lineas, largo) => (d, radio) => {
    let mejor = null;
    const c = (a + b) / 2;
    for (const v of [a, c, b]) for (const l of lineas) {
      const falta = l.v - v - d;
      if (c + l.v - v < Math.min(0, c) || c + l.v - v > Math.max(largo, c)) continue;
      if (Math.abs(falta) <= radio && (!mejor || Math.abs(falta) + l.peso < mejor.f)) mejor = { meta: l.v - v, linea: l, f: Math.abs(falta) + l.peso };
    }
    return mejor;
  };
  function pintarGuias(lx, ly) {
    for (const [n, l, eje] of [[guiaV, lx, 'X'], [guiaH, ly, 'Y']]) {
      n.hidden = !l;
      if (!l) continue;
      n.style.transform = `translate${eje}(${l.v.toFixed(1)}px)`;
      if (n.dataset.nombre !== l.nombre) n.dataset.nombre = l.nombre;
    }
  }

  // ---------- Gestos ----------
  function empezar(ev, G) {
    g = { id: ev.pointerId, tactil: ev.pointerType === 'touch', x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, libre: ev.ctrlKey || ev.metaKey, muestras: crearMuestras(), en: false, umbral: ev.pointerType === 'touch' ? 6 : 3, ...G };
    g.muestras.anotar(ev);
    g.tarea = { enMano: true, paso: (dt) => (G.cuadro ? G.cuadro(dt) : false), pintar: () => G.pinta && G.pinta() };
  }
  function alMover(ev) {
    if (dedos.has(ev.pointerId)) dedos.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (!g || (g.dos ? !dedos.has(ev.pointerId) : ev.pointerId !== g.id)) return;
    if (!g.dos) { g.x = ev.clientX; g.y = ev.clientY; g.libre = ev.ctrlKey || ev.metaKey; g.muestras.anotar(ev); }
    if (!g.en) {
      if (Math.hypot(g.x - g.x0, g.y - g.y0) < g.umbral) return;
      clearTimeout(g.largo);
      if (!arrancar(ev)) return;
    }
    motor.despertar();
  }
  function arrancar(ev) {
    const G = g;
    if (G.arranca && G.arranca(ev) === false) { if (g === G) g = null; enMovimiento(vivas.size > 0); return false; }
    // Desde aquí el puntero es de la mesa, aunque la pieza cambie de capa a medio gesto
    if (!G.dos) { try { mesa.setPointerCapture(G.id); } catch { /* el puntero ya se soltó */ } }
    G.en = true;
    motor.poner(G.tarea);
    return true;
  }
  function alSoltar(ev) {
    dedos.delete(ev.pointerId);
    if (!g) return;
    if (g.dos) { if (dedos.size < 2) cerrar(ev, ev.type === 'pointercancel'); return; }
    if (ev.pointerId === g.id) cerrar(ev, ev.type === 'pointercancel');
  }
  function cerrar(ev, anulado) {
    const G = g;
    clearTimeout(G.largo);
    if (G.en) {
      motor.quitar(G.tarea);
      if (anulado) G.anula?.(); else { G.cuadro?.(1 / 1000); G.suelta?.(ev, G.muestras.velocidad(ev.timeStamp)); }
      g = null;
      motor.despertar();
      if (!vivas.size) reposo();
    } else {
      g = null;
      if (!anulado) G.clic?.(ev);
      enMovimiento(vivas.size > 0);
    }
  }
  /** Corta el gesto en curso y devuelve las piezas a su sitio. */
  function anular() { if (g) cerrar(null, true); }

  // Mover una o varias piezas
  function gestoMover(ev, clic) {
    let els; let ini; let caja; let clase; let L; let r0; let armado = false; let sacado = false; let zona = null; let encima = false;
    const hx = crearIman(ev.pointerType === 'touch' ? 12 : 8, ev.pointerType === 'touch' ? 18 : 13);
    const hy = crearIman(ev.pointerType === 'touch' ? 12 : 8, ev.pointerType === 'touch' ? 18 : 13);
    const p0 = aAgenda(ev.clientX, ev.clientY);
    let mano = [0, 0];
    const G = {
      clic,
      arranca(ev2) {
        els = e.seleccion().filter((x) => !x.bloqueado && !x.oculto);
        if (!els.length) return false;
        if (ev2.altKey && !g.tactil) els = e.dejarCopia(els);
        e.antesDeMover();
        clase = claseDe(els);
        caja = e.aabbDe(els);
        const vistas = posturas(els);
        const dx0 = vistas.get(els[0].id).x - els[0].x * S.W;
        const dy0 = vistas.get(els[0].id).y - els[0].y * S.H;
        for (const k of ['x0', 'x1']) caja[k] += dx0;
        for (const k of ['y0', 'y1']) caja[k] += dy0;
        ini = els.map((el) => {
          const p = tomar(el, clase);
          p.mano = true;
          p.x0 = p.X.x; p.y0 = p.Y.x;
          p.E.fijar(clase.levantar); p.I.fijar(FISICA.inclinar);
          p.E.meta = els.length > 1 || reducido() ? 1 : 1 + Math.min(clase.escala, 12 / Math.max(20, caja.x1 - caja.x0, caja.y1 - caja.y0));
          levantar(p);
          return p;
        });
        fijarMarco();
        // Con varias, el marco sale de las posturas del modelo y sigue el desplazamiento
        r0 = els.length === 1 ? [p0[0] - ini[0].x0, p0[1] - ini[0].y0] : null;
        L = e.lineas(new Set(els.map((x) => x.id)), els.some((x) => x.tipo === 'modulo'));
        const [x, y] = aAgenda(g.x0, g.y0);
        mano = [x - p0[0], y - p0[1]];
        hx.partir(0, mano[0]); hy.partir(0, mano[1]);
        enMovimiento(true);
        if (g.tactil && S.estrecho) zona = e.zonaQuitar(els);
        return true;
      },
      cuadro(dt) {
        const [x, y] = aAgenda(g.x, g.y);
        const k = escalaVista();
        const [vx, vy] = g.muestras.velocidad(performance.now());
        const cx = (caja.x0 + caja.x1) / 2;
        const cy = (caja.y0 + caja.y1) / 2;
        // Sacar de la agenda: con ratón, 56 px por fuera del borde; con el dedo, sobre la zona de abajo
        const lejos = Math.max(-x, x - S.W, -y, y - S.H) * k;
        const antes = armado;
        armado = zona ? zona.contiene(g.x, g.y) : !g.tactil && lejos > (armado ? 36 : 56);
        if (armado !== antes) alArmar();
        // Con la mano fuera de la agenda la pieza va por encima de todo: el borde de la tapa no la corta
        if (encima !== (armado || lejos > 0)) { encima = armado || lejos > 0; subir(); }
        if (armado) mano = [x - p0[0], y - p0[1]];
        else mano = [conGoma(cx + x - p0[0], Math.min(0, cx), Math.max(S.W, cx), 90) - cx, conGoma(cy + y - p0[1], Math.min(0, cy), Math.max(S.H, cy), 90) - cy];
        const suelto = armado || g.libre || Math.hypot(vx, vy) > 900;
        let viva = hx.paso(mano[0], suelto ? null : buscadorDe(caja.x0, caja.x1, L.vx, S.W), dt);
        viva = hy.paso(mano[1], suelto ? null : buscadorDe(caja.y0, caja.y1, L.hy, S.H), dt) || viva;
        const inclina = els.length > 1 || reducido() || Math.abs(vx) < 120 ? 0 : limitar(vx * clase.inclina, -clase.tope, clase.tope);
        for (const p of ini) {
          p.I.meta = inclina;
          p.I.paso(dt); p.E.paso(dt); p.G.paso(dt);
          let X = p.x0 + hx.v;
          let Y = p.y0 + hy.v;
          if (r0) {
            // El punto agarrado sigue bajo el puntero aunque la pieza se incline o crezca
            const a = p.I.x * RAD;
            X += r0[0] - p.E.x * (r0[0] * Math.cos(a) - r0[1] * Math.sin(a));
            Y += r0[1] - p.E.x * (r0[0] * Math.sin(a) + r0[1] * Math.cos(a));
          }
          const vxA = dt > 0.002 ? (X - p.X.x) / dt : p.X.v;
          p.X.x = X; p.Y.x = Y; p.X.v = vxA;
          viva = viva || !p.I.quieto(0.05, 2) || !p.E.quieto(0.001, 0.02);
        }
        return viva || inclina !== 0;
      },
      pinta() {
        for (const p of ini) pintarPieza(p);
        seguirMarco();
        pintarGuias(hx.linea && hx.linea.linea, hy.linea && hy.linea.linea);
        if (armado && !zona) chapa.style.transform = `translate(${(caja.x0 + caja.x1) / 2 + hx.v}px, ${caja.y0 + hy.v - 34}px) translate(-50%, 0)`;
      },
      suelta(ev2, v) {
        pintarGuias(null, null);
        limpiarZona();
        if (armado) { sacado = true; sacar(ini, els); return; }
        const k = escalaVista();
        const tira = reducido() ? { dx: 0, dy: 0 } : lanzamiento([v[0] / k, v[1] / k], clase, 0.45 * S.W);
        const lanzada = tira.dx !== 0 || tira.dy !== 0;
        const [dx, sx] = destino(hx, tira.dx, caja.x0, caja.x1, S.W, L.vx, lanzada);
        const [dy, sy] = destino(hy, tira.dy, caja.y0, caja.y1, S.H, L.hy, lanzada);
        const w = (2 * Math.PI) / clase.asentar[0];
        els.forEach((el, i) => {
          const p = ini[i];
          p.mano = false; p.t = 0;
          el.x = limitar((p.x0 + dx) / S.W, -0.2, 1.2);
          el.y = limitar((p.y0 + dy) / S.H, -0.2, 1.2);
          e.colocar(p.n, el);
          p.bx = el.x * S.W; p.by = el.y * S.H;
          const vx0 = lanzada ? limitar(v[0] / k, -Math.abs(p.bx - p.X.x) * w, Math.abs(p.bx - p.X.x) * w) : 0;
          const vy0 = lanzada ? limitar(v[1] / k, -Math.abs(p.by - p.Y.x) * w, Math.abs(p.by - p.Y.x) * w) : 0;
          p.X.fijar(clase.asentar).poner(p.X.x, vx0); p.X.meta = p.bx;
          p.Y.fijar(clase.asentar).poner(p.Y.x, vy0); p.Y.meta = p.by;
          p.E.fijar(clase.asentar); p.E.meta = 1; p.I.meta = 0;
          if (reducido()) p.t = 9;
          pintarPieza(p);
        });
        if (sx || sy) e.decir(sx && sx.nombre === 'Centro' ? 'Centrado' : 'Encajado');
        fijarMarco();
        seguirMarco();
        motor.poner(tareaPiezas);
        e.anotar(300);
      },
      anula() {
        pintarGuias(null, null);
        limpiarZona();
        if (armado) { armado = false; alArmar(); }
        if (encima) { encima = false; subir(); }
        for (const p of ini) { p.mano = false; p.t = 0; p.X.fijar(clase.asentar); p.Y.fijar(clase.asentar); p.X.meta = p.bx; p.Y.meta = p.by; p.E.meta = 1; p.I.meta = 0; p.X.v = 0; }
        motor.poner(tareaPiezas);
      }
    };
    function subir() { for (const p of ini) { if (encima) viajera.append(p.n); else if (p.n.parentNode === viajera) capaEl.append(p.n); } }
    function limpiarZona() { if (zona) zona.quitar(); zona = null; }
    function alArmar() {
      if (zona) zona.armar(armado);
      for (const p of ini) {
        p.E.meta = armado ? 0.92 : 1;
      }
      if (!zona) { chapa.hidden = !armado; chapa.textContent = els.length > 1 ? `Suelta para quitar ${els.length} piezas` : 'Suelta para quitar'; }
      marco.classList.toggle('ed-marco-fuera', armado);
      if (armado) { hx.partir(hx.v, hx.v); hy.partir(hy.v, hy.v); }
      vibrar(5);
    }
    return G;
  }
  // Dónde acaba un eje al soltar: en la línea si está encajado; si no, en la mano más lo que resbale
  function destino(im, tiro, a, b, largo, lineas, lanzada) {
    if (im.linea) return [im.linea.meta, im.linea.linea];
    let d = im.v + tiro;
    if (lanzada) {
      const m = e.margenPx();
      // La inercia no saca la pieza de los márgenes, salvo que ya estuviera fuera o no quepa
      if (b - a <= largo - 2 * m) d = limitar(d, Math.min(im.v, m - a), Math.max(im.v, largo - m - b));
      const l = buscadorDe(a, b, lineas, largo)(d, 28);
      if (l) return [l.meta, l.linea];
    }
    const c = (a + b) / 2;
    return [limitar(c + d, Math.min(0, c), Math.max(largo, c)) - c, null];
  }

  // Se fue de la agenda: la pieza sigue la mano, se desvanece y sale de la lista
  function sacar(ps, els) {
    const k = 120 / Math.max(1, Math.hypot(ps[0].X.x - S.W / 2, ps[0].Y.x - S.H / 2));
    chapa.hidden = true;
    marco.classList.remove('ed-marco-fuera');
    for (const p of ps) {
      vivas.delete(p.id);
      nodos.delete(p.id);
      const copia = p.n;
      copia.style.pointerEvents = 'none';
      if (reducido()) { copia.remove(); continue; }
      const dx = (p.X.x - S.W / 2) * k;
      const dy = (p.Y.x - S.H / 2) * k;
      const a = copia.animate([{ opacity: 1 }, { opacity: 0, transform: `translate3d(${p.X.x - p.bx + dx}px, ${p.Y.x - p.by + dy}px, 0) translate(-50%, -50%) rotate(${p.rot}deg) scale(${0.86 * p.vx}, ${0.86 * p.vy})` }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
      const fuera = () => copia.remove();
      a.onfinish = fuera; a.oncancel = fuera;
    }
    enMovimiento(false);
    e.quitar(els.map((x) => x.id));
  }

  // Escala y giro comunes a las asas y a los dos dedos: todo respecto a un punto fijo A
  function iniciarTransformar(els) {
    const clase = FISICA.clases.media;
    return els.map((el) => { const p = tomar(el, clase); p.mano = true; p.X.x = el.x * S.W; p.Y.x = el.y * S.H; p.X.v = p.Y.v = 0; p.E.poner(1); p.I.poner(0); p.G.poner(0); return { p, x: p.X.x, y: p.Y.x, layout: el.tipo === 'modulo' }; });
  }
  function verTransformar(ini, A, s, giro, mov = [0, 0]) {
    const co = Math.cos(giro * RAD);
    const si = Math.sin(giro * RAD);
    for (const i of ini) {
      const dx = (i.x - A[0]) * s;
      const dy = (i.y - A[1]) * s;
      i.p.X.x = A[0] + mov[0] + dx * co - dy * si;
      i.p.Y.x = A[1] + mov[1] + dx * si + dy * co;
      i.p.E.x = s;
      i.p.G.x = giro;
    }
  }
  /** Escribe en el diseño lo que se ve y viste las piezas a su tamaño nuevo. */
  function escribirTransformar(ini, foto, A, s, giro, mov = [0, 0]) {
    e.transformar(foto, A, s, giro, mov);
    for (const i of ini) {
      const el = porId(i.p.id);
      const antes = i.p.E.x / s;
      if (!el) continue;
      e.colocar(i.p.n, el);
      e.vestir(el);
      i.p.bx = el.x * S.W; i.p.by = el.y * S.H;
      base(i.p, el);
      i.p.mano = false; i.p.t = 0;
      i.p.X.meta = i.p.bx; i.p.Y.meta = i.p.by;
      i.p.G.poner(0); i.p.G.meta = 0;
      i.p.E.fijar(FISICA.borde).poner(antes); i.p.E.meta = 1;
      pintarPieza(i.p);
    }
    fijarMarco();
    motor.poner(tareaPiezas);
    e.anotar(200);
  }
  function soltarSinCambio(ini) {
    for (const i of ini) { i.p.mano = false; i.p.t = 0; i.p.X.meta = i.p.bx; i.p.Y.meta = i.p.by; i.p.E.fijar(FISICA.borde); i.p.E.meta = 1; i.p.G.meta = 0; }
    motor.poner(tareaPiezas);
  }
  // El marco mientras se escala: su tamaño de verdad, para que el trazo no engorde
  function marcoA(cx, cy, w, h, rot) {
    const s = marco.style;
    s.width = w.toFixed(1) + 'px';
    s.height = h.toFixed(1) + 'px';
    s.transform = `translate3d(${(cx - mx).toFixed(2)}px, ${(cy - my).toFixed(2)}px, 0) translate(-50%, -50%) rotate(${rot.toFixed(2)}deg)`;
  }
  function cajaDe(els) {
    if (els.length === 1) { const c = e.cajaPx(els[0]); return { c: [c.cx, c.cy], w: c.wp, h: c.hp, rot: c.rot }; }
    const b = e.aabbDe(els);
    return { c: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], w: b.x1 - b.x0, h: b.y1 - b.y0, rot: 0 };
  }

  function gestoEscalar(ev, sx, sy) {
    let els; let ini; let foto; let C; let A; let diag; let minimo; let s = 1; let sGoma = 1; let L; let lineaX = null; let lineaY = null;
    let im;     // imán en unidades de escala
    const [x0, y0] = aAgenda(ev.clientX, ev.clientY);
    let falta;
    return {
      umbral: 2, marcoPropio: true,
      arranca() {
        motor.terminar();
        els = e.seleccion().filter((x) => !x.bloqueado);
        if (!els.length) return false;
        e.antesDeMover();
        C = cajaDe(els);
        const u = [Math.cos(C.rot), Math.sin(C.rot)];
        const v = [-u[1], u[0]];
        A = [C.c[0] - sx * (C.w / 2) * u[0] - sy * (C.h / 2) * v[0], C.c[1] - sx * (C.w / 2) * u[1] - sy * (C.h / 2) * v[1]];
        diag = [sx * C.w * u[0] + sy * C.h * v[0], sx * C.w * u[1] + sy * C.h * v[1]];
        // El asa se agarró a unos píxeles de la esquina: esa diferencia se conserva
        falta = [A[0] + diag[0] - x0, A[1] + diag[1] - y0];
        foto = e.instantanea(els);
        minimo = Math.max(...foto.map((i) => 0.02 / i.w));
        fijarMarco();
        ini = iniciarTransformar(els);
        const recto = Math.abs(Math.sin(2 * C.rot)) < 0.02;
        L = recto ? e.lineas(new Set(els.map((x) => x.id)), els.some((x) => x.tipo === 'modulo')) : null;
        const px = Math.hypot(diag[0], diag[1]);
        im = crearIman((g.tactil ? 12 : 7) / px, (g.tactil ? 18 : 12) / px, 0.05 / px);
        im.partir(1, 1);
        enMovimiento(true);
        return true;
      },
      cuadro(dt) {
        const [x, y] = aAgenda(g.x, g.y);
        const d2 = diag[0] * diag[0] + diag[1] * diag[1] || 1;
        const libre = Math.min(30, ((x + falta[0] - A[0]) * diag[0] + (y + falta[1] - A[1]) * diag[1]) / d2);
        const px = Math.sqrt(d2);
        lineaX = lineaY = null;
        const viva = im.paso(Math.max(minimo, libre), !L || g.libre ? null : (m, radio) => {
          let mejor = null;
          for (const [eje, ls] of [[0, L.vx], [1, L.hy]]) {
            if (Math.abs(diag[eje]) < 4) continue;
            for (const l of ls) {
              const meta = (l.v - A[eje]) / diag[eje];
              const f = Math.abs(meta - m);
              if (meta > minimo && f <= radio * Math.min(2, px / Math.abs(diag[eje])) && (!mejor || f + l.peso / px < mejor.f)) mejor = { meta, linea: l, eje, f: f + l.peso / px };
            }
          }
          return mejor;
        }, dt);
        s = im.v;
        // Por debajo del mínimo la pieza cede un poco y luego vuelve
        sGoma = libre < minimo ? minimo - goma((minimo - libre) * px, 24) / px : s;
        if (im.linea) { if (im.linea.eje) lineaY = im.linea.linea; else lineaX = im.linea.linea; }
        verTransformar(ini, A, sGoma, 0);
        return viva;
      },
      pinta() {
        if (ini.some((i) => i.layout)) {
          // Un módulo reparte sus renglones según su tamaño: ese sí se escribe en cada cuadro
          e.transformar(foto, A, sGoma, 0);
          for (const i of ini) { const el = porId(i.p.id); e.colocar(i.p.n, el); e.vestir(el); }
        } else for (const i of ini) pintarPieza(i.p);
        const c = [A[0] + (diag[0] / 2) * sGoma, A[1] + (diag[1] / 2) * sGoma];
        marcoA(c[0], c[1], C.w * sGoma, C.h * sGoma, C.rot / RAD);
        pintarGuias(lineaX, lineaY);
      },
      suelta() { pintarGuias(null, null); escribirTransformar(ini, foto, A, Math.max(minimo, im.linea ? im.linea.meta : s), 0); },
      anula() { pintarGuias(null, null); e.restaurar(foto); soltarSinCambio(ini); e.render(); }
    };
  }

  // Un lado: cambia el ancho o el alto. Aquí sí se escribe el sitio, porque el texto reparte sus líneas
  function gestoLado(ev, eje, signo) {
    let el; let k; let dir; let A; let L; let minimo; let foto; let falta; let largo; let im; let cuadro = null;
    const [x0, y0] = aAgenda(ev.clientX, ev.clientY);
    return {
      umbral: 2,
      arranca() {
        motor.terminar();
        el = e.seleccion()[0];
        if (!el || el.bloqueado) return false;
        e.antesDeMover();
        k = e.cajaPx(el);
        foto = e.instantanea([el]);
        const f = el.tipo === 'imagen' && !(el.mosaico > 0) ? e.fotoDe(el) : null;
        const alto = el.h != null ? el.h : el.w;
        cuadro = f && f.ar ? { v: ventanaDe(el.recorte, el.encuadre, f.ar, el.w, alto), w: el.w, h: alto, ar: f.ar } : null;
        dir = eje === 'x' ? [Math.cos(k.rot), Math.sin(k.rot)] : [-Math.sin(k.rot), Math.cos(k.rot)];
        const medio = (eje === 'x' ? k.wp : k.hp) / 2;
        A = [k.cx - signo * medio * dir[0], k.cy - signo * medio * dir[1]];
        falta = medio * 2 - ((x0 - A[0]) * dir[0] + (y0 - A[1]) * dir[1]) * signo;
        largo = medio * 2;
        L = Math.abs(Math.sin(k.rot)) < 0.02 ? e.lineas(new Set([el.id]), el.tipo === 'modulo') : null;
        minimo = (eje === 'x' ? 0.03 : 0.004) * S.W;
        im = crearIman(g.tactil ? 12 : 8, g.tactil ? 18 : 13);
        im.partir(largo, largo);
        enMovimiento(true);
        return true;
      },
      cuadro(dt) {
        const [x, y] = aAgenda(g.x, g.y);
        const libre = Math.max(minimo, ((x - A[0]) * dir[0] + (y - A[1]) * dir[1]) * signo + falta);
        const sg = signo * Math.sign(Math.cos(k.rot));
        const base0 = eje === 'x' ? A[0] : A[1];
        const viva = im.paso(libre, !L || g.libre ? null : (m, radio) => {
          let mejor = null;
          for (const l of eje === 'x' ? L.vx : L.hy) { const meta = (l.v - base0) * sg; const f = Math.abs(meta - m); if (meta > minimo && f <= radio && (!mejor || f + l.peso < mejor.f)) mejor = { meta, linea: l, f: f + l.peso }; }
          return mejor;
        }, dt);
        largo = im.v;
        return viva;
      },
      pinta() {
        escribir(largo);
        pintarGuias(eje === 'x' && im.linea ? im.linea.linea : null, eje === 'y' && im.linea ? im.linea.linea : null);
      },
      suelta() { escribir(im.linea ? im.linea.meta : largo); pintarGuias(null, null); e.anotar(0); },
      anula() { e.restaurar(foto); pintarGuias(null, null); e.recolocar([el]); }
    };
    function escribir(l) {
      el.x = (A[0] + signo * (l / 2) * dir[0]) / S.W;
      el.y = (A[1] + signo * (l / 2) * dir[1]) / S.H;
      if (eje === 'x') el.w = l / S.W; else el.h = l / S.W;
      // En una foto, el lado que se estira descubre más imagen: lo que ya se veía no se mueve ni crece
      if (cuadro) {
        el.recorte = redondearVentana(estirarVentana(cuadro.v, cuadro.w, cuadro.h, el.w, el.h != null ? el.h : el.w, eje === 'x' ? (signo * (el.vx ? -1 : 1) > 0 ? 0 : 1) : 0.5, eje === 'y' ? (signo * (el.vy ? -1 : 1) > 0 ? 0 : 1) : 0.5));
        delete el.encuadre;
        if (!el.arte) el.ar = +cuadro.ar.toFixed(4);
      }
      e.recolocar([el]);
    }
  }

  function gestoGirar(ev) {
    let els; let ini; let foto; let C; let base0; let a0; let total;
    const im = crearIman(3, 5);
    const [x0, y0] = aAgenda(ev.clientX, ev.clientY);
    return {
      umbral: 2, marcoPropio: true,
      arranca() {
        motor.terminar();
        els = e.seleccion().filter((x) => !x.bloqueado);
        if (!els.length) return false;
        e.antesDeMover();
        C = cajaDe(els);
        a0 = Math.atan2(y0 - C.c[1], x0 - C.c[0]);
        foto = e.instantanea(els);
        base0 = els.length === 1 ? foto[0].rot : 0;
        total = base0;
        fijarMarco();
        ini = iniciarTransformar(els);
        im.partir(base0, base0);
        enMovimiento(true);
        grados.hidden = false;
        return true;
      },
      cuadro(dt) {
        const [x, y] = aAgenda(g.x, g.y);
        // Se suma el giro de cada cuadro: así dar la vuelta completa no salta de 180 a -180
        const a = Math.atan2(y - C.c[1], x - C.c[0]);
        total += angulo((a - a0) / RAD);
        a0 = a;
        const viva = im.paso(total, g.libre ? null : (m, radio) => { const meta = Math.round(m / 45) * 45; return Math.abs(meta - m) <= radio ? { meta, linea: null } : null; }, dt);
        verTransformar(ini, C.c, 1, im.v - base0);
        return viva;
      },
      pinta() {
        for (const i of ini) pintarPieza(i.p);
        const rot = els.length === 1 ? im.v : im.v - base0;
        marcoA(C.c[0], C.c[1], C.w, C.h, rot);
        grados.textContent = Math.round(angulo(im.v)) + '°';
        grados.style.transform = `translate(-50%, 0) rotate(${-rot}deg)`;
      },
      suelta() { grados.hidden = true; escribirTransformar(ini, foto, C.c, 1, (im.linea ? im.linea.meta : im.v) - base0); },
      anula() { grados.hidden = true; soltarSinCambio(ini); }
    };
  }

  // Dos dedos sobre lo elegido: mover, escalar y girar a la vez, alrededor del punto medio
  function gestoDosPieza(els) {
    let ini; let foto; let A; let d0; let a0; let giro = 0; let s = 1; let mov = [0, 0]; let minimo; let C;
    return {
      dos: true, marcoPropio: true,
      arranca() {
        motor.terminar();
        e.antesDeMover();
        C = cajaDe(els);
        const [a, b] = [...dedos.values()];
        d0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        a0 = Math.atan2(b[1] - a[1], b[0] - a[0]);
        A = aAgenda((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        foto = e.instantanea(els);
        minimo = Math.max(...foto.map((i) => 0.02 / i.w));
        fijarMarco();
        ini = iniciarTransformar(els);
        enMovimiento(true);
        return true;
      },
      cuadro() {
        const [a, b] = [...dedos.values()];
        if (!b) return false;
        s = limitar((Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) / d0, minimo, 30);
        const libre = angulo((Math.atan2(b[1] - a[1], b[0] - a[0]) - a0) / RAD);
        giro = Math.abs(libre) < 4 ? 0 : libre - Math.sign(libre) * 4;
        const m = aAgenda((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        mov = [m[0] - A[0], m[1] - A[1]];
        verTransformar(ini, A, s, giro, mov);
        return false;
      },
      pinta() {
        if (ini.some((i) => i.layout)) {
          e.transformar(foto, A, s, giro, mov);
          for (const i of ini) { const el = porId(i.p.id); e.colocar(i.p.n, el); e.vestir(el); }
        } else for (const i of ini) pintarPieza(i.p);
        const co = Math.cos(giro * RAD); const si = Math.sin(giro * RAD);
        const dx = (C.c[0] - A[0]) * s; const dy = (C.c[1] - A[1]) * s;
        marcoA(A[0] + mov[0] + dx * co - dy * si, A[1] + mov[1] + dx * si + dy * co, C.w * s, C.h * s, C.rot / RAD + giro);
      },
      suelta() { escribirTransformar(ini, foto, A, s, giro, mov); },
      anula() { e.restaurar(foto); soltarSinCambio(ini); e.render(); }
    };
  }

  // ---------- Reencuadrar ----------
  // La imagen se mueve dentro de su marco. Mientras tanto se ve, apagada, la parte que queda fuera
  let enc = null;   // { el, v, zona, lim, W, H, ar, ... } del reencuadre abierto
  const fantasma = document.createElement('img');
  fantasma.className = 'ed-fuera-foto';
  fantasma.alt = '';
  fantasma.draggable = false;
  function abrirEncuadre(el, fijo) {
    const f = e.fotoDe(el);
    if (!f || !f.ar) return null;
    motor.terminar();
    const W = el.w * S.W;
    const H = (el.h != null ? el.h : el.w) * S.W;
    const inicial = ventanaDe(el.recorte, el.encuadre, f.ar, W, H);
    const zona = zonaUtil(inicial);
    enc = { id: el.id, el, W, H, ar: f.ar, inicial, zona, lim: limitesVentana(inicial, zona, f.pxAncho, e.anchoMM() * el.w), v: inicial.slice(), px: f.pxAncho, fijo, previo: JSON.stringify({ r: el.recorte, e: el.encuadre, ar: el.ar }), cambio: false };
    fantasma.src = f.url;
    fantasma.hidden = false;
    // A sangre, la parte de fuera se asoma por detrás de la agenda; en un marco, por encima y apagada
    if (e.esASangre(el)) cajaSup.prepend(fantasma); else cajaSup.insertBefore(fantasma, cajaSup.querySelector('.ed-fis-alto'));
    pintarEncuadre();
    raiz.classList.toggle('ed-encuadrando', !!fijo);
    return enc;
  }
  function pintarEncuadre() {
    const E = enc;
    const n = nodos.get(E.id);
    const r = n && n.firstElementChild;
    if (!r) return;
    const w = E.W / E.v[2];
    const h = E.H / E.v[3];
    const x = -E.v[0] * w;
    const y = -E.v[1] * h;
    r.style.backgroundSize = `${w.toFixed(1)}px ${h.toFixed(1)}px`;
    r.style.backgroundPosition = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    if (!E.ancho) { E.ancho = w; fantasma.style.width = w + 'px'; fantasma.style.height = h + 'px'; }
    const el = E.el;
    fantasma.style.transform = `translate3d(${el.x * S.W}px, ${el.y * S.H}px, 0) rotate(${el.rot || 0}deg) scale(${el.vx ? -1 : 1}, ${el.vy ? -1 : 1}) translate3d(${(x - E.W / 2).toFixed(2)}px, ${(y - E.H / 2).toFixed(2)}px, 0) scale(${(w / E.ancho).toFixed(4)})`;
  }
  const difieren = (a, b) => a.some((x, i) => Math.abs(x - b[i]) > 0.0004);
  function escribirEncuadre() {
    const E = enc;
    const el = porId(E.id);
    if (!el) return;
    if (difieren(E.v, E.inicial)) {
      el.recorte = redondearVentana(E.v);
      delete el.encuadre;
      if (!el.arte) el.ar = +E.ar.toFixed(4);
      E.cambio = true;
    } else if (E.cambio) { volverEncuadre(E, el); E.cambio = false; }
  }
  const volverEncuadre = (E, el) => { const p = JSON.parse(E.previo); for (const [k, c] of [['recorte', 'r'], ['encuadre', 'e'], ['ar', 'ar']]) if (p[c] === undefined) delete el[k]; else el[k] = p[c]; };
  // Vuelve a sus límites con el resorte del borde
  function asentarEncuadre(alAcabar) {
    const E = enc;
    let meta = sujetarVentana(E.v, E.zona, E.lim);
    // El encuadre de la plantilla llama desde cerca
    const cerca = Math.hypot(((meta[0] - E.inicial[0]) / meta[2]) * E.W, ((meta[1] - E.inicial[1]) / meta[3]) * E.H);
    if (cerca < 10 && Math.abs(meta[2] / E.inicial[2] - 1) < 0.03) meta = E.inicial.slice();
    const rs = E.v.map((v, i) => { const r = resorte(FISICA.borde, v, meta[i]); return r; });
    E.v = meta.slice();
    escribirEncuadre();
    const listo = () => { if (enc !== E) return; E.v = meta; pintarEncuadre(); alAcabar?.(); };
    if (reducido() || !difieren(rs.map((r) => r.x), meta)) { listo(); return; }
    E.tarea = motor.poner({
      paso(dt) { E.v = rs.map((r) => r.paso(dt)); return rs.some((r) => !r.quieto(0.0002, 0.002)); },
      pintar: () => enc === E && pintarEncuadre(),
      acabar: listo
    });
  }
  function cerrarEncuadre(cancelar) {
    const E = enc;
    if (!E) return;
    if (E.tarea) motor.quitar(E.tarea);
    enc = null;
    fantasma.remove();
    fantasma.removeAttribute('src');
    raiz.classList.remove('ed-encuadrando');
    const el = porId(E.id);
    const n = nodos.get(E.id);
    if (el && cancelar) volverEncuadre(E, el);
    if (el && n) { n._firma = null; e.vestir(el); }
    if (!cancelar && E.cambio) { e.anotar(0); e.decir('Foto acomodada'); }
    e.alCerrarEncuadre?.();
  }
  function aviso200(E) { if (E.v[2] <= E.lim[0] * 1.001 && E.px && pppVentana(E.lim[0], E.px, e.anchoMM() * E.el.w) < 230) e.pista('Más cerca saldría borrosa'); }
  // `directo`: sobre una foto a sangre se arrastra sin abrir ningún modo
  function gestoEncuadre(ev, el, directo, clic) {
    let v0; let p0;
    return {
      clic,
      arranca() {
        if (directo) { if (!S.sel.includes(el.id)) e.seleccionar([el.id]); if (!abrirEncuadre(porId(el.id), false)) return false; }
        if (enc.tarea) { motor.quitar(enc.tarea); enc.tarea = null; }
        v0 = enc.v.slice();
        p0 = aAgenda(g.x0, g.y0);
        enMovimiento(true);
        return true;
      },
      cuadro() {
        const [x, y] = aAgenda(g.x, g.y);
        const [dx, dy] = aEjesDelMarco(x - p0[0], y - p0[1], el.rot, el.vx, el.vy);
        enc.v = conBorde(moverVentana(v0, dx, dy, enc.W, enc.H));
        return false;
      },
      pinta: () => enc && pintarEncuadre(),
      suelta(ev2, v) {
        const k = escalaVista();
        if (!reducido()) {
          const t = lanzamiento([v[0] / k, v[1] / k], FISICA.clases.media, 0.3 * enc.W);
          const [dx, dy] = aEjesDelMarco(t.dx, t.dy, el.rot, el.vx, el.vy);
          if (dx || dy) { const desde = enc.v; enc.v = moverVentana(enc.v, dx, dy, enc.W, enc.H); const meta = sujetarVentana(enc.v, enc.zona, enc.lim); enc.v = desde; deslizarEncuadre(meta, directo); return; }
        }
        asentarEncuadre(() => { if (directo) cerrarEncuadre(); });
      },
      anula() { enc.v = v0; if (directo) cerrarEncuadre(true); else pintarEncuadre(); }
    };
  }
  function deslizarEncuadre(meta, cerrarAlFinal) {
    const E = enc;
    const rs = E.v.map((v, i) => resorte(FISICA.clases.media.asentar, v, meta[i]));
    const listo = () => { if (enc !== E) return; E.v = meta.slice(); escribirEncuadre(); pintarEncuadre(); if (cerrarAlFinal) cerrarEncuadre(); };
    E.v = meta.slice(); escribirEncuadre();
    E.tarea = motor.poner({ paso(dt) { E.v = rs.map((r) => r.paso(dt)); return rs.some((r) => !r.quieto(0.0002, 0.002)); }, pintar: () => enc === E && pintarEncuadre(), acabar: listo });
  }
  // Fuera de la zona útil la foto cede, como una goma
  function conBorde(v) {
    const E = enc;
    const dx = (90 / E.W) * v[2];
    const dy = (90 / E.H) * v[3];
    return [conGoma(v[0], E.zona[0], E.zona[0] + E.zona[2] - v[2], dx), conGoma(v[1], E.zona[1], E.zona[1] + E.zona[3] - v[3], dy), v[2], v[3]];
  }
  let quietoEnc = 0;
  function acercarEncuadre(k, x, y, blando) {
    const E = enc;
    if (!E) return;
    if (E.tarea) { motor.quitar(E.tarea); E.tarea = null; }
    const el = E.el;
    const [ax, ay] = x == null ? [el.x * S.W, el.y * S.H] : aAgenda(x, y);
    const [lx, ly] = aEjesDelMarco(ax - el.x * S.W, ay - el.y * S.H, el.rot, el.vx, el.vy);
    let w = E.v[2] / k;
    if (blando) w = Math.exp(conGoma(Math.log(w), Math.log(E.lim[0]), Math.log(E.lim[1]), 0.35)); else w = limitar(w, E.lim[0], E.lim[1]);
    E.v = conBorde(acercarVentana(E.v, E.v[2] / w, limitar(lx / E.W + 0.5, 0, 1), limitar(ly / E.H + 0.5, 0, 1)));
    aviso200(E);
    pintarEncuadre();
    clearTimeout(quietoEnc);
    if (!blando) quietoEnc = setTimeout(() => { if (enc === E && !g) asentarEncuadre(); }, 160);
  }
  function gestoDosEncuadre() {
    let v0; let d0; let m0;
    return {
      dos: true,
      arranca() {
        const [a, b] = [...dedos.values()];
        v0 = enc.v.slice(); d0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; m0 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        enMovimiento(true);
        return true;
      },
      cuadro() {
        const [a, b] = [...dedos.values()];
        if (!b || !enc) return false;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        enc.v = v0.slice();
        acercarEncuadre((Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) / d0, m0[0], m0[1], true);
        const p = aAgenda(m[0], m[1]); const q = aAgenda(m0[0], m0[1]);
        const [dx, dy] = aEjesDelMarco(p[0] - q[0], p[1] - q[1], enc.el.rot, enc.el.vx, enc.el.vy);
        enc.v = conBorde(moverVentana(enc.v, dx, dy, enc.W, enc.H));
        return false;
      },
      pinta: () => enc && pintarEncuadre(),
      suelta() { asentarEncuadre(); },
      anula() { enc.v = v0; pintarEncuadre(); }
    };
  }

  // ---------- Lazo ----------
  function gestoLazo(ev, clic) {
    const previa = ev.shiftKey ? S.sel.slice() : [];
    let cajas; let p0; let r; let dentro = new Set();
    return {
      clic, umbral: 5,
      arranca() {
        p0 = aAgenda(g.x0, g.y0);
        cajas = lista().filter((x) => !x.oculto && !e.esASangre(x)).map((x) => ({ x, b: e.aabb(x), n: nodos.get(x.id) }));
        e.seleccionar(previa);
        lazo.hidden = false;
        enMovimiento(true);
        return true;
      },
      cuadro() { const [x, y] = aAgenda(g.x, g.y); r = { x0: Math.min(p0[0], x), x1: Math.max(p0[0], x), y0: Math.min(p0[1], y), y1: Math.max(p0[1], y) }; return false; },
      pinta() {
        Object.assign(lazo.style, { transform: `translate(${r.x0}px, ${r.y0}px)`, width: r.x1 - r.x0 + 'px', height: r.y1 - r.y0 + 'px' });
        dentro = new Set();
        for (const c of cajas) if (c.b.x1 > r.x0 && c.b.x0 < r.x1 && c.b.y1 > r.y0 && c.b.y0 < r.y1) for (const id of e.miembros(c.x)) dentro.add(id);
        for (const c of cajas) if (c.n) c.n.classList.toggle('ed-tocada', dentro.has(c.x.id));
      },
      suelta() { recoger(); e.seleccionar([...new Set([...previa, ...dentro])]); },
      anula: recoger
    };
    function recoger() { lazo.hidden = true; for (const c of cajas) if (c.n) c.n.classList.remove('ed-tocada'); }
  }

  // ---------- Elástico y cinta ----------
  // Se doblan hacia la mano y vuelven con su vaivén. Tirando bastante, se quitan
  function gestoElastico(ev, nodo) {
    const s = resorte(FISICA.elastico, 0, 0);
    const [m1, m2] = nodo.querySelectorAll('i');
    let y; let H; let x0; let quitar = false;
    const pintar = () => { const x = s.x; m1.style.transform = `skewX(${Math.atan2(x, y).toFixed(4)}rad)`; m2.style.transform = `skewX(${(-Math.atan2(x, H - y)).toFixed(4)}rad)`; };
    return {
      arranca() {
        const p = aAgenda(g.x0, g.y0);
        x0 = p[0]; H = nodo.offsetHeight; y = limitar(p[1], H * 0.08, H * 0.92);
        nodo.style.setProperty('--corte', y + 'px');
        nodo.classList.add('ed-tensa');
        s.poner(0);
        return true;
      },
      cuadro() {
        const x = aAgenda(g.x, g.y)[0] - x0;
        s.x = Math.sign(x) * goma(Math.abs(x) / 0.7, 80);
        const q = x * escalaVista() > 110;
        if (q !== quitar) { quitar = q; chapa.hidden = !q; chapa.textContent = 'Suelta para quitar el elástico'; chapa.style.transform = `translate(${S.W}px, ${y - 40}px) translate(-50%, 0)`; vibrar(5); }
        return false;
      },
      pinta: pintar,
      suelta() { chapa.hidden = true; if (quitar) { soltarParte(); e.quitarParte('elastico'); return; } volver(); },
      anula() { chapa.hidden = true; volver(); }
    };
    function volver() { if (reducido()) { soltarParte(); return; } motor.poner({ paso(dt) { s.paso(dt); return !s.quieto(0.2, 8); }, pintar, acabar: soltarParte }); }
    function soltarParte() { m1.style.transform = m2.style.transform = ''; nodo.classList.remove('ed-tensa'); nodo.style.removeProperty('--corte'); }
  }
  function gestoCinta(ev, nodo, dibujo) {
    const s = resorte(FISICA.cinta, -6, -6);
    const y = resorte(FISICA.cinta, 0, 0);
    let ancla; let quitar = false;
    const pintar = () => { dibujo.style.transform = `translateY(${y.x.toFixed(2)}px) rotate(${s.x.toFixed(2)}deg)`; };
    return {
      arranca() { ancla = [0.655 * S.W + 5, S.H + 4]; return true; },
      cuadro() {
        const [x, yy] = aAgenda(g.x, g.y);
        const dx = x - ancla[0];
        const dy = Math.max(6, yy - ancla[1]);
        s.x = conGoma(-Math.atan2(dx, dy) / RAD, -38, 38, 6);
        s.x = limitar(s.x, -42, 42);
        y.x = goma(Math.max(0, Math.hypot(dx, dy) - 36), 14);
        const q = Math.hypot(dx, dy) * escalaVista() > 126;
        if (q !== quitar) { quitar = q; chapa.hidden = !q; chapa.textContent = 'Suelta para quitar la cinta'; chapa.style.transform = `translate(${ancla[0]}px, ${S.H - 40}px) translate(-50%, 0)`; vibrar(5); }
        return false;
      },
      pinta: pintar,
      suelta() { chapa.hidden = true; if (quitar) { dibujo.style.transform = ''; e.quitarParte('cinta'); return; } volver(); },
      anula() { chapa.hidden = true; volver(); }
    };
    function volver() { if (reducido()) { dibujo.style.transform = ''; return; } motor.poner({ paso(dt) { s.paso(dt); y.paso(dt); return !(s.quieto(0.1, 3) && y.quieto(0.2, 5)); }, pintar, acabar() { dibujo.style.transform = ''; } }); }
  }

  // ---------- Cámara ----------
  const lnZ = resorte(FISICA.zoom, 0);
  let viaje = null;      // { z0, z1, a, b } o { X, Y } o { vx, vy }
  let reloj = 0;
  let ultimaLuz = 0;
  const tareaCamara = {
    paso(dt) {
      if (!viaje) return false;
      if (viaje.tipo === 'zoom') {
        S.zoom = Math.exp(lnZ.paso(dt));
        const f = limitar((S.zoom - viaje.z0) / (viaje.z1 - viaje.z0), 0, 1);
        S.pan = [viaje.a[0] + (viaje.b[0] - viaje.a[0]) * f, viaje.a[1] + (viaje.b[1] - viaje.a[1]) * f];
        if (!lnZ.quieto(0.0008, 0.01)) return true;
        S.zoom = viaje.z1; S.pan = viaje.b; viaje = null;
        return false;
      }
      if (viaje.tipo === 'rueda') {
        S.zoom = Math.exp(lnZ.paso(dt));
        S.pan = dentro([viaje.foco[0] - viaje.q[0] * S.zoom, viaje.foco[1] - viaje.q[1] * S.zoom], S.zoom);
        if (!lnZ.quieto(0.0008, 0.01)) return true;
        viaje = null;
        return false;
      }
      // Resbalar: frena solo y, si llega al borde, lo recoge su resorte
      viaje.t += dt;
      const lim = e.limitesPan(S.zoom);
      let viva = false;
      for (const i of [0, 1]) {
        const E = viaje.ejes[i];
        if (!E.r && Math.abs(S.pan[i]) > lim[i] + 0.01) E.r = resorte(FISICA.borde, S.pan[i], limitar(S.pan[i], -lim[i], lim[i])).poner(S.pan[i], E.v);
        if (E.r) { S.pan[i] = E.r.paso(dt); if (!E.r.quieto(0.3, 6)) viva = true; else S.pan[i] = E.r.meta; } else {
          const f = Math.exp(-dt / FISICA.tauMesa);
          S.pan[i] += E.v * FISICA.tauMesa * (1 - f);
          E.v *= f;
          if (Math.abs(E.v) > 12) viva = true;
        }
      }
      if (viva && viaje.t < 1.7) return true;
      viaje = null;
      return false;
    },
    pintar: pintarCamara,
    acabar(yaMismo) { if (yaMismo && viaje && viaje.tipo === 'zoom') { S.zoom = viaje.z1; S.pan = viaje.b; } viaje = null; pintarCamara(); quietar(yaMismo ? 0 : 140); }
  };
  const dentro = (p, z) => { const l = e.limitesPan(z); return [limitar(p[0], -l[0], l[0]), limitar(p[1], -l[1], l[1])]; };
  function pintarCamara() {
    cajaSup.style.transform = `translate3d(${S.pan[0].toFixed(2)}px, ${S.pan[1].toFixed(2)}px, 0) scale(${escalaVista().toFixed(5)})`;
    const amp = S.zoom > 1.001;
    if (amp !== raiz.classList.contains('ed-ampliada')) raiz.classList.toggle('ed-ampliada', amp);
    e.rotuloZoom();
    const ahora = performance.now();
    if (ahora - ultimaLuz > 32) { ultimaLuz = ahora; raiz.dispatchEvent(new CustomEvent('ed-medida')); }
  }
  function moverCamara(acerca) {
    clearTimeout(reloj);
    if (!raiz.classList.contains('ed-camara')) { raiz.classList.add('ed-camara'); roce.hidden = true; }
    if (acerca) raiz.classList.add('ed-acerca');
  }
  // Quieta: se escribe el tamaño de verdad una sola vez y todo queda nítido
  function quietar(ms) {
    clearTimeout(reloj);
    const ya = () => {
      if (viaje || (g && g.camara)) return;
      if (S.zoom !== 1 && Math.abs(S.zoom - 1) < 0.06) { irA(1, null, FISICA.volver); return; }
      raiz.classList.remove('ed-camara', 'ed-acerca');
      e.medir();
    };
    if (ms) reloj = setTimeout(ya, ms); else ya();
  }
  /** Lleva la cámara a un zoom. `foco`: punto de la ventana que no debe moverse (sin él, el centro). */
  function irA(z, foco, ritmo = FISICA.zoom) {
    z = limitar(z, ZMIN, ZMAX);
    anclar();
    const f = foco ? [foco[0] - centro[0], foco[1] - centro[1]] : [0, 0];
    const q = [(f[0] - S.pan[0]) / S.zoom, (f[1] - S.pan[1]) / S.zoom];
    const b = z <= 1 ? [0, 0] : dentro([f[0] - q[0] * z, f[1] - q[1] * z], z);
    if (Math.abs(z - S.zoom) < 0.001 && Math.hypot(b[0] - S.pan[0], b[1] - S.pan[1]) < 0.5) { S.zoom = z; S.pan = b; motor.quitar(tareaCamara); viaje = null; raiz.classList.remove('ed-camara', 'ed-acerca'); e.medir(); return; }
    if (reducido()) { S.zoom = z; S.pan = b; viaje = null; raiz.classList.remove('ed-camara', 'ed-acerca'); e.medir(); return; }
    moverCamara(true);
    if (Math.abs(z / S.zoom - 1) < 0.002) { viaje = { tipo: 'mano', t: 0, ejes: [0, 1].map((i) => ({ v: 0, r: resorte(ritmo, S.pan[i], b[i]) })) }; S.zoom = z; } else {
      viaje = { tipo: 'zoom', z0: S.zoom, z1: z, a: S.pan.slice(), b };
      lnZ.fijar(ritmo).poner(Math.log(S.zoom), 0);
      lnZ.meta = Math.log(z);
    }
    motor.poner(tareaCamara);
  }
  function alRodar(ev) {
    if (ev.target.closest('.ed-zoom, .ed-partes-lista, .ed-voltear')) return;
    const acerca = ev.ctrlKey || ev.metaKey;
    if (g && g.en) { ev.preventDefault(); return; }
    if (enc && enc.fijo) { ev.preventDefault(); anclar(); acercarEncuadre(Math.exp(-ev.deltaY * (Math.abs(ev.deltaY) < 40 && ev.ctrlKey ? 0.01 : 0.0018)), ev.clientX, ev.clientY); return; }
    if (!acerca) {
      if (S.zoom <= 1.001) return;      // sin acercar, la rueda sigue siendo de la página
      ev.preventDefault();
      if (viaje) viaje = null;
      const u = ev.deltaMode === 1 ? 16 : 1;
      moverCamara(false);
      const dx = ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX;
      const dy = ev.shiftKey && !ev.deltaX ? 0 : ev.deltaY;
      S.pan = dentro([S.pan[0] - dx * u, S.pan[1] - dy * u], S.zoom);
      motor.poner(tareaCamara);
      quietar(140);
      return;
    }
    ev.preventDefault();
    if (!raiz.classList.contains('ed-acerca')) anclar();
    const fino = ev.ctrlKey && Math.abs(ev.deltaY) < 40;      // pellizco del trackpad
    rodarZoom(Math.exp(-ev.deltaY * (fino ? 0.01 : 0.0024)), ev.clientX, ev.clientY, fino);
  }
  function rodarZoom(k, x, y, alInstante) {
    moverCamara(true);
    const foco = [x - centro[0], y - centro[1]];
    const desde = viaje && viaje.tipo === 'rueda' ? lnZ.meta : Math.log(S.zoom);
    const meta = limitar(desde + Math.log(k), Math.log(ZMIN), Math.log(ZMAX));
    const v = viaje && viaje.tipo === 'rueda' ? lnZ.v : 0;
    viaje = { tipo: 'rueda', foco, q: [(foco[0] - S.pan[0]) / S.zoom, (foco[1] - S.pan[1]) / S.zoom] };
    lnZ.fijar(FISICA.rueda).poner(Math.log(S.zoom), v);
    lnZ.meta = meta;
    if (alInstante || reducido()) lnZ.poner(meta, 0);
    motor.poner(tareaCamara);
    quietar(140);
  }
  function gestoMesa(ev) {
    let p0; let medio;
    return {
      camara: true, umbral: 2,
      arranca() { viaje = null; p0 = S.pan.slice(); medio = [mesa.clientWidth / 2, mesa.clientHeight / 2]; moverCamara(false); raiz.classList.add('ed-arrastrando-mesa'); return true; },
      cuadro() {
        const l = e.limitesPan(S.zoom);
        S.pan = [conGoma(p0[0] + g.x - g.x0, -l[0], l[0], medio[0]), conGoma(p0[1] + g.y - g.y0, -l[1], l[1], medio[1])];
        return false;
      },
      pinta: pintarCamara,
      suelta(ev2, v) { raiz.classList.remove('ed-arrastrando-mesa'); resbalar(v); },
      anula() { raiz.classList.remove('ed-arrastrando-mesa'); resbalar([0, 0]); }
    };
  }
  function resbalar(v) {
    if (reducido()) { S.pan = dentro(S.pan, S.zoom); g = null; quietar(0); return; }
    viaje = { tipo: 'mano', t: 0, ejes: [{ v: v[0] }, { v: v[1] }] };
    motor.poner(tareaCamara);
  }
  function gestoDosMesa() {
    let d0; let z0; let q; let p0; let m0;
    return {
      dos: true, camara: true,
      arranca() {
        viaje = null;
        const [a, b] = [...dedos.values()];
        d0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        z0 = S.zoom; p0 = S.pan.slice();
        m0 = [(a[0] + b[0]) / 2 - centro[0], (a[1] + b[1]) / 2 - centro[1]];
        q = [(m0[0] - p0[0]) / z0, (m0[1] - p0[1]) / z0];
        moverCamara(true);
        return true;
      },
      cuadro() {
        const [a, b] = [...dedos.values()];
        if (!b) return false;
        const libre = Math.log((z0 * (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1)) / d0);
        S.zoom = Math.exp(conGoma(libre, Math.log(ZMIN), Math.log(ZMAX), 0.35));
        const m = [(a[0] + b[0]) / 2 - centro[0], (a[1] + b[1]) / 2 - centro[1]];
        S.pan = [m[0] - q[0] * S.zoom, m[1] - q[1] * S.zoom];
        return false;
      },
      pinta: pintarCamara,
      suelta: posarMesa,
      anula: posarMesa
    };
    function posarMesa() {
      let z = limitar(S.zoom, ZMIN, ZMAX);
      if (z > 0.94 && z < 1.06) z = 1;
      const [mx1, my1] = [centro[0] + S.pan[0] + q[0] * S.zoom, centro[1] + S.pan[1] + q[1] * S.zoom];
      const G = g; g = null;
      if (Math.abs(z / S.zoom - 1) > 0.002) irA(z, [mx1, my1], z === 1 ? FISICA.volver : FISICA.borde); else { if (z <= 1) irA(z, null, FISICA.volver); else resbalar([0, 0]); }
      g = G;
    }
  }

  // ---------- Quién responde a cada toque ----------
  let toque = { id: null, t: 0 };
  function alBajarDedo(ev) {
    if (ev.pointerType !== 'touch' || e.bloqueada()) return;
    if (ev.target.closest('.ed-zoom, .ed-partes-lista, .ed-voltear')) return;
    dedos.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (dedos.size !== 2 || S.editando) return;
    // El segundo dedo cambia el gesto: lo que empezó con uno vuelve a su sitio
    const eraNueva = g && g.selAntes;
    anular();
    if (eraNueva) e.seleccionar(eraNueva);
    anclar();
    e.cerrarMenu();
    if (enc && enc.fijo) empezar(ev, gestoDosEncuadre());
    else {
      const els = e.seleccion().filter((x) => !x.bloqueado && !x.oculto && !e.esASangre(x));
      empezar(ev, els.length ? gestoDosPieza(els) : gestoDosMesa());
    }
    arrancar(ev);
  }

  // Con el dedo, si no se acierta en una pieza movible vale la más cercana que lo tenga a 22 px
  function piezaEn(ev) {
    const n = ev.target.closest('.ed-el');
    const el = n ? porId(n.dataset.id) : null;
    if (ev.pointerType !== 'touch' || (el && !e.esASangre(el))) return el;
    const [x, y] = aAgenda(ev.clientX, ev.clientY);
    let mejor = el; let d = Infinity;
    for (const c of lista()) {
      if (c.oculto || e.esASangre(c)) continue;
      const b = e.aabb(c);
      const m = 22 / escalaVista();
      const cx = (b.x0 + b.x1) / 2; const cy = (b.y0 + b.y1) / 2;
      const ax = Math.max(m, (b.x1 - b.x0) / 2); const ay = Math.max(m, (b.y1 - b.y0) / 2);
      if (Math.abs(x - cx) > ax || Math.abs(y - cy) > ay) continue;
      const lejos = Math.hypot(x - cx, y - cy);
      if (lejos < d) { d = lejos; mejor = c; }
    }
    return mejor;
  }

  function alBajar(ev) {
    if (ev.target.closest('.ed-zoom, .ed-partes-lista, .ed-voltear') || g) return;
    const medio = ev.button === 1;
    if (e.bloqueada()) return;
    if ((S.espacio && ev.button === 0) || medio) { ev.preventDefault(); anclar(); empezar(ev, gestoMesa(ev)); return; }
    if (ev.button > 0 || (ev.pointerType === 'touch' && dedos.size > 1)) return;
    if (viaje || raiz.classList.contains('ed-camara')) { motor.quitar(tareaCamara); viaje = null; clearTimeout(reloj); raiz.classList.remove('ed-camara', 'ed-acerca'); e.medir(); }
    anclar();
    const parte = ev.target.closest('[data-parte]');
    if (parte) {
      const id = parte.dataset.parte;
      if (id === 'elastico') empezar(ev, conGolpe(gestoElastico(ev, parte)));
      else if (id === 'cinta') empezar(ev, conGolpe(gestoCinta(ev, parte, cajaSup.querySelector('.ed-fis-cinta'))));
      if (g) { ev.preventDefault(); e.enfocar(); }
      return;
    }
    const asa = ev.target.closest('.ed-marco [data-asa]');
    if (asa) {
      ev.preventDefault();
      e.enfocar();
      e.asentar();
      const k = asa.dataset.asa;
      empezar(ev, k === 'giro' ? gestoGirar(ev) : k.length === 2 ? gestoEscalar(ev, k[1] === 'e' ? 1 : -1, k[0] === 's' ? 1 : -1) : gestoLado(ev, k === 'e' || k === 'w' ? 'x' : 'y', k === 'e' || k === 's' ? 1 : -1));
      return;
    }
    roce.hidden = true;
    e.cerrarMenu();
    const el = superficieEl.contains(ev.target) ? piezaEn(ev) : null;
    if (S.editando) {
      if (el && S.editando === el.id) return;
      e.terminarEdicion();
    }
    if (enc && enc.fijo) {
      if (el && el.id === enc.id) { ev.preventDefault(); empezar(ev, gestoEncuadre(ev, enc.el, false)); return; }
      cerrarEncuadre();
    }
    if (el) alBajarEn(el, ev); else alBajarFuera(ev);
  }
  // Tras tirar del elástico o de la cinta, el clic que llega no abre su ventana
  let sinClic = 0;
  const conGolpe = (G) => ({ ...G, suelta(...a) { sinClic = performance.now(); G.suelta(...a); } });

  function alBajarEn(el, ev) {
    ev.preventDefault();
    e.enfocar();
    const tactil = ev.pointerType === 'touch';
    const sangre = e.esASangre(el);
    const ahora = performance.now();
    const doble = tactil && toque.id === el.id && ahora - toque.t < 380 && Math.hypot(ev.clientX - toque.x, ev.clientY - toque.y) < 30;
    toque = { id: el.id, t: ahora, x: ev.clientX, y: ev.clientY };
    if (doble) {
      toque.t = 0;
      if (sangre) { irA(S.zoom > 1.1 ? 1 : 2.2, [ev.clientX, ev.clientY]); return; }
      e.abrir(el);
      return;
    }
    const ids = e.miembros(el);
    if (ev.shiftKey && !sangre) {
      const dentroYa = ids.every((id) => S.sel.includes(id));
      e.seleccionar(dentroYa ? S.sel.filter((id) => !ids.includes(id)) : [...new Set([...S.sel, ...ids])]);
      return;
    }
    if (sangre) {
      // Lo que cubre toda la tapa nunca se desplaza: una foto se acomoda y sobre un dibujo se traza el lazo
      const clic = () => { if (S.sel.length === 1 && S.sel[0] === el.id) return; e.seleccionar(ids); };
      const foto = !el.bloqueado && !ev.shiftKey && e.fotoDe(el);
      if (tactil && S.zoom > 1.001 && !S.sel.includes(el.id)) empezar(ev, { ...gestoMesa(ev), clic });
      else if (foto) empezar(ev, gestoEncuadre(ev, el, true, clic));
      else if (tactil) empezar(ev, S.zoom > 1.001 ? { ...gestoMesa(ev), clic } : { clic, arranca: () => false });
      else empezar(ev, gestoLazo(ev, clic));
      if (tactil) alMantener(ev, 320, () => { const G = g; g = null; empezar(ev, gestoLazo(ev)); g.x = G.x; g.y = G.y; vibrar(8); arrancar(ev); });
      return;
    }
    if (tactil && S.zoom > 1.001 && !S.sel.includes(el.id)) {
      // Ampliada, un dedo sobre algo sin elegir mueve la mesa; tocarlo lo elige
      empezar(ev, { ...gestoMesa(ev), clic: () => e.seleccionar(ids) });
      return;
    }
    const antes = S.sel.slice();
    const nueva = !S.sel.includes(el.id);
    raiz.classList.add('ed-moviendo');      // la barra espera a que se suelte
    if (nueva) e.seleccionar(ids);
    empezar(ev, gestoMover(ev));
    if (nueva && tactil) g.selAntes = antes;
    const p = vivas.get(el.id);
    if (p && !p.mano) { p.X.v = p.Y.v = 0; p.X.meta = p.X.x; p.Y.meta = p.Y.x; const G = g; G.clic = () => { p.X.meta = p.bx; p.Y.meta = p.by; p.t = 0; motor.poner(tareaPiezas); }; }
    if (tactil) alMantener(ev, 560, () => { const G = g; g = null; enMovimiento(false); e.abrirMenu(G.x, G.y); });
  }
  function alMantener(ev, ms, fn) { const G = g; G.largo = setTimeout(() => { if (g === G && !G.en && dedos.size < 2) fn(); }, ms); }

  function alBajarFuera(ev) {
    const tactil = ev.pointerType === 'touch';
    const limpio = !S.sel.length && !S.editando;
    const enTapa = superficieEl.contains(ev.target);
    if (!tactil) e.enfocar();
    const ahora = performance.now();
    if (tactil && enTapa && toque.id === 'hueco' && ahora - toque.t < 380) { toque.t = 0; irA(S.zoom > 1.1 ? 1 : 2.2, [ev.clientX, ev.clientY]); return; }
    toque = { id: 'hueco', t: ahora, x: ev.clientX, y: ev.clientY };
    const clic = () => { e.alClicFuera(enTapa, limpio); };
    if (!ev.shiftKey) e.seleccionar([]);
    if (tactil) {
      empezar(ev, S.zoom > 1.001 ? { ...gestoMesa(ev), clic } : { clic, arranca: () => false });
      if (enTapa) alMantener(ev, 320, () => { const G = g; g = null; empezar(ev, gestoLazo(ev)); g.x = G.x; g.y = G.y; vibrar(8); arrancar(ev); });
    } else empezar(ev, gestoLazo(ev, clic));
  }

  oir(mesa, 'pointerdown', alBajarDedo, true);
  oir(mesa, 'pointerdown', alBajar);
  oir(window, 'pointermove', alMover);
  oir(window, 'pointerup', alSoltar);
  oir(window, 'pointercancel', alSoltar);
  oir(mesa, 'wheel', alRodar, { passive: false });
  oir(mesa, 'click', (ev) => { if (performance.now() - sinClic < 60) { ev.stopPropagation(); ev.preventDefault(); } }, true);
  oir(mesa, 'auxclick', (ev) => { if (ev.button === 1) ev.preventDefault(); });
  oir(capaEl, 'dblclick', (ev) => {
    const n = ev.target.closest('.ed-el');
    if (!n || S.editando === n.dataset.id || (enc && enc.fijo)) return;
    const el = porId(n.dataset.id);
    if (el) e.abrir(el);
  });
  // Safari en Mac cuenta el pellizco del trackpad con eventos propios
  let gs = 1;
  oir(mesa, 'gesturestart', (ev) => { ev.preventDefault(); if (dedos.size) return; gs = 1; anclar(); });
  oir(mesa, 'gesturechange', (ev) => {
    ev.preventDefault();
    if (dedos.size) return;
    const k = ev.scale / gs;
    gs = ev.scale;
    if (enc && enc.fijo) acercarEncuadre(k, ev.clientX, ev.clientY); else rodarZoom(k, ev.clientX, ev.clientY, true);
  });

  return {
    motor,
    viajera, chapa,
    gesto: () => g,
    ocupada: () => !!(g && g.en) || vivas.size > 0 || !!viaje,
    rebasar, viajar, posturas,
    viva: (id) => vivas.has(id),
    irA, anclar, aAgenda,
    /** Termina ya todo lo que estuviera en el aire. */
    terminar() { anular(); if (enc) cerrarEncuadre(); motor.terminar(); },
    encuadrar(el) { anclar(); const E = abrirEncuadre(el, true); if (E) { enMovimiento(false); marco.classList.add('ed-marco-foto'); } return !!E; },
    encuadrando: () => (enc && enc.fijo ? enc.id : null),
    cerrarEncuadre(cancelar) { cerrarEncuadre(cancelar); },
    moverEncuadre(dx, dy) { if (!enc) return; enc.v = sujetarVentana(moverVentana(enc.v, dx * enc.W, dy * enc.H, enc.W, enc.H), enc.zona, enc.lim); escribirEncuadre(); pintarEncuadre(); },
    acercarEncuadre(k) { if (!enc) return; acercarEncuadre(k); escribirEncuadre(); },
    /** La agenda cambió de tamaño: los píxeles de lo que estuviera en marcha ya no valen. */
    alMedir() {
      if (g && g.en && !g.camara) anular();
      if (vivas.size) { for (const p of [...vivas.values()]) posar(p); motor.quitar(tareaPiezas); enMovimiento(false); }
      if (enc) { enc.W = enc.el.w * S.W; enc.H = (enc.el.h != null ? enc.el.h : enc.el.w) * S.W; enc.ancho = 0; pintarEncuadre(); }
    },
    olvidar(id) { const p = vivas.get(id); if (p) { vivas.delete(id); bajar(p); p.n.style.willChange = ''; } },
    destruir() { clearTimeout(reloj); clearTimeout(quietoEnc); motor.destruir(); limpiezas.forEach((f) => f()); }
  };
}
