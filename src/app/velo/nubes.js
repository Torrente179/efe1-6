// Velo de nubes pintadas entre pasos. Las nubes entran desde fuera de la pantalla, se juntan y la
// tapan (con una niebla del color del papel detrás para los huecos); con la pantalla tapada se
// cambia de paso; después se abren hacia fuera, creciendo y desvaneciéndose.
//
//   const velo = crearVelo();
//   velo.precargar();              // baja y decodifica las nubes cuando la página está quieta
//   velo.pasar(() => irAlPaso());  // si las nubes aún no están, cambia sin velo
//   velo.pasar(cambio, { alAbrir }); // avisa cuando las nubes empiezan a abrirse (para el sonido)
//
// Las nubes son recortes de óleos generados (public/nubes/). Hay dos juegos: el de 1600 px y uno
// de 800 px para conexiones lentas o con ahorro de datos.

// Con el velo cerrado: centro (x, y) en fracción de la pantalla, ancho en fracción de la «base»
// (el ancho de pantalla en horizontal; en vertical, algo más que el alto) y capa.
const NUBES = [
  ['09-sombra',          0.50, 0.42, 1.25, 1],
  ['04-banco',           0.50, 0.08, 1.20, 2],
  ['07-monte',           0.18, 0.80, 0.85, 3],
  ['02-cumulo-grande-2', 0.82, 0.78, 0.90, 3],
  ['05-torre-a',         0.10, 0.32, 0.42, 4],
  ['06-torre-b',         0.90, 0.30, 0.44, 4],
  ['03-cumulo-mediano',  0.30, 0.36, 0.58, 5],
  ['08-globo',           0.72, 0.40, 0.46, 5],
  ['01-cumulo-grande',   0.50, 0.58, 0.98, 6],
];
const DUR_ENTRA = 1050, PASO_ENTRA = 50, TAPADO = 350, DUR_SALE = 1500, PASO_SALE = 40;
const CURVA_ENTRA = 'cubic-bezier(0.45, 0, 0.55, 1)';
const CURVA_SALE = 'cubic-bezier(0.55, 0, 0.45, 1)';

