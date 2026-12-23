// La agenda del paso «Tu agenda» con el motor 3D. Envuelve la encuadernación de papel-motor.js
// (hecha con CSS) y responde a las mismas llamadas: aquella arma la agenda y, cuando termina, esta
// la recibe en la mano, la posa en la página y desde ahí se maneja de verdad. El motor se baja
// aparte y tarde; sin él, sin WebGL 2 o con la argolla y la pasta flexible, sigue la de CSS.

const conWebgl2 = (() => { let si; return () => (si ??= (() => { try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } })()); })();
const TACTIL = matchMedia('(pointer: coarse)').matches;
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const IMPRESAS = { mate: 'mate', terciopelo: 'terciopelo', lino: 'lino' };

/**
 * @param {object} enc         lo que devuelve crearEncuadernacion
 * @param {object} o
 * @param {HTMLElement} o.contenedor
 * @param {HTMLElement} o.hoja        hasta dónde puede salirse la sombra y el papel
 * @param {() => HTMLElement[]} o.paginas  guarda, páginas y guarda, vacías
 * @param {() => Promise<{ tipo: 'impresa' | 'estampada', imagen: Blob } | null>} o.portada
 * @param {() => Promise<{ tipo: 'impresa' | 'estampada', imagen: Blob } | null>} [o.contraportada]  sin fondo; null si va lisa
 * @param {() => { imagen: HTMLCanvasElement, tono: string }} o.guarda  papel pegado a las tapas
 * @param {object} o.sonido
 */
