// Estudio de foto de la agenda: luz de ventana, luz ambiente, sombras y mesa.
//
// Dos maneras de pintar el mismo cuadro:
//   en vivo   mientras algo se mueve: una pasada, sombra blanda de la ventana (PCSS) y
//             oscurecimiento de contacto calculado con la forma del libro.
//   foto      cuando todo queda quieto: se suman decenas de cuadros con la luz y la cámara movidas
//             una pizca. La ventana da su penumbra real y la luz del techo llega solo adonde de
//             verdad llega (el canal entre las páginas, debajo de la tapa, el borde de la mesa).
//             Al terminar no se pinta nada más: quieta, la agenda no gasta.
import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

// ---------- luz ----------
const VENTANA = new THREE.Vector3(-0.56, 0.74, -0.44).normalize();   // de dónde viene la luz
const LADO = 540, FONDO = 1300;                                      // caja de la sombra, en mm
const TAN_VENTANA = 0.2;                                             // medio ancho aparente de la ventana
const RADIO_SOL = (TAN_VENTANA * FONDO) / LADO;
const COLOR_SOL = new THREE.Color(1, 0.945, 0.865);
const HOR = [0.385, 0.366, 0.342], CEN = [0.350, 0.356, 0.374], SUELO = [0.520, 0.446, 0.356];
const DISPAR = 0.3;                                                   // cuánto más claro es el lado de la ventana
const mezcla = (a, b, t) => a + (b - a) * t;
const escalon = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// Luz del cuarto (sin la ventana) que llega desde la dirección d
function cuarto(d, out) {
  const lado = 1 + DISPAR * (-0.77 * d.x - 0.64 * d.z);
  for (let c = 0; c < 3; c++) {
    out[c] = (d.y >= 0 ? mezcla(HOR[c], CEN[c], escalon(0, 1, d.y)) : mezcla(HOR[c] * 0.8, SUELO[c], escalon(0, 0.5, -d.y))) * lado;
  }
  return out;
}
const CUARTO_GLSL = /* glsl */`
vec3 cuarto( vec3 d ) {
  vec3 hor = vec3(${HOR.join(',')}), cen = vec3(${CEN.join(',')}), sue = vec3(${SUELO.join(',')});
  float lado = 1.0 + ${DISPAR} * ( -0.77 * d.x - 0.64 * d.z );
  vec3 c = d.y >= 0.0 ? mix( hor, cen, smoothstep( 0.0, 1.0, d.y ) ) : mix( hor * 0.8, sue, smoothstep( 0.0, 0.5, -d.y ) );
  return c * lado;
}`;

// Armónicos de la luz del cuarto: `soloSuelo` deja la que rebota desde abajo
function armonicos(soloSuelo) {
  const sh = new THREE.SphericalHarmonics3(), base = new Array(9).fill(0), d = new THREE.Vector3(), L = [0, 0, 0];
  const N = 1600;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    d.set(Math.cos(a) * r, y, Math.sin(a) * r);
    if (soloSuelo && y > 0) continue;
    cuarto(d, L);
    THREE.SphericalHarmonics3.getBasisAt(d, base);
    for (let k = 0; k < 9; k++) sh.coefficients[k].addScaledVector(_v.set(L[0], L[1], L[2]), base[k] * (4 * Math.PI / N));
  }
  return sh;
}
const _v = new THREE.Vector3();

