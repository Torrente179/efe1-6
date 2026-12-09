// Agenda en 3D: tapa dura cosida con las medidas del catálogo
// (cartón 2,2 mm, ceja 3 mm, bisagra 7 mm, esquinas de 5 mm), tela o cuero con estampado,
// apertura de la tapa y paso de páginas con el dedo. Unidades: milímetros.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import {
  detalleTela, detalleCuero, detallePapel, texturaCanto, mapasEstampado, mapasImpresos, siluetaEstampado,
  mascaraEsquinas, dibujarPagina, pliegosDemo,
} from './texturas.js';
import { leerVista3d } from '../avanzado/traspaso.js';

// ---------- catálogo (de efe1-6/src/contenido/materiales.json) ----------
const ACABADOS = {
  tela: { nombre: 'Tela', tonos: [['medianoche', 'Medianoche', '#1b263b'], ['salvia', 'Salvia', '#445948'], ['terracota', 'Terracota', '#8f4733'], ['arena', 'Arena', '#cfc2ae'], ['borgona', 'Borgoña', '#592332'], ['carbon', 'Carbón', '#262629']] },
  cuero: { nombre: 'Cuero', tonos: [['cognac', 'Coñac', '#7a4425'], ['onix', 'Ónix', '#1c1c1f'], ['bosque', 'Bosque', '#243b31'], ['piedra', 'Piedra', '#b8afa2'], ['cacao', 'Cacao', '#3d2c24']] },
};
const ESTAMPADOS = [['oro', 'Oro'], ['plata', 'Plata'], ['blanco', 'Tinta blanca'], ['relieve', 'Relieve en seco']];
const PAPELES = {
  blanco: { nombre: 'Blanco 115 g', gramaje: 115, calibre: 0.145, hex: '#faf8f2', canto: '#f2ede2', fibra: false },
  marfil: { nombre: 'Marfil 100 g', gramaje: 100, calibre: 0.128, hex: '#f4ecdc', canto: '#eadfc8', fibra: false },
  cana: { nombre: 'Caña 90 g', gramaje: 90, calibre: 0.122, hex: '#eadfcd', canto: '#dfd1b8', fibra: true },
};
const CINTAS = [['dorado', 'Dorado', '#c99f49'], ['negro', 'Negro', '#222225'], ['crudo', 'Crudo', '#dfd5c3']];

// Tapas impresas: papel impreso y laminado sobre el cartón (del catálogo: mate, soft-touch, lino)
const IMPRESOS = { mate: { nombre: 'Mate', rugosidad: 0.6 }, terciopelo: { nombre: 'Soft-touch', rugosidad: 0.92 }, lino: { nombre: 'Lino gofrado', rugosidad: 0.72 } };
const modoImpresa = () => Object.hasOwn(IMPRESOS, estado.acabado);
const tonoHex = () => (modoImpresa()
  ? (vista?.fisico?.contra || '#e9e3d6')
  : ACABADOS[estado.acabado].tonos.find((t) => t[0] === estado.tono)[2]);
const estado = { nombre: 'Sara', acabado: 'tela', tono: 'medianoche', estampado: 'oro', papel: 'marfil', cinta: 'dorado' };
// Lo que el cliente eligió en la mesa (materiales y nombre), leído de este navegador.
// Lo que se pruebe aquí no se guarda: el pedido sigue con lo elegido allí.
const eleccion = { impresa: false, encuadernacion: 'libro' };
try {
  const m = JSON.parse(localStorage.getItem('paca-materia-v1') || 'null')?.materiales || {};
  if (ACABADOS[m.acabado]) {
    estado.acabado = m.acabado;
    estado.tono = ACABADOS[m.acabado].tonos.some((t) => t[0] === m.tonoCubierta) ? m.tonoCubierta : ACABADOS[m.acabado].tonos[0][0];
  } else if (m.acabado) eleccion.impresa = true;
  if (ESTAMPADOS.some((e) => e[0] === m.estampado)) estado.estampado = m.estampado;
  if (PAPELES[m.papel]) estado.papel = m.papel;
  if (CINTAS.some((c) => c[0] === m.tonoDetalle)) estado.cinta = m.tonoDetalle;
  if (m.encuadernacion) eleccion.encuadernacion = m.encuadernacion;
} catch { /* sin almacenamiento: se muestra la agenda de muestra */ }
try {
  const n = new URLSearchParams(localStorage.getItem('paca-tres-pasos-estado-v1') || '').get('n');
  if (n && n.trim()) estado.nombre = n.trim().slice(0, 24);
} catch { /* idem */ }
// La portada que el cliente hizo en la mesa: la deja «Verla en 3D» en este navegador (IndexedDB).
// Si es de hace más de unas horas puede no coincidir con lo que hay ahora en la mesa: no se usa.
const vista = await leerVista3d().then((v) => (v && Date.now() - (v.fecha || 0) < 6 * 3600e3 ? v : null)).catch(() => null);
let portadaCliente = null;
if (vista && vista.imagen instanceof Blob) {
  try { portadaCliente = await createImageBitmap(vista.imagen); } catch { portadaCliente = null; }
}
if (vista) {
  const m = vista.fisico?.materiales || {};
  if (ACABADOS[m.acabado]) {
    estado.acabado = m.acabado;
    estado.tono = ACABADOS[m.acabado].tonos.some((t) => t[0] === m.tonoCubierta) ? m.tonoCubierta : ACABADOS[m.acabado].tonos[0][0];
  }
  if (portadaCliente && vista.tipo === 'impresa') estado.acabado = Object.hasOwn(IMPRESOS, m.acabado) ? m.acabado : 'mate';
  if (ESTAMPADOS.some((e) => e[0] === m.estampado)) estado.estampado = m.estampado;
  if (PAPELES[m.papel]) estado.papel = m.papel;
  if (CINTAS.some((c) => c[0] === m.tonoDetalle)) estado.cinta = m.tonoDetalle;
  if (vista.nombre) estado.nombre = String(vista.nombre).slice(0, 24);
  eleccion.impresa = !portadaCliente && eleccion.impresa;
}
const silueta = portadaCliente && vista.tipo === 'estampada' ? siluetaEstampado(portadaCliente) : null;

// ---------- medidas (mm) ----------
const W = 148, H = 210;          // hoja A5
const C = 2.2, CEJA = 3, BIS = 7, R = 5;
const HB = H + 2 * CEJA;         // alto de las tapas
// grueso del bloque de hojas: el que calcula el sitio según papel y páginas, si llegó
const T = Math.min(40, Math.max(6, Number(vista?.fisico?.tacoMm) || 22));
const XS = -2.6;                 // eje del lomo con el libro cerrado
const XQ = XS + BIS;             // borde interior de las tapas
const WB = W + CEJA - XQ;        // ancho de cada tapa
const LS = C + T;                // del plano medio de una tapa al de la otra
const XH = 0.6;                  // bisagra de las hojas (canto del lomo del bloque)
const NL = 5;                    // hojas que se pueden pasar en la demo
let TP = PAPELES[estado.papel].calibre;
const TB = T - (NL + 1) * 0.15 - 0.15;   // bloque macizo debajo de las hojas sueltas

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const suave = (t) => t * t * (3 - 2 * t);
const enOut = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const salida = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- renderizador ----------
const lienzo = document.getElementById('lienzo');
const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const TACTIL = matchMedia('(pointer: coarse)').matches;
if (TACTIL) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
const ANISO = renderer.capabilities.getMaxAnisotropy();

const escena = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
escena.environmentIntensity = 0.6;
renderer.toneMappingExposure = 1.0;

const camara = new THREE.PerspectiveCamera(26, 1, 5, 6000);
const controles = new OrbitControls(camara, lienzo);
controles.enableDamping = true;
controles.dampingFactor = 0.07;
controles.enablePan = false;
controles.minDistance = 170;
controles.maxDistance = 1100;
controles.maxPolarAngle = THREE.MathUtils.degToRad(84);
controles.rotateSpeed = 0.7;
controles.zoomSpeed = 0.8;
controles.target.set(74, 8, 4);
camara.position.set(10, 430, 470);

// ---------- luces ----------
RectAreaLightUniformsLib.init();
const LUZ_BASE = new THREE.Vector3(-300, 640, 300);
const MIRA = new THREE.Vector3(40, 0, 0);
const caja = new THREE.RectAreaLight(0xfff4e6, 3.6, 560, 380);
const sol = new THREE.DirectionalLight(0xfff2e2, 1.0);
sol.castShadow = true;
sol.shadow.mapSize.set(TACTIL ? 1024 : 2048, TACTIL ? 1024 : 2048);
Object.assign(sol.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 100, far: 2200 });
sol.shadow.bias = -0.0003;
sol.shadow.normalBias = 0.35;
sol.shadow.radius = 3;
const relleno = new THREE.DirectionalLight(0xe8eef8, 0.25);
relleno.position.set(420, 260, -200);
escena.add(caja, sol, sol.target, relleno);
const luz = { x: 0, z: 0, ox: 0, oz: 0 };
function colocarLuz() {
  const p = LUZ_BASE.clone().add(new THREE.Vector3(luz.x * 260, 0, luz.z * 200));
  caja.position.copy(p); caja.lookAt(MIRA);
  sol.position.copy(p); sol.target.position.copy(MIRA);
}
colocarLuz();

