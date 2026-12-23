// La mesa de trabajo como mesa de verdad: una superficie (roble, piedra o lino) y la luz de una
// ventana con una rama de olivo delante. La hora mueve el sol, y con él las sombras de la agenda y
// de las bandejas.
//
// Pinta poco y solo cuando hace falta:
//  - la superficie se calcula una vez (y otra si cambia el tamaño, la hora o el material) y queda
//    copiada en un canvas 2D quieto, detrás de todo;
//  - las sombras van en un canvas de baja resolución que solo se mueve mientras hay aire: al llegar
//    a la mesa y al pasar el puntero. Después la rama se queda quieta y no se pinta nada.
// El roble es una imagen hecha a escala real (motor/mesa/roble.py) y aquí se ilumina: relieve del poro,
// barniz satinado y color de la hora. Sin WebGL, o si el navegador lo hace por software, no se pinta nada
// de esto y queda el mismo roble, quieto, como fondo (.mesa-quieta en editor.css). Se carga al acercarse
// a la mesa (ponerLuz en tres-pasos.js), nunca al abrir la página.

const CLAVE = 'paca-mesa-luz';
// El orden es el número que recibe piso() en el sombreador. La mesa siempre abre en el primero: piedra y
// lino se eligen en «Luz» y duran esa visita
const PISOS = [['roble', 'Roble'], ['piedra', 'Piedra'], ['lino', 'Lino']];
const HORA_MIN = 6;
const HORA_MAX = 21;
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mezclar = (a, b, t) => a + (b - a) * t;
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = (a, b, v) => { const t = limitar((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- Rama de olivo ----------
// Cuatro ramas que entran por arriba. Cada hoja es un resorte: el aire la empuja y vuelve a su sitio.
const RAMAS = [
  // x, y (0,0 = centro de arriba; 1 = alto de la mesa), ángulo, largo, curva, hojas, largo de hoja
  { x: -0.80, y: -0.12, a: 0.62, l: 0.86, c: 0.26, n: 20, h: 0.100 },
  { x: -0.34, y: -0.20, a: 1.02, l: 0.56, c: -0.16, n: 14, h: 0.088 },
  { x: 0.86, y: -0.10, a: 2.32, l: 0.74, c: -0.24, n: 18, h: 0.106 },
  { x: 0.40, y: -0.22, a: 1.72, l: 0.46, c: 0.12, n: 12, h: 0.084 }
];
const TRAMOS = 5;
const N_HOJAS = RAMAS.reduce((s, r) => s + r.n, 0);
const N_TALLOS = RAMAS.length * TRAMOS;

// ---------- Sombreadores ----------
const VERTICE = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

const RUIDO = `
float azar(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ruido(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(azar(i), azar(i+vec2(1,0)), f.x), mix(azar(i+vec2(0,1)), azar(i+vec2(1,1)), f.x), f.y);
}
float nubes(vec2 p){
  float s = 0., a = .5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * ruido(p); p = m * p + 17.3; a *= .5; }
  return s / .96875;
}`;

const SUPERFICIE = `#version 300 es
precision highp float;
uniform vec2 uR; uniform float uE; uniform int uPiso; uniform vec3 uSol; uniform vec3 uTinte; uniform float uNoche; uniform float uPie;
uniform sampler2D uRoble; uniform float uEsc; uniform vec3 uRayo;
out vec4 sal;
${RUIDO}
// Cada material devuelve el color en rgb y la altura en a (la altura se ilumina aparte)
vec4 piedra(vec2 p){
  vec2 q = p / 520.;
  vec2 w = vec2(nubes(q * 1.3), nubes(q * 1.3 + 7.3)) - .5;
  float nube = nubes(q * vec2(.9, 1.7) + w * 1.5);
  float banda = nubes(vec2(q.x * .8 - q.y * .25, q.y * 6.) + w * vec2(.6, 2.2));
  float vena = abs(nubes(q * vec2(1., 1.9) + w * 2.1 + 3.1) - .5);
  float hilo = smoothstep(.028, 0., vena) * smoothstep(.42, .7, nubes(q * 2.3 + 9.));
  float grano = ruido(p * .9) * .5 + ruido(p * 2.1 + 5.) * .5;
  vec3 c = mix(vec3(.905, .872, .812), vec3(.822, .775, .700), smoothstep(.25, .8, nube));
  c = mix(c, vec3(.935, .912, .868), smoothstep(.52, .78, banda) * .55);
  c = mix(c, vec3(.765, .700, .612), smoothstep(.55, .82, 1. - banda) * .30);
  c = mix(c, vec3(.965, .950, .920), hilo * .5);
  c *= 1. + (grano - .5) * .045;
  // Poros alargados del travertino, en las vetas más abiertas
  float alto = grano * .10 + banda * .5;
  for (int k = 0; k < 2; k++) {
    vec2 e = k == 0 ? vec2(46., 15.) : vec2(19., 8.);
    vec2 g = p / e + w * vec2(1.5, 6.) + float(k) * 31.7;
    g.x += azar(vec2(floor(g.y), 8.)) * 7.;
    vec2 id = floor(g), f = fract(g) - .5;
    float r = azar(id + 3.7);
    float abierto = smoothstep(.47, .34, banda) * .34 + .006;
    if (r < abierto) {
      vec2 o = (vec2(azar(id + 11.), azar(id + 23.)) - .5) * .42;
      float d = length((f - o) * vec2(1.05, 1.9)) + (ruido(p * .32 + r * 90.) - .5) * .28;
      float t = mix(.05, .30, pow(azar(id + 51.), 1.6));
      float poro = smoothstep(t, t - .13, d);
      c *= 1. - poro * .20;
      alto -= poro * 1.3;
    }
  }
  return vec4(c, alto);
}
vec4 roble(vec2 p){
  // Llena la mesa como un fondo «cover»: uEsc son los píxeles de página que mide cada píxel de la imagen
  vec3 c = texture(uRoble, .5 + (p - uR * .5) / (uEsc * vec2(textureSize(uRoble, 0)))).rgb;
  // Fibra finísima, al tamaño del píxel de la pantalla: de cerca la madera no se ve ampliada
  float hebra = ruido(vec2(p.x / 7., p.y * 1.7)) + ruido(vec2(p.x / 21. + 40., p.y * .8)) - 1.;
  c *= 1. + hebra * .055;
  // Lo oscuro es poro o junta: queda hundido
  return vec4(c, dot(c, vec3(.3, .55, .15)) * 7.);
}
float arruga(vec2 p){
  // Ondas largas y blandas de una tela recién extendida, más dos dobleces de plancha
  vec2 q = p / 760.;
  vec2 w = vec2(nubes(q * .9 + 2.), nubes(q * .9 + 8.)) - .5;
  float onda = nubes(q * vec2(1.1, 1.9) + w * .9 + 4.) * 46.;
  float x = p.x - uR.x * .5 - 330. + w.y * 14., y = p.y - uR.y * .62 + w.x * 14.;
  return onda + 3.6 * exp(-abs(x) / 9.) + 3.2 * exp(-abs(y) / 9.);
}
vec4 lino(vec2 p){
  p += (vec2(nubes(p / 190.), nubes(p / 190. + 5.)) - .5) * 9.;
  float paso = 2.9;
  vec2 u = p / paso;
  u += (vec2(ruido(vec2(p.y / 46., floor(u.x))), ruido(vec2(p.x / 46., floor(u.y) + 70.))) - .5) * .55;
  vec2 id = floor(u), f = fract(u) - .5;
  float sobre = mod(id.x + id.y, 2.);
  // Hilos más gruesos de vez en cuando, como en el lino lavado
  float gx = azar(vec2(id.x, 3.)), gy = azar(vec2(id.y, 5.));
  float nx = smoothstep(.62, .9, ruido(vec2(p.y / 60. + gx * 50., id.x * .7)));
  float ny = smoothstep(.62, .9, ruido(vec2(p.x / 60. + gy * 50., id.y * .7)));
  float hx = cos(f.x * 3.1416) * (.72 + .28 * cos(f.y * 3.1416)) * (sobre > .5 ? 1. : .58) + nx * .3;
  float hy = cos(f.y * 3.1416) * (.72 + .28 * cos(f.x * 3.1416)) * (sobre > .5 ? .58 : 1.) + ny * .3;
  float h = max(hx, hy);
  float tono = hx > hy ? gx + nx * .5 : gy + ny * .5;
  vec3 c = mix(vec3(.868, .838, .776), vec3(.930, .910, .866), smoothstep(0., 1.2, tono));
  c *= mix(.86, 1.02, smoothstep(.25, 1., h));
  return vec4(c, h * .42);
}
vec4 piso(vec2 p){ return uPiso == 0 ? roble(p) : uPiso == 1 ? piedra(p) : lino(p); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uPie - gl_FragCoord.y) / uE;   // uPie: dónde acaba la franja que se pinta
  vec4 m = piso(p);
  float e = .8;
  vec2 g = vec2(piso(p + vec2(e, 0.)).a, piso(p + vec2(0., e)).a) - m.a;
  vec2 haciaLuz = -normalize(vec2(uSol.x, 1.));
  float rel = dot(g, -haciaLuz) * .10;
  if (uPiso == 2) {
    float a0 = arruga(p);
    vec2 ga = vec2(arruga(p + vec2(5., 0.)), arruga(p + vec2(0., 5.))) - a0;
    rel += dot(ga, -haciaLuz) * .055;
  }
  vec3 c = m.rgb * (1. + clamp(rel, -.22, .16));
  // La luz entra por arriba, del lado del sol, y cae hacia el fondo
  vec2 n = p / uR;
  float lejos = dot(n - vec2(.5 - uSol.x * .42, 0.), vec2(uSol.x * .30, .72));
  c *= mix(mix(1.075, .90, smoothstep(-.1, .95, lejos)), 1., uNoche);
  // De noche, una lámpara: círculo cálido y el resto en penumbra
  float d = length((p - vec2(.46, .40) * uR) / max(uR.y, 700.));
  c *= mix(1., mix(1.04, .66, smoothstep(.12, 1.15, d)), uNoche);
  if (uPiso == 0) {
    // Barniz satinado: la ventana (o la lámpara) se refleja ancha y borrosa, y se quiebra en cada poro
    vec2 b = (p - mix(vec2(.5 - uSol.x * .46, -.04), vec2(.46, .30), uNoche) * uR) / max(uR.y, 700.);
    float brillo = exp(-dot(b * vec2(.72, 1.25), b * vec2(.72, 1.25)) * mix(2.6, 7., uNoche));
    c += mix(uRayo, vec3(1., .80, .55), uNoche) * brillo * mix(.062, .05, uNoche) * smoothstep(1.9, 4.4, m.a) * (1. + clamp(rel, -.2, .2) * 2.);
  }
  c *= uTinte;
  c += (azar(gl_FragCoord.xy) - .5) / 255.;
  sal = vec4(c, 1.);
}`;

const SOMBRAS = `#version 300 es
precision highp float;
uniform vec2 uR; uniform float uE; uniform vec3 uSol; uniform vec3 uRayo; uniform vec4 uLibro;
uniform vec4 uHojas[${N_HOJAS}]; uniform vec4 uTallos[${N_TALLOS}]; uniform float uFoco[${N_HOJAS}];
out vec4 sal;
float azar(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uR.y * uE - gl_FragCoord.y) / uE;
  vec2 q = (p - vec2(uR.x * .5, 0.)) / max(uR.y, 560.);
  // Ventana proyectada en la mesa: a va por el marco, b se aleja con el sol
  vec2 d = vec2(uSol.x * .62, 1.) * uSol.y, e = vec2(1., -.07 * uSol.x);
  vec2 o = vec2(-uSol.x * .62 * .62, -.12);
  vec2 r = q - o;
  float det = e.x * d.y - e.y * d.x;
  float a = (r.x * d.y - r.y * d.x) / det, b = (e.x * r.y - e.y * r.x) / det;
  float s = .007 + .020 * max(b, 0.);
  float pa = .40, pb = .44;
  float ba = (.5 - abs(fract(a / pa + .5) - .5)) * pa, bb = (.5 - abs(fract(b / pb) - .5)) * pb;
  float luz = smoothstep(.0165 - s, .0165 + s, ba) * smoothstep(.013 - s, .013 + s, bb);
  luz *= smoothstep(pa * 2. + s * 2., pa * 2. - s * 2., abs(a)) * smoothstep(-s, s * 2., b);
  // Rama de olivo
  float paso = 1.;
  for (int i = 0; i < ${N_HOJAS}; i++) {
    vec4 h = uHojas[i];
    vec2 v = q - h.xy;
    float l2 = dot(h.zw, h.zw);
    if (dot(v, v) > l2 * .55) continue;
    float x = dot(v, h.zw) / l2, y = abs(v.x * h.w - v.y * h.z) / l2;
    float f = .115 * (1. - 4. * x * x) - y, k = uFoco[i];
    paso *= 1. - .84 * smoothstep(-k, k, f) * smoothstep(.62, .46, abs(x));
  }
  for (int i = 0; i < ${N_TALLOS}; i++) {
    vec4 t = uTallos[i];
    vec2 v = q - t.xy, w = t.zw - t.xy;
    float m = length(v - w * clamp(dot(v, w) / dot(w, w), 0., 1.));
    paso *= 1. - .5 * smoothstep(.0085, .001, m);
  }
  luz *= paso;
  // Sobre la agenda la luz es más suave: los colores elegidos se tienen que reconocer
  vec2 c = abs(p - uLibro.xy) - uLibro.zw;
  float libro = uLibro.z > 0. ? smoothstep(6., -2., max(c.x, c.y)) : 0.;
  float oscuro = .29 * uSol.z * (1. - luz) * mix(1., .40, libro);
  // Detrás del título y los pasos la sombra se aclara: ahí hay texto
  oscuro *= mix(1., .45, smoothstep(150., 60., p.y) * (1. - libro));
  float claro = .15 * uSol.z * luz * mix(1., .22, libro);
  float fin = smoothstep(1.25, .7, q.y);
  oscuro *= mix(.7, 1., fin); claro *= fin;
  float alfa = oscuro + claro;
  alfa += (azar(gl_FragCoord.xy) - .5) / 255.;
  sal = vec4(vec3(.235, .185, .170) * oscuro + uRayo * claro, max(alfa, 0.));
}`;

// ---------- El sol según la hora ----------
function solDe(hora) {
  const alto = Math.sin(Math.PI * limitar((hora - 5.6) / 12.6, 0, 1));   // 0 al salir y al ponerse, 1 a mediodía
  const dia = suave(0.02, 0.24, alto);
  const lado = limitar(mezclar(1.3, -1.3, (hora - 6.5) / 11), -1.3, 1.3);  // por la mañana entra por la izquierda
  const calor = 1 - suave(0.05, 0.75, alto);
  const noche = 1 - dia;
  return {
    x: mezclar(lado, 0.85, noche),
    largo: mezclar(1.5, 0.98, suave(0, 0.8, alto)),
    dia, noche,
    // Tinte general de la mesa y color del rayo
    tinte: [mezclar(1.0, 1.01, calor) * mezclar(1, 0.985, noche), mezclar(1.0, 0.955, calor) * mezclar(1, 0.955, noche), mezclar(1.0, 0.885, calor) * mezclar(1, 0.93, noche)],
    rayo: [1, mezclar(0.985, 0.80, calor), mezclar(0.94, 0.52, calor)]
  };
}
const horaDeAhora = () => { const d = new Date(); return limitar(d.getHours() + d.getMinutes() / 60 < 4 ? HORA_MAX : d.getHours() + d.getMinutes() / 60, HORA_MIN, HORA_MAX); };
const textoHora = (h) => new Date(2000, 0, 1, Math.floor(h), Math.round((h % 1) * 60)).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });

function leer() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE)) || {};
    return { piso: PISOS[0][0], hora: Number.isFinite(g.hora) ? limitar(g.hora, HORA_MIN, HORA_MAX) : null };
  } catch { return { piso: PISOS[0][0], hora: null }; }
}
// La foto del roble: la vertical es un recorte para el teléfono
const traerRoble = async () => createImageBitmap(await (await fetch(innerWidth < 600 && innerHeight > innerWidth ? '/mesa/roble-vertical.webp' : '/mesa/roble.webp')).blob());

