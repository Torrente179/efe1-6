// El cuerpo de la agenda: tapas forradas, lomo con sus bisagras, taco de hojas, guardas, cabezadas,
// elástico y cinta. Las formas salen de forma.js; aquí se convierten en mallas y materiales.
import * as THREE from 'three';
import {
  NX, SQ, ESQ, MEDIO, clamp, lerp, suave, poseTapa, poseTaco, curvaHoja, enCurva, contornoHoja, largoEnZ
} from './forma.js';
import { conLuces } from './estudio.js';
import { detalleTela, detalleCuero, detallePapel } from './texturas.js';

const NZ = ESQ * 2 + MEDIO;             // tramos de la hoja a lo alto: los mismos que el canto
const NIV = 8;                          // niveles del canto del taco

// ---------- texturas pequeñas ----------
function punto(r, g, b, a = 255, srgb = false) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const NEGRO = punto(0, 0, 0), BLANCO = punto(255, 255, 255, 255, true), GRIS = punto(128, 128, 128);

// ---------- sombreadores ----------
const MARCO = /* glsl */`
mat3 marcoDetalle( vec3 p, vec3 N, vec2 uv ) {
  vec3 q0 = dFdx( p ), q1 = dFdy( p );
  vec2 s0 = dFdx( uv ), s1 = dFdy( uv );
  vec3 q1p = cross( q1, N ), q0p = cross( N, q0 );
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float d = max( dot( T, T ), dot( B, B ) ), s = d == 0.0 ? 0.0 : inversesqrt( d );
  return mat3( T * s, B * s, N );
}
float azar1( float n ) { return fract( sin( n * 91.3458 ) * 47453.5453 ); }
float azar2( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float ruido2( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( azar2( i ), azar2( i + vec2( 1, 0 ) ), f.x ), mix( azar2( i + vec2( 0, 1 ) ), azar2( i + vec2( 1, 1 ) ), f.x ), f.y );
}
// una superficie grande nunca es un plano perfecto: el cartón y el papel ondulan una pizca
vec2 ondular( vec2 p, float paso ) {
  float e = 0.35; vec2 q = p / paso;
  float a = ruido2( q ) + 0.5 * ruido2( q * 2.3 + 7.0 );
  return vec2( a - ruido2( q + vec2( e, 0 ) ) - 0.5 * ruido2( ( q + vec2( e, 0 ) ) * 2.3 + 7.0 ), a - ruido2( q + vec2( 0, e ) ) - 0.5 * ruido2( ( q + vec2( 0, e ) ) * 2.3 + 7.0 ) );
}`;
// Cuánto cielo ve un punto a `s` mm del lomo cuando hay otra hoja o la tapa abierta `techo` radianes
const TECHO = /* glsl */`
uniform vec2 techo;      // ángulo de lo que tapa y su largo
uniform float valle;     // lo hundido que está el canal del lomo
float cieloLibre( float s ) {
  float a = techo.x > 3.13 ? 1.0 : 0.5 - 0.5 * cos( atan( sin( techo.x ) * techo.y, cos( techo.x ) * techo.y - s ) );
  return mix( 0.3, 1.0, a ) * ( 1.0 - valle * exp( - s / 7.5 ) );
}`;

function armar(material, { u, vertice = '', trazoV = '', cabeza = '', color = '', rugosidad = '', metal = '', normal = '', fisico = '' }) {
  material.defines = { ...(material.defines || {}), USE_UV: '' };
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 duv;\nvarying vec2 vDuv;\n${vertice}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvDuv = duv;\n${trazoV}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vDuv;\n${MARCO}\n${cabeza}`)
      .replace('#include <map_fragment>', color)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;\n${rugosidad}`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = metalness;\n${metal}`)
      .replace('#include <normal_fragment_maps>', normal)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${fisico}`);
  };
  return material;
}