// ---------- sombra de contacto (como en el ejemplo webgl_shadow_contact de three.js) ----------
const SOM = { ancho: 760, fondo: 620, alto: 170, oscuridad: 1.35 };
const rtSombra = new THREE.WebGLRenderTarget(512, 512); rtSombra.texture.generateMipmaps = false;
const rtTmp = new THREE.WebGLRenderTarget(512, 512); rtTmp.texture.generateMipmaps = false;
const grupoSombra = new THREE.Group();
grupoSombra.position.set(0, 0.05, 0);
const geoPlano = new THREE.PlaneGeometry(SOM.ancho, SOM.fondo).rotateX(Math.PI / 2);
const planoSombra = new THREE.Mesh(geoPlano, new THREE.MeshBasicMaterial({ map: rtSombra.texture, transparent: true, opacity: 0.78, depthWrite: false }));
planoSombra.renderOrder = 1;
planoSombra.scale.y = -1;
const planoBlur = new THREE.Mesh(geoPlano);
planoBlur.visible = false;
const camSombra = new THREE.OrthographicCamera(-SOM.ancho / 2, SOM.ancho / 2, SOM.fondo / 2, -SOM.fondo / 2, 0, SOM.alto);
camSombra.rotation.x = Math.PI / 2;
grupoSombra.add(planoSombra, planoBlur, camSombra);
escena.add(grupoSombra);
const matProf = new THREE.MeshDepthMaterial();
matProf.userData.oscuridad = { value: SOM.oscuridad };
matProf.onBeforeCompile = (sh) => {
  sh.uniforms.oscuridad = matProf.userData.oscuridad;
  sh.fragmentShader = 'uniform float oscuridad;\n' + sh.fragmentShader.replace(
    'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
    'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * oscuridad );');
};
matProf.depthTest = false;
matProf.depthWrite = false;
const blurH = new THREE.ShaderMaterial(HorizontalBlurShader); blurH.depthTest = false;
const blurV = new THREE.ShaderMaterial(VerticalBlurShader); blurV.depthTest = false;
function desenfocar(c) {
  planoBlur.visible = true;
  planoBlur.material = blurH; blurH.uniforms.tDiffuse.value = rtSombra.texture; blurH.uniforms.h.value = c / 256;
  renderer.setRenderTarget(rtTmp); renderer.render(planoBlur, camSombra);
  planoBlur.material = blurV; blurV.uniforms.tDiffuse.value = rtTmp.texture; blurV.uniforms.v.value = c / 256;
  renderer.setRenderTarget(rtSombra); renderer.render(planoBlur, camSombra);
  planoBlur.visible = false;
}
function pintarSombra() {
  const prevClear = renderer.getClearAlpha();
  planoSombra.visible = false;
  escena.overrideMaterial = matProf;
  renderer.setRenderTarget(rtSombra);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(escena, camSombra);
  escena.overrideMaterial = null;
  desenfocar(1.6);
  desenfocar(0.6);
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, prevClear);
  planoSombra.visible = true;
}

// ---------- detalle de superficie inyectado en los materiales ----------
// Cada geometría trae un atributo `duv` en milímetros; el shader repite la baldosa de detalle
// a escala real, oscurece los huecos de la trama y la aplana donde hay estampado (canal R del mapa de metal).
function conDetalle(material, U) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.detalleMapa = U.mapa;
    sh.uniforms.detalleEscala = U.escala;
    sh.uniforms.detalleFuerza = U.fuerza;
    sh.uniforms.detalleColor = U.color;
    sh.uniforms.detalleTono = U.tono;
    sh.uniforms.usarTono = U.usarTono;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 duv;\nvarying vec2 vDuv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvDuv = duv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D detalleMapa, detalleTono;