// ---------- sombreadores de three.js que se cambian (solo este módulo usa three) ----------
let parcheado = false;
function parchear() {
  if (parcheado) return;
  parcheado = true;
  const C = THREE.ShaderChunk;
  // Sombra: con radio > 0, penumbra que crece con la distancia al objeto (PCSS); con radio < 0,
  // un filtro corto fijo de −radio píxeles, para los cuadros de la foto
  const cuerpo = C.shadowmap_pars_fragment.lastIndexOf('float getShadow( sampler2D shadowMap');
  const ini = C.shadowmap_pars_fragment.lastIndexOf('#else', cuerpo);
  const fin = C.shadowmap_pars_fragment.indexOf('#endif', C.shadowmap_pars_fragment.indexOf('return mix( 1.0, shadow, shadowIntensity );', cuerpo));
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, ini) + /* glsl */`#else
  uniform float faseSombra;
  float ruidoSombra( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
  vec2 discoSombra( int i, float n, float fase ) {
    float r = sqrt( ( float( i ) + 0.5 ) / n ), a = float( i ) * 2.399963229728653 + fase;
    return vec2( cos( a ), sin( a ) ) * r;
  }
  float getShadow( sampler2D mapa, vec2 lado, float fuerza, float sesgo, float radio, vec4 coord ) {
    vec3 c = coord.xyz / coord.w;
    vec3 dx = dFdx( c ), dy = dFdy( c );
    if ( c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0 ) return 1.0;
    // inclinación de la superficie vista desde la luz: sin ella, un filtro ancho se da sombra solo
    float det = dx.x * dy.y - dx.y * dy.x;
    vec2 g = abs( det ) > 1e-13 ? vec2( dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z ) / det : vec2( 0.0 );
    g = clamp( g, vec2( -1.1 ), vec2( 1.1 ) );
    float z = c.z + sesgo, fase = ( ruidoSombra( gl_FragCoord.xy ) + faseSombra ) * 6.2831853;
    if ( radio < 0.0 ) {
      vec2 r = -radio / lado; float s = 0.0;
      for ( int i = 0; i < 6; i ++ ) {
        vec2 o = discoSombra( i, 6.0, fase ) * r;
        s += step( z + min( dot( g, o ), 0.0 ), texture2D( mapa, c.xy + o ).r );
      }
      return mix( 1.0, s / 6.0, fuerza );
    }
    float busca = 0.052, suma = 0.0, n = 0.0;
    for ( int i = 0; i < TAPS_BUSCA; i ++ ) {
      vec2 o = discoSombra( i, float( TAPS_BUSCA ), fase ) * busca;
      float d = texture2D( mapa, c.xy + o ).r, zz = z + dot( g, o );
      if ( d < zz - 0.0004 ) { suma += zz - d; n += 1.0; }
    }
    if ( n < 0.5 ) return 1.0;
    float ancho = clamp( suma / n * radio, 0.8 / lado.x, busca );
    float s = 0.0;
    for ( int i = 0; i < TAPS_FILTRO; i ++ ) {
      vec2 o = discoSombra( i, float( TAPS_FILTRO ), fase + 1.7 ) * ancho;
      s += step( z + dot( g, o ) - 0.35 * length( o ) * 0.02, texture2D( mapa, c.xy + o ).r );
    }
    return mix( 1.0, s / float( TAPS_FILTRO ), fuerza );
  }

	` + C.shadowmap_pars_fragment.slice(fin);

  // Luces: 0 = ventana, 1 = un punto del techo (solo en la foto). El brillo de las dos sale del
  // reflejo del cuarto, así que aquí solo dan luz difusa. El papel deja pasar parte por detrás.
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    /directionalLight = directionalLights\[ i \];[\s\S]*?RE_Direct\( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight \);/,
    /* glsl */`directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		if ( directLight.color.r > 0.0 ) {
		#if UNROLLED_LOOP_INDEX == 0 && defined( CON_CELOSIA )
		// solo en la mesa: sobre el papel parecían manchas
		directLight.color *= mix( 1.0, texture2D( celosia, ( vDirectionalShadowCoord[ i ].xy - 0.5 ) * 0.62 + 0.5 ).r, celosiaFuerza );
		#endif
		vec3 brilloPrevio = reflectedLight.directSpecular;
		#ifdef TRASLUZ
		vec3 colorLuz = directLight.color;
		#endif
		#ifdef MIDE_SOMBRA
		luzLibre += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color.g;
		#endif
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		reflectedLight.directSpecular = brilloPrevio;
		#ifdef TRASLUZ
		{
			float nl = dot( - geometryNormal, directLight.direction );
			if ( nl > 0.0 ) {
				#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
				// la cara de atrás está a menos de un milímetro: se mira la sombra desde allí
				colorLuz *= getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias - 1.6 / ${FONDO}.0, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] );
				#endif
				reflectedLight.directDiffuse += nl * colorLuz * BRDF_Lambert( material.diffuseColor ) * trasluz * tintaDetras;
			}
		}
		#endif
		}`);
  C.lights_pars_begin = /* glsl */`uniform sampler2D celosia;
uniform float celosiaFuerza;
uniform float modoFoto;
#ifdef MIDE_SOMBRA
float luzLibre = 0.0;
#endif
#ifndef OCULTA
#define OCULTA 1.0
#endif
` + C.lights_pars_begin;
  C.lights_fragment_maps += /* glsl */`
#if defined( RE_IndirectDiffuse )
	{
		// lo que el hueco no recibe del cuarto le llega rebotado del papel y la tela de enfrente
		float cielo = OCULTA, rebotado = cielo / ( 1.0 - 0.66 * ( 1.0 - cielo ) );
		irradiance = mix( irradiance * rebotado * mix( vec3( 1.06, 0.99, 0.9 ), vec3( 1.0 ), cielo ), irradiance + vec3( 1.13, 1.06, 0.97 ) * ( rebotado - cielo + 0.05 ), modoFoto );
	}
	#ifdef STANDARD
	iblIrradiance = irradiance;
	irradiance = vec3( 0.0 );
	#endif
#endif
#if defined( RE_IndirectSpecular )
	radiance *= OCULTA;
	#ifdef USE_CLEARCOAT
	clearcoatRadiance *= OCULTA;
	#endif
#endif
`;
}

