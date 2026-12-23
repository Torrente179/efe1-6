// Sonido opcional, apagado por defecto. Todo se sintetiza con Web Audio:
// no hay archivos de audio. Volúmenes bajos a propósito.
export function crearSonido() {
  let ctx = null;
  let activo = false;
  let ruido = null;
  let maestro = null;

  function preparar() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    maestro = ctx.createGain();
    maestro.gain.value = 0.5;
    maestro.connect(ctx.destination);
    const n = ctx.sampleRate;
    ruido = ctx.createBuffer(1, n, n);
    const d = ruido.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  // Roce de papel: ruido filtrado que sube de tono
  function papel(fuerza = 1, dur = 0.24) {
    if (!activo || !ctx) return;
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
    if (!activo || !ctx) return;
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
    alternar() {
      activo = !activo;
      if (activo) { preparar(); ctx?.resume(); tono(660, 0.18, 0.05); }
      return activo;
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