uniform vec2 detalleEscala;
uniform float detalleFuerza, detalleColor, usarTono;
varying vec2 vDuv;
mat3 marcoDetalle( vec3 p, vec3 N, vec2 uv ) {
  vec3 q0 = dFdx( p ); vec3 q1 = dFdy( p );
  vec2 st0 = dFdx( uv ); vec2 st1 = dFdy( uv );
  vec3 q1p = cross( q1, N ); vec3 q0p = cross( N, q0 );
  vec3 Tg = q1p * st0.x + q0p * st1.x; vec3 Bg = q1p * st0.y + q0p * st1.y;
  float det = max( dot( Tg, Tg ), dot( Bg, Bg ) );
  float s = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
  return mat3( Tg * s, Bg * s, N );
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec4 detT = texture2D( detalleMapa, vDuv * detalleEscala );
float lam = 0.0;
#ifdef USE_METALNESSMAP
  lam = texture2D( metalnessMap, vMetalnessMapUv ).r;
#endif
// textura hecha por código: la altura (alfa) oscurece los huecos de la trama;
// escaneo: el tono del albedo fotografiado (gris centrado en 0,5) modula el color del catálogo
float tonoT = texture2D( detalleTono, vDuv * detalleEscala ).r;
float facDet = mix( mix( 0.74, 1.08, detT.a ), 1.0 + ( tonoT - 0.5 ) * 0.9, usarTono );
diffuseColor.rgb *= mix( 1.0, facDet, detalleColor * ( 1.0 - 0.8 * lam ) );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 dN = detT.xyz * 2.0 - 1.0;
  dN.xy *= detalleFuerza * ( 1.0 - 0.82 * lam );
  mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv * detalleEscala );
  #ifdef DOUBLE_SIDED
    tb[0] *= faceDirection; tb[1] *= faceDirection;
  #endif
  normal = normalize( tb * dN );
}`);
  };
  material.customProgramCacheKey = () => 'detalle-v2';
  return material;
}

const texTela = detalleTela();
const texCuero = detalleCuero();
const texPapel = { normal: detallePapel({ fibra: false }), fibra: detallePapel({ fibra: true, semilla: 13 }) };
for (const t of [texTela, texCuero, texPapel.normal, texPapel.fibra]) t.anisotropy = ANISO;
const texGris = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
texGris.needsUpdate = true;
const UT = { mapa: { value: texTela }, escala: { value: new THREE.Vector2(1 / 7.5, 1 / 7.5) }, fuerza: { value: 1.0 }, color: { value: 0.55 }, tono: { value: texGris }, usarTono: { value: 0 } };
const UP = { mapa: { value: texPapel.normal }, escala: { value: new THREE.Vector2(1 / 34, 1 / 34) }, fuerza: { value: 0.35 }, color: { value: 0.12 }, tono: { value: texGris }, usarTono: { value: 0 } };

// ---------- superficie escaneada de la tela y del cuero ----------
// Escaneos CC0 de Poly Haven (créditos en la página y en public/agenda3d/superficies/*/escaneo.json).
// Del escaneo se usan el relieve (normal) y el tono del hilo o del grano; el color es el del catálogo.
// Se cargan solo cuando hacen falta y, mientras llegan, se ve la textura hecha por código.
const SUPERFICIES = { tela: 'lino', cuero: 'cuero-liso' };
const RES_SUPERFICIE = TACTIL ? '1k' : '2k';
const superficies = new Map();
const cargadorTex = new THREE.TextureLoader();
function superficie(acabado) {
  const dir = SUPERFICIES[acabado];
  if (!dir) return null;
  if (!superficies.has(dir)) {
    const s = { listo: false };
    superficies.set(dir, s);
    const base = `/agenda3d/superficies/${dir}/`;
    Promise.all([
      cargadorTex.loadAsync(`${base}normal-${RES_SUPERFICIE}.webp`),
      cargadorTex.loadAsync(`${base}tono-${RES_SUPERFICIE}.webp`),
      fetch(`${base}escaneo.json`).then((r) => r.json()),
    ]).then(([normal, tono, meta]) => {
      for (const t of [normal, tono]) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.NoColorSpace;
        t.anisotropy = TACTIL ? Math.min(4, ANISO) : ANISO;
        renderer.initTexture(t);
      }
      Object.assign(s, { listo: true, normal, tono, mm: meta.mm });
      if (SUPERFICIES[estado.acabado] === dir && !modoImpresa()) { aplicarAcabado(); sucio = true; }
    }).catch(() => { s.fallo = true; });
  }
  const s = superficies.get(dir);
  return s.listo ? s : null;
}

// ---------- materiales ----------
const matTapa = conDetalle(new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff }), UT);
const matLomo = conDetalle(new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, sheen: 1, sheenRoughness: 0.55, sheenColor: 0xffffff }), UT);
const matTela = conDetalle(new THREE.MeshPhysicalMaterial({ roughness: 0.84, metalness: 0, sheen: 1, sheenRoughness: 0.55 }), UT);
const matGuarda = conDetalle(new THREE.MeshStandardMaterial({ roughness: 0.9 }), UP);
const matCanto = new THREE.MeshStandardMaterial({ roughness: 0.92 });
const matCinta = new THREE.MeshPhysicalMaterial({ roughness: 0.42, sheen: 0.2, sheenRoughness: 0.3, specularIntensity: 0.5, side: THREE.DoubleSide });
const mascara = mascaraEsquinas(W - XH, H, R);

function aplicarAcabado() {
  if (modoImpresa()) {
    const lino = estado.acabado === 'lino', suave = estado.acabado === 'terciopelo';
    UT.mapa.value = lino ? texTela : texPapel.normal;
    UT.escala.value.setScalar(lino ? 1 / 5 : 1 / 34);
    UT.tono.value = texGris; UT.usarTono.value = 0;
    UT.fuerza.value = lino ? 0.6 : suave ? 0.06 : 0.12;
    UT.color.value = lino ? 0.16 : 0.03;
    const base = new THREE.Color(tonoHex());
    matTela.color.copy(base);
    matTela.roughness = IMPRESOS[estado.acabado].rugosidad;
    for (const m of [matTela, matTapa, matLomo]) {
      m.sheen = suave ? 0.35 : 0.0001;
      m.specularIntensity = suave ? 0.3 : 0.6;
    }
    matTela.clearcoat = 0.0001;
    matTela.sheenColor.set('#7a7a7a');
    return { base: tonoHex(), brillo: suave ? '#7a7a7a' : '#000000', rugosidad: IMPRESOS[estado.acabado].rugosidad };
  }
  const cuero = estado.acabado === 'cuero';
  const esc = superficie(estado.acabado);
  if (esc) {
    UT.mapa.value = esc.normal; UT.tono.value = esc.tono; UT.usarTono.value = 1;
    UT.escala.value.set(1 / esc.mm[0], 1 / esc.mm[1]);
    UT.fuerza.value = 1.0;
    UT.color.value = 0.6;
  } else {
    UT.mapa.value = cuero ? texCuero : texTela; UT.tono.value = texGris; UT.usarTono.value = 0;
    UT.escala.value.setScalar(cuero ? 1 / 21 : 1 / 7.5);
    UT.fuerza.value = cuero ? 0.55 : 1.0;
    UT.color.value = cuero ? 0.28 : 0.55;
  }
  const base = new THREE.Color(tonoHex());
  // brillo de la tela: tono del propio tinte (raíz del color lineal, como sugiere Filament para algodón).
  // Un brillo casi blanco oscurecería el color base por la compensación de energía.
  const brillo = new THREE.Color(Math.sqrt(base.r), Math.sqrt(base.g), Math.sqrt(base.b));
  matTela.color.copy(base);
  matTela.roughness = cuero ? 0.5 : 0.84;
  // sheen y clearcoat nunca llegan a cero: cambiar entre tela y cuero no recompila sombreadores
  for (const m of [matTela, matTapa, matLomo]) {
    m.sheen = cuero ? 0.0001 : 1;
    m.specularIntensity = cuero ? 0.8 : 0.45;
  }
  matTela.clearcoat = cuero ? 0.22 : 0.0001;
  matTela.clearcoatRoughness = 0.42;
  matTela.sheenColor.copy(brillo);
  return { base: tonoHex(), brillo: '#' + brillo.getHexString(), rugosidad: cuero ? 0.5 : 0.84, capaBase: cuero ? 0.22 : 0, capaRugBase: 0.42 };
}

// Guarda pegada por dentro de las tapas: papel, con un borde de tela donde el forro da la vuelta
const lienzoGuarda = document.createElement('canvas');
lienzoGuarda.width = Math.round(WB * 4); lienzoGuarda.height = Math.round(HB * 4);
const texGuarda = new THREE.CanvasTexture(lienzoGuarda);
texGuarda.colorSpace = THREE.SRGBColorSpace;
texGuarda.anisotropy = 8;
matGuarda.map = texGuarda;
function pintarGuarda() {
  const g = lienzoGuarda.getContext('2d'), k = 4, vuelta = 3.6;
  g.fillStyle = tonoHex(); g.fillRect(0, 0, lienzoGuarda.width, lienzoGuarda.height);
  g.fillStyle = PAPELES[estado.papel].hex;
  g.fillRect(0, vuelta * k, (WB - vuelta) * k, (HB - 2 * vuelta) * k);
  texGuarda.needsUpdate = true;
  matGuarda.color.set('#ffffff');
  matBisagra.color.set(PAPELES[estado.papel].hex);
}

// ---------- diseño estampado: tapa y lomo ----------
const PXMM = 8;
let mapasTapa = null, mapasLomo = null;
function ajustarFuente(ctx, texto, peso, tam, max) {
  let t = tam;
  ctx.font = `${peso} ${t}px Archivo`;
  while (ctx.measureText(texto).width > max && t > 8) { t *= 0.94; ctx.font = `${peso} ${t}px Archivo`; }
  return t;
}
// La portada de la mesa sobre la tapa: 148 × 210 mm centrados en el cartón (146,6 × 216 mm),
// cubriéndolo entero como hace el papel impreso que da la vuelta
function colocarDiseno(ctx, w, h, img) {
  const mm = w / WB;
  const k = Math.max(WB / 148, HB / 210);
  const dw = 148 * k * mm, dh = 210 * k * mm;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
function dibujarImpresa(ctx, w, h) {
  ctx.fillStyle = tonoHex();
  ctx.fillRect(0, 0, w, h);
  colocarDiseno(ctx, w, h, portadaCliente);
}
function dibujarTapa(ctx, w, h) {
  if (silueta) { colocarDiseno(ctx, w, h, silueta); return; }
  const mm = w / WB;
  const nombre = estado.nombre.trim() || ' ';
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const cx = w / 2 + 1.5 * mm;
  ctx.letterSpacing = `${0.35 * mm}px`;
  ajustarFuente(ctx, nombre, 600, 13 * mm, w - 34 * mm);
  ctx.fillText(nombre, cx, h * 0.5);
  ctx.letterSpacing = `${1.4 * mm}px`;
  ctx.font = `500 ${4.2 * mm}px Archivo`;
  ctx.fillText('2027', cx + 0.7 * mm, h * 0.5 + 12 * mm);
}
function dibujarLomo(ctx, w, h) {
  const mm = w / 60;
  if (vista?.fisico?.lomo) {
    // el texto del lomo que eligió el cliente en la mesa, centrado a lo largo
    ctx.save();
    ctx.translate(w / 2 + 2.1 * mm, h / 2);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.letterSpacing = `${0.3 * mm}px`;
    ajustarFuente(ctx, vista.fisico.lomo, 600, 5.6 * mm, 170 * mm);
    ctx.fillText(vista.fisico.lomo, 0, 0);
    ctx.restore();
    return;
  }
  const nombre = estado.nombre.trim() || ' ';
  ctx.save();
  ctx.translate(w / 2 + 2.1 * mm, 22 * mm);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'left';
  ctx.letterSpacing = `${0.3 * mm}px`;
  ajustarFuente(ctx, nombre, 600, 6.4 * mm, 120 * mm);
  ctx.fillText(nombre, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(w / 2 + 1.6 * mm, h - 16 * mm);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'right';
  ctx.letterSpacing = `${0.8 * mm}px`;
  ctx.font = `500 ${3.6 * mm}px Archivo`;
  ctx.fillText('2027', 0, 0);
  ctx.restore();
}
function estampar() {
  const a = aplicarAcabado();
  if (modoImpresa()) {
    const tinta = vista?.fisico?.tintaLomo || '#151517';
    const lomoImpreso = (ctx, w, h) => { ctx.fillStyle = tonoHex(); ctx.fillRect(0, 0, w, h); ctx.fillStyle = tinta; dibujarLomo(ctx, w, h); };
    mapasTapa = mapasImpresos({ ancho: Math.round(WB * PXMM), alto: Math.round(HB * PXMM), dibujar: dibujarImpresa, rugosidad: a.rugosidad, brillo: a.brillo }, mapasTapa);
    mapasLomo = mapasImpresos({ ancho: 60 * PXMM, alto: Math.round(HB * PXMM), dibujar: lomoImpreso, rugosidad: a.rugosidad, brillo: a.brillo }, mapasLomo);
  } else {
    const comun = { base: a.base, tipo: estado.estampado, rugosidadBase: a.rugosidad, brillo: a.brillo, capaBase: a.capaBase, capaRugBase: a.capaRugBase };
    mapasTapa = mapasEstampado({ ...comun, ancho: Math.round(WB * PXMM), alto: Math.round(HB * PXMM), dibujar: dibujarTapa }, mapasTapa);
    mapasLomo = mapasEstampado({ ...comun, ancho: 60 * PXMM, alto: Math.round(HB * PXMM), dibujar: dibujarLomo }, mapasLomo);
  }
  pintarGuarda();
  for (const [m, mp] of [[matTapa, mapasTapa], [matLomo, mapasLomo]]) {
    for (const t of Object.values(mp)) t.anisotropy = ANISO;
    m.map = mp.map; m.roughnessMap = mp.orm; m.metalnessMap = mp.orm; m.normalMap = mp.normal; m.sheenColorMap = mp.brillo;
    m.clearcoat = 1; m.clearcoatMap = mp.capa; m.clearcoatRoughness = 1; m.clearcoatRoughnessMap = mp.capa;
    m.normalScale.set(1, 1);
    m.needsUpdate = true;
  }
  sucio = true;
}

// ---------- geometrías ----------
function formaRedondeada(w, h, r) {
  // x ∈ [0, w], y ∈ [-h/2, h/2]; esquinas redondeadas solo en el canto delantero (x = w)
  const s = new THREE.Shape();
  s.moveTo(0, -h / 2);
  s.lineTo(w - r, -h / 2);
  s.absarc(w - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h / 2 - r);
  s.absarc(w - r, h / 2 - r, r, 0, Math.PI / 2, false);
  s.lineTo(0, h / 2);
  s.lineTo(0, -h / 2);
  return s;
}
function duvPorEje(g) {
  const p = g.attributes.position, n = g.attributes.normal, out = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) { out[i * 2] = p.getX(i); out[i * 2 + 1] = p.getZ(i); }
    else if (ax >= az) { out[i * 2] = p.getZ(i); out[i * 2 + 1] = p.getY(i); }
    else { out[i * 2] = p.getX(i); out[i * 2 + 1] = p.getY(i); }
  }
  g.setAttribute('duv', new THREE.BufferAttribute(out, 2));
}
function separarCaras(g) {
  const n = g.attributes.normal, cnt = g.attributes.position.count;
  const arriba = [], abajo = [], lados = [];
  for (let t = 0; t < cnt; t += 3) {
    const ny = (n.getY(t) + n.getY(t + 1) + n.getY(t + 2)) / 3;
    (ny > 0.92 ? arriba : ny < -0.92 ? abajo : lados).push(t, t + 1, t + 2);
  }
  g.setIndex([...arriba, ...abajo, ...lados]);
  g.clearGroups();
  g.addGroup(0, arriba.length, 0);
  g.addGroup(arriba.length, abajo.length, 1);
  g.addGroup(arriba.length + abajo.length, lados.length, 2);
}
function geoTapa() {
  const bev = 0.5;
  const g = new THREE.ExtrudeGeometry(formaRedondeada(WB - 2 * bev, HB - 2 * bev, R - bev), {
    depth: C - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 14,
  });
  g.translate(bev, 0, bev);
  g.rotateX(-Math.PI / 2);
  g.translate(0, -C / 2, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / WB, (-p.getZ(i) + HB / 2) / HB);
  duvPorEje(g);
  separarCaras(g);
  return g;
}
function geoBloque() {
  const g = new THREE.ExtrudeGeometry(formaRedondeada(W - XH, H, R), { depth: TB, bevelEnabled: false, curveSegments: 14 });
  g.translate(XH, 0, 0);
  g.rotateX(-Math.PI / 2);
  g.translate(0, C, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5, (p.getY(i) - C) / TB);
  return g;
}

// Lomo y bisagras: una sola tira de tela que va de la contratapa a la tapa pasando por el lomo
const NPT = 34;
const geoLomo = new THREE.BufferGeometry();
{
  const nv = NPT * 8;
  geoLomo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geoLomo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geoLomo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2).setUsage(THREE.DynamicDrawUsage));
  geoLomo.setAttribute('duv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const idx = [];
  const O = (i, j) => i * 2 + j, I = (i, j) => 2 * NPT + i * 2 + j, CA = (i, k) => 4 * NPT + i * 2 + k, CB = (i, k) => 6 * NPT + i * 2 + k;
  const fuera = [], dentro = [], cabezas = [];
  for (let i = 0; i < NPT - 1; i++) {
    fuera.push(O(i, 0), O(i, 1), O(i + 1, 0), O(i + 1, 0), O(i, 1), O(i + 1, 1));
    dentro.push(I(i, 0), I(i + 1, 0), I(i, 1), I(i + 1, 0), I(i + 1, 1), I(i, 1));
    cabezas.push(CA(i, 0), CA(i + 1, 0), CA(i, 1), CA(i + 1, 0), CA(i + 1, 1), CA(i, 1));
    cabezas.push(CB(i, 0), CB(i, 1), CB(i + 1, 0), CB(i + 1, 0), CB(i, 1), CB(i + 1, 1));
  }
  idx.push(...fuera, ...dentro, ...cabezas);
  geoLomo.setIndex(idx);
  geoLomo.addGroup(0, fuera.length, 0);
  geoLomo.addGroup(fuera.length, dentro.length, 1);
  geoLomo.addGroup(fuera.length + dentro.length, cabezas.length, 2);
}
const bez = (a, b, c, d, t) => {
  const u = 1 - t;
  return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]];
};
// e = ángulo de la tapa / π. El lomo empieza a tumbarse cuando la tapa pasa de unos 55°.
function pose(e) {
  e = clamp01(e);
  const beta = Math.PI * e;
  const ap = suave(clamp01((e - 0.3) / 0.7));
  const alfa = Math.PI / 2 + (Math.PI / 2) * ap;
  const dir = [Math.cos(alfa), Math.sin(alfa)];
  const P0 = [XS, C / 2];
  const P1 = [XS + LS * dir[0], C / 2 + LS * dir[1]];
  const rot = [dir[1], -dir[0]];
  const bdir = [Math.cos(beta), Math.sin(beta)];
  const w = 1 - ap;
  let dh = [bdir[0] + rot[0] * w, bdir[1] + rot[1] * w];
  const l = Math.hypot(dh[0], dh[1]); dh = [dh[0] / l, dh[1] / l];
  const Q = [P1[0] + BIS * dh[0], P1[1] + BIS * dh[1]];
  return { beta, dir, P0, P1, Q, bdir };
}
function actualizarLomo(p) {
  const { dir, P0, P1, Q, bdir } = p;
  const Qb = [XQ + 2, C / 2];
  const P0b = [P0[0] + dir[0] * 1.6, P0[1] + dir[1] * 1.6];
  const P1b = [P1[0] - dir[0] * 1.6, P1[1] - dir[1] * 1.6];
  const pts = []; // { p, e, o }
  const surco = (tb) => 0.85 * Math.exp(-(((tb - 0.62) / 0.17) ** 2));
  const NB = 12, NS = NPT - 2 * NB;
  for (let i = 0; i < NB; i++) {
    const t = i / NB; // de la contratapa hacia el lomo
    const p = bez(Qb, [Qb[0] - 4.5, Qb[1]], P0, P0b, t);
    const tb = 1 - t, e = lerp(0.8, 1.1, tb);
    pts.push({ p, e, o: e - surco(tb) });
  }
  for (let i = 0; i < NS; i++) {
    const t = i / (NS - 1);
    pts.push({ p: [lerp(P0b[0], P1b[0], t), lerp(P0b[1], P1b[1], t)], e: 0.8, o: 0.8 });
  }
  for (let i = 1; i <= NB; i++) {
    const t = i / NB;
    const Qd = [Q[0] + bdir[0] * 2, Q[1] + bdir[1] * 2];
    const p = bez(P1b, P1, [Q[0] - bdir[0] * 2.8, Q[1] - bdir[1] * 2.8], Qd, t);
    const e = lerp(0.8, 1.1, t);
    pts.push({ p, e, o: e - surco(t) });
  }
  // normales de la línea media, longitud de arco
  const n = pts.length;
  const s = new Float32Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(pts[i].p[0] - pts[i - 1].p[0], pts[i].p[1] - pts[i - 1].p[1]);
  const sMid = (s[NB] + s[NB + NS - 1]) / 2;
  const nrm = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(n - 1, i + 1)].p;
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    return [-ty, tx];
  });
  const ext = pts.map((q, i) => [q.p[0] + nrm[i][0] * q.o, q.p[1] + nrm[i][1] * q.o]);
  const int = pts.map((q, i) => [q.p[0] - nrm[i][0] * q.e, q.p[1] - nrm[i][1] * q.e]);
  const nCurva = (arr, signo) => arr.map((_, i) => {
    const a = arr[Math.max(0, i - 1)], b = arr[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1;
    return [-ty / l * signo, tx / l * signo];
  });
  const nExt = nCurva(ext, 1), nInt = nCurva(int, -1);
  const pos = geoLomo.attributes.position.array, nor = geoLomo.attributes.normal.array;
  const uv = geoLomo.attributes.uv.array, duv = geoLomo.attributes.duv.array;
  const z0 = -HB / 2, z1 = HB / 2;
  const put = (k, x, y, z, nx, ny, nz, u, v, du, dv) => {
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz;
    uv[k * 2] = u; uv[k * 2 + 1] = v; duv[k * 2] = du; duv[k * 2 + 1] = dv;
  };
  for (let i = 0; i < n; i++) {
    const u = 0.5 + (s[i] - sMid) / 60;
    for (let j = 0; j < 2; j++) {
      const z = j ? z1 : z0, v = (-z + HB / 2) / HB;
      put(i * 2 + j, ext[i][0], ext[i][1], z, nExt[i][0], nExt[i][1], 0, u, v, s[i], z);
      put(2 * n + i * 2 + j, int[i][0], int[i][1], z, nInt[i][0], nInt[i][1], 0, 0.02, 0.5, s[i], z);
    }
    put(4 * n + i * 2, ext[i][0], ext[i][1], z0, 0, 0, -1, 0.02, 0.5, ext[i][0], ext[i][1]);
    put(4 * n + i * 2 + 1, int[i][0], int[i][1], z0, 0, 0, -1, 0.02, 0.5, int[i][0], int[i][1]);
    put(6 * n + i * 2, ext[i][0], ext[i][1], z1, 0, 0, 1, 0.02, 0.5, ext[i][0], ext[i][1]);
    put(6 * n + i * 2 + 1, int[i][0], int[i][1], z1, 0, 0, 1, 0.02, 0.5, int[i][0], int[i][1]);
  }
  for (const k of ['position', 'normal', 'uv', 'duv']) geoLomo.attributes[k].needsUpdate = true;
  geoLomo.computeBoundingSphere();
  geoLomo.computeBoundingBox();
}

// ---------- hojas ----------
const NS = 44, NZ = 16;
const WP = W - XH;
function geoHoja() {
  const g = new THREE.BufferGeometry();
  const nv = (NS + 1) * (NZ + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(nv * 2), duv = new Float32Array(nv * 2);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NS; i++) {
    const k = j * (NS + 1) + i;
    uv[k * 2] = i / NS; uv[k * 2 + 1] = 1 - j / NZ;
    duv[k * 2] = (i / NS) * WP; duv[k * 2 + 1] = (j / NZ - 0.5) * H;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('duv', new THREE.BufferAttribute(duv, 2));
  const idx = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NS; i++) {
    const a = j * (NS + 1) + i, b = a + 1, c = a + NS + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  g.setIndex(idx);
  return g;
}
function caida(D, ud) {
  // ángulo inicial δ0 tal que la hoja baje D mm en el primer tramo ud·WP y luego quede plana
  const largo = ud * WP;
  const f = (d0) => { let s = 0; const N = 24; for (let k = 0; k < N; k++) { const u = (k + 0.5) / N; s += Math.sin(d0 * (1 - u) * (1 - u)) * largo / N; } return s; };
  let lo = -1.3, hi = 1.45;
  for (let k = 0; k < 32; k++) { const m = (lo + hi) / 2; if (f(m) < D) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// Forma de la hoja: se integra la línea media desde la bisagra. theta es el ángulo en la bisagra;
// la hoja se curva `c` radianes hacia su canto (por el aire o por la mano) y las filas alejadas del
// punto agarrado se rezagan `tw` más, como cuando se levanta una esquina.
const PEXP = 1.4;
function formarHoja(h) {
  const { theta, yh, yl } = h;
  const pos = h.geo.attributes.position.array;
  const ds = WP / NS;
  const sT = Math.sin(theta);
  const w = suave(clamp01((theta - 0.5 * Math.PI) / (0.5 * Math.PI)));
  const ud = 0.3;
  const d0 = w > 0 ? caida(yh - yl, ud) : 0;
  for (let j = 0; j <= NZ; j++) {
    const zn = j / NZ - 0.5, z = zn * H;
    let x = XH, y = yh;
    let k = j * (NS + 1);
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    for (let i = 1; i <= NS; i++) {
      const u = (i - 0.5) / NS;
      const ft = theta - (h.c + h.tw * Math.abs(zn - h.zg)) * Math.pow(u, PEXP);
      const fr = Math.PI + (u < ud ? d0 * (1 - u / ud) * (1 - u / ud) : 0);
      const f = ft * (1 - w) + fr * w;
      x += Math.cos(f) * ds; y += Math.sin(f) * ds;
      k++;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    }
    // al posarse, la hoja tiene que quedar exactamente a su altura en la pila de la izquierda
    if (w > 0) {
      const k0 = j * (NS + 1), error = pos[(k0 + NS) * 3 + 1] - yl;
      for (let i = 1; i <= NS; i++) pos[(k0 + i) * 3 + 1] -= error * w * Math.min(1, i / (NS * ud));
    }
  }
  h.geo.attributes.position.needsUpdate = true;
  h.geo.computeVertexNormals();
  h.geo.computeBoundingSphere();
}

// ---------- el libro ----------
const libro = new THREE.Group();
escena.add(libro);
const gTapa = geoTapa();
const tapaTras = new THREE.Mesh(gTapa, [matGuarda, matTela, matTela]);
tapaTras.position.set(XQ, C / 2, 0);
const giroTapa = new THREE.Group();
const tapa = new THREE.Mesh(gTapa, [matTapa, matGuarda, matTela]);
giroTapa.add(tapa);
const lomo = new THREE.Mesh(geoLomo, [matLomo, matGuarda, matTela]);
const bloque = new THREE.Mesh(geoBloque(), matCanto);
libro.add(tapaTras, giroTapa, lomo, bloque);
for (const m of [tapaTras, tapa, lomo, bloque]) { m.castShadow = true; m.receiveShadow = true; }
tapa.userData.parte = 'tapa';
lomo.userData.parte = 'tapa';

// página fija encima del bloque y hojas que se pasan
const pliegos = pliegosDemo();
const texPag = [];
function conReverso(material) {
  const previo = material.onBeforeCompile;
  material.userData.reverso = { value: null };
  material.userData.transluc = { value: 0 };
  material.onBeforeCompile = (sh, r) => {
    previo(sh, r);
    sh.uniforms.reverso = material.userData.reverso;
    sh.uniforms.transluc = material.userData.transluc;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D reverso;\nuniform float transluc;')
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  if ( transluc > 0.0 ) {
    vec3 rv = texture2D( reverso, vec2( 1.0 - vMapUv.x, vMapUv.y ) ).rgb;
    float tinta = clamp( 1.0 - dot( rv, vec3( 0.299, 0.587, 0.114 ) ) / 0.9, 0.0, 1.0 );
    diffuseColor.rgb *= 1.0 - transluc * tinta;
  }
#endif`);
  };
  material.customProgramCacheKey = () => 'detalle-v2-reverso';
  return material;
}
const matPagina = (side) => conReverso(conDetalle(new THREE.MeshStandardMaterial({ roughness: 0.9, alphaMap: mascara, alphaTest: 0.5, side }), UP));
const base = new THREE.Mesh(new THREE.PlaneGeometry(WP, H).rotateX(-Math.PI / 2), matPagina(THREE.FrontSide));
{
  const g = base.geometry, p = g.attributes.position, d = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { d[i * 2] = p.getX(i) + WP / 2; d[i * 2 + 1] = p.getZ(i); }
  g.setAttribute('duv', new THREE.BufferAttribute(d, 2));
}
base.position.set(XH + WP / 2, C + TB + 0.03, 0);
base.receiveShadow = true;
base.userData.parte = 'pagina';
libro.add(base);
const hojas = [];
for (let i = 0; i < NL; i++) {
  const geo = geoHoja();
  const frente = new THREE.Mesh(geo, matPagina(THREE.FrontSide));
  const dorso = new THREE.Mesh(geo, matPagina(THREE.BackSide));
  frente.material.shadowSide = THREE.DoubleSide;
  frente.castShadow = true; frente.receiveShadow = true; dorso.receiveShadow = true;
  frente.userData.parte = dorso.userData.parte = 'pagina';
  libro.add(frente, dorso);
  hojas.push({ geo, frente, dorso, theta: 0, w: 0, c: 0, tw: 0, zg: 0, yh: 0, yl: 0, agarre: null, auto: null, levanta: 0, levantaObj: 0 });
}
function alturas() {
  hojas.forEach((h, i) => {
    h.yh = C + TB + 0.06 + (NL - i) * TP;
    h.yl = C + 0.45 + i * TP;
  });
}

