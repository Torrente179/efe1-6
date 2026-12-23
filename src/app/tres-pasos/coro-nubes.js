// El sonido de las nubes que pasan entre un paso y otro: un coro de voces reales. Mientras las nubes
// se juntan canta lejos y apagado; cuando se abren, estalla en un «aaah» luminoso con las sopranos
// arriba, como si se abriera el cielo.
//
//   const coro = await crearCoro(ctx, salida);
//   const pase = coro.entrar({ destino: 2, sentido: 1 });  // las nubes empiezan a juntarse
//   pase.abrir();                                          // las nubes se abren: «aaah»
//
// Las voces están en public/voces/ (licencia MIT, mira su LEEME.md): ocho notas que se afinan a las
// que pide cada acorde.
//
// Para que no canse:
// - Cada paso tiene su acorde, y los cuatro forman una frase que se resuelve en «Tu agenda».
// - Cada acorde tiene varias posiciones y no sale dos veces seguidas la misma. Las voces, su sitio en
//   el estéreo y los destellos se sortean cada vez.
// - Quien va y viene muchas veces seguidas lo oye cada vez más bajo, y vuelve solo a su volumen.
//
// `ctx` puede ser un OfflineAudioContext, para oírlo y medirlo sin abrir la página.

const hz = (nota) => 440 * 2 ** ((nota - 69) / 12);

// Notas MIDI. Acordes mayores y limpios, todos de Do mayor: así casan con los demás sonidos de la
// página (sonido.js). `nubes` son las notas de abajo, sin la tercera, que suenan con el cielo cerrado;
// `cielo`, las que llegan al abrirse.
const ACORDES = [
  // 1 · Nombre: Do, volver a casa
  [
    { nubes: [48, 55, 60], cielo: [64, 72, 76] },
    { nubes: [48, 55, 67], cielo: [64, 72, 79] },
    { nubes: [55, 60, 67], cielo: [64, 76, 79] }
  ],
  // 2 · Demos: Fa, se eleva
  [
    { nubes: [53, 60, 65], cielo: [69, 72, 77] },
    { nubes: [48, 53, 60], cielo: [69, 77, 81] },
    { nubes: [53, 60, 72], cielo: [69, 77, 84] }
  ],
  // 3 · Mesa de trabajo: Sol, abierto y brillante
  [
    { nubes: [55, 62, 67], cielo: [71, 74, 79] },
    { nubes: [50, 55, 62], cielo: [67, 71, 79] },
    { nubes: [55, 62, 74], cielo: [71, 79, 83] }
  ],
  // 4 · Tu agenda: Do otra vez, con todo el coro
  [
    { nubes: [48, 55, 60], cielo: [64, 72, 76, 84] },
    { nubes: [48, 55, 67], cielo: [64, 72, 79, 84] },
    { nubes: [48, 60, 67], cielo: [64, 76, 79, 84] }
  ]
];

const VOCES = [48, 54, 60, 66, 69, 72, 75, 81]; // notas grabadas
const CUBRE = 1.45;         // segundos que tardan las nubes en juntarse (nubes.js)
const SALA = 4.4;           // segundos de eco
const CANSANCIO = 40;       // segundos que tarda en olvidarse una pasada
const NIVEL_MINIMO = 0.4;

// Subida lenta al principio y al final, como un coro que respira
const SUBIDA = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * Math.PI / 2) ** 2);

// Las voces se bajan una sola vez
let bajada = null;
export function bajarVoces(ruta = '/voces/') {
  bajada ??= Promise.all(VOCES.map(async (nota) => {
    const r = await fetch(`${ruta}a${nota}.mp3`);
    if (!r.ok) throw new Error(`voz ${nota}: ${r.status}`);
    return r.arrayBuffer();
  })).catch((e) => { bajada = null; throw e; });
  return bajada;
}

