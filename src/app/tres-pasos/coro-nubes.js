// El sonido de las nubes que pasan entre un paso y otro: un coro muy suave que entra con ellas y se
// ilumina cuando se abren. Se sintetiza entero con Web Audio: no hay archivos que bajar ni
// grabaciones con licencia.
//
//   const coro = crearCoro(ctx, salida);
//   const pase = coro.entrar({ destino: 2, sentido: 1 });  // las nubes empiezan a juntarse
//   pase.abrir();                                          // las nubes se abren: el acorde florece
//
// Para que no canse:
// - Cada paso tiene su acorde y los cuatro forman una frase que se resuelve en «Tu agenda».
// - Cada acorde tiene varias posiciones y no sale dos veces seguidas la misma. Los destellos, la
//   afinación de las voces y su sitio en el estéreo se sortean cada vez.
// - Quien va y viene muchas veces seguidas lo oye cada vez más bajo, y vuelve solo a su volumen.
//
// `ctx` puede ser un OfflineAudioContext, para oírlo y medirlo sin abrir la página.

const hz = (nota) => 440 * 2 ** ((nota - 69) / 12);

// Notas MIDI, todas de Do mayor: así casan con los demás sonidos de la página (sonido.js)
const ACORDES = [
  // 1 · Nombre: Do con séptima y novena, volver a casa
  [[48, 55, 62, 64, 71], [52, 55, 60, 67, 74], [48, 55, 64, 71, 74]],
  // 2 · Demos: Fa con séptima y novena, flota
  [[53, 60, 64, 67, 72], [53, 57, 60, 67, 76], [48, 57, 60, 67, 76]],
  // 3 · Mesa de trabajo: Sol con sexta y novena, abierto
  [[55, 62, 64, 69, 74], [50, 55, 62, 71, 76], [55, 59, 62, 69, 76]],
  // 4 · Tu agenda: Do con novena, llega
  [[48, 55, 60, 67, 76], [48, 60, 64, 67, 74], [52, 55, 60, 67, 74]]
];
// Do, Re y Sol suenan en todos los acordes o al lado: con ellas entran las nubes, sin decir aún a dónde van
const ABIERTAS = new Set([0, 2, 7]);

const CUBRE = 1.45;         // lo que tardan las nubes en juntarse (nubes.js)
const REVERB = 3.6;         // segundos de sala
const CANSANCIO = 40;       // segundos que tarda en olvidarse una pasada
const NIVEL_MINIMO = 0.4;

// Subida lenta al principio y al final, como un coro que respira
const SUBIDA = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * Math.PI / 2) ** 2);

