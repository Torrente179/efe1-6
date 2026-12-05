// Familia «luz»: Paper Shaders 0.0.83 (Apache 2.0), congelados en un fotograma (receta.cuadro).
// Portado de ideas/colecciones/luz.js. El muestrario montaba el shader en un div de 740 × 1050 px
// a densidad 2; aquí se usa el mismo ShaderMount pero sin colgarlo del documento y poniendo el
// tamaño a mano: la portada sigue midiendo 740 px «CSS» y la densidad es la que pida el destino,
// así el grano, las ondas y los cristales quedan en el mismo sitio a cualquier resolución.
// Cada pintura crea su contexto WebGL y lo suelta al acabar.

import {
  ShaderMount,
  getShaderColorFromString as C,
  getShaderNoiseTexture,
  grainGradientFragmentShader,
  meshGradientFragmentShader,
  flutedGlassFragmentShader,
  halftoneDotsFragmentShader,
  GrainGradientShapes,
  GlassDistortionShapes,
  GlassGridShapes,
  HalftoneDotsGrids,
  HalftoneDotsTypes
} from '@paper-design/shaders';
import { A, H, color, colores, numero, opcion, soltar } from './util.js';

const TAM = { u_fit: 2, u_scale: 1, u_rotation: 0, u_offsetX: 0, u_offsetY: 0, u_originX: 0.5, u_originY: 0.5, u_worldWidth: 0, u_worldHeight: 0 };
const CLAVES_TAM = ['u_scale', 'u_rotation', 'u_offsetX', 'u_offsetY', 'u_originX', 'u_originY'];

// receta.tam: encuadre del shader con los nombres de Paper Shaders (u_scale, u_rotation, u_offsetX…)
function tam(t) {
  const o = {};
  if (t && typeof t === 'object') for (const k of CLAVES_TAM) if (typeof t[k] === 'number' && Number.isFinite(t[k])) o[k] = t[k];
  return o;
}

// Fotograma fijo: el de la receta o, si no lo trae, uno sacado de la semilla
const cuadro = (r, semilla) => numero(r.cuadro, (semilla % 90000) + 2000, 0, 1e7);

let ruido;
async function texturaRuido() {
  if (!ruido) {
    ruido = getShaderNoiseTexture();
    await ruido.decode().catch(() => {});
  }
  return ruido;
}

function textura(m, nombre, fuente) {
  const gl = m.gl;
  const { texture, textureUnit } = m.createTexture(nombre);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fuente);
  m.textures.set(nombre, texture);
  gl.uniform1i(gl.getUniformLocation(m.program, nombre), textureUnit);
  const proporcion = gl.getUniformLocation(m.program, nombre + 'AspectRatio');
  if (proporcion) gl.uniform1f(proporcion, fuente.width / fuente.height);
}

// Pinta un fotograma a la escala de `hoja` y lo deja en ctx, que ya está en unidades de portada
function pintar(ctx, hoja, frag, uniformes, fotograma, imagen) {
  const m = new ShaderMount(document.createElement('div'), frag, { ...TAM, ...uniformes }, { preserveDrawingBuffer: true }, 0, fotograma, 1);
  try {
    m.resizeObserver?.disconnect();
    m.intersectionObserver?.disconnect();
    if (!m.program) throw new Error('el shader no compiló');
    const gl = m.gl, c = m.canvasElement;
    c.width = hoja.ancho;
    c.height = hoja.alto;
    m.renderScale = hoja.ancho / A;
    m.resolutionChanged = true;
    gl.viewport(0, 0, c.width, c.height);
    if (imagen) textura(m, 'u_image', imagen);
    m.render(performance.now());
    if (gl.isContextLost()) throw new Error('se perdió el contexto WebGL');
    ctx.drawImage(c, 0, 0, A, H);
  } finally {
    m.dispose();
  }
}

// La imagen basta con que tenga algo más de resolución que la portada
const imagenDe = (r, hoja) => hoja.cargarArte(r.imagen, undefined, Math.ceil(Math.max(hoja.ancho, hoja.alto) * 1.25));