export function conAgenda3d(enc, { contenedor, hoja, paginas, portada, contraportada, guarda, sonido }) {
  let codigo = null, motor = null, vestido = null, lienzo = null;
  let modo = 'css', turno = 0, fis = {}, fisPuesto = '', artePuesto = null, tapaPuesta = null, artePuestoAtras = null, atrasPuesta = null;
  let caliente = null, lista = [], medidaTaco = 0, marcoPagina = null, enPantalla = false;
  const oyentes = new Set();
  const escena = contenedor.querySelector('.pm-enc');
  const sirve = () => fis.encuadernacion === 'libro' && conWebgl2();
  const avisar = (e) => { for (const f of oyentes) f(e); };
  enc.alHojear?.((e) => {
    if (modo !== 'css') return;
    avisar(e);
    if (!e.abierta) entrar();                      // se abrió antes de que llegara el motor: al cerrarla, entra
  });

  // ---------- código y motor ----------
  function bajar() {
    return (codigo ||= Promise.all([import('./agenda.js'), import('./vestido.js'), import('./rasterizar.js'), import('./disenos.js'), import('./texturas.js')])
      .then((m) => Object.assign({}, ...m)).catch((e) => { codigo = null; throw e; }));
  }

  // Las páginas se dibujan de a una. Las que ya se ven, enseguida; las vecinas esperan a que no se
  // mueva nada, porque copiar una página cuesta más de lo que cabe en un cuadro
  const pedidas = []; let pintando = false, enTurno = null;
  function pedirPagina(n, urge) {
    const i = n - 1;                               // cara 2 = página 1; las dos primeras son la hoja en blanco
    if (i < 1 || i > lista.length - 2) return null;
    const d = lista[i], ya = enTurno?.d === d ? enTurno : pedidas.find((p) => p.d === d);
    if (ya) { ya.urge ||= urge; return ya.promesa; }
    const p = { d, urge }; p.promesa = new Promise((r) => { p.res = r; });
    pedidas.push(p); turnarse();
    return p.promesa;
  }
  async function turnarse() {
    if (pintando) return;
    pintando = true;
    const { rasterizarPagina } = await bajar(), pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    while (pedidas.length) {
      let k = pedidas.findLastIndex((p) => p.urge);
      if (k < 0) { if (motor?.estado().moviendo) { await pausa(80); continue; } k = 0; }
      [enTurno] = pedidas.splice(k, 1);
      const { d, res } = enTurno;
      try { res(await rasterizarPagina(d, TACTIL ? 6 : 8)); } catch (e) { console.warn('No se pudo pintar una página', e); res(null); }
      enTurno = null;
      await pausa(0);
    }
    pintando = false;
  }

  function crear(c) {
    lista = paginas();
    if (motor && (Math.abs(medidaTaco - fis.tacoMm) > 0.05 || motor.hojas !== lista.length / 2 + 1)) desmontar();
    if (!motor) {
      lienzo = document.createElement('canvas');
      lienzo.className = 'agenda-viva';
      lienzo.tabIndex = -1;
      lienzo.setAttribute('role', 'group');
      lienzo.setAttribute('aria-label', 'Agenda. Con las flechas izquierda y derecha se pasan las páginas.');
      lienzo.setAttribute('data-teclas-propias', '');
      lienzo.addEventListener('keydown', teclas);
      contenedor.append(lienzo);
      medidaTaco = fis.tacoMm;
      motor = c.crearAgenda({
        lienzo, zona: contenedor, mesa: false, orbita: false, tactil: TACTIL,
        medidas: { tacoMm: fis.tacoMm, cejaMm: fis.cejaMm, radioMm: fis.radioMm }, hojas: lista.length / 2 + 1,
        encuadre: { az: -15, pol: 36, azAbierta: 0, polAbierta: 20, y: 6 },
        pagina: pedirPagina, alCambiar: alMover, alSonar: sonar
      });
      motor.hojas = lista.length / 2 + 1;
      motor.atender(false); motor.mostrar(false);
      vestido = c.crearVestido(motor, { tactil: TACTIL });
      fisPuesto = ''; artePuesto = artePuestoAtras = null; marcoPagina = null;
      caliente = Promise.race([motor.calentar(), new Promise((r) => setTimeout(r, 2500))]);
    }
  }
  async function montar() {
    const c = await bajar();
    crear(c);
    ajustar();
    await vestir(c);
    await caliente;
  }
  function desmontar() {
    vestido?.destruir(); motor?.destruir(); lienzo?.remove();
    motor = vestido = lienzo = null; pedidas.length = 0; caliente = null;
  }

  // ---------- con qué va vestida ----------
  async function vestir(c) {
    const [arte, arteAtras] = await Promise.all([portada(), contraportada?.() ?? null]), M = motor.M;
    if (arte && arte !== artePuesto) {
      const im = await createImageBitmap(arte.imagen);
      tapaPuesta = arte.tipo === 'estampada' ? c.siluetaEstampado(im, arte.seco && await createImageBitmap(arte.seco)) : im;
      artePuesto = arte; fisPuesto = '';
    }
    if (arteAtras !== artePuestoAtras) {
      const im = arteAtras && await createImageBitmap(arteAtras.imagen);
      atrasPuesta = im && (arteAtras.tipo === 'estampada' ? c.siluetaEstampado(im, arteAtras.seco && await createImageBitmap(arteAtras.seco)) : im);
      artePuestoAtras = arteAtras; fisPuesto = '';
    }
    const firma = JSON.stringify(fis);
    if (firma === fisPuesto) return;
    fisPuesto = firma;
    const estampada = !!fis.esEstampada, contra = fis.color || '#e9e3d6';
    vestido.poner({
      acabado: estampada ? (fis.acabado === 'cuero' ? 'cuero' : 'tela') : IMPRESAS[fis.acabado] || 'mate',
      hex: estampada ? fis.colorCubierta : contra,
      estampado: fis.estampado,
      tapa: tapaPuesta && ((g, w, h) => { if (!estampada) { g.fillStyle = contra; g.fillRect(0, 0, w, h); } c.colocarDiseno(g, w, h, tapaPuesta, M); }),
      contra: atrasPuesta && ((g, w, h) => { if (!estampada) { g.fillStyle = contra; g.fillRect(0, 0, w, h); } c.colocarDiseno(g, w, h, atrasPuesta, M); }),
      lomo: (g, w, h) => { if (!estampada) { g.fillStyle = contra; g.fillRect(0, 0, w, h); g.fillStyle = fis.tintaLomo || '#151517'; } if (fis.lomoTexto) c.textoLomo(g, w, h, fis.lomoTexto); }
    });
    motor.papel({ hex: fis.papelHex, canto: fis.cantoHex, fibra: fis.fibra, gramaje: fis.gramaje || 100, calibre: fis.calibre });
    motor.cinta(fis.colorDetalle, fis.cinta !== false);
    motor.elastico(fis.colorDetalle, fis.elastico !== false);
    const G = guarda();
    motor.guardas(G.imagen, G.tono);
    await Promise.race([vestido.listo, new Promise((r) => setTimeout(r, 1200))]);
  }

  // ---------- sitio en la página ----------
  // El lienzo es más grande que el hueco de la agenda: ahí caben la sombra y las hojas que se levantan
  function ajustar() {
    if (!motor) return false;
    const c = contenedor.getBoundingClientRect(), h = hoja.getBoundingClientRect(), cw = contenedor.clientWidth, ch = contenedor.clientHeight;
    if (!c.width || !c.height || !cw || !ch) return false;
    const k = c.width / cw, izq = (c.left - h.left) / k, arr = (c.top - h.top) / k, der = (h.right - c.right) / k, aba = (h.bottom - c.bottom) / k;
    // cerrada, a los lados cabe además la tapa abierta: al abrirla pasa por encima de la página
    const lado = Math.max(cw * 0.3, motor.estado().abierta ? 0 : 265 * Math.min(cw / 208, ch / 252) - cw / 2 + 40);
    const [l, t, r, b] = [Math.min(izq, lado), Math.min(arr, ch * 0.32), Math.min(der, lado), Math.min(aba, ch * 0.3)].map((v) => Math.max(0, Math.round(v)));
    const w = Math.round(cw) + l + r, a = Math.round(ch) + t + b, libre = { x: l, y: t, w: cw, h: ch };
    Object.assign(lienzo.style, { left: -l + 'px', top: -t + 'px', width: w + 'px', height: a + 'px' });
    // si el hueco cambió de sitio (al abrirla la página se reacomoda), la agenda va de uno a otro
    const x = (c.left - h.left) / k - l, y = (c.top - h.top) / k - t;
    const m = marcoPagina && motor.marco, desde = m ? { x: m.x + marcoPagina.x - x, y: m.y + marcoPagina.y - y, w: m.w, h: m.h } : null;
    marcoPagina = { x, y };
    motor.tamano(w, a, libre, enPantalla ? desde : null);
    if (enPantalla) motor.pintarYa();
    return true;
  }
  const vigia = 'ResizeObserver' in window ? new ResizeObserver(() => { if (modo === '3d') ajustar(); }) : null;
  vigia?.observe(contenedor);

  // ---------- entrada: de la agenda recién armada a la de verdad ----------
  async function entrar() {
    const mio = ++turno;
    if (!sirve()) return;
    try { await montar(); } catch (e) { console.warn('La agenda 3D no se pudo preparar', e); return; }
    const e = enc.estado();
    if (mio !== turno || modo === '3d' || e.t < 1 || e.abierta) return;
    ajustar();
    const v = (n) => parseFloat(escena.style.getPropertyValue(n)) || 0, tapa = escena.querySelector('.pm-tapa').getBoundingClientRect(), l = lienzo.getBoundingClientRect(), k = l.width / lienzo.clientWidth || 1;
    const centro = { x: (tapa.left + tapa.width / 2 - l.left) / k, y: (tapa.top + tapa.height / 2 - l.top) / k };
    modo = '3d'; enPantalla = true;
    motor.mostrar(true);
    if (quieto.matches) motor.pintarYa();
    else motor.enMano({ ...centro, escala: v('--pm-bw') / motor.M.WB, giro: [v('--pm-rx'), v('--pm-ry'), v('--pm-rz')] });
    lienzo.tabIndex = 0;
    contenedor.toggleAttribute('data-viva', true);
    contenedor.dataset.cursor = 'Tómala';
    setTimeout(() => { if (modo === '3d' && mio === turno) { motor.posar(); motor.atender(true); } }, quieto.matches ? 0 : 280);
  }
  function salir() {
    turno++;
    if (modo !== '3d') return;
    const abierta = motor.estado().abierta;
    modo = 'css'; enPantalla = false; marcoPagina = null;
    contenedor.toggleAttribute('data-viva', false);
    lienzo.tabIndex = -1;
    motor.atender(false); motor.poner({ beta: 0, pasadas: 0, b: 1 }); motor.mostrar(false);
    if (abierta) avisar({ abierta: false, pliego: 0, total: 0 });
  }

  // ---------- lo que pasa en la agenda, contado como lo espera la página ----------
  // pliego 0 = guarda y primera página, igual que en la de CSS; la hoja en blanco es el −1
  let previo = '';
  function estado3d() {
    const s = motor.estado();
    return { abierta: s.abierta, pliego: s.pasadas - 1, total: s.hojas - 1, primero: s.pasadas <= 0, ultimo: s.pasadas >= s.hojas, enBlanco: s.pasadas === 0 || s.pasadas === s.hojas };
  }
  function alMover() {
    if (modo !== '3d') return;
    const e = estado3d(), f = `${e.abierta} ${e.abierta && e.pliego}`;
    if (f === previo) return;
    previo = f; avisar(e);
  }
  function sonar(tipo, f) {
    if (tipo === 'roce') sonido.hoja(f); else if (tipo === 'posa') sonido.hoja(f * 0.4);
    else if (tipo === 'tapa' || tipo === 'mesa') sonido.golpe?.(f); else if (tipo === 'tela') sonido.roce?.(f); else if (tipo === 'elastico') sonido.chasquido?.(f);
  }
  function teclas(ev) {
    if (modo !== '3d' || ev.altKey || ev.metaKey || ev.ctrlKey) return;
    const ab = motor.estado().abierta, hacer = {
      ArrowRight: ab && motor.adelante, PageDown: ab && motor.adelante, ArrowLeft: ab && motor.atras, PageUp: ab && motor.atras,
      Home: ab && (() => motor.irA(0)), End: ab && (() => motor.irA(motor.hojas)), Escape: ab && motor.cerrar,
      Enter: !ab && motor.abrir, ' ': ab ? motor.adelante : motor.abrir
    }[ev.key];
    if (hacer) { ev.preventDefault(); hacer(); }
  }

  const es3d = () => modo === '3d';
  return {
    ...enc,
    /** Baja el código y arma el motor con la página quieta, para que al llegar no trabe la entrada */
    async preparar() {
      if (motor || !sirve()) return;
      try {
        const c = await bajar();
        await new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 4000 }) : setTimeout(r, 600)));
        if (!motor && sirve()) crear(c);
      } catch { /* se intenta otra vez al llegar */ }
    },
    reproducir() {
      salir();
      // la portada se copia mientras se arma, no al final
      if (sirve()) montar().catch(() => {});
      const fin = Promise.resolve(enc.reproducir());
      fin.then(() => { if (enc.estado().t >= 1) entrar(); });
      return fin;
    },
    reiniciar() { salir(); enc.reiniciar(); },
    fijar(v) { salir(); enc.fijar(v); if (enc.estado().t >= 1) entrar(); },
    ladear(...a) { if (!es3d()) enc.ladear(...a); },
    actualizar(cambios = {}) {
      Object.assign(fis, cambios);
      enc.actualizar(cambios);
      if (!es3d()) { if (enc.estado().t >= 1) entrar(); return; }        // de argolla a libro, ya armada
      if (!sirve() || Math.abs(medidaTaco - fis.tacoMm) > 0.05) { salir(); entrar(); } else montar().catch(() => {});
    },
    abrir() { if (es3d()) motor.abrir(); else return enc.abrir(); },
    cerrar() { if (es3d()) motor.cerrar(); else return enc.cerrar(); },
    pasar(n) { if (es3d()) (n > 0 ? motor.adelante : motor.atras)(); else return enc.pasar(n); },
    irAPliego(n) { if (es3d()) motor.irA(n + 1); else return enc.irAPliego(n); },
    alHojear(fn) { oyentes.add(fn); return () => oyentes.delete(fn); },
    refrescarPaginas() { if (es3d()) { lista = paginas(); if (motor.hojas !== lista.length / 2 + 1) { salir(); entrar(); } else motor.repintar(); } else enc.refrescarPaginas(); },
    estado() { const e = enc.estado(); return es3d() ? { ...e, ...estado3d(), t: 1 } : e; },
    get motor() { return motor; }, get modo() { return modo; },
    destruir() { salir(); vigia?.disconnect(); desmontar(); enc.destruir(); }
  };
}