/** Los uniformes de una superficie forrada; tapa, lomo y vueltas comparten detalle y tinte */
export function crearMateriales(taps, aniso) {
  const papelFino = detallePapel({ fibra: false }), papelFibra = detallePapel({ fibra: true, semilla: 13 });
  const D = {   // detalle del forro
    detalle: { value: null }, tono: { value: GRIS }, escala: { value: new THREE.Vector2(1 / 34, 1 / 34) },
    fuerza: { value: 1 }, tinte: { value: 0.5 }, conTono: { value: 0 },
    tinta: { value: new THREE.Color('#1b263b') }, rug: { value: 0.84 }, brillo: { value: new THREE.Color() }, onda: { value: 0.05 },
    lamColor: { value: new THREE.Color('#f6d78f') }, lamDatos: { value: new THREE.Vector3(0.22, 1, 0.45) }   // rugosidad, metal, hundido
  };
  const P = {   // detalle del papel
    detalle: { value: papelFino }, escala: { value: new THREE.Vector2(1 / 34, 1 / 34) }, fuerza: { value: 0.32 },
    papel: { value: new THREE.Color('#f4ecdc') }, trasluz: { value: 0.2 }
  };
  let tela = null, cuero = null;
  const propios = [];
  const guardar = (m) => { propios.push(m); return m; };

  const forro = () => {
    const u = { ...D, mascara: { value: NEGRO }, arte: { value: BLANCO }, conArte: { value: 0 }, medida: { value: new THREE.Vector2(146, 216) }, oculta: { value: new THREE.Vector2(0, 0) } };
    const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, sheen: 1, sheenRoughness: 0.5, sheenColor: 0xffffff });
    m.userData.u = u;
    armar(m, {
      u,
      cabeza: /* glsl */`
uniform sampler2D detalle, tono, mascara, arte;
uniform vec2 escala, medida;
uniform float fuerza, tinte, conTono, rug, conArte, onda;
uniform vec3 tinta, brillo, lamColor, lamDatos;`,
      color: /* glsl */`
vec4 det = texture2D( detalle, vDuv * escala );
float ton = mix( det.a, texture2D( tono, vDuv * escala ).r, conTono );
// la lámina agarra en lo alto del hilo o del grano: su borde sigue la trama, no es de imprenta
vec2 plancha = texture2D( mascara, vUv ).rg;
float lam = plancha.r, seco = smoothstep( 0.3, 0.7, plancha.g - plancha.r );   // verde sin rojo: golpe en seco
lam = lam > 0.003 ? smoothstep( 0.36, 0.62, lam + ( ton - 0.5 ) * 0.26 ) : 0.0;
vec3 forroC = conArte > 0.5 ? texture2D( arte, vUv ).rgb : tinta * ( 0.955 + 0.09 * ruido2( vDuv / 9.0 ) );
forroC *= mix( 1.0, conTono > 0.5 ? 1.0 + ( ton - 0.5 ) * 1.15 : mix( 0.72, 1.1, ton ), tinte );
forroC *= 1.0 - 0.3 * seco;
diffuseColor.rgb = mix( forroC, lamDatos.y > 0.5 || lamDatos.z < 0.0 ? lamColor : forroC * 0.74, lam );`,
      rugosidad: /* glsl */`
float gastada = ruido2( vDuv * 0.9 ) * 0.5 + ruido2( vDuv * 3.1 ) * 0.5;
roughnessFactor = mix( clamp( mix( rug + ( 0.5 - ton ) * 0.22, 0.4 + 0.1 * gastada, 0.6 * seco ), 0.05, 1.0 ), lamDatos.x + 0.13 * gastada, lam );`,
      metal: 'metalnessFactor = lamDatos.y * lam;',
      normal: /* glsl */`
{
  vec3 dN = det.xyz * 2.0 - 1.0;
  dN.xy *= fuerza * ( 1.0 - 0.72 * max( lam, 0.75 * seco ) );
  mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv );
  vec2 inc = ondular( vDuv, 31.0 ) * onda;
  // borde del estampado: la prensa hunde la lámina y redondea el canto
  vec2 px = 1.4 / vec2( textureSize( mascara, 0 ) );
  vec2 gx = textureLod( mascara, vUv + vec2( px.x, 0 ), 1.3 ).rg - textureLod( mascara, vUv - vec2( px.x, 0 ), 1.3 ).rg,
       gy = textureLod( mascara, vUv - vec2( 0, px.y ), 1.3 ).rg - textureLod( mascara, vUv + vec2( 0, px.y ), 1.3 ).rg;
  vec2 gr = vec2( gx.r, gy.r ) * lamDatos.z + ( vec2( gx.g, gy.g ) - vec2( gx.r, gy.r ) ) * 0.95;
  dN.xy += gr * 1.5 + inc + lam * ( vec2( ruido2( vDuv * 1.7 ), ruido2( vDuv * 1.7 + 40.0 ) ) - 0.5 ) * 0.075 * lamDatos.y;
  #ifdef DOUBLE_SIDED
    tb[0] *= faceDirection; tb[1] *= faceDirection;
  #endif
  normal = normalize( tb * dN );
}`,
      fisico: 'material.sheenColor = brillo * ( 1.0 - lam );'
    });
    m.customProgramCacheKey = () => 'forro';
    return guardar(conLuces(m, taps));
  };

  const pagina = () => {
    const u = { ...P, cara: { value: BLANCO }, dorso: { value: BLANCO }, techo: { value: new THREE.Vector2(Math.PI, 148) }, techoB: { value: new THREE.Vector2(Math.PI, 148) }, valle: { value: 0 }, semilla: { value: 0 } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.93, side: THREE.DoubleSide });
    m.shadowSide = THREE.DoubleSide;
    m.userData.u = u;
    m.defines = { TRASLUZ: '', OCULTA: 'cieloLibre( vDuv.x )' };
    armar(m, {
      u,
      cabeza: /* glsl */`
uniform sampler2D detalle, cara, dorso;
uniform vec2 escala, techoB; uniform vec3 papel; uniform float fuerza, trasluz, semilla;
float tintaDetras = 1.0;
${TECHO.replace('cieloLibre( float s )', 'cieloLibreDe( float s, vec2 techo )')}
#define cieloLibre( s ) cieloLibreDe( s, gl_FrontFacing ? techo : techoB )`,
      color: /* glsl */`
vec4 det = texture2D( detalle, vDuv * escala );
vec2 uvB = vec2( 1.0 - vUv.x, vUv.y );
vec3 impA = texture2D( cara, vUv ).rgb, impB = texture2D( dorso, uvB ).rgb;
vec3 imp = gl_FrontFacing ? impA : impB, otra = gl_FrontFacing ? impB : impA;
// la tinta se asienta en la fibra; lo impreso detrás se adivina apenas
float tintaO = 1.0 - dot( otra, vec3( 0.299, 0.587, 0.114 ) );
diffuseColor.rgb = papel * imp * ( 1.0 - 0.035 * tintaO ) * ( 0.985 + 0.03 * det.a ) * ( 0.992 + 0.016 * ruido2( vDuv / 23.0 + semilla ) );
tintaDetras = 1.0 - 0.8 * tintaO;`,
      normal: /* glsl */`
{
  vec3 dN = det.xyz * 2.0 - 1.0; dN.xy *= fuerza;
  dN.xy += ondular( vDuv + semilla * 17.0, 46.0 ) * 0.075;
  mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv );
  tb[0] *= faceDirection; tb[1] *= faceDirection;
  normal = normalize( tb * dN );
}`
    });
    m.customProgramCacheKey = () => 'pagina';
    return guardar(conLuces(m, taps));
  };

  // Papel liso pegado a las tapas (contraguarda) y pliegue de la guarda
  const guarda = (doble = false) => {
    const u = { ...P, techo: { value: new THREE.Vector2(Math.PI, 148) }, valle: { value: 0 }, impresa: { value: BLANCO } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.93, side: doble ? THREE.DoubleSide : THREE.FrontSide });
    m.userData.u = u;
    m.defines = { OCULTA: 'cieloLibre( vDuv.x )' };
    armar(m, {
      u, cabeza: `uniform sampler2D detalle, impresa; uniform vec2 escala; uniform vec3 papel; uniform float fuerza;\n${TECHO}`,
      color: 'vec4 det = texture2D( detalle, vDuv * escala );\ndiffuseColor.rgb = papel * texture2D( impresa, vUv ).rgb * ( 0.985 + 0.03 * det.a );',
      normal: /* glsl */`{ vec3 dN = det.xyz * 2.0 - 1.0; dN.xy *= fuerza; dN.xy += ondular( vDuv, 40.0 ) * 0.06;
        mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv );
        #ifdef DOUBLE_SIDED
        tb[0] *= faceDirection; tb[1] *= faceDirection;
        #endif
        normal = normalize( tb * dN ); }`
    });
    m.customProgramCacheKey = () => 'guarda';
    return guardar(conLuces(m, taps));
  };

  // Canto del taco: cada hoja es una línea, con su tono y su pequeño desajuste, y cada cuadernillo
  // (8 hojas) una ranura. Se dibuja en el sombreador, así no se pixela de cerca ni hace muaré de lejos.
  const canto = () => {
    const u = { colorCanto: { value: new THREE.Color('#eadfc8') } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    m.userData.u = u;
    m.defines = { OCULTA: 'vSombra' };
    armar(m, {
      u, vertice: 'attribute float sombra; varying float vSombra;', trazoV: 'vSombra = sombra;',
      cabeza: 'uniform vec3 colorCanto; varying float vSombra;\nfloat hojaN, hojaV, cuadN;',
      color: /* glsl */`
float hc = vDuv.x, fw = max( fwidth( hc ), 1e-4 );
hojaN = azar1( floor( hc ) + 3.0 );
hojaV = 1.0 - smoothstep( 0.45, 1.5, fw );
float junta = smoothstep( 0.62, 1.0, abs( fract( hc ) - 0.5 ) * 2.0 );
float cc = hc / 8.0, fc = fwidth( cc );
cuadN = azar1( floor( cc ) + 61.0 );
float juntaC = smoothstep( 1.0 - max( 0.16, fc * 1.6 ), 1.0, abs( fract( cc ) - 0.5 ) * 2.0 ) * ( 1.0 - smoothstep( 0.3, 0.9, fc ) );
float largoR = ruido2( vec2( hc * 0.34, vDuv.y / 19.0 ) );
float t = 1.0 + ( hojaN - 0.5 ) * 0.2 * hojaV - junta * 0.4 * hojaV - 0.08 * ( 1.0 - hojaV );
t *= 1.0 + ( cuadN - 0.5 ) * 0.07 - juntaC * 0.2 + ( largoR - 0.5 ) * 0.14 + ( ruido2( vec2( hc * 1.4, 3.0 ) ) - 0.5 ) * 0.12 * ( 1.0 - smoothstep( 0.6, 2.2, fw ) );
diffuseColor.rgb = colorCanto * t;`,
      normal: /* glsl */`{
  mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv );
  float in1 = ( hojaN - 0.5 ) * 0.5 * hojaV + ( cuadN - 0.5 ) * 0.16;
  normal = normalize( normal + tb[0] * in1 + tb[1] * ( ruido2( vec2( hc * 0.7, vDuv.y / 7.0 ) ) - 0.5 ) * 0.12 );
}`
    });
    m.customProgramCacheKey = () => 'canto';
    return guardar(conLuces(m, taps));
  };

  // Cinta de raso y elástico: hilo a lo ancho, con brillo en la dirección del tejido
  const tejido = (tipo) => {
    const u = { tinta: { value: new THREE.Color('#c99f49') }, razon: { value: 1 } };
    const raso = tipo === 'raso';
    const m = new THREE.MeshPhysicalMaterial({ roughness: raso ? 0.36 : 0.72, side: THREE.DoubleSide, sheen: 0.45, sheenRoughness: 0.4, specularIntensity: raso ? 0.62 : 0.8, ...(raso ? { anisotropy: 0.75 } : {}) });
    m.userData.u = u;
    armar(m, {
      u, cabeza: 'uniform vec3 tinta;',
      color: raso
        ? 'float hilo = ruido2( vec2( vDuv.y * 9.0, vDuv.x * 1.2 ) ); float orilla = smoothstep( 2.35, 2.75, abs( vDuv.x ) );\ndiffuseColor.rgb = tinta * ( 0.9 + 0.18 * hilo ) * ( 1.0 - 0.22 * orilla );'
        : 'float hilo = sin( vDuv.y * 7.6 ) * 0.5 + 0.5; float vis = 1.0 - smoothstep( 0.5, 2.0, fwidth( vDuv.y * 7.6 ) ); float col = abs( fract( vDuv.x * 1.15 ) - 0.5 ) * 2.0;\ndiffuseColor.rgb = tinta * mix( 0.84, mix( 0.62, 1.08, hilo ) * mix( 0.8, 1.06, col ), vis );',
      normal: raso
        ? '{ mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv ); normal = normalize( normal + tb[1] * ( hilo - 0.5 ) * 0.16 ); }'
        : '{ mat3 tb = marcoDetalle( - vViewPosition, normal, vDuv ); normal = normalize( normal + ( tb[1] * cos( vDuv.y * 7.6 ) * 0.4 + tb[0] * ( fract( vDuv.x * 1.15 ) - 0.5 ) * 0.7 ) * vis ); }',
      fisico: 'material.sheenColor = tinta;'
    });
    m.customProgramCacheKey = () => 'tejido-' + tipo;
    return guardar(conLuces(m, taps));
  };

  const liso = (color, rug) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rug, side: THREE.DoubleSide });
    return guardar(conLuces(m, taps));
  };
  const cabezada = (a, b) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    armar(m, { u: { ca: { value: new THREE.Color(a) }, cb: { value: new THREE.Color(b) } }, cabeza: 'uniform vec3 ca, cb;',
      color: 'float r = fract( vDuv.x / 1.1 ), w = fwidth( vDuv.x / 1.1 );\ndiffuseColor.rgb = mix( ca, cb, smoothstep( 0.5 - w, 0.5 + w, r ) * ( 1.0 - smoothstep( 1.0 - w, 1.0, r ) ) ) * ( 0.8 + 0.2 * sin( vDuv.x * 13.0 ) );', normal: '' });
    m.customProgramCacheKey = () => 'cabezada';
    return guardar(conLuces(m, taps));
  };

  return {
    D, P, forro, pagina, guarda, canto, tejido, liso, cabezada,
    papel(p) {
      P.papel.value.set(p.hex); P.detalle.value = p.fibra ? papelFibra : papelFino; P.fuerza.value = p.fibra ? 0.5 : 0.3;
      P.trasluz.value = 0.2 * Math.pow(100 / (p.gramaje || 100), 1.3);
    },
    // detalle hecho por código mientras llega el escaneo, o para siempre si no llega
    detallePropio(tipo) {
      if (tipo === 'cuero') return (cuero ||= detalleCuero());
      if (tipo === 'papel') return papelFino;
      return (tela ||= detalleTela());
    },
    anisotropia() { for (const t of [papelFino, papelFibra, tela, cuero]) if (t) t.anisotropy = aniso; },
    destruir() { for (const m of propios) m.dispose(); for (const t of [papelFino, papelFibra, tela, cuero]) t?.dispose(); }
  };
}