const dosCuadros = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export function crearVelo({ ruta = '/nubes/' } = {}) {
  let caja = null, niebla = null, piezas = null, cargando = null, enCurso = null;

  function juego() {
    const c = navigator.connection;
    return c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '')) ? '-movil' : '';
  }

  function montarCaja() {
    caja = document.createElement('div');
    caja.className = 'velo-nubes';
    caja.setAttribute('aria-hidden', 'true');
    caja.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;visibility:hidden;contain:strict';
    niebla = document.createElement('div');
    niebla.style.cssText = 'position:absolute;inset:-10%;opacity:0;background:radial-gradient(ellipse at 50% 55%, #fbf9f4 0%, #f2ecdf 55%, #e6dccb 100%)';
    caja.appendChild(niebla);
    document.body.appendChild(caja);
  }

  function precargar() {
    if (cargando) return cargando;
    const sufijo = juego();
    cargando = Promise.all(NUBES.map(async ([nombre, x, y, ancho, capa]) => {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.fetchPriority = 'low'; // la portada y las letras van antes
      img.src = `${ruta}${nombre}${sufijo}.webp`;
      await img.decode();
      img.style.cssText = `position:absolute;left:0;top:0;width:100px;height:auto;opacity:0;z-index:${capa};transform-origin:50% 50%`;
      return { img, x, y, ancho, proporcion: img.naturalHeight / img.naturalWidth };
    })).then((lista) => {
      if (!caja) montarCaja();
      for (const p of lista) caja.appendChild(p.img);
      piezas = lista;
      return true;
    }).catch(() => { cargando = null; return false; });
    return cargando;
  }

  // Coloca cada nube para el tamaño de pantalla de ahora y devuelve sus recorridos
  function medir() {
    const W = innerWidth, H = innerHeight;
    const base = Math.max(W, H * 1.25);
    const fuera = Math.max(W, H) * 0.75;
    return piezas.map((p) => {
      const w = p.ancho * base, h = w * p.proporcion;
      p.img.style.width = w + 'px';
      const cx = p.x * W - w / 2, cy = p.y * H - h / 2;
      let dx = p.x * W - W / 2, dy = p.y * H - H / 2;
      if (Math.hypot(dx, dy) < 40) { dx = 0; dy = 1; }
      const L = Math.hypot(dx, dy);
      dx = (dx / L) * fuera; dy = (dy / L) * fuera;
      const t = (k, s) => `translate3d(${cx + dx * k}px, ${cy + dy * k}px, 0) scale(${s})`;
      return { img: p.img, t };
    });
  }

  async function correr(cambio) {
    const recorridos = medir();
    caja.style.visibility = 'visible';
    caja.style.pointerEvents = 'auto';
    for (const r of recorridos) r.img.style.willChange = 'transform, opacity';
    const fin = DUR_ENTRA + PASO_ENTRA * (recorridos.length - 1);
    const entradas = recorridos.map((r, i) => r.img.animate([
      { transform: r.t(1.15, 0.7), opacity: 0 },
      { transform: r.t(0.35, 0.95), opacity: 1, offset: 0.45 },
      { transform: r.t(0, 1.05), opacity: 1 },
    ], { duration: DUR_ENTRA, delay: i * PASO_ENTRA, easing: CURVA_ENTRA, fill: 'forwards' }));
    niebla.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: fin, fill: 'forwards' });
    await Promise.all(entradas.map((a) => a.finished));
    // Tapado: se cambia de paso aquí. El cambio puede ser pesado (montar la mesa, el libro):
    // se deja asentar antes de abrir.
    try { enCurso.cambio?.(); } catch (e) { console.error(e); }
    enCurso.tapado = true;
    await dosCuadros();
    await esperar(TAPADO);
    enCurso.alAbrir?.();
    const salidas = recorridos.map((r, i) => r.img.animate([
      { transform: r.t(0, 1.05), opacity: 1 },
      { transform: r.t(0.6, 1.45), opacity: 1, offset: 0.45 },
      { transform: r.t(1.2, 1.8), opacity: 0 },
    ], { duration: DUR_SALE, delay: i * PASO_SALE, easing: CURVA_SALE, fill: 'forwards' }));
    niebla.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], { duration: DUR_SALE, fill: 'forwards' });
    caja.style.pointerEvents = 'none';
    await Promise.all(salidas.map((a) => a.finished));
    for (const r of recorridos) { r.img.getAnimations().forEach((a) => a.cancel()); r.img.style.willChange = ''; r.img.style.opacity = '0'; }
    niebla.getAnimations().forEach((a) => a.cancel());
    caja.style.visibility = 'hidden';
  }

  // Pasa de un paso a otro bajo las nubes. Si ya hay un paso en curso, el cambio nuevo sustituye
  // al pendiente (o se hace ya, si la pantalla ya está tapada o abriéndose).
  function pasar(cambio, { alAbrir } = {}) {
    if (enCurso) {
      if (enCurso.tapado) cambio(); else enCurso.cambio = cambio;
      return enCurso.promesa;
    }
    if (!piezas) { cambio(); precargar(); return Promise.resolve(); }
    enCurso = { cambio, tapado: false, alAbrir };
    enCurso.promesa = correr().catch((e) => { console.error(e); if (enCurso && !enCurso.tapado) enCurso.cambio?.(); alAbrir?.(); })
      .finally(() => { enCurso = null; if (caja) { caja.style.visibility = 'hidden'; caja.style.pointerEvents = 'none'; } });
    return enCurso.promesa;
  }

  return {
    precargar, pasar,
    listo: () => !!piezas,
    pasando: () => !!enCurso,
    cubre: (DUR_ENTRA + PASO_ENTRA * (NUBES.length - 1)) / 1000 // segundos que tardan en tapar la pantalla
  };
}