// Uniformes comunes que todo material de la escena necesita
export const COMUNES = {
  celosia: { value: null }, celosiaFuerza: { value: 0 }, modoFoto: { value: 0 }, faseSombra: { value: 0 }
};
export function conLuces(material, taps) {
  const previo = material.onBeforeCompile;
  material.defines = { ...(material.defines || {}), TAPS_BUSCA: taps[0], TAPS_FILTRO: taps[1] };
  material.onBeforeCompile = (sh, r) => { previo?.call(material, sh, r); Object.assign(sh.uniforms, COMUNES); };
  return material;
}

// Sombra de una ventana con hojas de una planta: la luz que entra no es pareja
function dibujarCelosia() {
  const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
  g.fillStyle = '#000';
  g.save(); g.translate(n / 2, n / 2); g.rotate(-0.32);
  for (const x of [-300, -104, 92, 288]) g.fillRect(x, -500, 15, 1000);
  for (const y of [-250, 40, 330]) g.fillRect(-500, y, 1000, 15);
  g.restore();
  let s = 77; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const rama = (x, y, a, largo, hojas) => {
    g.lineWidth = 3.4; g.strokeStyle = '#000'; g.beginPath(); g.moveTo(x, y);
    const p = [];
    for (let k = 0; k <= hojas; k++) { p.push([x, y, a]); x += Math.cos(a) * largo / hojas; y += Math.sin(a) * largo / hojas; a += (r() - 0.45) * 0.22; g.lineTo(x, y); }
    g.stroke();
    p.forEach(([px, py, pa], k) => {
      for (const lado of [-1, 1]) {
        const l = (34 + 22 * r()) * (1 - 0.45 * k / hojas), an = pa + lado * (0.7 + 0.35 * r());
        g.save(); g.translate(px, py); g.rotate(an); g.beginPath(); g.moveTo(0, 0);
        g.quadraticCurveTo(l * 0.45, -l * 0.27, l, 0); g.quadraticCurveTo(l * 0.45, l * 0.27, 0, 0); g.fill(); g.restore();
      }
    });
  };
  rama(-20, 60, 0.35, 330, 9); rama(120, -20, 0.95, 260, 8); rama(540, 330, 2.75, 260, 8); rama(470, 540, -2.25, 210, 7);
  // desenfoque sin ctx.filter (Safari no lo tiene): bajar y subir de tamaño
  let a = cv;
  for (const m of [256, 128, 64, 40]) { const b = document.createElement('canvas'); b.width = b.height = m; const h = b.getContext('2d'); h.imageSmoothingQuality = 'high'; h.drawImage(a, 0, 0, m, m); a = b; }
  for (const m of [96, 256]) { const b = document.createElement('canvas'); b.width = b.height = m; const h = b.getContext('2d'); h.imageSmoothingQuality = 'high'; h.drawImage(a, 0, 0, m, m); a = b; }
  const t = new THREE.CanvasTexture(a);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function crearEstudio({ lienzo, tactil = false, dprMax = 2 }) {
  parchear();
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;      // preguntar por errores obliga a esperar cada sombreador
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;       // profundidad cruda: el filtro es el de arriba
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  const taps = tactil ? [8, 12] : [14, 26];
  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(26, 1, 20, 5000);

  // reflejo del cuarto: la ventana con sus travesaños, una pared clara a la derecha y sombra al frente
  {
    const esc = new THREE.Scene();
    const u = new THREE.Vector3(0, 1, 0).cross(VENTANA).normalize(), w = VENTANA.clone().cross(u);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { c: { value: VENTANA }, u: { value: u }, w: { value: w } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */`${CUARTO_GLSL}
        varying vec3 vD; uniform vec3 c, u, w;
        float caja( vec2 p, vec2 b, float s ) { vec2 d = abs( p ) - b; return ( 1.0 - smoothstep( -s, s, d.x ) ) * ( 1.0 - smoothstep( -s, s, d.y ) ); }
        void main() {
          vec3 d = normalize( vD ), col = cuarto( d );
          float k = dot( d, c );
          if ( k > 0.05 ) {
            vec2 p = vec2( dot( d, u ), dot( d, w ) ) / k;
            float v = caja( p, vec2( 0.46, 0.36 ), 0.03 );
            v *= 1.0 - 0.9 * caja( vec2( abs( p.x ) - 0.155, 0.0 ), vec2( 0.012, 1.0 ), 0.008 );
            v *= 1.0 - 0.9 * caja( vec2( p.y - 0.04, 0.0 ), vec2( 0.012, 1.0 ), 0.008 );
            col += vec3( 1.0, 0.945, 0.865 ) * v * 5.4;
          }
          // tira de luz alta detrás de la cámara y pared en penumbra: dan contraste a la lámina
          vec3 e = normalize( vec3( 0.75, 0.5, 0.42 ) );
          float q = max( dot( d, e ), 0.0 );
          col += vec3( 0.9, 0.95, 1.0 ) * smoothstep( 0.93, 0.985, q ) * 1.1;
          col *= 1.0 - 0.55 * smoothstep( 0.35, 0.95, dot( d, normalize( vec3( 0.25, 0.22, 0.94 ) ) ) );
          gl_FragColor = vec4( col, 1.0 );
        }`
    });
    esc.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m));
    const pm = new THREE.PMREMGenerator(renderer);
    escena.environment = pm.fromScene(esc, 0, 0.1, 30, { size: 256 }).texture;
    pm.dispose();
  }
  const shTodo = armonicos(false), shSuelo = armonicos(true);
  const probe = new THREE.LightProbe(shTodo.clone(), 1);
  escena.add(probe);

  const SOL = 3.35;
  const sol = new THREE.DirectionalLight(COLOR_SOL, SOL);
  const techo = new THREE.DirectionalLight(0xffffff, 0);
  for (const l of [sol, techo]) {
    l.castShadow = true;
    Object.assign(l.shadow.camera, { left: -LADO / 2, right: LADO / 2, top: LADO / 2, bottom: -LADO / 2, near: 10, far: 10 + FONDO });
    l.shadow.autoUpdate = false;
    escena.add(l, l.target);
  }
  const ladoSol = tactil ? 1024 : 2048;
  sol.shadow.mapSize.set(ladoSol, ladoSol);
  techo.shadow.mapSize.set(1024, 1024);
  sol.shadow.bias = -0.00035; techo.shadow.bias = -0.0007;
  sol.shadow.normalBias = 0.12; techo.shadow.normalBias = 0.3;
  sol.shadow.intensity = 0.93;                             // lo que rebota y lo que deja pasar el papel
  techo.shadow.radius = (0.15 * FONDO) / LADO;             // cada punto del techo vale por un trozo de cielo
  COMUNES.celosia.value ||= dibujarCelosia();
  COMUNES.celosiaFuerza.value = 0;

  // Hacia dónde mira la luz y cuánto la ladea quien mueve el puntero o el celular
  const mira = new THREE.Vector3(30, 0, 0), ladeo = { x: 0, z: 0 };
  const dirSol = VENTANA.clone();
  function apuntar(luz, dir) {
    luz.target.position.copy(mira);
    luz.position.copy(mira).addScaledVector(dir, 660);
    luz.updateMatrixWorld(); luz.target.updateMatrixWorld();
  }
  function colocarSol(jx = 0, jy = 0) {
    dirSol.copy(VENTANA); dirSol.x += ladeo.x * 0.3; dirSol.z += ladeo.z * 0.24; dirSol.normalize();
    if (jx || jy) {
      const u = _u.set(0, 1, 0).cross(dirSol).normalize(), w = _w.copy(dirSol).cross(u);
      dirSol.addScaledVector(u, jx * TAN_VENTANA * 1.15).addScaledVector(w, jy * TAN_VENTANA * 0.95).normalize();
    }
    apuntar(sol, dirSol);
  }
  const _u = new THREE.Vector3(), _w = new THREE.Vector3();
  colocarSol(); apuntar(techo, new THREE.Vector3(0.01, 1, 0.01).normalize());

  // ---------- contacto con la mesa, para el dibujo en vivo ----------
  const SOM = { ancho: 620, fondo: 520, alto: 120 };
  const rtA = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: false }), rtB = rtA.clone();
  const grupoSombra = new THREE.Group();
  const geoPlano = new THREE.PlaneGeometry(SOM.ancho, SOM.fondo).rotateX(Math.PI / 2);
  const plano = new THREE.Mesh(geoPlano, new THREE.MeshBasicMaterial({ map: rtA.texture, color: 0x241a10, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }));
  plano.renderOrder = 2; plano.scale.y = -1; plano.position.y = 0.12;
  const planoBlur = new THREE.Mesh(geoPlano); planoBlur.visible = false;
  const camS = new THREE.OrthographicCamera(-SOM.ancho / 2, SOM.ancho / 2, SOM.fondo / 2, -SOM.fondo / 2, 0, SOM.alto);
  camS.rotation.x = Math.PI / 2;
  grupoSombra.add(plano, planoBlur, camS);
  escena.add(grupoSombra);
  const matProf = new THREE.MeshDepthMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  matProf.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'float ce = exp( - fragCoordZ * 11.0 ); gl_FragColor = vec4( vec3( ce ), ce );');
  };
  const blurH = new THREE.ShaderMaterial({ ...HorizontalBlurShader, uniforms: THREE.UniformsUtils.clone(HorizontalBlurShader.uniforms), depthTest: false });
  const blurV = new THREE.ShaderMaterial({ ...VerticalBlurShader, uniforms: THREE.UniformsUtils.clone(VerticalBlurShader.uniforms), depthTest: false });
  const sinSombra = [];                 // lo que no debe oscurecer la mesa (la mesa misma)
  function pintarContacto() {
    plano.visible = false;
    for (const o of sinSombra) o.visible = false;
    const amb = escena.environment; escena.environment = null;
    escena.overrideMaterial = matProf;
    renderer.setRenderTarget(rtA); renderer.clear(); renderer.render(escena, camS);
    escena.overrideMaterial = null; escena.environment = amb;
    for (const c of [2.2, 1.0]) {
      planoBlur.visible = true;
      planoBlur.material = blurH; blurH.uniforms.tDiffuse.value = rtA.texture; blurH.uniforms.h.value = c / 256;
      renderer.setRenderTarget(rtB); renderer.render(planoBlur, camS);
      planoBlur.material = blurV; blurV.uniforms.tDiffuse.value = rtB.texture; blurV.uniforms.v.value = c / 256;
      renderer.setRenderTarget(rtA); renderer.render(planoBlur, camS);
      planoBlur.visible = false;
    }
    renderer.setRenderTarget(null);
    vestirSuelo();
    plano.visible = COMUNES.modoFoto.value === 0;
  }

  // ---------- dónde se apoya ----------
  // Cerrada, en la propia página: solo se pinta su sombra. Al abrirla aparece debajo una mesa de
  // roble junto a la ventana. `ambiente` (0…1) lleva de una a otra.
  const madera = { value: new THREE.DataTexture(new Uint8Array([214, 190, 158, 255]), 1, 1) };
  madera.value.colorSpace = THREE.SRGBColorSpace; madera.value.needsUpdate = true;
  let alLlegar = () => {}, traida = null, ambiente = 0;
  function traerMesa() {
    return (traida ||= new THREE.TextureLoader().loadAsync('/agenda3d/mesa/roble.webp').then((t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      renderer.initTexture(t); madera.value.dispose(); madera.value = t; alLlegar();
    }).catch(() => { traida = null; }));
  }
  const centroMesa = { value: new THREE.Vector2(30, 0) }, presencia = { value: 0 };
  const orilla = { value: new THREE.Vector4(0, 0, 1, 1) }, fundido = { value: 48 };   // lo que se pinta, en píxeles, y ancho en que se funde
  const plancha = (lado, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(lado, lado).rotateX(-Math.PI / 2), mat); m.receiveShadow = true; m.renderOrder = -1; sinSombra.push(m); escena.add(m); return m; };

  const matRoble = conLuces(new THREE.MeshStandardMaterial({ roughness: 0.55, transparent: true, depthWrite: false }), taps), previoRoble = matRoble.onBeforeCompile;
  matRoble.defines.CON_CELOSIA = 1;
  matRoble.onBeforeCompile = (sh, r) => {
    previoRoble(sh, r);
    Object.assign(sh.uniforms, { centroMesa, madera, presencia });
    // la mesa se funde con el fondo de la página a lo lejos
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMesa;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMesa = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMesa; uniform vec2 centroMesa; uniform sampler2D madera; uniform float presencia;')
      .replace('#include <map_fragment>', 'vec3 roble = texture2D( madera, vec2( vMesa.x * 0.985 - vMesa.y * 0.174, vMesa.x * 0.174 + vMesa.y * 0.985 ) / 1200.0 + vec2( 0.13, 0.055 ) ).rgb;\nroble = mix( vec3( dot( roble, vec3( 0.3, 0.59, 0.11 ) ) ), roble, 0.78 ) * vec3( 1.02, 1.03, 1.05 );\ndiffuseColor.rgb = roble;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + ( 0.62 - roble.g ) * 0.5;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= presencia * ( 1.0 - smoothstep( 520.0, 1250.0, length( ( vMesa - centroMesa ) * vec2( 0.86, 1.0 ) ) ) );\n#include <opaque_fragment>');
  };
  const roble = plancha(3000, matRoble);

  // La sombra sobre la página es la parte de la luz que falta, con la ventana y el techo como en el
  // resto de la escena
  const matPagina = conLuces(new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true }), taps), previoPagina = matPagina.onBeforeCompile;
  matPagina.defines.MIDE_SOMBRA = 1;
  matPagina.onBeforeCompile = (sh, r) => {
    previoPagina(sh, r);
    Object.assign(sh.uniforms, { orilla, fundido, presencia });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 orilla; uniform float fundido, presencia;')
      .replace('#include <opaque_fragment>', `float cuartoG = reflectedLight.indirectDiffuse.g * PI, queda = ( reflectedLight.directDiffuse.g * PI + cuartoG ) / ( luzLibre + cuartoG );
        gl_FragColor = vec4( vec3( 0.052, 0.034, 0.02 ), clamp( 1.0 - queda, 0.0, 1.0 ) * 0.7 * ( 1.0 - presencia ) );
        // cerca de la orilla de lo que se pinta la sombra se pierde, para que no se le vea el corte
        vec2 hastaBorde = min( gl_FragCoord.xy - orilla.xy, orilla.zw - gl_FragCoord.xy );
        gl_FragColor.a *= smoothstep( 0.0, fundido, min( hastaBorde.x, hastaBorde.y ) );`);
  };
  const suelo = plancha(1400, matPagina);
  function vestirSuelo() { roble.visible = ambiente > 0; suelo.visible = ambiente < 1; }
  vestirSuelo();

  // ---------- foto: suma de cuadros ----------
  const flotante = renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType;
  let rtCuadro = null, rtSuma = [null, null], cual = 0, cuadros = 0, mostrado = 0;
  const TOTAL = tactil ? 40 : 72;
  const tam = new THREE.Vector2();
  const camPlena = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const cuadroPleno = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  cuadroPleno.frustumCulled = false;
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
  const matSuma = new THREE.ShaderMaterial({
    vertexShader: vs, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } },
    fragmentShader: 'varying vec2 vUv; uniform sampler2D a, b; uniform float k; void main(){ vec4 n = min( texture2D( b, vUv ), vec4( 24.0 ) ); gl_FragColor = mix( texture2D( a, vUv ), n, k ); }'
  });
  const matMuestra = new THREE.ShaderMaterial({
    vertexShader: vs, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending,
    blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
    uniforms: { a: { value: null } },
    // la suma guarda color ya multiplicado por su opacidad: se separa, se revela y se vuelve a unir
    fragmentShader: `varying vec2 vUv; uniform sampler2D a;
      float ruido( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5; }
      void main(){
        vec4 t = texture2D( a, vUv );
        gl_FragColor = vec4( t.rgb / max( t.a, 1e-4 ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += ruido( gl_FragCoord.xy ) / 255.0;
        gl_FragColor = vec4( gl_FragColor.rgb * t.a, t.a );
      }`
  });
  function asegurarRt() {
    renderer.getDrawingBufferSize(tam);
    if (rtCuadro && rtCuadro.width === tam.x && rtCuadro.height === tam.y) return;
    rtCuadro?.dispose(); rtSuma.forEach((t) => t?.dispose());
    rtCuadro = new THREE.WebGLRenderTarget(tam.x, tam.y, { type: THREE.HalfFloatType, generateMipmaps: false });
    rtSuma = [0, 1].map(() => new THREE.WebGLRenderTarget(tam.x, tam.y, { type: flotante, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    recortarRt();
  }
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  const L = [0, 0, 0], dirTecho = new THREE.Vector3();
  function sumarCuadro() {
    asegurarRt();
    const i = cuadros;
    // techo: puntos repartidos por la media esfera, en un orden que ya es parejo con pocos cuadros
    const y = (halton(i + 1, 2) * 0.97 + 0.03), r = Math.sqrt(1 - y * y), a = 2 * Math.PI * halton(i + 1, 3);
    dirTecho.set(Math.cos(a) * r, y, Math.sin(a) * r);
    cuarto(dirTecho, L);
    techo.color.setRGB(L[0], L[1], L[2]); techo.intensity = 2 * Math.PI * 0.97 * probe.intensity;
    apuntar(techo, dirTecho);
    colocarSol(halton(i + 1, 5) * 2 - 1, halton(i + 1, 7) * 2 - 1);
    sol.shadow.radius = RADIO_SOL / 5.5;                  // cada cuadro es un trozo de ventana
    COMUNES.modoFoto.value = 1; COMUNES.faseSombra.value = halton(i + 1, 11);
    probe.sh.copy(shSuelo);
    plano.visible = false;
    sol.shadow.needsUpdate = techo.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true;
    // la cámara se mueve menos de un píxel: bordes lisos
    const v = camara.view && camara.view.enabled ? { ...camara.view } : null;
    const jx = halton(i + 1, 2) - 0.5, jy = halton(i + 1, 3) - 0.5;
    if (v) camara.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX + jx * v.width / tam.x, v.offsetY + jy * v.height / tam.y, v.width, v.height);
    else camara.setViewOffset(tam.x, tam.y, jx, jy, tam.x, tam.y);
    renderer.setRenderTarget(rtCuadro); renderer.clear(); renderer.render(escena, camara);
    if (v) camara.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height); else camara.clearViewOffset();
    // suma
    matSuma.uniforms.a.value = rtSuma[cual].texture; matSuma.uniforms.b.value = rtCuadro.texture; matSuma.uniforms.k.value = 1 / (i + 1);
    cual = 1 - cual;
    cuadroPleno.material = matSuma;
    renderer.setRenderTarget(rtSuma[cual]); renderer.render(cuadroPleno, camPlena);
    renderer.setRenderTarget(null);
    cuadros++;
    sombraVieja = true;                                   // el mapa de sombra quedó con la luz movida
    enVivo();
  }
  // deja las luces como las usa el dibujo en vivo
  function enVivo() {
    colocarSol();
    techo.intensity = 0;
    sol.shadow.radius = RADIO_SOL;
    COMUNES.modoFoto.value = 0; COMUNES.faseSombra.value = 0;
    probe.sh.copy(shTodo);
    plano.visible = true;
  }
  let sombraVieja = true;
  enVivo();
  function mostrarSuma(fuerza) {
    matMuestra.uniforms.a.value = rtSuma[cual].texture;
    matMuestra.blendAlpha = fuerza;
    cuadroPleno.material = matMuestra;
    renderer.autoClear = false;
    renderer.render(cuadroPleno, camPlena);
    renderer.autoClear = true;
  }

  // Cerrada solo se pinta el trozo del lienzo donde cabe la agenda con su sombra: el lienzo mide siempre
  // lo mismo, porque cambiarlo de tamaño traba el cuadro en que pasa
  let recorte = null;
  function medirOrilla() {
    renderer.getDrawingBufferSize(tam);
    const d = renderer.getPixelRatio(), F = (fundido.value = 48 * d), r = recorte;
    const x0 = r ? r.x * d : 0, x1 = r ? (r.x + r.w) * d : tam.x, y1 = r ? tam.y - r.y * d : tam.y, y0 = r ? tam.y - (r.y + r.h) * d : 0;
    // en un lado que llega al borde del lienzo no hay corte que esconder
    orilla.value.set(x0 < 2 ? -F : x0, y0 < 2 ? -F : y0, x1 > tam.x - 2 ? tam.x + F : x1, y1 > tam.y - 2 ? tam.y + F : y1);
    renderer.setScissorTest(!!r);
    if (r) renderer.setScissor(x0 / d, y0 / d, (x1 - x0) / d, (y1 - y0) / d);
    recortarRt();
  }
  function recortarRt() {
    const d = renderer.getPixelRatio(), r = recorte;
    for (const t of [rtCuadro, ...rtSuma]) if (t) { t.scissorTest = !!r; if (r) t.scissor.set(Math.round(r.x * d), Math.round(tam.y - (r.y + r.h) * d), Math.round(r.w * d), Math.round(r.h * d)); else t.scissor.set(0, 0, t.width, t.height); }
  }
  function dibujar(formaCambio = true) {
    cuadros = 0; mostrado = 0;
    if (formaCambio) sombraVieja = true;
    if (sombraVieja) { pintarContacto(); sombraVieja = false; sol.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; }
    renderer.render(escena, camara);
  }
  // Con todo quieto: suma cuadros y va revelando la foto encima del dibujo en vivo.
  // Devuelve true mientras quede algo por hacer.
  const ARRANQUE = 14, gl = renderer.getContext();
  // Cada cuadro de la foto le cuesta a la tarjeta gráfica. No se le pide otro hasta que termina: si se
  // acumulan, el siguiente gesto espera a que salgan todos
  let valla = null;
  function desocupada() {
    if (valla && gl.getSyncParameter(valla, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()) return false;
    if (valla) { gl.deleteSync(valla); valla = null; }
    return true;
  }
  function revelar(porCuadro = 1) {
    if (cuadros >= TOTAL && mostrado >= 1) return false;
    if (!desocupada()) return true;
    for (let k = 0; k < porCuadro && cuadros < TOTAL; k++) sumarCuadro();
    valla = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    if (cuadros < ARRANQUE) return true;
    mostrado = Math.min(1, mostrado + 1 / 16);
    if (mostrado < 1) { sombraVieja = true; sol.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true; renderer.render(escena, camara); }
    else renderer.clear();
    mostrarSuma(mostrado);
    return cuadros < TOTAL || mostrado < 1;
  }
  return {
    THREE, renderer, escena, camara, sol, taps, ladeo, mira, sinSombra, VENTANA,
    dibujar, revelar, traerMesa,
    /** 0: apoyada en la página; 1: en la mesa de roble, con la sombra de la ventana */
    get ambiente() { return ambiente; },
    set ambiente(v) { ambiente = v; presencia.value = v * v * (3 - 2 * v); COMUNES.celosiaFuerza.value = 0.42 * presencia.value; vestirSuelo(); },
    /**
     * Compila los sombreadores de los dos modos sin trabar la página y luego los estrena todos con un
     * dibujo de dos píxeles, porque la primera vez que se usa cada uno también tarda. `sacar` deja a la
     * vista lo que aún no ha salido (la mesa, las hojas) y devuelve cómo guardarlo.
     */
    async calentar(sacar = () => () => {}) {
      const suelta = (m) => renderer.compileAsync(new THREE.Mesh(cuadroPleno.geometry, m), camPlena), van = [renderer.compileAsync(escena, camara), suelta(matMuestra)];
      asegurarRt(); renderer.setRenderTarget(rtCuadro);
      van.push(renderer.compileAsync(escena, camara), ...[matSuma, matProf, blurH, blurV].map(suelta));
      renderer.setRenderTarget(null);
      await Promise.all(van);
      const r0 = recorte, a0 = ambiente, guardar = sacar();
      recorte = { x: 0, y: 0, w: 2, h: 2 }; medirOrilla();
      ambiente = 0.5; vestirSuelo();                       // la mesa y la página, las dos
      dibujar(true); sumarCuadro(); mostrarSuma(1);
      guardar(); ambiente = a0; recorte = r0; medirOrilla(); vestirSuelo(); cuadros = 0; mostrado = 0; sombraVieja = true;
    },
    /** Avisa cuando llega la madera de la mesa */
    set alLlegar(f) { alLlegar = f; },
    fotoLista: () => cuadros >= TOTAL && mostrado >= 1,
    // para capturas: la foto entera de una vez
    foto(n = TOTAL) { cuadros = 0; while (cuadros < n) sumarCuadro(); renderer.clear(); mostrado = 1; mostrarSuma(1); },
    moverLuz() { colocarSol(); sombraVieja = true; },
    /** La luz, la mesa y la sombra de contacto acompañan a la agenda si cambia de sitio */
    seguir(x, z) {
      mira.set(x, 0, z); grupoSombra.position.set(x, 0, z); centroMesa.value.set(x, z);
      suelo.position.set(x, 0, z);
      colocarSol(); sombraVieja = true;
    },
    densidad(dpr) { renderer.setPixelRatio(dpr); medirOrilla(); cuadros = 0; mostrado = 0; },
    /** Pinta solo ese rectángulo del lienzo (puntos CSS, desde arriba); con null, todo. Lo de fuera queda limpio */
    recortar(r) {
      const firma = r && [r.x, r.y, r.w, r.h].join(), previa = recorte && [recorte.x, recorte.y, recorte.w, recorte.h].join();
      if (firma === previa) return false;
      if (r) { renderer.setScissorTest(false); renderer.clear(); }
      recorte = r; medirOrilla(); cuadros = 0; mostrado = 0;
      return true;
    },
    /** En la mano (0…1) da vueltas y a veces queda de espaldas a la ventana: el cuarto la alumbra más */
    set enMano(v) { probe.intensity = 1 + 0.6 * v; },
    tamano(w, h, dpr) { renderer.setPixelRatio(Math.min(dpr, dprMax)); renderer.setSize(w, h, false); medirOrilla(); cuadros = 0; mostrado = 0; },
    destruir() {
      rtCuadro?.dispose(); rtSuma.forEach((t) => t?.dispose()); rtA.dispose(); rtB.dispose();
      escena.environment?.dispose();
      escena.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) m.dispose(); });
      renderer.dispose();
    }
  };
}