// ---------- geometrías fijas ----------
const atributo = (g, nombre, datos, n, movil = false) => {
  const a = new THREE.BufferAttribute(datos, n);
  if (movil) a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(nombre, a);
  return a;
};

// Cartón forrado: esquinas de 5 mm en el canto delantero y filo redondeado, sin caras planas de más.
// Grupo 0: cara de fuera y filo. Grupo 1: cara de dentro. `fuera` = +1 si la cara de fuera mira hacia arriba.
function geoCarton(M, fuera) {
  const w = M.WB, h = M.HB, c = M.C / 2 + 0.12, rb = Math.min(1.05, c), R = M.R;
  const cont = [];
  const esq = 10, borde = 0.9;
  const arco = (cx, cz, r, a0) => { for (let k = 0; k <= esq; k++) { const a = a0 + (k / esq) * Math.PI / 2; cont.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); } };
  arco(borde, -h / 2 + borde, borde, Math.PI); arco(w - R, -h / 2 + R, R, -Math.PI / 2); arco(w - R, h / 2 - R, R, 0); arco(borde, h / 2 - borde, borde, Math.PI / 2);
  const m = cont.length, aros = 7;
  const pos = [], nor = [], idx = [], g0 = [], g1 = [];
  const poner = (x, y, z, nx, ny, nz) => { pos.push(x, y, z); nor.push(nx, ny, nz); return pos.length / 3 - 1; };
  // filo: medio círculo aplastado, de la cara de fuera a la de dentro
  const aro = [];
  for (let k = 0; k <= aros * 2; k++) {
    const a = Math.PI / 2 - (k / (aros * 2)) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    const y = fuera * (sa * rb + Math.sign(sa) * (c - rb)), inset = rb * (1 - ca);
    aro.push(cont.map(([x, z, nx, nz]) => poner(x - nx * inset, y, z - nz * inset, nx * ca, fuera * sa, nz * ca)));
  }
  for (let k = 0; k < aro.length - 1; k++) for (let i = 0; i < m; i++) {
    const a = aro[k][i], b = aro[k][(i + 1) % m], d = aro[k + 1][i], e = aro[k + 1][(i + 1) % m];
    if (fuera > 0) g0.push(a, b, d, b, e, d); else g0.push(a, d, b, b, d, e);
  }
  // caras, en rejilla no hace falta: son planas y la ondulación va en la normal
  for (const [anillo, s, destino] of [[aro[0], fuera, g0], [aro[aro.length - 1], -fuera, g1]]) {
    const centro = poner(w / 2, pos[anillo[0] * 3 + 1], 0, 0, s, 0);
    const base = anillo.map((i) => poner(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], 0, s, 0));
    for (let i = 0; i < m; i++) { const a = base[i], b = base[(i + 1) % m]; if (s > 0) destino.push(centro, b, a); else destino.push(centro, a, b); }
  }
  const n = pos.length / 3, uv = new Float32Array(n * 2), duv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    // la contraportada se mira del otro lado: su izquierda es el canto, no el lomo
    uv[i * 2] = clamp(fuera > 0 ? x / w : 1 - x / w); uv[i * 2 + 1] = clamp(0.5 - z / h);
    // la tela da la vuelta al filo: su medida sigue corriendo
    duv[i * 2] = x + (nor[i * 3] * (c - fuera * y)); duv[i * 2 + 1] = z + (nor[i * 3 + 2] * (c - fuera * y));
  }
  const g = new THREE.BufferGeometry();
  atributo(g, 'position', new Float32Array(pos), 3); atributo(g, 'normal', new Float32Array(nor), 3);
  atributo(g, 'uv', uv, 2); atributo(g, 'duv', duv, 2);
  idx.push(...g0, ...g1); g.setIndex(idx);
  g.addGroup(0, g0.length, 0); g.addGroup(g0.length, g1.length, 1);
  return g;
}