// cinta separadora: sale por el pie del bloque y descansa sobre la mesa
const geoCinta = (() => {
  const zc = H / 2;
  const curva = new THREE.CatmullRomCurve3([
    new THREE.Vector3(42, C + TB - 1.4, zc - 10), new THREE.Vector3(42, C + TB - 1.4, zc + 0.15),
    new THREE.Vector3(42.4, C + TB - 5, zc + 0.5), new THREE.Vector3(42.8, C + 3.2, zc + 0.9),
    new THREE.Vector3(43.2, C + 0.35, zc + 3.4), new THREE.Vector3(44, 0.4, zc + 8.5),
    new THREE.Vector3(47.5, 0.32, zc + 24), new THREE.Vector3(45, 0.3, zc + 41),
  ], false, 'centripetal', 0.5);
  const N = 70, pts = curva.getSpacedPoints(N), pos = [], uv = [], idx = [];
  pts.forEach((p, i) => { pos.push(p.x - 3, p.y, p.z, p.x + 3, p.y, p.z); uv.push(0, i / N, 1, i / N); });
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
})();
const cinta = new THREE.Mesh(geoCinta, matCinta);
cinta.castShadow = true; cinta.receiveShadow = true;
libro.add(cinta);

// ---------- papel ----------
function aplicarPapel() {
  const P = PAPELES[estado.papel];
  TP = P.calibre;
  UP.mapa.value = P.fibra ? texPapel.fibra : texPapel.normal;
  UP.fuerza.value = P.fibra ? 0.55 : 0.32;
  pintarGuarda();
  const canto = texturaCanto(Math.round(TB / TP), P.canto);
  canto.anisotropy = ANISO;
  matCanto.map?.dispose();
  matCanto.map = canto;
  matCanto.needsUpdate = true;
  // páginas: cada pliego tiene izquierda (dorso de la hoja anterior) y derecha (frente de la hoja)
  for (const t of texPag) t.dispose();
  texPag.length = 0;
  const tex = (tipo) => {
    const cv = dibujarPagina(tipo, { nombre: estado.nombre.trim() || ' ', papel: P.hex, esc: 6, anchoMm: WP, altoMm: H });
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    texPag.push(t);
    return t;
  };
  const opac = { blanco: 0.96, marfil: 0.95, cana: 0.94 }[estado.papel];
  hojas.forEach((h, i) => {
    const frente = tex(pliegos[i].der);
    const atras = tex(pliegos[i + 1].izq);
    atras.wrapS = THREE.RepeatWrapping; atras.repeat.x = -1; atras.offset.x = 1;
    h.frente.material.map = frente;
    h.dorso.material.map = atras;
    h.frente.material.userData.reverso.value = atras;
    h.dorso.material.userData.reverso.value = frente;
    h.frente.material.userData.transluc.value = h.dorso.material.userData.transluc.value = (1 - opac) * 0.8;
    h.frente.material.needsUpdate = h.dorso.material.needsUpdate = true;
  });
  base.material.map = tex(pliegos[NL].der);
  base.material.needsUpdate = true;
  alturas();
  hojas.forEach(formarHoja);
  sombraSucia = true; sucio = true;
}
function aplicarCinta() {
  matCinta.color.set(CINTAS.find((c) => c[0] === estado.cinta)[2]);
  matCinta.sheenColor.set(matCinta.color).lerp(new THREE.Color('#ffffff'), 0.2);
  sucio = true;
}