// receta: { fondo, colores[2–7], forma, suave, inten, ruido, tam?, cuadro }
export async function grano(ctx, r, semilla, hoja) {
  const cs = colores(r.colores, ['#ff5a1f', '#ff9d5c', '#ffd9b0', '#5b2bff'], 7);
  pintar(ctx, hoja, grainGradientFragmentShader, {
    u_noiseTexture: await texturaRuido(),
    u_colorBack: C(color(r.fondo, '#0b0b12')),
    u_colors: cs.map(C),
    u_colorsCount: cs.length,
    u_softness: numero(r.suave, 0.6, 0, 1),
    u_intensity: numero(r.inten, 0.4, 0, 1),
    u_noise: numero(r.ruido, 0.4, 0, 1),
    u_shape: GrainGradientShapes[opcion(r.forma, Object.keys(GrainGradientShapes), 'sphere')],
    ...tam(r.tam)
  }, cuadro(r, semilla));
}

// receta: { colores[2–10], dist, giro, mezcla?, grano?, tam?, cuadro }
export async function malla(ctx, r, semilla, hoja) {
  const cs = colores(r.colores, ['#f4ead9', '#ff7b54', '#2d3bff', '#ffd1e0', '#111133'], 10);
  pintar(ctx, hoja, meshGradientFragmentShader, {
    u_colors: cs.map(C),
    u_colorsCount: cs.length,
    u_distortion: numero(r.dist, 0.9, 0, 1),
    u_swirl: numero(r.giro, 0.35, 0, 1),
    u_grainMixer: numero(r.mezcla, 0, 0, 1),
    u_grainOverlay: numero(r.grano, 0, 0, 1),
    ...tam(r.tam)
  }, cuadro(r, semilla));
}

// receta: { imagen: { arte, recorte? }, tamano, angulo, dist, perfil, trama, fondo?, sombra?, sombras?, desp?, blur?, estira?, tam? }
export async function vidrio(ctx, r, semilla, hoja) {
  const im = await imagenDe(r, hoja);
  // El desenfoque del shader va en píxeles físicos; se corrige para que mida lo mismo que en el
  // muestrario (densidad 2) a cualquier tamaño
  const d = hoja.ancho / A;
  try {
    pintar(ctx, hoja, flutedGlassFragmentShader, {
      u_colorBack: C(color(r.fondo, '#000000')),
      u_colorShadow: C(color(r.sombra, '#000000')),
      u_colorHighlight: C('#ffffff'),
      u_shadows: numero(r.sombras, 0.25, 0, 1),
      u_size: numero(r.tamano, 0.72, 0, 1),
      u_angle: numero(r.angulo, 0, -360, 360),
      u_distortion: numero(r.dist, 0.85, 0, 1),
      u_shift: numero(r.desp, 0, -1, 1),
      u_blur: Math.min(1, numero(r.blur, 0, 0, 1) * d * d / 4),
      u_edges: 0,
      u_marginLeft: 0,
      u_marginRight: 0,
      u_marginTop: 0,
      u_marginBottom: 0,
      u_stretch: numero(r.estira, 0, 0, 1),
      u_distortionShape: GlassDistortionShapes[opcion(r.perfil, Object.keys(GlassDistortionShapes), 'prism')],
      u_highlights: 0.08,
      u_shape: GlassGridShapes[opcion(r.trama, Object.keys(GlassGridShapes), 'lines')],
      // Grano fino del muestrario (va en píxeles del lienzo, así que en la imprenta es más menudo)
      u_grainMixer: 0,
      u_grainOverlay: 0.06,
      ...tam(r.tam)
    }, 0, im);
  } finally {
    soltar(im);
  }
}

// receta: { imagen: { arte, recorte? }, tinta, fondo, tamano, radio?, contraste?, inv?, tipo?, rejilla?, tam? }
export async function semitono(ctx, r, semilla, hoja) {
  const im = await imagenDe(r, hoja);
  try {
    pintar(ctx, hoja, halftoneDotsFragmentShader, {
      u_colorFront: C(color(r.tinta, '#111111')),
      u_colorBack: C(color(r.fondo, '#f4efe6')),
      u_size: numero(r.tamano, 0.5, 0, 2),
      u_grid: HalftoneDotsGrids[opcion(r.rejilla, Object.keys(HalftoneDotsGrids), 'hex')],
      u_radius: numero(r.radio, 1.2, 0, 2) || 1.2,
      u_contrast: numero(r.contraste, 0.5, 0, 1) || 0.5,
      u_originalColors: false,
      u_inverted: r.inv === true,
      u_grainMixer: 0.1,
      u_grainOverlay: 0.05,
      u_grainSize: 0.4,
      u_type: HalftoneDotsTypes[opcion(r.tipo, Object.keys(HalftoneDotsTypes), 'gooey')],
      ...tam(r.tam)
    }, 0, im);
  } finally {
    soltar(im);
  }
}