// Contraguarda: el papel pegado por dentro, que deja ver 3,5 mm del forro
function geoContraguarda(M, arriba) {
  const m = 3.5, w = M.WB - m + 0.5, h = M.HB - 2 * m, r = 2.5;
  const s = new THREE.Shape();
  s.moveTo(-0.5, -h / 2); s.lineTo(w - r, -h / 2); s.quadraticCurveTo(w, -h / 2, w, -h / 2 + r);
  s.lineTo(w, h / 2 - r); s.quadraticCurveTo(w, h / 2, w - r, h / 2); s.lineTo(-0.5, h / 2); s.lineTo(-0.5, -h / 2);
  const g = new THREE.ShapeGeometry(s, 6);
  g.rotateX(arriba ? -Math.PI / 2 : Math.PI / 2);
  const p = g.attributes.position, n = p.count, duv = new Float32Array(n * 2), uv = g.attributes.uv;
  for (let i = 0; i < n; i++) {
    duv[i * 2] = p.getX(i) + M.XQ; duv[i * 2 + 1] = p.getZ(i);
    uv.setXY(i, (p.getX(i) + 0.5) / (w + 0.5), 0.5 - p.getZ(i) / h);
  }
  atributo(g, 'duv', duv, 2);
  return g;
}

// Tira que cambia de forma: filas a lo largo de una curva 2D, dos bordes en z
function geoTira(n) {
  const g = new THREE.BufferGeometry();
  atributo(g, 'position', new Float32Array(n * 2 * 3), 3, true); atributo(g, 'normal', new Float32Array(n * 2 * 3), 3, true);
  atributo(g, 'uv', new Float32Array(n * 2 * 2), 2, true); atributo(g, 'duv', new Float32Array(n * 2 * 2), 2, true);
  const idx = [];
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  g.setIndex(idx);
  return g;
}
const tocar = (g, ...n) => { for (const k of n) g.attributes[k].needsUpdate = true; g.boundingSphere = g.boundingBox = null; };
// Las mallas que cambian no se descartan por estar fuera de cuadro: ahorra medir su caja cada vez
const malla = (g, m, libre = false) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; if (libre) o.frustumCulled = false; return o; };

const bez = (a, b, c, d, t) => {
  const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]];
};