export async function crearCoro(ctx, salida, { azar = Math.random, ruta } = {}) {
  const datos = await bajarVoces(ruta);
  const tomas = new Map(await Promise.all(datos.map(async (d, i) => [VOCES[i], await ctx.decodeAudioData(d.slice(0))])));

  const entre = (a, b) => a + (b - a) * azar();
  const nodo = (tipo, valores = {}) => {
    const n = ctx['create' + tipo]();
    for (const [k, v] of Object.entries(valores)) if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v;
    return n;
  };
  const panear = (x) => (ctx.createStereoPanner ? nodo('StereoPanner', { pan: x }) : nodo('Gain'));

  // ---------- Sala ----------
  // Una catedral: ruido que se apaga, y los agudos antes que los graves
  function sala() {
    const n = Math.floor(ctx.sampleRate * SALA);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ctx.sampleRate;
        y += (0.08 + 0.6 * Math.exp(-t * 1.5)) * (azar() * 2 - 1 - y);
        d[i] = y * Math.min(1, t / 0.04) * Math.exp(-t * 1.5) * Math.min(1, (SALA - t) / 0.5);
      }
    }
    return b;
  }
  function ruidoLargo() {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = azar() * 2 - 1;
    return b;
  }
  const mezcla = nodo('Gain', { gain: 0.42 });
  const directo = nodo('Gain', { gain: 0.5 });
  const humedo = nodo('Gain', { gain: 1 });
  const eco = nodo('Convolver', { buffer: sala() });
  const limpio = nodo('BiquadFilter', { type: 'highpass', frequency: 95, Q: 0.5 });
  mezcla.connect(directo).connect(limpio);
  mezcla.connect(eco).connect(humedo).connect(limpio);
  limpio.connect(salida);
  const ruido = ruidoLargo();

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
    // Las nubes tapan el coro: se oye apagado hasta que se abren
    const tapa = nodo('BiquadFilter', { type: 'lowpass', frequency: 520, Q: 0.4 });
    const luz = nodo('BiquadFilter', { type: 'highshelf', frequency: 2600, gain: 3 });
    tapa.frequency.setValueAtTime(520, t0);
    tapa.frequency.exponentialRampToValueAtTime(1000, t0 + cubre);
    tapa.connect(luz).connect(bus);
    const fuentes = [];
    const arrancar = (f, t, ...resto) => { f.start(t, ...resto); fuentes.push(f); return f; };

    // Una nota del coro: dos grupos de cantantes distintos, apenas desafinados entre sí
    function cantar(nota, t, sube, vol, desde = 0) {
      const env = nodo('Gain', { gain: 0 });
      env.gain.setValueCurveAtTime(SUBIDA.map((v) => v * vol), t, sube);
      env.connect(tapa);
      const cerca = [...VOCES].sort((a, b) => Math.abs(a - nota) - Math.abs(b - nota));
      const lado = azar() < 0.5 ? -1 : 1;
      [[cerca[0], 1, 0.3], [cerca[1], 0.6, -0.5]].forEach(([toma, parte, sitio], i) => {
        const f = nodo('BufferSource', { buffer: tomas.get(toma) });
        f.playbackRate.value = 2 ** ((nota - toma) / 12 + (i ? 1 : -1) * entre(2, 5) / 1200);
        const g = nodo('Gain', { gain: parte });
        f.connect(g).connect(panear(sitio * lado * entre(0.6, 1))).connect(env);
        arrancar(f, t + i * entre(0.01, 0.05), desde + entre(0, 0.06));
      });
      return { env, fin: t + sube };
    }
    // Las notas agudas, más bajas: el oído las encuentra antes
    const peso = (nota) => 0.5 * 2 ** (-(nota - 60) / 34);

    // ---------- Entran las nubes: voces graves y lejanas, y un soplo de aire ----------
    const { nubes, cielo } = posicion(destino);
    const voces = nubes.map((n) => ({ ...cantar(n, t0, cubre, peso(n) * 0.5), luego: peso(n) }));

    const aire = nodo('BufferSource', { buffer: ruido, loop: true });
    const fAire = nodo('BiquadFilter', { type: 'bandpass', frequency: 240, Q: 0.7 });
    const gAire = nodo('Gain', { gain: 0 });
    const pAire = panear(-0.5 * sentido);
    fAire.frequency.setValueAtTime(240, t0);
    fAire.frequency.linearRampToValueAtTime(560, t0 + cubre);
    gAire.gain.setValueCurveAtTime(SUBIDA.map((v) => v * 0.09), t0, cubre);
    if (pAire.pan) { pAire.pan.setValueAtTime(-0.5 * sentido, t0); pAire.pan.linearRampToValueAtTime(0.5 * sentido, t0 + cubre + 1.8); }
    aire.connect(fAire).connect(gAire).connect(pAire).connect(bus);
    arrancar(aire, t0, entre(0, 2.5));
    voces.push({ env: gAire, fin: t0 + cubre, tau: 0.4 });

    let abierto = false;
    let fuera = false;

    // ---------- Se abren: «aaah» ----------
    function abrir({ cuando: cu, cola = 1 } = {}) {
      if (abierto) return;
      abierto = true;
      const t = Math.max(cu ?? 0, ctx.currentTime, t0 + cubre + 0.02);
      tapa.frequency.setValueAtTime(1000, t);
      tapa.frequency.exponentialRampToValueAtTime(12000, t + 0.45);
      for (const v of voces) {
        if (!v.luego) continue;
        v.env.gain.setTargetAtTime(v.luego, t, 0.18);
        v.fin = t + 0.8;
      }
      // Las de arriba entran casi juntas, la más aguda la última
      cielo.forEach((n, i) => voces.push(cantar(n, t + i * 0.05, 0.38, peso(n) * 1.25, 0.12)));

      // Destellos: cristal muy lejano. Suben al avanzar y bajan al volver
      const clases = new Set(cielo.map((n) => n % 12));
      const escala = [];
      for (let n = 84; n <= 100; n++) if (clases.has(n % 12)) escala.push(n);
      const cuantos = Math.max(2, Math.round(entre(4, 6.4) * nivel));
      let paso = 0.25;
      for (let i = 0; i < cuantos; i++) {
        const k = Math.round((i / Math.max(1, cuantos - 1)) * (escala.length - 1) + entre(-0.7, 0.7));
        const lugar = Math.max(0, Math.min(escala.length - 1, k));
        destello(hz(escala[sentido < 0 ? escala.length - 1 - lugar : lugar]), t + paso, entre(0.02, 0.036));
        paso += entre(0.13, 0.32);
      }

      // Se sostiene mientras pasa la luz y se va despacio con las últimas nubes
      const suelta = t + 1.5 * cola;
      let fin = 0;
      for (const v of voces) {
        const s = Math.max(suelta, v.fin + 0.02);
        const tau = (v.tau || 0.55) * cola;
        v.env.gain.setTargetAtTime(0, s, tau);
        fin = Math.max(fin, s + tau * 7);
      }
      for (const f of fuentes) f.stop(fin);
      aire.onended = soltar;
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
        aire.onended = soltar;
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
    entrar({ destino: 3, sentido: 1, cuando: t, cubre: 0.45, nivel: 0.55 }).abrir({ cuando: t + 0.5, cola: 0.6 });
  }

  return { entrar, saludar };
}