export function crearCoro(ctx, salida, { azar = Math.random } = {}) {
  const entre = (a, b) => a + (b - a) * azar();
  const nodo = (tipo, valores = {}) => {
    const n = ctx['create' + tipo]();
    for (const [k, v] of Object.entries(valores)) if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v;
    return n;
  };
  const panear = (x) => (ctx.createStereoPanner ? nodo('StereoPanner', { pan: x }) : nodo('Gain'));

  // ---------- Sala ----------
  // Una nave grande y oscura: ruido que se apaga, y los agudos antes que los graves
  function sala() {
    const n = Math.floor(ctx.sampleRate * REVERB);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ctx.sampleRate;
        const brillo = 0.05 + 0.5 * Math.exp(-t * 1.9);
        y += brillo * (azar() * 2 - 1 - y);
        d[i] = y * Math.min(1, t / 0.05) * Math.exp(-t * 1.75) * Math.min(1, (REVERB - t) / 0.4);
      }
    }
    return b;
  }
  function ruidoLargo() {
    const n = Math.floor(ctx.sampleRate * 3);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = azar() * 2 - 1;
    return b;
  }
  const mezcla = nodo('Gain', { gain: 0.6 });
  const directo = nodo('Gain', { gain: 0.42 });
  const humedo = nodo('Gain', { gain: 0.9 });
  const eco = nodo('Convolver', { buffer: sala() });
  const limpio = nodo('BiquadFilter', { type: 'highpass', frequency: 95, Q: 0.5 });
  const techo = nodo('BiquadFilter', { type: 'highshelf', frequency: 5200, gain: -7 });
  mezcla.connect(directo).connect(limpio);
  mezcla.connect(eco).connect(humedo).connect(limpio);
  limpio.connect(techo).connect(salida);

  const ruido = ruidoLargo();
  // Timbre de voz: muchos armónicos que caen deprisa; la vocal la ponen los formantes
  const ARM = 22;
  const im = new Float32Array(ARM);
  for (let k = 1; k < ARM; k++) im[k] = 1 / k ** 1.55;
  const voz = ctx.createPeriodicWave(new Float32Array(ARM), im);

  let anterior = null;
  let ultima = -1e9;
  let cansancio = 0;
  const ultimaPosicion = ACORDES.map(() => -1);

  function posicion(destino) {
    const lista = ACORDES[destino] || ACORDES[0];
    let i = Math.floor(azar() * lista.length);
    if (i === ultimaPosicion[destino]) i = (i + 1 + Math.floor(azar() * (lista.length - 1))) % lista.length;
    ultimaPosicion[destino] = i;
    return lista[i];
  }

  // Cuánto suena esta pasada según lo seguidas que hayan sido las últimas
  function medirNivel(t) {
    cansancio *= Math.exp(-(t - ultima) / CANSANCIO);
    ultima = t;
    const nivel = Math.max(NIVEL_MINIMO, 1 / (1 + 0.45 * cansancio));
    cansancio += 1;
    return nivel;
  }

  function entrar({ destino = 0, sentido = 1, cuando, cubre = CUBRE, nivel: fijo } = {}) {
    const t0 = Math.max(cuando ?? 0, ctx.currentTime) + 0.01;
    const nivel = fijo ?? medirNivel(t0);
    // La pasada anterior deja sitio: se funde con la nueva en vez de sumarse
    anterior?.callar(t0);

    const bus = nodo('Gain', { gain: nivel });
    bus.connect(mezcla);
    const fuentes = [];
    const arrancar = (f, t, ...resto) => { f.start(t, ...resto); fuentes.push(f); return f; };

    // ---------- Vocal: de «u» con las nubes cerradas a «a» cuando se abren ----------
    const coro = nodo('Gain', { gain: 1 });
    const cuerpo = nodo('BiquadFilter', { type: 'lowpass', frequency: 420, Q: 0.3 });
    const gCuerpo = nodo('Gain', { gain: 0.5 });
    coro.connect(cuerpo).connect(gCuerpo).connect(bus);
    const formantes = [[340, 690, 0.8, 4, 0.8], [780, 1130, 0.5, 5, 0.6], [2300, 2800, 0.12, 4, 0.9]].map(([u, a, g, q, luz]) => {
      const f = nodo('BiquadFilter', { type: 'bandpass', frequency: u, Q: q });
      const v = nodo('Gain', { gain: g });
      coro.connect(f).connect(v).connect(bus);
      return { f, u, a, v, g, luz };
    });

    // Una nota del coro: tres voces apenas desafinadas, cada una en su sitio y con su vibrato
    function cantar(nota, t, sube, vol) {
      const env = nodo('Gain', { gain: 0 });
      env.gain.setValueCurveAtTime(SUBIDA.map((v) => v * vol), t, sube);
      env.connect(coro);
      const centro = entre(-0.35, 0.35);
      const vib = nodo('Oscillator', { frequency: entre(4.1, 5.4) });
      arrancar(vib, t);
      for (const lado of [-1, 0, 1]) {
        const o = nodo('Oscillator', { frequency: hz(nota), detune: lado * entre(4, 9) + entre(-1.5, 1.5) });
        o.setPeriodicWave(voz);
        const hondo = nodo('Gain', { gain: 0 });
        hondo.gain.setValueAtTime(0, t);
        hondo.gain.linearRampToValueAtTime(entre(3, 6) * (lado || 1), t + sube + 0.6);
        vib.connect(hondo).connect(o.detune);
        const p = panear(Math.max(-1, Math.min(1, centro + lado * 0.5)));
        o.connect(p).connect(env);
        arrancar(o, t);
      }
      return { env, fin: t + sube };
    }
    // Las notas agudas, más bajas: el oído las encuentra antes
    const peso = (nota) => 0.1 * 2 ** (-(nota - 55) / 26);

    // ---------- Entran las nubes: las notas abiertas del acorde y un soplo de aire ----------
    const notas = posicion(destino);
    const abiertas = notas.filter((n) => ABIERTAS.has(n % 12));
    const color = notas.filter((n) => !ABIERTAS.has(n % 12));
    const CERRADO = 0.6;      // bajo las nubes se canta a media voz
    const voces = abiertas.map((n) => ({ ...cantar(n, t0, cubre, peso(n) * CERRADO), luego: peso(n) }));

    const base = nodo('Oscillator', { type: 'sine', frequency: hz(notas[0]) });
    const gBase = nodo('Gain', { gain: 0 });
    gBase.gain.setValueCurveAtTime(SUBIDA.map((v) => v * 0.05), t0, cubre);
    base.connect(gBase).connect(bus);
    arrancar(base, t0);
    voces.push({ env: gBase, fin: t0 + cubre, luego: 0.075 });

    const aire = nodo('BufferSource', { buffer: ruido, loop: true });
    const fAire = nodo('BiquadFilter', { type: 'bandpass', frequency: 240, Q: 0.7 });
    const gAire = nodo('Gain', { gain: 0 });
    const pAire = panear(-0.5 * sentido);
    fAire.frequency.setValueAtTime(240, t0);
    fAire.frequency.linearRampToValueAtTime(560, t0 + cubre);
    gAire.gain.setValueCurveAtTime(SUBIDA.map((v) => v * 0.05), t0, cubre);
    if (pAire.pan) { pAire.pan.setValueAtTime(-0.5 * sentido, t0); pAire.pan.linearRampToValueAtTime(0.5 * sentido, t0 + cubre + 1.8); }
    aire.connect(fAire).connect(gAire).connect(pAire).connect(bus);
    arrancar(aire, t0, entre(0, 2.5));
    voces.push({ env: gAire, fin: t0 + cubre, tau: 0.45 });

    let abierto = false;
    let fuera = false;

    // ---------- Se abren: llega la luz ----------
    function abrir({ cuando: cu, cola = 1 } = {}) {
      if (abierto) return;
      abierto = true;
      const t = Math.max(cu ?? 0, ctx.currentTime, t0 + cubre + 0.02);
      for (const { f, u, a, v, g, luz } of formantes) {
        f.frequency.setValueAtTime(u, t);
        f.frequency.linearRampToValueAtTime(a, t + 0.9);
        v.gain.setValueAtTime(g, t);
        v.gain.linearRampToValueAtTime(luz, t + 0.9);
      }
      for (const v of voces) {
        if (!v.luego) continue;
        v.env.gain.setTargetAtTime(v.luego, t, 0.28);
        v.fin = t + 0.8;
      }
      cuerpo.frequency.setValueAtTime(420, t);
      cuerpo.frequency.linearRampToValueAtTime(1500, t + 0.8);
      cuerpo.frequency.linearRampToValueAtTime(500, t + 3);
      color.forEach((n, i) => voces.push(cantar(n, t + i * 0.07, 0.75, peso(n) * 1.15)));
      // Una voz más, una octava por encima, y sobre ella un brillo de vidrio frotado
      const alta = notas[notas.length - 1 - Math.floor(azar() * 2)] + 12;
      voces.push(cantar(alta, t + 0.2, 0.9, peso(alta) * 0.7));
      for (const n of [notas[notas.length - 1] + 12, notas[notas.length - 2] + 24]) voces.push(brillar(n, t + entre(0.1, 0.35)));

      // Destellos: cristal muy lejano. Suben al avanzar y bajan al volver
      const clases = new Set(notas.map((n) => n % 12));
      const escala = [];
      for (let n = 79; n <= 98; n++) if (clases.has(n % 12)) escala.push(n);
      const cuantos = Math.max(2, Math.round(entre(5, 7.4) * nivel));
      let paso = 0;
      for (let i = 0; i < cuantos; i++) {
        paso += entre(0.13, 0.34);
        const k = Math.round((i / Math.max(1, cuantos - 1)) * (escala.length - 2) + entre(-1, 1));
        const lugar = Math.max(0, Math.min(escala.length - 1, k));
        destello(hz(escala[sentido < 0 ? escala.length - 1 - lugar : lugar]), t + paso, entre(0.016, 0.028));
      }

      // Y se van despacio con las últimas nubes
      const suelta = t + 0.85 * cola;
      let fin = 0;
      for (const v of voces) {
        const s = Math.max(suelta, v.fin + 0.02);
        const tau = (v.tau || 0.62) * cola;
        v.env.gain.setTargetAtTime(0, s, tau);
        fin = Math.max(fin, s + tau * 7);
      }
      for (const f of fuentes) { try { f.stop(fin); } catch { /* los destellos ya tienen su final */ } }
      fuentes[0].onended = soltar;
    }

    function brillar(nota, t) {
      const env = nodo('Gain', { gain: 0 });
      const vol = 0.011;
      env.gain.setValueCurveAtTime(SUBIDA.map((v) => v * vol), t, 0.9);
      env.connect(bus);
      for (const lado of [-1, 1]) {
        const o = nodo('Oscillator', { type: 'sine', frequency: hz(nota), detune: lado * entre(3, 6) });
        o.connect(panear(lado * 0.8)).connect(env);
        arrancar(o, t);
      }
      return { env, fin: t + 0.9, tau: 0.55 };
    }

    function destello(f, t, vol) {
      const p = panear(entre(-0.8, 0.8));
      const dura = entre(1.3, 2.2);
      for (const [mult, v, d] of [[1, 1, 1], [2, 0.22, 0.55], [3.01, 0.05, 0.3]]) {
        const o = nodo('Oscillator', { type: 'sine', frequency: f * mult });
        const g = nodo('Gain', { gain: 0 });
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol * v, t + 0.045);
        g.gain.setTargetAtTime(0, t + 0.045, (dura * d) / 4);
        o.connect(g).connect(p);
        o.start(t);
        o.stop(t + 0.045 + dura * d * 2);
      }
      p.connect(bus);
    }

    // Otra pasada empieza antes de que esta termine
    function callar(t) {
      if (fuera) return;
      bus.gain.setValueAtTime(nivel, t);
      bus.gain.setTargetAtTime(0, t, 0.45);
      if (!abierto) {
        abierto = true;
        for (const f of fuentes) f.stop(t + 3.5);
        fuentes[0].onended = soltar;
      }
    }
    function soltar() {
      fuera = true;
      bus.disconnect();
      if (anterior === pase) anterior = null;
    }

    const pase = { abrir, callar };
    anterior = pase;
    return pase;
  }

  // Al encender el sonido: una muestra corta y más baja de lo que se va a oír
  function saludar(cuando) {
    const t = Math.max(cuando ?? 0, ctx.currentTime);
    entrar({ destino: 3, sentido: 1, cuando: t, cubre: 0.55, nivel: 0.6 }).abrir({ cuando: t + 0.6, cola: 0.6 });
  }

  return { entrar, saludar };
}
