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
 * @param {(texto: string) => void} o.rotular  lo que dice el rótulo que sigue al cursor
 * @param {() => boolean} [o.enTurno]  ¿la página está en el paso de la agenda? Fuera de él no toma las teclas
 * @param {object} o.sonido
 */
export function conAgenda3d(enc, { contenedor, hoja, paginas, portada, contraportada, guarda, rotular = () => {}, enTurno: esElPaso = () => true, sonido }) {
  let codigo = null, motor = null, vestido = null, lienzo = null;
  let modo = 'css', turno = 0, fis = {}, fisPuesto = '', artePuesto = null, tapaPuesta = null, artePuestoAtras = null, atrasPuesta = null;
  let caliente = null, lista = [], medidaTaco = 0, marcoPagina = null, enPantalla = false;
  const oyentes = new Set();
  const escena = contenedor.querySelector('.pm-enc');
  const sirve = () => fis.encuadernacion === 'libro' && conWebgl2();
  const avisar = (e) => { for (const f of oyentes) f(e); };
  enc.alHojear?.((e) => {
    if (modo !== 'css') return;
    avisar({ ...e, modo });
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
  function pedirPagina(n, urge, fina = false) {
    const i = n - 1;                               // cara 2 = página 1; las dos primeras son la hoja en blanco
    if (i < 1 || i > lista.length - 2) return null;
    const d = lista[i], misma = (p) => p?.d === d && p.fina === fina, ya = misma(enTurno) ? enTurno : pedidas.find(misma);
    if (ya) { ya.urge ||= urge; return ya.promesa; }
    const p = { d, urge, fina }; p.promesa = new Promise((r) => { p.res = r; });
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
      const { d, res, fina } = enTurno;
      // fina: para leerla de cerca
      try { res(await rasterizarPagina(d, TACTIL ? (fina ? 11 : 6) : fina ? 16 : 8)); } catch (e) { console.warn('No se pudo pintar una página', e); res(null); }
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
      lienzo.setAttribute('aria-label', 'Agenda en 3D. Cerrada, las flechas la giran y Entrar la abre. Abierta, las flechas pasan las páginas, más y menos acercan, y Escape la cierra.');
      lienzo.setAttribute('data-teclas-propias', '');
      lienzo.addEventListener('focus', () => conTeclas(tabulo)); lienzo.addEventListener('blur', () => conTeclas(false));
      contenedor.append(lienzo);
      medidaTaco = fis.tacoMm;
      motor = c.crearAgenda({
        lienzo, zona: contenedor, tactil: TACTIL,
        medidas: { tacoMm: fis.tacoMm, cejaMm: fis.cejaMm, radioMm: fis.radioMm }, hojas: lista.length / 2 + 1,
        encuadre: { az: -15, pol: 36, azAbierta: 0, polAbierta: 15, y: 6 },
        pagina: pedirPagina, alCambiar: alMover, alApuntar: apuntar, alSonar: sonar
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
    await caliente;
    // con otro material hay sombreadores nuevos
    if (await vestir(c)) await Promise.race([motor.calentar(), new Promise((r) => setTimeout(r, 1200))]);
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
    if (firma === fisPuesto) return false;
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
    return true;
  }

  // ---------- sitio en la página ----------
  // Abierta, el lienzo llena la hoja del paso, porque debajo aparece la mesa. Cerrada basta con algo más
  // que el hueco de la agenda, donde cabe la sombra: si la hoja cabe en la pantalla el lienzo no cambia
  // de tamaño (eso traba) y solo se pinta ese trozo; si es larga, como en el celular, se encoge.
  function ajustar() {
    if (!motor) return false;
    const c = contenedor.getBoundingClientRect(), h = hoja.getBoundingClientRect(), cw = contenedor.clientWidth, ch = contenedor.clientHeight;
    if (!c.width || !c.height || !cw || !ch) return false;
    const e = motor.estado(), plena = e.abierta || e.enMesa;
    const k0 = c.width / cw, k = Math.abs(k0 - 1) < 0.004 ? 1 : k0;      // clientWidth viene redondeado
    const izq = (c.left - h.left) / k, arr = (c.top - h.top) / k, der = (h.right - c.right) / k, aba = (h.bottom - c.bottom) / k;
    // cerrada, a los lados cabe además la tapa abierta: al abrirla pasa por encima de la página
    const lado = plena ? Infinity : Math.max(cw * 0.3, 265 * Math.min(cw / 208, ch / 252) - cw / 2 + 40), arriba = plena ? Infinity : ch * 0.32, abajo = plena ? Infinity : ch * 0.3;
    const [l, t, r, b] = [Math.min(izq, lado), Math.min(arr, arriba), Math.min(der, lado), Math.min(aba, abajo)].map((v) => Math.max(0, plena ? Math.ceil(v) : Math.round(v)));
    const w0 = Math.round(cw) + l + r, a0 = Math.round(ch) + t + b, fijo = ch > (h.height / k) * 0.6;
    // el lienzo: lo que se pinta, o la hoja entera
    const X = fijo ? Math.max(0, Math.round(izq)) : l, Y = fijo ? Math.max(0, Math.round(arr)) : t, w = fijo ? Math.round(h.width / k) : w0, a = fijo ? Math.round(h.height / k) : a0;
    const libre = { x: X, y: Y, w: cw, h: ch }, recorte = fijo && !plena ? { x: X - l, y: Y - t, w: w0, h: a0 } : null;
    Object.assign(lienzo.style, { left: -X + 'px', top: -Y + 'px', width: w + 'px', height: a + 'px' });
    // si el hueco cambió de sitio (al abrirla la página se reacomoda), la agenda va de uno a otro
    const x = (c.left - h.left) / k - X, y = (c.top - h.top) / k - Y;
    const m = marcoPagina && motor.marco, desde = m ? { x: m.x + marcoPagina.x - x, y: m.y + marcoPagina.y - y, w: m.w, h: m.h } : null;
    marcoPagina = { x, y };
    if (motor.tamano(w, a, libre, enPantalla ? desde : null, recorte) && enPantalla) motor.pintarYa();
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
    setTimeout(() => { if (modo === '3d' && mio === turno) { motor.posar(); motor.atender(true); contar(true); motor.est.traerMesa(); } }, quieto.matches ? 0 : 280);
  }
  function salir() {
    turno++;
    if (modo !== '3d') return;
    const abierta = motor.estado().abierta;
    modo = 'css'; enPantalla = false; marcoPagina = null; plena = false;
    contenedor.toggleAttribute('data-viva', false);
    lienzo.tabIndex = -1;
    motor.atender(false); motor.enMesa(false); motor.poner({ beta: 0, pasadas: 0, b: 1 }); motor.mostrar(false);
    apuntar(null); previo = '';
    avisar({ abierta: false, pliego: 0, total: 0, modo });
  }

  // ---------- lo que pasa en la agenda, contado como lo espera la página ----------
  // pliego 0 = guarda y primera página, igual que en la de CSS; la hoja en blanco es el −1
  let previo = '', plena = false;
  function estado3d() {
    const s = motor.estado();
    return {
      modo, abierta: s.abierta, pliego: s.pasadas - 1, total: s.hojas - 1, primero: s.pasadas <= 0, ultimo: s.pasadas >= s.hojas, enBlanco: s.pasadas === 0 || s.pasadas === s.hojas,
      cara: s.cara, zoom: s.zoom, zoomMax: s.zoomMax
    };
  }
  function contar(si = false) {
    if (modo !== '3d') return;
    const e = estado3d(), f = [e.abierta, e.abierta && e.pliego, e.cara, e.zoom].join();
    if (f === previo && !si) return;
    previo = f; avisar(e);
  }
  function alMover(s) {
    if (modo !== '3d') return;
    // al abrirla el lienzo crece hasta llenar la hoja y aparece la mesa; al cerrarla se va la mesa y,
    // cuando ya no se ve, vuelve a su tamaño
    const p = s.abierta || s.enMesa;
    if (s.abierta && !plena) lienzo.focus({ preventScroll: true });
    contar();
    if (p !== plena) { plena = p; ajustar(); }
    motor.enMesa(s.abierta);
  }

  // Lo que se puede hacer con lo que hay bajo el mouse. El rótulo de las páginas se retira cuando ya
  // se vio cómo se pasan; el cursor sigue diciéndolo.
  const DICE = { libro: 'Arrastra para girarla', borde: 'Ábrela', sig: 'Siguiente', ant: 'Anterior', cerrar: 'Cerrar', cerca: '', fondo: '' };
  let vistas = 0;
  function apuntar(z) {
    if (z) contenedor.dataset.sobre = z; else delete contenedor.dataset.sobre;
    rotular((z === 'sig' || z === 'ant') && vistas > 3 ? '' : DICE[z] || '');
  }
  function sonar(tipo, f) {
    if (tipo === 'hoja' || tipo === 'roce') vistas++;
    if (tipo === 'roce') sonido.hoja(f); else if (tipo === 'posa') sonido.hoja(f * 0.4);
    else if (tipo === 'tapa' || tipo === 'mesa') sonido.golpe?.(f); else if (tipo === 'tela') sonido.roce?.(f); else if (tipo === 'elastico') sonido.chasquido?.(f);
  }
  // Abierta, las flechas pasan páginas aunque el foco esté en un botón o en ninguna parte; cerrada, solo
  // si el foco está en ella, porque ahí las flechas cambian de paso
  function teclas(ev) {
    if (modo !== '3d' || ev.defaultPrevented || ev.altKey || ev.metaKey || ev.ctrlKey) return;
    const { abierta: ab, zoom } = motor.estado(), de = ev.target;
    if (de !== lienzo && (!ab || !esElPaso() || de.closest?.('input, textarea, select, dialog, [contenteditable]') || ((ev.key === ' ' || ev.key === 'Enter') && de.closest?.('button, a')))) return;
    const hacer = (ab ? {
      ArrowRight: motor.adelante, PageDown: motor.adelante, ' ': motor.adelante, ArrowLeft: motor.atras, PageUp: motor.atras,
      Home: () => motor.irA(0), End: () => motor.irA(motor.hojas), Escape: zoom > 1 ? motor.enderezar : motor.cerrar,
      '+': () => motor.acercar(1), '=': () => motor.acercar(1), '-': () => motor.acercar(-1), 0: motor.enderezar
    } : { Enter: motor.abrir, ' ': motor.abrir, ArrowRight: () => motor.siguienteCara(1), ArrowLeft: () => motor.siguienteCara(-1), Escape: () => motor.mirar('frente') })[ev.key];
    if (hacer) { ev.preventDefault(); ev.stopPropagation(); hacer(); }
    if (hacer && !ab && ev.key.startsWith('Arrow')) conTeclas(true);
  }
  const conTeclas = (si) => contenedor.toggleAttribute('data-teclas', si);
  let tabulo = false;
  const alTeclear = (ev) => { tabulo = ev.key === 'Tab'; }, alPulsar = () => { tabulo = false; conTeclas(false); };

  document.addEventListener('keydown', teclas);
  document.addEventListener('keydown', alTeclear, true);
  document.addEventListener('pointerdown', alPulsar, true);
  // el clic no le quita el foco: así las flechas siguen siendo suyas
  const alPisar = (ev) => { if (modo === '3d') { ev.preventDefault(); if (motor.estado().abierta) lienzo.focus({ preventScroll: true }); } };
  contenedor.addEventListener('mousedown', alPisar);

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
    /** Enseña un lado de la agenda: 'frente', 'lomo', 'canto' o 'atras'. Solo la agenda 3D da la vuelta. */
    mirar(cara) { if (es3d()) motor.mirar(cara); },
    /** Abierta, se acerca (n > 0) o se aleja un paso */
    acercar(n) { if (es3d()) motor.acercar(n); },
    alHojear(fn) { oyentes.add(fn); return () => oyentes.delete(fn); },
    refrescarPaginas() { if (es3d()) { lista = paginas(); if (motor.hojas !== lista.length / 2 + 1) { salir(); entrar(); } else motor.repintar(); } else enc.refrescarPaginas(); },
    estado() { const e = enc.estado(); return es3d() ? { ...e, ...estado3d(), t: 1 } : e; },
    get motor() { return motor; }, get modo() { return modo; },
    destruir() { salir(); vigia?.disconnect(); document.removeEventListener('keydown', teclas); document.removeEventListener('keydown', alTeclear, true); document.removeEventListener('pointerdown', alPulsar, true); contenedor.removeEventListener('mousedown', alPisar); desmontar(); enc.destruir(); }
  };
}