// ---------- física ----------
// La tapa y cada hoja son cuerpos que giran alrededor de su bisagra: gravedad (empuja hacia el
// lado en que están), aire (cuadrático, fuerte en el papel) y amortiguación. La mano los mueve
// directamente: el punto agarrado queda bajo el cursor. Al soltar, siguen con la velocidad que
// llevaban y la gravedad decide de qué lado caen, como en una agenda de verdad.
// Tapa: 3g/2L ≈ 97 rad/s²; el cartón casi no siente el aire, así que cae antes que una hoja
// (≈0,37 s desde 85°, frente a 0,55–0,59 s del papel). La bisagra nueva la sostiene solo muy cerca de la vertical.
const FIS_TAPA = { G: 97, amort: 1.2, aire: 0.12, fricEst: 3.5, fricDin: 0.8, rebAbre: 0.16, rebCierra: 0.1 };
function fisPapel() {
  const P = PAPELES[estado.papel];
  const rig = Math.pow(P.calibre / 0.128, 3);        // rigidez a la flexión ∝ calibre³
  return {
    G: 62,                                           // 3g/2L con L ≈ 0,15 m da ~99 rad/s²; algo menos por el aire que arrastra
    aire: 1.05 * (100 / P.gramaje),                  // más liviana, más frenada por el aire
    amort: 0.55,
    curvaVel: 0.085 / rig,                           // cuánto se curva por el aire según la velocidad
    // el papel de 90–115 g es flexible (peso/rigidez ≈ 8–12): sostenida, la hoja cuelga en J,
    // apoyada cerca del lomo y curvándose hacia la mano
    colgar: 0.8 / Math.sqrt(rig),
    torsion: 0.85 / Math.sqrt(rig),                  // cuánto se rezagan las esquinas que no se agarran
  };
}

const tapaF = { beta: 0, w: 0, agarre: null, auto: null, levanta: 0, levantaObj: 0 };
let apertura = 0;   // beta / π
// Bisagra de la guarda: el pliegue de papel que une la contraguarda (pegada a la tapa) con el
// bloque. Con la tapa abierta baja en curva desde el canto del bloque hasta la tapa y cubre el
// lomo hueco; con la tapa cerrada queda escondido entre las dos.
const NG = 18;
const geoBisagra = new THREE.BufferGeometry();
{
  geoBisagra.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NG + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array((NG + 1) * 2 * 2), duv = new Float32Array((NG + 1) * 2 * 2);
  for (let i = 0; i <= NG; i++) for (let j = 0; j < 2; j++) { const k = i * 2 + j; uv[k * 2] = 0.02; uv[k * 2 + 1] = 0.5; duv[k * 2] = i * 2.4; duv[k * 2 + 1] = (j - 0.5) * H; }
  geoBisagra.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geoBisagra.setAttribute('duv', new THREE.BufferAttribute(duv, 2));
  const idx = [];
  for (let i = 0; i < NG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  geoBisagra.setIndex(idx);
}
const matBisagra = conDetalle(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), UP);
const bisagra = new THREE.Mesh(geoBisagra, matBisagra);
bisagra.castShadow = true; bisagra.receiveShadow = true;
libro.add(bisagra);
function actualizarBisagra(p) {
  const cb = Math.cos(p.beta), sb = Math.sin(p.beta);
  const tope = C + TB + 0.06 + (NL + 1) * TP;                 // canto superior del bloque, junto al lomo
  const A = [XH, tope];
  const bx = 1.2, by = -C / 2 - 0.05;                         // sobre la cara interior de la tapa, junto a su borde
  const B = [p.Q[0] + cb * bx - sb * by, p.Q[1] + sb * bx + cb * by];
  const bd = [cb, sb];
  const largo = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const A1 = [A[0] - largo * 0.18, A[1] - largo * 0.28];
  const B1 = [B[0] + bd[0] * largo * 0.35, B[1] + bd[1] * largo * 0.35];
  const pos = geoBisagra.attributes.position.array;
  for (let i = 0; i <= NG; i++) {
    const [x, y] = bez(A, A1, B1, B, i / NG);
    for (let j = 0; j < 2; j++) { const k = (i * 2 + j) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = (j - 0.5) * H; }
  }
  geoBisagra.attributes.position.needsUpdate = true;
  geoBisagra.computeVertexNormals();
  geoBisagra.computeBoundingSphere();
}
function aplicarApertura() {
  apertura = tapaF.beta / Math.PI;
  const p = pose(apertura);
  giroTapa.position.set(p.Q[0], p.Q[1], 0);
  giroTapa.rotation.z = p.beta;
  actualizarLomo(p);
  actualizarBisagra(p);
  sombraSucia = true; sucio = true;
}
const centro = (e) => new THREE.Vector3(lerp(74, -12, e), lerp(8, 4, e), 4);
const tapaAbierta = () => tapaF.beta > Math.PI * 0.97 && !tapaF.agarre && !tapaF.auto && Math.abs(tapaF.w) < 0.05;
const enReposoTapa = () => !tapaF.agarre && !tapaF.auto && tapaF.w === 0 && tapaF.levanta < 1e-4 && tapaF.levantaObj === 0;

