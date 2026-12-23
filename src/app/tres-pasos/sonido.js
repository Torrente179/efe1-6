// Sonido opcional, apagado por defecto. Volúmenes bajos a propósito.
// El papel y los avisos se sintetizan con Web Audio. El coro de las nubes vive en coro-nubes.js:
// su código y sus voces solo se bajan si alguien enciende el sonido.
const ALMACEN = 'paca-sonido';
const VOLUMEN = 0.5;

export function crearSonido() {
  let ctx = null;
  let ruido = null;
  let maestro = null;
  let coro = null;
  let trayendo = null;
  let dormir = 0;

  // Lo que eligió la última vez. Sin elegir, apagado.
  let elegido = null;
  try { elegido = localStorage.getItem(ALMACEN); } catch {}
  let activo = elegido === '1';

  const pedirCoro = () => import('./coro-nubes.js');

  function preparar() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    maestro = ctx.createGain();
    maestro.gain.value = VOLUMEN;
    maestro.connect(ctx.destination);
    const n = ctx.sampleRate;
    ruido = ctx.createBuffer(1, n, n);
    const d = ruido.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  // El navegador solo deja sonar después de un gesto, y en el celular vuelve a dormir el audio
  // tras una llamada o al bloquear la pantalla: se despierta cada vez que hace falta
  function despierto() {
    if (!activo || !ctx) return false;
    if (ctx.state !== 'running') ctx.resume()?.catch?.(() => {});
    return true;
  }

  function traerCoro() {
    trayendo ??= pedirCoro()
      .then((m) => m.crearCoro(ctx, maestro))
      .then((c) => (coro = c))
      .catch(() => (trayendo = null)); // sin red no hay coro: se vuelve a pedir la próxima vez
    return trayendo;
  }

  // Quien lo dejó encendido lo oye también en la próxima visita, desde su primer toque
  if (activo) {
    (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => pedirCoro().then((m) => m.bajarVoces()).catch(() => {}), { timeout: 5000 });
    const gestos = ['pointerdown', 'pointerup', 'keydown'];
    const alTocar = () => {
      if (activo) { preparar(); despierto(); traerCoro(); }
      if (!activo || !ctx || ctx.state === 'running') gestos.forEach((g) => removeEventListener(g, alTocar, true));
    };
    gestos.forEach((g) => addEventListener(g, alTocar, true));
  }

  function volumen(v, tau) {
    if (!maestro) return;
    const t = ctx.currentTime;
    maestro.gain.cancelScheduledValues(t);
    maestro.gain.setTargetAtTime(v, t, tau);
  }

  // Roce de papel: ruido filtrado que sube de tono
  function papel(fuerza = 1, dur = 0.24) {
    if (!despierto()) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = ruido;
    src.playbackRate.value = 0.7 + Math.random() * 0.5;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(4200, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12 * fuerza, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(maestro);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  function tono(frec, dur = 0.12, vol = 0.05, tipo = 'sine') {
    if (!despierto()) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(frec, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(maestro);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // Golpe sordo de una tapa o de la agenda sobre la madera
  function golpe(fuerza = 1) {
    if (!activo || !ctx) return;
    const t = ctx.currentTime, v = Math.max(0.05, Math.min(1, fuerza));
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    o.connect(g).connect(maestro); o.start(t); o.stop(t + 0.2);
    const s = ctx.createBufferSource(); s.buffer = ruido;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 750;
    const h = ctx.createGain(); h.gain.setValueAtTime(0.16 * v, t); h.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    s.connect(f).connect(h).connect(maestro); s.start(t, Math.random() * 0.5, 0.1);
  }

  return {
    get activo() { return activo; },
    // Si alguna vez lo encendió o lo apagó
    get elegido() { return elegido !== null; },
    alternar() {
      activo = !activo;
      elegido = activo ? '1' : '0';
      try { localStorage.setItem(ALMACEN, elegido); } catch {}
      clearTimeout(dormir);
      if (activo) {
        preparar();
        despierto();
        volumen(VOLUMEN, 0.05);
        traerCoro().then((c) => { if (activo) c?.saludar(); });
      } else {
        // Se calla ya, también a mitad de las nubes, y el audio se duerme cuando no queda eco
        volumen(0, 0.08);
        dormir = setTimeout(() => { if (!activo) ctx?.suspend(); }, 6000);
      }
      return activo;
    },
    // Las nubes entre pasos. Devuelve el pase, para avisarle cuando se abren: pase.abrir()
    nubes(opciones) {
      if (!despierto()) return null;
      if (coro) return coro.entrar(opciones);
      // El primer toque de la visita ya hace pasar las nubes: el coro se suma en cuanto llegan sus
      // voces. Si las nubes ya se abrieron, se queda callado: un «aaah» tarde no acompaña nada.
      let pase = null;
      let abiertas = false;
      const desde = performance.now();
      traerCoro().then((c) => {
        if (!activo || !c || abiertas) return;
        pase = c.entrar({ ...opciones, cubre: Math.max(0.3, opciones.cubre - (performance.now() - desde) / 1000) });
      });
      return { abrir() { abiertas = true; pase?.abrir(); } };
    },
    tecla() { tono(520 + Math.random() * 160, 0.07, 0.025, 'triangle'); },
    hoja(fuerza = 1) { papel(fuerza, 0.26); },
    golpe,
    roce(fuerza = 1) { papel(0.5 * fuerza, 0.16); },
    chasquido(fuerza = 1) { tono(196, 0.09, 0.06 * fuerza, 'triangle'); },
    elegir() { tono(587.33, 0.16, 0.04); setTimeout(() => tono(880, 0.2, 0.035), 70); },
    listo() { [523.25, 659.25, 783.99].forEach((f, i) => setTimeout(() => tono(f, 0.5, 0.035), i * 110)); }
  };
}