// ---------- el cuerpo ----------
export function crearCuerpo(M, mats) {
  const grupo = new THREE.Group();
  const matPortada = mats.forro(), matContra = mats.forro(), matLomo = mats.forro(), matVuelta = mats.forro();
  for (const m of [matPortada, matContra, matVuelta]) m.userData.u.medida.value.set(M.WB, M.HB);
  matLomo.userData.u.medida.value.set(60, M.HB);
  matLomo.side = THREE.DoubleSide;

  // tapas
  const tras = malla(geoCarton(M, -1), [matContra, matVuelta]);
  tras.position.set(M.XQ, M.C / 2, 0);
  const matCgT = mats.guarda(), matCgD = mats.guarda();
  const cgTras = malla(geoContraguarda(M, true), matCgT); cgTras.position.set(M.XQ, M.C + 0.14, 0); cgTras.castShadow = false;
  const giro = new THREE.Group();
  const portada = malla(geoCarton(M, 1), [matPortada, matVuelta]);
  const cgDel = malla(geoContraguarda(M, false), matCgD); cgDel.position.y = -M.C / 2 - 0.16; cgDel.castShadow = false;
  giro.add(portada, cgDel);
  grupo.add(tras, cgTras, giro);
  portada.userData.parte = cgDel.userData.parte = 'tapa'; tras.userData.parte = cgTras.userData.parte = 'contra';

  // lomo: de la contratapa a la tapa en una pieza, con las dos ranuras de la bisagra
  const NB = 20, NS = 10, NL = NB * 2 + NS;
  const gFuera = geoTira(NL), gDentro = geoTira(NL), gCab = geoTira(NL), gPie = geoTira(NL);
  const lomoF = malla(gFuera, matLomo, true), lomoD = malla(gDentro, matLomo, true);
  lomoD.castShadow = false;
  const lomoC = malla(gCab, matLomo, true), lomoP = malla(gPie, matLomo, true);
  lomoC.castShadow = lomoP.castShadow = false;
  for (const o of [lomoF, lomoD, lomoC, lomoP]) o.userData.parte = 'lomo';
  grupo.add(lomoF, lomoD, lomoC, lomoP);
  const z0 = -M.HB / 2 + 0.1, z1 = M.HB / 2 - 0.1;

  function actualizarLomo(T) {
    const { dir, P0, P1, Q, d } = T;
    const Qb = [M.XQ + 1.6, M.C / 2], esp = 0.55;
    const a0 = [P0[0] + dir[0] * 1.5, P0[1] + dir[1] * 1.5], a1 = [P1[0] - dir[0] * 1.5, P1[1] - dir[1] * 1.5];
    // la ranura francesa: la tela baja a buscar la hoja entre el cartón y el lomo
    const hondo = (t) => 1.02 * Math.exp(-(((t - 0.6) / 0.2) ** 2));
    const altura = M.C / 2 + 0.12;
    const pts = [];
    for (let i = 0; i < NB; i++) {
      const t = i / NB, tb = 1 - t;
      const p = bez(Qb, [Qb[0] - 4.6, Qb[1]], P0, a0, t);
      pts.push([p, lerp(0.75, altura, suave(clamp((tb - 0.62) / 0.3))) - hondo(tb) * 0.75]);
    }
    for (let i = 0; i < NS; i++) { const t = i / (NS - 1); pts.push([[lerp(a0[0], a1[0], t), lerp(a0[1], a1[1], t)], 0.75]); }
    for (let i = 1; i <= NB; i++) {
      const t = i / NB, fin = [Q[0] + d[0] * 1.6, Q[1] + d[1] * 1.6];
      const p = bez(a1, P1, [Q[0] - d[0] * 3, Q[1] - d[1] * 3], fin, t);
      pts.push([p, lerp(0.75, altura, suave(clamp((t - 0.62) / 0.3))) - hondo(t) * 0.75]);
    }
    const n = pts.length, s = new Float32Array(n), nx = [], ny = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)][0], b = pts[Math.min(n - 1, i + 1)][0], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      nx.push(-(b[1] - a[1]) / l); ny.push((b[0] - a[0]) / l);
      if (i) s[i] = s[i - 1] + Math.hypot(pts[i][0][0] - pts[i - 1][0][0], pts[i][0][1] - pts[i - 1][0][1]);
    }
    // el recorrido va de la contratapa al lomo y a la tapa: su izquierda es la cara de fuera
    const f = pts.map(([p, o], i) => [p[0] + nx[i] * o, p[1] + ny[i] * o]);
    // donde la tela ya va pegada al cartón, su espesor y su borde se pierden en él
    const pegada = (i) => clamp((Math.max(1 - i / NB, (i - NB - NS + 1) / NB) - 0.72) / 0.12);
    const g = pts.map(([p, o], i) => { const e = lerp(esp, 0.02, pegada(i)); return [f[i][0] - nx[i] * e, f[i][1] - ny[i] * e]; });
    const medio = (s[NB] + s[NB + NS - 1]) / 2;
    const tira = (geo, A, B, za, zb, signo, plano) => {
      const P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv.array, V = geo.attributes.duv.array;
      for (let i = 0; i < n; i++) {
        const a = A[Math.max(0, i - 1)], b = A[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        for (let j = 0; j < 2; j++) {
          const k = i * 2 + j, q = j ? B[i] : A[i], z0_ = j ? zb : za, z = z0_ - Math.sign(z0_) * 0.75 * pegada(i);
          P[k * 3] = q[0]; P[k * 3 + 1] = q[1]; P[k * 3 + 2] = z;
          if (plano) { N[k * 3] = 0; N[k * 3 + 1] = 0; N[k * 3 + 2] = plano; } else { N[k * 3] = -(b[1] - a[1]) / l * signo; N[k * 3 + 1] = (b[0] - a[0]) / l * signo; N[k * 3 + 2] = 0; }
          U[k * 2] = plano || signo < 0 ? 0.003 : clamp(0.5 + (s[i] - medio) / 60); U[k * 2 + 1] = plano || signo < 0 ? 0.5 : 0.5 - z / M.HB;
          V[k * 2] = s[i] + (plano ? j * esp : 0); V[k * 2 + 1] = z;
        }
      }
      tocar(geo, 'position', 'normal', 'uv', 'duv');
    };
    tira(gFuera, f, f, z0, z1, 1); tira(gDentro, g, g, z1, z0, -1);
    tira(gCab, f, g, z0, z0, 1, -1); tira(gPie, g, f, z1, z1, 1, 1);
  }

  // taco: el canto de cada pila (cabeza, corte delantero y pie) es una malla que sigue la curva del papel
  const contorno = contornoHoja(M), NM = contorno.length;
  const matCanto = mats.canto();
  const pila = () => {
    const g = new THREE.BufferGeometry(), nv = NM * (NIV + 1);
    atributo(g, 'position', new Float32Array(nv * 3), 3, true); atributo(g, 'normal', new Float32Array(nv * 3), 3, true);
    atributo(g, 'uv', new Float32Array(nv * 2), 2); atributo(g, 'duv', new Float32Array(nv * 2), 2, true); atributo(g, 'sombra', new Float32Array(nv).fill(1), 1, true);
    const idx = [];
    for (let q = 0; q < NIV; q++) for (let i = 0; i < NM - 1; i++) { const a = q * NM + i, b = a + 1, c = a + NM, d = c + 1; idx.push(a, b, c, b, d, c); }
    g.setIndex(idx);
    const o = malla(g, matCanto, true);
    o.userData.parte = 'taco';
    grupo.add(o);
    return { o, g, curvas: Array.from({ length: NIV + 1 }, () => new Float32Array((NX + 1) * 2)) };
  };
  const der = pila(), izq = pila();
  matCanto.side = THREE.DoubleSide;
  const _a = [0, 0], _b = [0, 0];
  function actualizarPila(p, lado, B, pas, T) {
    const total = lado > 0 ? M.N - pas : pas;
    p.o.visible = total > 0.02;
    if (!p.o.visible) return;
    // nivel 0 junto a la tapa, nivel NIV arriba
    const i0 = lado > 0 ? M.N - 0.5 : -0.5, i1 = pas - 0.5;
    const P = p.g.attributes.position.array, N = p.g.attributes.normal.array, V = p.g.attributes.duv.array, S = p.g.attributes.sombra.array;
    const abre = T.beta / Math.PI;
    for (let q = 0; q <= NIV; q++) {
      const i = lerp(i0, i1, q / NIV), cur = curvaHoja(M, B, i, lado, p.curvas[q]);
      for (let k = 0; k < NM; k++) {
        const [s, z, ns, nz] = contorno[k], v = q * NM + k;
        enCurva(M, cur, s, _a);
        const s2 = Math.min(M.W, s + 0.6), s1 = Math.max(0, s - 0.6);
        enCurva(M, cur, s2, _b); const tx = _b[0], ty = _b[1]; enCurva(M, cur, s1, _b);
        let dx = tx - _b[0], dy = ty - _b[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        P[v * 3] = _a[0]; P[v * 3 + 1] = _a[1]; P[v * 3 + 2] = z;
        // hacia el lado izquierdo la pila es el espejo: la normal sigue saliendo del papel
        N[v * 3] = dx * ns; N[v * 3 + 1] = dy * ns; N[v * 3 + 2] = nz;
        V[v * 2] = i + 0.5; V[v * 2 + 1] = k * 3.6;
        // contacto: el canto se oscurece junto a la tapa y, cerrada, también arriba
        const h = (q / NIV) * total * M.TP, arriba = (1 - q / NIV) * total * M.TP;
        const cierra = lado > 0 ? 1 - clamp(abre * 5) : 1 - clamp(abre * 1.4);
        S[v] = (0.42 + 0.58 * (1 - Math.exp(-h / 2.6))) * (1 - 0.5 * cierra * Math.exp(-arriba / 2.6));
      }
    }
    tocar(p.g, 'position', 'normal', 'duv', 'sombra');
  }

  // canto cosido: la tira de tela encolada que se ve por el hueco del lomo, y las cabezadas
  const gCola = geoTira(2), matCola = mats.liso('#d9cfba', 0.95), cola = malla(gCola, matCola, true);
  grupo.add(cola);
  const matCab = mats.cabezada('#efe6d2', '#b9a68a');
  const NC = 14, NR = 7;
  const gHb = [0, 1].map(() => {
    const g = new THREE.BufferGeometry();
    atributo(g, 'position', new Float32Array(NC * (NR + 1) * 3), 3, true); atributo(g, 'normal', new Float32Array(NC * (NR + 1) * 3), 3, true);
    atributo(g, 'uv', new Float32Array(NC * (NR + 1) * 2), 2); atributo(g, 'duv', new Float32Array(NC * (NR + 1) * 2), 2, true);
    const idx = [];
    for (let i = 0; i < NC - 1; i++) for (let r = 0; r < NR; r++) { const a = i * (NR + 1) + r, b = a + 1, c = a + NR + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    g.setIndex(idx);
    const o = malla(g, matCab, true); matCab.side = THREE.DoubleSide; grupo.add(o);
    return g;
  });
  function actualizarCosido(B) {
    const [cx, cy] = B.centro, u = B.u, n = B.n, m = M.T / 2;
    // las hojas de la pila delgada salen juntas del corte: el canto que se ve termina ahí
    const corte = m * (1 - (2 * B.pasadas) / M.N), hacia = (F) => clamp(-(n[0] * F.d[0] + n[1] * F.d[1]) * 2.5);
    const s1 = lerp(m, corte, hacia(B.izq)), s0 = lerp(-m, corte, hacia(B.der));
    const P = gCola.attributes.position.array, N = gCola.attributes.normal.array;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const k = (i * 2 + j) * 3, s = i ? s1 : s0;
      P[k] = cx + u[0] * s - n[0] * 0.15; P[k + 1] = cy + u[1] * s - n[1] * 0.15; P[k + 2] = (j ? 1 : -1) * M.H / 2;
      N[k] = -n[0]; N[k + 1] = -n[1]; N[k + 2] = 0;
    }
    tocar(gCola, 'position', 'normal');
    gHb.forEach((g, e) => {
      const z = (e ? 1 : -1) * (M.H / 2 + 0.35), Q = g.attributes.position.array, R = g.attributes.normal.array, V = g.attributes.duv.array;
      for (let i = 0; i < NC; i++) {
        const s = lerp(s0 + 0.2, s1 - 0.2, i / (NC - 1));
        for (let r = 0; r <= NR; r++) {
          const a = (r / NR) * Math.PI * 2, k = i * (NR + 1) + r, c = Math.cos(a), q = Math.sin(a);
          Q[k * 3] = cx + u[0] * s + n[0] * (0.7 + c * 0.95); Q[k * 3 + 1] = cy + u[1] * s + n[1] * (0.7 + c * 0.95); Q[k * 3 + 2] = z + q * 0.85;
          R[k * 3] = n[0] * c; R[k * 3 + 1] = n[1] * c; R[k * 3 + 2] = q;
          V[k * 2] = s; V[k * 2 + 1] = r;
        }
      }
      tocar(g, 'position', 'normal', 'duv');
    });
  }

  // pliegues de las guardas: el papel que une cada tapa con el taco
  const NG = 20, matPl = mats.guarda(true), matPlBajo = mats.guarda(true);
  const plD = malla(geoTira(NG), matPl, true), plT = malla(geoTira(NG), matPl, true);
  plD.userData.parte = 'tapa'; plD.castShadow = plT.castShadow = false; grupo.add(plD, plT);
  const _pl = Array.from({ length: NG }, () => [0, 0]);
  const fin = [0, 0];
  /**
   * F y H: marcos de su tapa y de la pila en la que sigue; hoja: curva de esa hoja; debajo: curva de
   * la guarda cuando tiene hojas encima; sube: 1 al aire, 0 tapada por ellas
   */
  function actualizarPliegue(o, F, H, hoja, debajo, sube) {
    // tapado por las hojas es papel como ellas: por la rendija del centro no asoma el color de la guarda
    o.material = sube < 0.3 ? matPlBajo : matPl;
    // de la cara interior de la tapa (F: marco de la pila) a la esquina del taco, y de ahí a la hoja
    const A = [F.O[0] + F.d[0] * (M.XQ + 6) + F.ni[0] * 0.02, F.O[1] + F.d[1] * (M.XQ + 6) + F.ni[1] * 0.02];
    enCurva(M, hoja, 0.12, fin);
    const L = Math.hypot(A[0] - fin[0], A[1] - fin[1]), c2 = [fin[0] - H.d[0] * L * 0.25, fin[1] - H.d[1] * L * 0.25], c1 = [A[0] - F.d[0] * L * 0.45, A[1] - F.d[1] * L * 0.45];
    for (let i = 0; i < NG; i++) {
      const t = i / (NG - 1), p = _pl[i], q = bez(A, c1, c2, fin, t);
      enCurva(M, debajo, (1 - t) * (1 - t) * 20, p);
      p[0] = lerp(p[0], q[0], sube); p[1] = lerp(p[1], q[1], sube);
    }
    const g = o.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, V = g.attributes.duv.array, U = g.attributes.uv.array;
    let px = 0, py = 0, s = 0;
    for (let i = 0; i < NG; i++) {
      const [x, y] = _pl[i], [x2, y2] = _pl[Math.min(NG - 1, i + 1)], [x1, y1] = _pl[Math.max(0, i - 1)];
      const l = Math.hypot(x2 - x1, y2 - y1) || 1; if (i) s += Math.hypot(x - px, y - py); px = x; py = y;
      for (let j = 0; j < 2; j++) {
        const k = i * 2 + j;
        P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = (j ? 1 : -1) * M.H / 2;
        N[k * 3] = -(y2 - y1) / l; N[k * 3 + 1] = (x2 - x1) / l; N[k * 3 + 2] = 0;
        V[k * 2] = 40 + s; V[k * 2 + 1] = (j ? 1 : -1) * M.H / 2; U[k * 2] = 0.01; U[k * 2 + 1] = j;
      }
    }
    // la normal tiene que mirar hacia fuera del pliegue (hacia donde está quien lo ve)
    const signo = Math.sign(N[3] * F.ni[0] + N[4] * F.ni[1]) || 1;
    if (signo < 0) for (let i = 0; i < N.length; i++) N[i] = -N[i];
    g.setIndex(signo > 0 ? IDX_A : IDX_B);
    tocar(g, 'position', 'normal', 'duv', 'uv');
  }
  let cuD, cuT, hoD, hoT;
  const IDX_A = [], IDX_B = [];
  for (let i = 0; i < NG - 1; i++) { const a = i * 2; IDX_A.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); IDX_B.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }

  // hojas: una malla de dos caras cada una
  const gBase = (() => {
    const nv = (NX + 1) * (NZ + 1), sz = new Float32Array(nv * 2), uv = new Float32Array(nv * 2), idx = [];
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      // las filas caen en los mismos puntos que el contorno del canto: la esquina redonda casa
      const z = j <= ESQ ? -M.H / 2 + M.R * (1 - Math.cos((j / ESQ) * Math.PI / 2))
        : j >= NZ - ESQ ? M.H / 2 - M.R * (1 - Math.cos(((NZ - j) / ESQ) * Math.PI / 2))
          : lerp(-M.H / 2 + M.R, M.H / 2 - M.R, (j - ESQ) / MEDIO);
      const k = j * (NX + 1) + i, s = SQ[i] * largoEnZ(M, z);
      sz[k * 2] = s; sz[k * 2 + 1] = z; uv[k * 2] = s / M.W; uv[k * 2 + 1] = 0.5 - z / M.H;
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    return { nv, sz, uv, idx };
  })();
  function crearHoja() {
    const g = new THREE.BufferGeometry();
    atributo(g, 'position', new Float32Array(gBase.nv * 3), 3, true); atributo(g, 'normal', new Float32Array(gBase.nv * 3), 3, true);
    atributo(g, 'uv', gBase.uv, 2); atributo(g, 'duv', gBase.sz, 2); g.setIndex(gBase.idx);
    const o = malla(g, mats.pagina(), true);
    o.userData.parte = 'pagina';
    grupo.add(o);
    return o;
  }
  const _p = [0, 0, 0], _q = [0, 0];
  // de = función (s, z, salida) → punto; o una curva de reposo
  function formarHoja(o, curva, fisica = null, mezcla = 0) {
    const g = o.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, { sz, nv } = gBase;
    for (let k = 0; k < nv; k++) {
      const s = sz[k * 2], z = sz[k * 2 + 1];
      if (fisica) {
        fisica.punto(s, z, _p);
        if (mezcla > 0) { enCurva(M, curva, s, _q); _p[0] = lerp(_p[0], _q[0], mezcla); _p[1] = lerp(_p[1], _q[1], mezcla); _p[2] = lerp(_p[2], z, mezcla); }
      } else { enCurva(M, curva, s, _q); _p[0] = _q[0]; _p[1] = _q[1]; _p[2] = z; }
      P[k * 3] = _p[0]; P[k * 3 + 1] = _p[1]; P[k * 3 + 2] = _p[2];
    }
    const w = NX + 1;
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * w + i, a = (j * w + Math.max(0, i - 1)) * 3, b = (j * w + Math.min(NX, i + 1)) * 3, c = (Math.max(0, j - 1) * w + i) * 3, d = (Math.min(NZ, j + 1) * w + i) * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[d] - P[c], wy = P[d + 1] - P[c + 1], wz = P[d + 2] - P[c + 2];
      const nx = wy * uz - wz * uy, ny = wz * ux - wx * uz, nz = wx * uy - wy * ux, l = Math.hypot(nx, ny, nz) || 1;
      N[k * 3] = nx / l; N[k * 3 + 1] = ny / l; N[k * 3 + 2] = nz / l;
    }
    tocar(g, 'position', 'normal');
  }

  // elástico: un lazo que abraza la agenda; al abrir se corre por el canto y queda detrás.
  // Es una cinta gruesa de cantos redondos: se barre una sección por el camino del lazo.
  const AE = 6.4, EE = 1.15, matEl = mats.tejido('elastico');
  const SEC = [];                                       // sección: [ancho, grueso, normal ancho, normal grueso]
  for (const [cx, a0] of [[1, -90], [-1, 90]]) for (let k = 0; k <= 4; k++) {
    const a = (a0 + k * 45) * Math.PI / 180, c = Math.cos(a), q = Math.sin(a);
    SEC.push([cx * (AE - EE) / 2 + c * EE / 2, q * EE / 2, c, q]);
  }
  const NSE = SEC.length + 1, NE = 64;
  const gEl = new THREE.BufferGeometry();
  atributo(gEl, 'position', new Float32Array(NE * NSE * 3), 3, true); atributo(gEl, 'normal', new Float32Array(NE * NSE * 3), 3, true);
  atributo(gEl, 'uv', new Float32Array(NE * NSE * 2), 2); atributo(gEl, 'duv', new Float32Array(NE * NSE * 2), 2, true);
  {
    const idx = [];
    for (let i = 0; i < NE - 1; i++) for (let k = 0; k < NSE - 1; k++) { const a = i * NSE + k, b = a + 1, c = a + NSE, d = c + 1; idx.push(a, b, c, b, d, c); }
    gEl.setIndex(idx);
  }
  const elastico = malla(gEl, matEl, true);
  elastico.userData.parte = 'elastico';
  grupo.add(elastico);
  const alto = M.C * 2 + M.T, camino = Array.from({ length: NE }, () => [0, 0, 0]);
  /** t = 0 puesto, 1 guardado detrás de la contratapa */
  function actualizarElastico(t) {
    const zt = M.HB / 2 + EE * 0.55, x0 = M.XQ + M.WB - 15.5, r = 1.6;
    const yA = lerp(alto + EE * 0.55, 0.35, suave(clamp((t - 0.35) / 0.5))), yB = 0.35;
    const sale = Math.sin(Math.PI * clamp(t)) * 30;
    // puntos: tramo de delante, esquina, bajada, esquina y tramo de detrás hasta cerrar el lazo
    const alza = Math.max(0, yA - yB), rr = Math.min(r, alza / 2 + 0.01);
    let n = 0;
    const p = (x, y, z) => { if (n < NE) { const c = camino[n++]; c[0] = x; c[1] = y; c[2] = z; } };
    const delante = 22;
    for (let k = 0; k < delante; k++) { const a = (k / (delante - 1)) * 2 - 1; p(x0 + sale * (1 - Math.pow(Math.abs(a), 5)), yA, a * (zt - rr)); }
    for (let k = 1; k <= 5; k++) { const a = (k / 5) * Math.PI / 2; p(x0, yA - rr + Math.cos(a) * rr, zt - rr + Math.sin(a) * rr); }
    for (let k = 1; k <= 4; k++) p(x0, lerp(yA - rr, yB + rr, k / 5), zt);
    for (let k = 0; k <= 5; k++) { const a = (k / 5) * Math.PI / 2; p(x0, yB + rr - Math.sin(a) * rr, zt - rr + Math.cos(a) * rr); }
    const queda = NE - n - 16;
    for (let k = 1; k <= queda; k++) p(x0, yB, lerp(zt - rr, -zt + rr, k / (queda + 1)));
    for (let k = 0; k <= 5; k++) { const a = (k / 5) * Math.PI / 2; p(x0, yB + rr - Math.cos(a) * rr, -zt + rr - Math.sin(a) * rr); }
    for (let k = 1; k <= 4; k++) p(x0, lerp(yB + rr, yA - rr, k / 5), -zt);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI / 2; p(x0, yA - rr + Math.sin(a) * rr, -zt + rr - Math.cos(a) * rr); }
    while (n < NE) p(x0, yA, -zt + rr);
    camino[NE - 1][0] = camino[0][0]; camino[NE - 1][1] = camino[0][1]; camino[NE - 1][2] = camino[0][2];
    const P = gEl.attributes.position.array, N = gEl.attributes.normal.array, V = gEl.attributes.duv.array;
    let s = 0;
    for (let i = 0; i < NE; i++) {
      const a = camino[i === 0 ? NE - 2 : i - 1], b = camino[i === NE - 1 ? 1 : i + 1], c = camino[i];
      const dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dy, dz) || 1;
      const ny = dz / l, nz = -dy / l;                   // hacia fuera del lazo
      if (i) s += Math.hypot(c[0] - camino[i - 1][0], c[1] - camino[i - 1][1], c[2] - camino[i - 1][2]);
      for (let k = 0; k < NSE; k++) {
        const [w, g, nw, ng] = SEC[k % SEC.length], j = i * NSE + k;
        P[j * 3] = c[0] + w; P[j * 3 + 1] = c[1] + ny * g; P[j * 3 + 2] = c[2] + nz * g;
        N[j * 3] = nw; N[j * 3 + 1] = ny * ng; N[j * 3 + 2] = nz * ng;
        V[j * 2] = w; V[j * 2 + 1] = s;
      }
    }
    tocar(gEl, 'position', 'normal', 'duv');
  }

  // cinta: malla que sigue a una cuerda simulada en cinta.js
  const NCI = 34, ACI = 5.6, matCi = mats.tejido('raso');
  const gCi = geoTira(NCI), cinta = malla(gCi, matCi, true);
  cinta.userData.parte = 'cinta';
  /** puntos: NCI × [x, y, z]; anchos: NCI × dirección del ancho; desde: tramos que tapan las hojas */
  function formarCinta(puntos, anchos, desde = 0) {
    gCi.setDrawRange(desde * 6, Infinity);
    const P = gCi.attributes.position.array, N = gCi.attributes.normal.array, V = gCi.attributes.duv.array;
    let s = 0;
    for (let i = 0; i < NCI; i++) {
      const c = puntos[i], a = puntos[Math.max(0, i - 1)], b = puntos[Math.min(NCI - 1, i + 1)], w = anchos[i];
      const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      let nx = tz * w[1] - ty * w[2], ny = tx * w[2] - tz * w[0], nz = ty * w[0] - tx * w[1];
      const l = -(Math.hypot(nx, ny, nz) || 1); nx /= l; ny /= l; nz /= l;
      if (i) s += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      // el final va cortado en diagonal, para que no se deshilache
      const punta = i === NCI - 1 ? 2.6 : 0, lt = Math.hypot(tx, ty, tz) || 1;
      for (let j = 0; j < 2; j++) {
        const k = i * 2 + j, e = (j ? 0.5 : -0.5) * ACI, q = j ? punta : 0;
        P[k * 3] = c[0] + w[0] * e + tx / lt * q; P[k * 3 + 1] = c[1] + w[1] * e + ty / lt * q; P[k * 3 + 2] = c[2] + w[2] * e + tz / lt * q;
        N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz;
        V[k * 2] = e; V[k * 2 + 1] = s;
      }
    }
    tocar(gCi, 'position', 'normal', 'duv');
  }

  let T = null, B = null;
  return {
    grupo, M, portada, tras, giro, cinta, elastico, cgDel, cgTras, NCI, ACI,
    matPortada, matContra, matLomo, matVuelta, matCanto, matCinta: matCi, matElastico: matEl, matCab, matCgD, matCgT, matPl, matPlBajo,
    crearHoja, formarHoja, formarCinta, actualizarElastico, der, izq,
    // la cara de arriba de cada pila, para saber sobre qué cae una hoja
    curvaDer: () => (der.o.visible ? der.curvas[NIV] : null), curvaIzq: () => (izq.o.visible ? izq.curvas[NIV] : null),
    get T() { return T; }, get B() { return B; },
    /** pasadas: hojas a la izquierda, con decimales; hastaIzq y desdeDer dejan fuera las que van por el aire */
    pose(beta, pasadas, hastaIzq = pasadas, desdeDer = pasadas) {
      T = poseTapa(M, beta); B = poseTaco(M, T, pasadas);
      giro.position.set(T.Q[0], T.Q[1], 0); giro.rotation.z = beta;
      actualizarLomo(T); actualizarCosido(B);
      actualizarPila(der, 1, B, desdeDer, T); actualizarPila(izq, -1, B, hastaIzq, T);
      // cada pliegue es la misma hoja que la guarda: va de la tapa a la esquina del taco y sigue en ella.
      // En cuanto esa hoja se tiende de su lado, el pliegue queda debajo
      cuD = curvaHoja(M, B, -1, -1, cuD); cuT = curvaHoja(M, B, M.N, 1, cuT);
      hoD = curvaHoja(M, B, -0.5, 1, hoD, 0.05); hoT = curvaHoja(M, B, M.N - 0.5, -1, hoT, 0.05);
      actualizarPliegue(plD, B.izq, B.der, hoD, cuD, 1 - clamp(pasadas));
      actualizarPliegue(plT, B.der, B.izq, hoT, cuT, 1 - clamp(M.N - pasadas));
      return { T, B };
    }
  };
}