function pasoTapa(dt) {
  const T = tapaF;
  if (T.agarre) return true;
  if (T.auto) {
    const k = clamp01((performance.now() - T.auto.t0) / T.auto.ms), e = 1 - Math.pow(1 - k, 2.4);
    T.beta = lerp(T.auto.desde, T.auto.hasta, e);
    if (k >= 1) { T.w = T.auto.salida; T.auto = null; }
    return true;
  }
  // la tapa se levanta apenas cuando el cursor pasa por su canto
  if (T.beta < 0.15 && T.w === 0 && (T.levantaObj > 0 || T.levanta > 1e-4)) {
    T.levanta += (T.levantaObj - T.levanta) * (1 - Math.exp(-dt / 0.08));
    if (T.levantaObj === 0 && T.levanta < 1e-4) T.levanta = 0;
    T.beta = T.levanta;
    return true;
  }
  const g = -FIS_TAPA.G * Math.cos(T.beta);
  const libre = T.beta > 0.02 && T.beta < Math.PI - 0.02;
  // la bisagra de tela nueva sostiene la tapa cerca de la vertical
  if (libre && Math.abs(T.w) < 0.05 && Math.abs(g) < FIS_TAPA.fricEst) { T.w = 0; return false; }
  if (!libre && T.w === 0 && ((T.beta <= 0.02 && g <= 0) || (T.beta >= Math.PI - 0.02 && g >= 0))) return false;
  const a = g - FIS_TAPA.amort * T.w - FIS_TAPA.aire * T.w * Math.abs(T.w) - Math.sign(T.w) * FIS_TAPA.fricDin;
  T.w += a * dt; T.beta += T.w * dt;
  if (T.beta <= 0) { T.beta = 0; T.w = T.w < -1.2 ? -T.w * FIS_TAPA.rebCierra : 0; }
  if (T.beta >= Math.PI) { T.beta = Math.PI; T.w = T.w > 1.2 ? -T.w * FIS_TAPA.rebAbre : 0; }
  return true;
}

// Hojas: forma = ángulo en la bisagra (theta) + curvatura (c) + rezago de las esquinas (tw)
function offsetAgarre(ug, c) {
  const n = Math.max(1, Math.round(ug * NS)), ds = WP / NS;
  let x = 0, y = 0;
  for (let i = 1; i <= n; i++) { const f = -c * Math.pow((i - 0.5) / NS, PEXP); x += Math.cos(f) * ds; y += Math.sin(f) * ds; }
  return [x, y];
}
function tablaCurva(ug) {
  const t = [];
  for (let k = 0; k <= 60; k++) { const c = -3 + k * 0.1; const [x, y] = offsetAgarre(ug, c); t.push({ c, cuerda: Math.hypot(x, y), delta: -Math.atan2(y, x) }); }
  return t;
}
function deltaDe(t, c) {
  const f = clamp01((c + 3) / 6) * 60, i = Math.min(59, Math.floor(f)), k = f - i;
  return lerp(t[i].delta, t[i + 1].delta, k);
}
function cParaCuerda(t, objetivo, signo) {
  const orden = signo > 0 ? t.slice(30) : t.slice(0, 31).reverse();
  for (let i = 1; i < orden.length; i++) {
    if (orden[i].cuerda <= objetivo) {
      const a = orden[i - 1], b = orden[i], k = (a.cuerda - objetivo) / Math.max(1e-6, a.cuerda - b.cuerda);
      return Math.abs(lerp(a.c, b.c, k));
    }
  }
  return 3;
}

// curvatura por el peso: hacia abajo a ambos lados del giro, nula en reposo y en la vertical
const colgar = (F, th) => -F.colgar * Math.cos(th) * Math.sqrt(Math.max(0, Math.sin(th)));
function pasoHoja(h, dt, F) {
  if (h.agarre) return true;
  if (h.auto) {
    const k = clamp01((performance.now() - h.auto.t0) / h.auto.ms), e = 1 - Math.pow(1 - k, 2.2);
    h.theta = lerp(h.auto.desde, h.auto.hasta, e);
    h.c = colgar(F, h.theta) + F.curvaVel * h.auto.signo * 3 * Math.sin(Math.PI * e);
    h.tw = h.auto.signo * F.torsion * 0.5 * Math.sin(h.theta);
    if (k >= 1) { h.w = h.auto.salida; h.auto = null; }
    return true;
  }
  // esquina que se levanta al pasar el cursor (hoja de arriba, a la derecha, en reposo)
  if (h.theta === 0 && h.w === 0 && (h.levantaObj > 0 || h.levanta > 1e-4)) {
    h.levanta += (h.levantaObj - h.levanta) * (1 - Math.exp(-dt / 0.09));
    if (h.levantaObj === 0 && h.levanta < 1e-4) { h.levanta = 0; h.c = 0; h.tw = 0; return true; }
    h.c = -h.levanta * 2.6;
    h.tw = h.levanta * 2.6 * 1.5;
    return true;
  }
  const reposo = (h.theta === 0 || h.theta === Math.PI) && h.w === 0;
  if (reposo) {
    if (Math.abs(h.c) < 1e-3 && Math.abs(h.tw) < 1e-3) { h.c = 0; h.tw = 0; return false; }
    h.c *= Math.exp(-dt / 0.06); h.tw *= Math.exp(-dt / 0.06);
    return true;
  }
  const a = -F.G * Math.cos(h.theta) - F.aire * h.w * Math.abs(h.w) - F.amort * h.w;
  h.w += a * dt; h.theta += h.w * dt;
  h.c += (F.curvaVel * h.w + colgar(F, h.theta) - h.c) * (1 - Math.exp(-dt / 0.07));
  h.tw *= Math.exp(-dt / 0.28);
  if (h.theta <= 0) { h.theta = 0; h.w = h.w < -2 ? -h.w * 0.05 : 0; }
  if (h.theta >= Math.PI) { h.theta = Math.PI; h.w = h.w > 2 ? -h.w * 0.05 : 0; }
  return true;
}
const ladoDer = (h) => h.theta < Math.PI / 2;
const quieta = (h) => !h.agarre && !h.auto && h.w === 0 && (h.theta === 0 || h.theta === Math.PI);
function hojaArribaDer() { for (let i = 0; i < NL; i++) if (ladoDer(hojas[i]) && !hojas[i].agarre && !hojas[i].auto) return hojas[i]; return null; }
function hojaArribaIzq() { for (let i = NL - 1; i >= 0; i--) if (!ladoDer(hojas[i]) && !hojas[i].agarre && !hojas[i].auto) return hojas[i]; return null; }
let pasadas = 0;
const contarPasadas = () => (pasadas = hojas.filter((h) => !ladoDer(h)).length);

// mano automática (botones, teclado y clic sin arrastrar): sube la pieza y la suelta
function manoHoja(h, signo) {
  if (!h || h.agarre) return;
  const F = fisPapel();
  h.levantaObj = 0; h.levanta = 0;
  h.zg = 0.32;
  const hasta = signo > 0 ? 1.92 : Math.PI - 1.92;
  const ms = 300 * Math.max(0.35, Math.abs(hasta - h.theta) / 1.92);
  h.auto = { t0: performance.now(), ms, desde: h.theta, hasta, signo, salida: signo * 3.2 };
  h.w = 0;
  void F;
}
function manoTapa(abrir) {
  const T = tapaF;
  T.levantaObj = 0; T.levanta = 0;
  T.auto = { t0: performance.now(), ms: abrir ? 420 : 380, desde: T.beta, hasta: abrir ? 1.95 : 1.15, salida: abrir ? 1.6 : -1.6 };
}
let cerrando = false;
function secuencia() {
  if (!cerrando) return;
  if (hojas.some((h) => h.agarre || h.auto || (h.w !== 0))) return;
  const izq = hojaArribaIzq();
  if (izq) { manoHoja(izq, -1); izq.auto.ms = 200; return; }
  if (tapaF.beta > 0.5 && !tapaF.auto && !tapaF.agarre && tapaF.w === 0) { manoTapa(false); cerrando = false; }
  else if (tapaF.beta <= 0.5) cerrando = false;
}
function adelante() {
  if (!tapaAbierta()) { if (tapaF.beta < Math.PI / 2 && !tapaF.agarre) manoTapa(true); return; }
  manoHoja(hojaArribaDer(), 1);
}
function atras() {
  if (tapaAbierta() && hojaArribaIzq()) { manoHoja(hojaArribaIzq(), -1); return; }
  if (tapaF.beta > Math.PI / 2 && !tapaF.agarre && !hojas.some((h) => !ladoDer(h))) manoTapa(false);
}
function abrirCerrar() {
  if (tapaF.beta > Math.PI / 2) cerrando = true;
  else if (!tapaF.agarre) manoTapa(true);
}

// ---------- encuadre ----------
// El libro cabe en la zona libre de la pantalla; al abrirse, la cámara se desliza y se aleja en la
// misma proporción sin perder el acercamiento que haya hecho la persona. Mientras se arrastra la
// tapa la cámara no se mueve, para que el punto agarrado siga bajo el cursor.
let aspectoVisible = 1, eCentro = 0;
function distanciaIdeal(e) {
  const r = lerp(150, 212, e);
  const vf = THREE.MathUtils.degToRad(camara.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * aspectoVisible);
  return (r / Math.sin(Math.min(vf, hf))) * 0.92;
}
function escalarDistancia(k) {
  if (!isFinite(k) || Math.abs(k - 1) < 1e-5) return;
  const off = camara.position.clone().sub(controles.target).multiplyScalar(k);
  camara.position.copy(controles.target).add(off);
}
function moverEncuadre(e) {
  const d = centro(e).sub(centro(eCentro));
  controles.target.add(d);
  camara.position.add(d);
  escalarDistancia(distanciaIdeal(e) / distanciaIdeal(eCentro));
  eCentro = e;
}
function seguirCentro(dt) {
  if (tapaF.agarre) return false;
  const dif = apertura - eCentro;
  if (Math.abs(dif) < 1e-4) { if (dif !== 0) moverEncuadre(apertura); return false; }
  moverEncuadre(eCentro + dif * (1 - Math.exp(-dt / 0.22)));
  return true;
}