/**
 * Pone la superficie y la luz en la mesa. Si el navegador no puede, deja el roble quieto y devuelve null.
 * paso: la hoja #h-mesa; raiz: .ed-raiz; antesDe: nodo de la barra delante del que va el botón Luz.
 */
export function crearMesaLuz({ paso, raiz, escenario, libro, antesDe }) {
  const sombras = document.createElement('canvas');
  const gl = sombras.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  const quieta = () => { paso.classList.add('mesa-quieta'); return null; };
  if (!gl) return quieta();
  // Algunos navegadores dan WebGL aunque lo hagan con el procesador: ahí no compensa
  const quien = gl.getExtension('WEBGL_debug_renderer_info');
  if (quien && !window.__mesaSinGpu && /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(quien.UNMASKED_RENDERER_WEBGL))) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return quieta(); }
  const programa = (fragmento) => {
    const p = gl.createProgram();
    for (const [tipo, texto] of [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, fragmento]]) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, texto);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    return { p, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))), vale: () => gl.getProgramParameter(p, gl.LINK_STATUS), fallo: () => gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n') };
  };
  const pSuperficie = programa(SUPERFICIE);
  const pSombras = programa(SOMBRAS);
  const rapida = gl.getExtension('KHR_parallel_shader_compile');

  const superficie = document.createElement('canvas');
  superficie.className = 'mesa-superficie';
  sombras.className = 'mesa-sombras';
  for (const c of [superficie, sombras]) c.setAttribute('aria-hidden', 'true');
  const ctx = superficie.getContext('2d', { alpha: false });
  paso.prepend(superficie);
  escenario.append(sombras);

  const E = { ...leer(), W: 0, H: 0, vivo: true, listo: false, seVe: false, pulsado: false, lento: 0 };
  let sol = solDe(E.hora ?? horaDeAhora());
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify({ hora: E.hora })); } catch { /* sin almacén */ } };

  // ----- hojas -----
  const hojas = [];
  RAMAS.forEach((r, i) => {
    r.t = 0; r.v = 0; r.k = 5 + i * 1.3;
    for (let k = 0; k < r.n; k++) hojas.push({ r, s: (k + 1) / (r.n + 0.4), lado: k % 2 ? 1 : -1, ab: 0.62 + ((k * 37) % 11) / 32, largo: r.h * (1 - 0.34 * (k / r.n)) * (0.86 + ((k * 53) % 7) / 24), t: 0, v: 0, k: 26 + ((k * 29) % 17) });
  });
  const datosHojas = new Float32Array(N_HOJAS * 4);
  const datosTallos = new Float32Array(N_TALLOS * 4);
  const foco = new Float32Array(N_HOJAS).map((_, i) => 0.026 + RAMAS.indexOf(hojas[i].r) * 0.012);
  const punto = (r, s) => {
    // Cuanto más lejos del arranque, más se dobla con el aire
    const a = r.a + r.c * s + r.t * s;
    return [r.x + Math.cos(a) * r.l * s, r.y + Math.sin(a) * r.l * s, a + (r.c + r.t) * s];
  };
  function colocarHojas() {
    hojas.forEach((h, i) => {
      const [x, y, a] = punto(h.r, h.s);
      const b = a + h.lado * h.ab + h.t;
      const cx = Math.cos(b) * h.largo, sy = Math.sin(b) * h.largo;
      datosHojas.set([x + cx * 0.5, y + sy * 0.5, cx, sy], i * 4);
    });
    let n = 0;
    for (const r of RAMAS) for (let k = 0; k < TRAMOS; k++) {
      const a = punto(r, k / TRAMOS), b = punto(r, (k + 1) / TRAMOS);
      datosTallos.set([a[0], a[1], b[0], b[1]], n++ * 4);
    }
  }
  // Un paso de los resortes. Devuelve cuánta energía queda
  function mover(dt) {
    let e = 0;
    for (const r of RAMAS) {
      r.v += (-r.k * r.t - 1.5 * r.v) * dt;
      r.t += r.v * dt;
      e = Math.max(e, Math.abs(r.v) + Math.abs(r.t));
    }
    for (const h of hojas) {
      h.v += (-h.k * h.t - 2.6 * h.v - h.r.v * 5) * dt;
      h.t += h.v * dt;
      e = Math.max(e, Math.abs(h.v) * 0.5);
    }
    return e;
  }
  function soplar(fuerza, x = null, y = null) {
    if (reducido || E.lento > 8) return;
    for (const r of RAMAS) {
      const [px, py] = punto(r, 0.6);
      const cerca = x == null ? 1 : Math.exp(-((px - x) ** 2 + (py - y) ** 2) * 3.2);
      r.v = limitar(r.v + fuerza * cerca * 0.05, -0.32, 0.32);
    }
    if (x != null) for (const h of hojas) {
      const [px, py] = punto(h.r, h.s);
      h.v = limitar(h.v + fuerza * Math.exp(-((px - x) ** 2 + (py - y) ** 2) * 30) * 1.2, -3, 3);
    }
    andar();
  }

  // ----- pintar -----
  const comun = (P, w, h, e) => {
    gl.useProgram(P.p);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(P.u('uR'), E.W, E.H);
    gl.uniform1f(P.u('uE'), e);
    gl.uniform3f(P.u('uSol'), sol.x, sol.largo, sol.dia);
  };
  let roble = null;   // { ancho, alto } cuando la textura está puesta
  function dibujarPiso(piso, w, h, e, W, H, pie = h) {
    if (piso === 'roble' && !roble) return;
    comun(pSuperficie, w, h, e);
    gl.uniform2f(pSuperficie.u('uR'), W, H);
    gl.uniform1f(pSuperficie.u('uPie'), pie);
    // En las muestras de la ventana «Luz» la madera va a su tamaño, no la mesa entera en pequeño
    if (roble) gl.uniform1f(pSuperficie.u('uEsc'), Math.max(W / roble.ancho, H / roble.alto, 0.4));
    gl.uniform3fv(pSuperficie.u('uRayo'), sol.rayo);
    gl.uniform1i(pSuperficie.u('uPiso'), PISOS.findIndex(([k]) => k === piso));
    gl.uniform3fv(pSuperficie.u('uTinte'), sol.tinte);
    gl.uniform1f(pSuperficie.u('uNoche'), sol.noche);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // fina: al soltar el deslizador; mientras se mueve se pinta a menos de la mitad. La fina va por franjas,
  // una por cuadro, para que ningún cuadro cargue con toda la mesa
  let franja = 0;
  function pintarSuperficie(fina = true) {
    if (!E.listo || !E.W || (E.piso === 'roble' && !roble)) return;
    cancelAnimationFrame(franja);
    const e = fina ? Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (E.W * E.H))) : 0.4;
    const w = Math.round(E.W * e), h = Math.round(E.H * e);
    const alto = fina ? Math.max(120, Math.ceil(6e5 / w)) : h;
    let y = 0;
    const pintar = () => {
      if (!E.listo) return;
      const n = Math.min(alto, h - y);
      sombras.width = w; sombras.height = n;
      dibujarPiso(E.piso, w, n, e, E.W, E.H, y + n);
      if (!y && (superficie.width !== w || superficie.height !== h)) { superficie.width = w; superficie.height = h; }
      ctx.drawImage(sombras, 0, y);
      y += n;
      pintarSombras();
      if (y < h) franja = requestAnimationFrame(pintar); else superficie.classList.add('puesta');
    };
    pintar();
  }
  function pintarSombras() {
    if (!E.listo || !E.W) return;
    const e = Math.min(1, 520 / Math.max(E.W, E.H));
    const w = Math.round(E.W * e), h = Math.round(E.H * e);
    if (sombras.width !== w || sombras.height !== h) { sombras.width = w; sombras.height = h; }
    colocarHojas();
    comun(pSombras, w, h, e);
    gl.uniform3fv(pSombras.u('uRayo'), sol.rayo);
    gl.uniform4fv(pSombras.u('uHojas'), datosHojas);
    gl.uniform4fv(pSombras.u('uTallos'), datosTallos);
    gl.uniform1fv(pSombras.u('uFoco'), foco);
    const m = escenario.getBoundingClientRect(), l = libro.getBoundingClientRect();
    gl.uniform4f(pSombras.u('uLibro'), l.left + l.width / 2 - m.left + X, l.top + l.height / 2 - m.top + Y, l.width / 2, l.height / 2);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sombras.classList.add('puesta');
  }

  // ----- movimiento: solo mientras hay aire -----
  let cuadro = 0;
  let antes = 0;
  function andar() { if (!cuadro && E.listo && E.seVe && !E.pulsado && sol.dia > 0) { antes = 0; cuadro = requestAnimationFrame(paso1); } }
  function paso1(ahora) {
    cuadro = 0;
    if (!E.vivo || !E.seVe || E.pulsado) return;
    if (antes && ahora - antes < 30) { cuadro = requestAnimationFrame(paso1); return; }   // unos 30 por segundo
    const dt = antes ? Math.min(0.05, (ahora - antes) / 1000) : 0.033;
    // Equipo que no puede con esto: la rama se queda quieta y ya
    if (antes && ahora - antes > 90) E.lento++; else if (E.lento) E.lento -= 0.25;
    antes = ahora;
    const energia = mover(dt / 2) + mover(dt / 2);
    pintarSombras();
    if (energia > 0.012 && E.lento <= 8) cuadro = requestAnimationFrame(paso1);
  }

  // ----- hora y sombras de la página -----
  function ponerSol() {
    sol = solDe(E.hora ?? horaDeAhora());
    raiz.style.setProperty('--luz-x', (sol.x * mezclar(0.9, 1, sol.largo - 0.98)).toFixed(3));
    raiz.style.setProperty('--luz-y', (0.72 + (sol.largo - 0.98) * 0.8).toFixed(3));
    raiz.style.setProperty('--luz-ang', Math.round(180 - 54 * sol.x) + 'deg');
  }

  let X = 0, Y = 0;   // sitio del escenario dentro del paso
  function medir() {
    const W = paso.clientWidth, H = paso.clientHeight;
    if (!W || !H) return false;
    // Con offset y no con getBoundingClientRect: al entrar en la mesa, sus piezas vienen subiendo
    X = 0; Y = 0;
    for (let n = escenario; n && n !== paso; n = n.offsetParent) { X += n.offsetLeft; Y += n.offsetTop; }
    Object.assign(sombras.style, { left: -X + 'px', top: -Y + 'px', width: W + 'px', height: H + 'px' });
    const cambia = W !== E.W || H !== E.H;
    E.W = W; E.H = H;
    return cambia;
  }
  let espera = 0;
  const ro = new ResizeObserver(() => {
    if (!E.listo) return;
    const cambia = medir();
    pintarSombras();
    if (cambia) { clearTimeout(espera); espera = setTimeout(() => pintarSuperficie(), 160); }
  });
  ro.observe(paso);
  ro.observe(escenario);
  // La agenda cambia de tamaño o de sitio (acercar, mover, otra superficie)
  let pendiente = 0;
  libro.addEventListener('animationend', (ev) => { if (ev.target === libro) raiz.dispatchEvent(new CustomEvent('ed-medida')); });
  raiz.addEventListener('ed-medida', () => { if (E.listo && E.seVe && !cuadro && !pendiente) pendiente = requestAnimationFrame(() => { pendiente = 0; pintarSombras(); }); });

  // ----- botón y ventana «Luz» -----
  const caja = document.createElement('div');
  caja.className = 'ed-luz';
  caja.innerHTML = `
    <button type="button" class="ed-luz-bt" aria-expanded="false" aria-label="Luz y superficie de la mesa" title="Luz y superficie de la mesa"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M5.8 18.2l1.4-1.4M16.8 7.2l1.4-1.4"/></svg><span>Luz</span></button>
    <div class="ed-luz-pop" hidden>
      <div><h4><label for="ed-luz-hora">Hora</label><output for="ed-luz-hora"></output></h4>
        <input type="range" id="ed-luz-hora" min="${HORA_MIN}" max="${HORA_MAX}" step="0.25"><button type="button" class="ed-luz-ahora">Usar la hora actual</button></div>
      <div><h4>Superficie</h4><div class="ed-luz-superficies">${PISOS.map(([k, n]) => `<button type="button" data-piso="${k}"><canvas width="152" height="92"></canvas>${n}</button>`).join('')}</div></div>
    </div>`;
  antesDe.before(caja);
  const boton = caja.querySelector('.ed-luz-bt');
  const ventana = caja.querySelector('.ed-luz-pop');
  const rango = caja.querySelector('input');
  const pintarVentana = () => {
    const h = E.hora ?? horaDeAhora();
    rango.value = h;
    rango.setAttribute('aria-valuetext', textoHora(h));
    caja.querySelector('output').textContent = textoHora(h);
    caja.querySelector('.ed-luz-ahora').hidden = E.hora == null;
    for (const b of caja.querySelectorAll('[data-piso]')) b.setAttribute('aria-pressed', b.dataset.piso === E.piso);
  };
  const pintarMuestras = () => {
    for (const b of caja.querySelectorAll('[data-piso]')) {
      const c = b.querySelector('canvas');
      sombras.width = c.width; sombras.height = c.height;
      dibujarPiso(b.dataset.piso, c.width, c.height, 0.8, c.width / 0.8, c.height / 0.8);
      c.getContext('2d').drawImage(sombras, 0, 0);
    }
    pintarSombras();
  };
  function abrir(v) {
    ventana.hidden = !v;
    boton.setAttribute('aria-expanded', v);
    if (v) { pintarVentana(); if (E.listo) pintarMuestras(); }
  }
  boton.addEventListener('click', () => abrir(ventana.hidden));
  rango.addEventListener('input', () => { E.hora = +rango.value; ponerSol(); pintarVentana(); pintarSuperficie(false); });
  rango.addEventListener('change', () => { guardar(); pintarSuperficie(); soplar(1.2); });
  caja.querySelector('.ed-luz-ahora').addEventListener('click', () => { E.hora = null; guardar(); ponerSol(); pintarVentana(); pintarSuperficie(); rango.focus(); });
  caja.querySelector('.ed-luz-superficies').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-piso]');
    if (!b || b.dataset.piso === E.piso) return;
    E.piso = b.dataset.piso; guardar(); pintarVentana(); pintarSuperficie();
  });
  caja.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Escape' && !ventana.hidden) { abrir(false); boton.focus(); } });
  const fuera = (ev) => { if (!ventana.hidden && !caja.contains(ev.target)) abrir(false); };
  document.addEventListener('pointerdown', fuera, true);

  // ----- la lámina dorada: el reflejo cambia con el sitio del puntero, y vuelve solo -----
  const capa = libro.querySelector('.ed-capa-el');
  const oro = { x: 50, y: 50, ax: 50, ay: 50, cuadro: 0 };
  function brillar(x, y) {
    if (reducido || !capa.querySelector('[data-dorado]')) return;
    oro.ax = x; oro.ay = y;
    if (!oro.cuadro) oro.cuadro = requestAnimationFrame(moverBrillo);
  }
  function moverBrillo() {
    oro.x += (oro.ax - oro.x) * 0.14; oro.y += (oro.ay - oro.y) * 0.14;
    const quieto = Math.abs(oro.ax - oro.x) + Math.abs(oro.ay - oro.y) < 0.4;
    capa.style.setProperty('--oro-x', oro.x.toFixed(1) + '%');
    capa.style.setProperty('--oro-y', oro.y.toFixed(1) + '%');
    oro.cuadro = quieto || E.pulsado || !E.vivo ? 0 : requestAnimationFrame(moverBrillo);
  }

  // ----- el puntero mueve el aire; mientras se arrastra algo, no -----
  let ultimo = null;
  paso.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.buttons || !E.listo || !E.seVe) return;
    if (ultimo) {
      const v = (ev.clientX - ultimo.x) / Math.max(8, ev.timeStamp - ultimo.t);
      if (Math.abs(v) > 0.25) soplar(limitar(-v, -3, 3) * 0.5, (ev.clientX - E.W / 2) / Math.max(E.H, 560), ev.clientY / Math.max(E.H, 560));
    }
    ultimo = { x: ev.clientX, t: ev.timeStamp };
    const l = libro.getBoundingClientRect();
    const dx = (ev.clientX - l.left) / l.width, dy = (ev.clientY - l.top) / l.height;
    if (dx > -0.4 && dx < 1.4 && dy > -0.2 && dy < 1.2) brillar(limitar(dx, 0, 1) * 100, limitar(dy, 0, 1) * 100); else brillar(50, 50);
  }, { passive: true });
  paso.addEventListener('pointerdown', () => { E.pulsado = true; }, { passive: true });
  const soltar = () => { if (E.pulsado) { E.pulsado = false; andar(); } };
  addEventListener('pointerup', soltar, { passive: true });
  addEventListener('pointercancel', soltar, { passive: true });

  sombras.addEventListener('webglcontextlost', () => { E.listo = false; sombras.hidden = true; caja.hidden = true; if (!superficie.classList.contains('puesta')) quieta(); });

  // La hora real avanza: cada cinco minutos, si se está mirando y no se eligió una fija
  const reloj = setInterval(() => { if (E.hora == null && E.seVe && E.listo && !document.hidden) { ponerSol(); pintarSuperficie(); } }, 300000);

  // La madera se baja y se descomprime mientras se compilan los sombreadores
  const madera = traerRoble().catch(() => null);
  const ponerMadera = (foto) => {
    if (!E.vivo || !E.listo) return;
    if (!foto) { quieta(); return; }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, foto);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    roble = { ancho: foto.width, alto: foto.height };
    foto.close();
    if (!ventana.hidden) pintarMuestras();
    if (E.piso === 'roble') pintarSuperficie();
  };

  // Los programas se compilan aparte cuando el navegador lo permite; se espera sin parar la página
  ponerSol();
  const empezar = () => {
    if (!E.vivo) return;
    if (rapida && !(gl.getProgramParameter(pSuperficie.p, rapida.COMPLETION_STATUS_KHR) && gl.getProgramParameter(pSombras.p, rapida.COMPLETION_STATUS_KHR))) { setTimeout(empezar, 40); return; }
    if (!pSuperficie.vale() || !pSombras.vale()) { console.warn('mesa-luz', pSuperficie.fallo(), pSombras.fallo()); destruir(); quieta(); return; }
    gl.disable(gl.BLEND);
    E.listo = true;
    medir();
    madera.then(ponerMadera);
    if (E.seVe) soplar(3.4);
  };
  empezar();

  function destruir() {
    E.vivo = E.listo = false;
    clearInterval(reloj); clearTimeout(espera); cancelAnimationFrame(cuadro); cancelAnimationFrame(oro.cuadro); cancelAnimationFrame(franja); ro.disconnect();
    document.removeEventListener('pointerdown', fuera, true);
    removeEventListener('pointerup', soltar); removeEventListener('pointercancel', soltar);
    for (const n of [superficie, sombras, caja]) n.remove();
  }

  return {
    /** La mesa entra o sale de la vista: al llegar corre un poco de aire. */
    ver(v) {
      if (v === E.seVe) return;
      E.seVe = v;
      if (!v) { abrir(false); return; }
      if (E.listo) { if (E.hora == null) { ponerSol(); } if (medir()) pintarSuperficie(); soplar(3.4); }
    },
    destruir
  };
}