// ---------- interacción ----------
const rayo = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let rect = lienzo.getBoundingClientRect();
const _v = new THREE.Vector3();
function aPantalla(x, y, z) {
  _v.set(x, y, z); libro.localToWorld(_v); _v.project(camara);
  return [(_v.x + 1) / 2 * rect.width, (1 - _v.y) / 2 * rect.height];
}
const tocables = () => [tapa, lomo, bloque, base, bisagra, ...hojas.flatMap((h) => [h.frente, h.dorso])];
function tocar(cx, cy) {
  ndc.set((cx / rect.width) * 2 - 1, -(cy / rect.height) * 2 + 1);
  rayo.setFromCamera(ndc, camara);
  return rayo.intersectObjects(tocables(), false)[0] || null;
}
// ¿qué se agarra en este punto? { tipo: 'tapa' | 'hoja', ... } o null (entonces se gira la vista)
function queAgarra(cx, cy) {
  const hit = tocar(cx, cy);
  if (!hit) return null;
  const local = libro.worldToLocal(hit.point.clone());
  const zg = Math.max(-0.5, Math.min(0.5, local.z / H));
  // una hoja en el aire se puede atrapar
  const hj = hojas.find((h) => h.frente === hit.object || h.dorso === hit.object);
  if (hj && !quieta(hj)) return { tipo: 'hoja', h: hj, signo: ladoDer(hj) ? 1 : -1, zg, local };
  if (tapaAbierta()) {
    if (local.x > XH + 2) { const h = hojaArribaDer(); return h ? { tipo: 'hoja', h, signo: 1, zg, local } : null; }
    if (local.x < XH) {
      const h = hojaArribaIzq();
      if (h) return { tipo: 'hoja', h, signo: -1, zg, local };
      if (hit.object === tapa || hit.object === lomo || hit.object === bisagra) return { tipo: 'tapa', hit };
    }
    return null;
  }
  if (hit.object === tapa || hit.object === lomo || hit.object === bloque || hit.object === base || hj) return { tipo: 'tapa', hit };
  return null;
}

let arrastre = null;
const punteros = new Set();
lienzo.addEventListener('pointerdown', (ev) => {
  punteros.add(ev.pointerId);
  if (punteros.size > 1) { if (arrastre) soltar(ev, true); return; }   // dos dedos: zoom y giro de la vista
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  rect = lienzo.getBoundingClientRect();
  const cx = ev.clientX - rect.left, cy = ev.clientY - rect.top;
  const q = queAgarra(cx, cy);
  if (!q) return;
  ev.stopImmediatePropagation();
  try { lienzo.setPointerCapture(ev.pointerId); } catch {}
  lienzo.classList.add('arrastrando');
  if (q.tipo === 'tapa') {
    const p = tapa.worldToLocal(q.hit.point.clone());
    tapaF.auto = null; tapaF.levantaObj = 0; tapaF.levanta = 0; tapaF.w = 0;
    tapaF.agarre = { bx: Math.max(40, p.x), by: p.y, bz: p.z, hist: [[tapaF.beta, performance.now()]] };
    arrastre = { tipo: 'tapa', id: ev.pointerId, x0: cx, y0: cy, x: cx, t0: performance.now(), movio: false };
  } else {
    const h = q.h;
    const ug = q.signo > 0 ? clamp01((q.local.x - XH) / WP) : clamp01((XH - q.local.x) / WP);
    const tabla = tablaCurva(Math.max(0.2, ug));
    h.auto = null; h.levantaObj = 0; h.levanta = 0; h.w = 0;
    h.zg = q.zg;
    h.agarre = { ug: Math.max(0.2, ug), zg: q.zg, signo: q.signo, tabla, cuerda0: tabla[30].cuerda, hist: [[h.theta, performance.now()]], c0: h.c };
    arrastre = { tipo: 'hoja', h, id: ev.pointerId, x0: cx, y0: cy, x: cx, t0: performance.now(), movio: false };
  }
}, { capture: true });

// Mapeo de la mano al giro. El avance horizontal (de donde está la pieza en reposo hacia donde
// queda girada) se traduce en ángulo de forma lineal, así arrastrar hacia el lomo abre sin saltos;
// subir la mano hacia el punto más alto del giro también levanta la pieza, y bajarla la deja caer.
function anguloMano(S0, S1, Sup, px, py) {
  const ax = S1[0] - S0[0], ay = S1[1] - S0[1], L = Math.hypot(ax, ay) || 1;
  const u = ((px - S0[0]) * ax + (py - S0[1]) * ay) / (L * L);
  const mx = (S0[0] + S1[0]) / 2, my = (S0[1] + S1[1]) / 2;
  let ux = Sup[0] - mx, uy = Sup[1] - my;
  const alto = Math.hypot(ux, uy) || 1; ux /= alto; uy /= alto;
  const v = ((px - S0[0]) * ux + (py - S0[1]) * uy) / alto;
  const lin = Math.PI * clamp01(u);
  if (v <= 0.02) return lin;
  const sube = Math.asin(clamp01(v));
  return u < 0.5 ? Math.max(lin, sube) : Math.min(lin, Math.PI - sube);
}
function puntoTapa(b, A) {
  const p = pose(b / Math.PI), cb = Math.cos(b), sb = Math.sin(b);
  return aPantalla(p.Q[0] + cb * A.bx - sb * A.by, p.Q[1] + sb * A.bx + cb * A.by, A.bz);
}
function moverTapa(px, py) {
  const A = tapaF.agarre;
  const b = anguloMano(puntoTapa(0, A), puntoTapa(Math.PI, A), puntoTapa(Math.PI / 2, A), px, py);
  tapaF.beta = b;
  const ahora = performance.now();
  A.hist.push([b, ahora]);
  while (A.hist.length > 2 && ahora - A.hist[0][1] > 90) A.hist.shift();
}
function moverHoja(h, px, py) {
  const A = h.agarre, F = fisPapel();
  const yh = h.yh, zg = A.zg * H, R0 = A.cuerda0;
  void cParaCuerda;
  const psi = anguloMano(aPantalla(XH + R0, yh, zg), aPantalla(XH - R0, yh, zg), aPantalla(XH, yh + R0, zg), px, py);
  // la hoja sostenida cuelga por su peso, y si la mano va rápido el aire la empuja hacia atrás
  const s = A.signo;
  const ahora0 = performance.now(), ult = A.hist.at(-1);
  const wMano = ult && ahora0 - ult[1] > 4 ? (psi - (A.psiPrev ?? psi)) / ((ahora0 - ult[1]) / 1000) : 0;
  A.psiPrev = psi;
  A.cVel = lerp(A.cVel ?? 0, F.curvaVel * Math.max(-12, Math.min(12, wMano)), 0.35);
  const c = Math.max(-1.6, Math.min(1.6, colgar(F, psi) + A.cVel));
  h.c = c;
  h.theta = Math.min(Math.PI, Math.max(0, psi + deltaDe(A.tabla, c)));
  h.tw = s * F.torsion * Math.sin(h.theta);
  const ahora = performance.now();
  A.hist.push([h.theta, ahora]);
  while (A.hist.length > 2 && ahora - A.hist[0][1] > 90) A.hist.shift();
}
function velocidad(hist) {
  if (hist.length < 2) return 0;
  const [a0, t0] = hist[0], [a1, t1] = hist.at(-1);
  if (performance.now() - t1 > 70) return 0;   // si se quedó quieta antes de soltar, no hay impulso
  return t1 - t0 > 6 ? (a1 - a0) / ((t1 - t0) / 1000) : 0;
}

let hover = null;
lienzo.addEventListener('pointermove', (ev) => {
  rect = lienzo.getBoundingClientRect();
  const cx = ev.clientX - rect.left, cy = ev.clientY - rect.top;
  luz.ox = (cx / rect.width) * 2 - 1;
  luz.oz = (cy / rect.height) * 2 - 1;
  if (!arrastre) { hover = [cx, cy]; return; }
  if (ev.pointerId !== arrastre.id) return;
  if (Math.hypot(cx - arrastre.x0, cy - arrastre.y0) > 4) arrastre.movio = true;
  arrastre.x = cx;
  if (arrastre.tipo === 'tapa') moverTapa(cx, cy);
  else moverHoja(arrastre.h, cx, cy);
});
function soltar(ev, forzado = false) {
  punteros.delete(ev.pointerId);
  if (!arrastre || (!forzado && ev.pointerId !== arrastre.id)) return;
  const a = arrastre; arrastre = null;
  lienzo.classList.remove('arrastrando');
  // gesto rápido con el ratón o el dedo (≈150 ms, ≥35 px): la pieza pasa al otro lado
  const rapido = performance.now() - a.t0 < 320;
  const avance = a.x0 - a.x;   // positivo hacia la izquierda
  if (a.tipo === 'tapa') {
    const w = velocidad(tapaF.agarre.hist);
    tapaF.agarre = null;
    if (!a.movio) manoTapa(tapaF.beta < Math.PI / 2);
    else if (rapido && Math.abs(avance) >= 35) manoTapa(avance > 0);
    else {
      tapaF.w = Math.max(-14, Math.min(14, w));
      // proyección: adónde llegaría con esa velocidad; si cruza la vertical, la pieza pasa
      const p = tapaF.beta + tapaF.w * 0.14;
      if ((tapaF.beta < Math.PI / 2) !== (p < Math.PI / 2) && Math.abs(tapaF.w) > 1.5) manoTapa(p > Math.PI / 2);
    }
  } else {
    const h = a.h, w = velocidad(h.agarre.hist), s = h.agarre.signo;
    h.agarre = null;
    if (!a.movio) manoHoja(h, s);
    else if (rapido && avance * s >= 35) manoHoja(h, s);
    else {
      h.w = Math.max(-18, Math.min(18, w));
      const p = h.theta + h.w * 0.12;
      if ((h.theta < Math.PI / 2) !== (p < Math.PI / 2) && Math.abs(h.w) > 1.5) manoHoja(h, p > Math.PI / 2 ? 1 : -1);
    }
  }
}
lienzo.addEventListener('pointerup', (ev) => soltar(ev));
lienzo.addEventListener('pointercancel', (ev) => soltar(ev));
lienzo.addEventListener('pointerleave', () => {
  hover = null;
  for (const h of hojas) h.levantaObj = 0;
  tapaF.levantaObj = 0;
  if (!arrastre) { luz.ox *= 0.4; luz.oz *= 0.4; lienzo.style.cursor = ''; }
});
window.addEventListener('keydown', (ev) => {
  if (ev.target.closest('input')) return;
  if (ev.key === 'ArrowRight') adelante();
  else if (ev.key === 'ArrowLeft') atras();
});

// cursor y esquina que se levanta: un rayo por cuadro como mucho
function procesarHover() {
  if (arrastre) return;
  let cursor = '', hLev = null, zLev = 0, nivel = 0, tapaLev = 0;
  if (hover) {
    const q = queAgarra(hover[0], hover[1]);
    if (q) {
      cursor = 'grab';
      if (q.tipo === 'hoja' && q.signo > 0 && quieta(q.h)) {
        const u = clamp01((q.local.x - XH) / WP);
        if (u > 0.7) { hLev = q.h; zLev = q.zg; nivel = 0.065 * suave((u - 0.7) / 0.3); }
      } else if (q.tipo === 'tapa' && tapaF.beta < 0.15) {
        const p = tapa.worldToLocal(q.hit.point.clone());
        if (p.x > WB * 0.72) tapaLev = 0.03 * suave(clamp01((p.x - WB * 0.72) / (WB * 0.28)));
      }
    }
    hover = null;
    lienzo.style.cursor = cursor;
    for (const h of hojas) {
      const obj = h === hLev ? nivel : 0;
      if (obj > 0) h.zg = zLev;
      h.levantaObj = obj;
    }
    tapaF.levantaObj = tapaLev;
  }
}

// giroscopio: inclinar el celular mueve la luz
const botonGiro = document.getElementById('giro');
if (botonGiro && matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window) {
  botonGiro.hidden = false;
  botonGiro.addEventListener('click', async () => {
    try { if (typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      luz.ox = Math.max(-1, Math.min(1, e.gamma / 30));
      luz.oz = Math.max(-1, Math.min(1, (e.beta - 40) / 30));
    });
    botonGiro.hidden = true;
  });
}

// ---------- mandos ----------
const $ = (s) => document.querySelector(s);
const bAbrir = $('#abrir'), bAtras = $('#atras'), bAdelante = $('#adelante');
function actualizarMandos() {
  contarPasadas();
  const abierta = apertura > 0.5;
  if (bAbrir.textContent !== (abierta ? 'Cerrar' : 'Abrir')) bAbrir.textContent = abierta ? 'Cerrar' : 'Abrir';
  bAtras.disabled = apertura < 0.02;
  bAdelante.disabled = abierta && pasadas >= NL;
  const pista = abierta
    ? 'Toma una hoja por el borde o la esquina y llévala al otro lado · la rueda acerca la vista'
    : 'Toma la tapa por el borde y ábrela · arrastra el fondo para girar el libro';
  if ($('#pista').textContent !== pista) $('#pista').textContent = pista;
}
bAbrir.addEventListener('click', abrirCerrar);
bAtras.addEventListener('click', atras);
bAdelante.addEventListener('click', adelante);

function opciones(contenedor, lista, clave, alCambiar, tipo = 'pastilla') {
  const el = $(contenedor);
  el.innerHTML = '';
  for (const [id, nombre, hex] of lista) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = tipo;
    b.dataset.id = id;
    b.setAttribute('aria-pressed', String(estado[clave] === id));
    if (tipo === 'disco') { b.style.setProperty('--c', hex); b.title = nombre; b.setAttribute('aria-label', nombre); }
    else b.textContent = nombre;
    b.addEventListener('click', () => {
      estado[clave] = id;
      el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.id === id)));
      alCambiar();
    });
    el.append(b);
  }
}
function pintarTonos() {
  const impresa = modoImpresa();
  $('#tonos').hidden = impresa;
  $('#sec-estampado').hidden = impresa;
  if (impresa) { $('#tono-nombre').textContent = 'Impresa y laminada'; return; }
  opciones('#tonos', ACABADOS[estado.acabado].tonos, 'tono', estampar, 'disco');
  $('#tono-nombre').textContent = ACABADOS[estado.acabado].tonos.find((t) => t[0] === estado.tono)[1];
}
const listaAcabados = portadaCliente && vista.tipo === 'impresa'
  ? Object.entries(IMPRESOS).map(([id, a]) => [id, a.nombre])
  : Object.entries(ACABADOS).map(([id, a]) => [id, a.nombre]);
opciones('#acabados', listaAcabados, 'acabado', () => {
  if (!modoImpresa()) estado.tono = ACABADOS[estado.acabado].tonos[0][0];
  pintarTonos(); estampar();
});
if (portadaCliente) {
  $('#campo-nombre').hidden = true;
  $('#origen-portada').hidden = false;
}
opciones('#estampados', ESTAMPADOS, 'estampado', estampar);
opciones('#papeles', Object.entries(PAPELES).map(([id, p]) => [id, p.nombre]), 'papel', aplicarPapel);
opciones('#cintas', CINTAS, 'cinta', aplicarCinta, 'disco');
$('#tonos').addEventListener('click', () => { $('#tono-nombre').textContent = ACABADOS[estado.acabado].tonos.find((t) => t[0] === estado.tono)[1]; });
const campoNombre = $('#nombre');
campoNombre.value = estado.nombre;
let tNombre = 0;
campoNombre.addEventListener('input', () => {
  estado.nombre = campoNombre.value.slice(0, 28);
  clearTimeout(tNombre);
  tNombre = setTimeout(() => { estampar(); aplicarPapel(); }, 140);
});

// ---------- tamaño y bucle ----------
let sucio = true, sombraSucia = true, primerAjuste = true;
function ajustar() {
  const r = lienzo.parentElement.getBoundingClientRect();
  if (!r.width || !r.height) return;
  renderer.setSize(r.width, r.height, false);
  // en pantallas anchas el panel ocupa la derecha: el centro de la vista se corre a la zona libre
  const panel = document.querySelector('.panel').getBoundingClientRect();
  const pw = r.width > 760 ? Math.max(0, r.right - panel.left + 8) : 0;
  const antes = primerAjuste ? 0 : distanciaIdeal(eCentro);
  camara.aspect = (r.width + pw) / r.height;
  if (pw) camara.setViewOffset(r.width + pw, r.height, pw, 0, r.width, r.height);
  else camara.clearViewOffset();
  camara.updateProjectionMatrix();
  aspectoVisible = (r.width - pw) / r.height;
  if (primerAjuste) {
    const dir = camara.position.clone().sub(controles.target).normalize();
    camara.position.copy(controles.target).addScaledVector(dir, distanciaIdeal(eCentro));
    primerAjuste = false;
  } else escalarDistancia(distanciaIdeal(eCentro) / antes);
  controles.update();
  sucio = true;
}
new ResizeObserver(ajustar).observe(lienzo.parentElement);
controles.addEventListener('change', () => { sucio = true; });

function pasoLuz() {
  const ax = luz.ox * 0.9, az = luz.oz * 0.7;
  const dx = ax - luz.x, dz = az - luz.z;
  if (Math.abs(dx) < 0.0005 && Math.abs(dz) < 0.0005) return false;
  luz.x += dx * 0.06; luz.z += dz * 0.06;
  colocarLuz();
  luzMovida = true;
  return true;
}
let luzMovida = true;
function dibujar() {
  if (sombraSucia || luzMovida) renderer.shadowMap.needsUpdate = true;
  if (sombraSucia) { pintarSombra(); sombraSucia = false; }
  luzMovida = false;
  renderer.render(escena, camara);
  sucio = false;
}
let ultimo = performance.now();
function bucle(ahora) {
  requestAnimationFrame(bucle);
  const dt = Math.min(0.05, Math.max(0.001, (ahora - ultimo) / 1000));
  ultimo = ahora;
  procesarHover();
  let mov = controles.update();
  // física en subpasos de unos 4 ms
  const n = Math.ceil(dt / 0.004), paso = dt / n, F = fisPapel();
  let tapaMov = false;
  const hojasMov = new Set();
  for (let k = 0; k < n; k++) {
    if (pasoTapa(paso)) tapaMov = true;
    for (const h of hojas) if (pasoHoja(h, paso, F)) hojasMov.add(h);
  }
  if (tapaMov) aplicarApertura();
  for (const h of hojasMov) { formarHoja(h); sombraSucia = true; sucio = true; }
  secuencia();
  if (tapaMov || hojasMov.size || mov) actualizarMandos();
  mov = seguirCentro(dt) || mov;
  mov = pasoLuz() || mov;
  if (mov || sucio) dibujar();
}

// ---------- aviso y regreso ----------
{
  const nota = document.getElementById('nota-visor');
  const avisos = [];
  if (eleccion.impresa && !portadaCliente) avisos.push('Tu portada va impresa; aquí se ve con tela de muestra para que sientas la encuadernación y el papel.');
  if (eleccion.encuadernacion && eleccion.encuadernacion !== 'libro') avisos.push('Este visor muestra la tapa dura cosida.');
  avisos.push('Lo que pruebes aquí no cambia tu pedido.');
  if (nota) nota.textContent = avisos.join(' ');
  document.getElementById('volver')?.addEventListener('click', (ev) => {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { ev.preventDefault(); history.back(); }
  });
}

// ---------- arranque ----------
await document.fonts.load('600 40px Archivo').catch(() => {});
await document.fonts.load('500 40px Archivo').catch(() => {});
await document.fonts.load('400 40px Archivo').catch(() => {});
pintarTonos();
estampar();
aplicarCinta();
aplicarPapel();
aplicarApertura();
actualizarMandos();
ajustar();
requestAnimationFrame(bucle);
document.body.classList.add('listo');

// para capturas y pruebas
window.__agenda = {
  estado, tapaF, hojas,
  abrir(t) { tapaF.beta = clamp01(t) * Math.PI; tapaF.w = 0; aplicarApertura(); moverEncuadre(apertura); controles.update(); actualizarMandos(); dibujar(); },
  // sostiene una hoja en una pose (como si la mano la tuviera) para capturas; soltarHoja(i) la deja caer
  hoja(i, theta, c = 0, tw = 0, zg = 0) { const h = hojas[i]; Object.assign(h, { theta, c, tw, zg, w: 0, agarre: { hist: [], fijo: true } }); formarHoja(h); sombraSucia = true; dibujar(); },
  soltarHoja(i) { hojas[i].agarre = null; },
  pasadas(n) { hojas.forEach((h, i) => { Object.assign(h, { theta: i < n ? Math.PI : 0, w: 0, c: 0, tw: 0 }); formarHoja(h); }); sombraSucia = true; actualizarMandos(); dibujar(); },
  adelante, atras, abrirCerrar,
  vista(az, pol, dist) {
    const t = controles.target, a = THREE.MathUtils.degToRad(az), p = THREE.MathUtils.degToRad(pol);
    camara.position.set(t.x + dist * Math.sin(p) * Math.sin(a), t.y + dist * Math.cos(p), t.z + dist * Math.sin(p) * Math.cos(a));
    camara.lookAt(t); controles.update(); dibujar();
  },
  mirar(x, y, z) { controles.target.set(x, y, z); controles.update(); dibujar(); },
  luz(x, z) { luz.x = luz.ox = x; luz.z = luz.oz = z; colocarLuz(); luzMovida = true; dibujar(); },
  cambiar(o) { Object.assign(estado, o); pintarTonos(); estampar(); aplicarPapel(); aplicarCinta(); dibujar(); },
  dibujar,
  renderer, escena, camara,
};
