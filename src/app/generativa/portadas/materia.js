// Familia «materia»: cubierta de un material con relieve real (mapa de normales y color de una
// textura CC0 de Poly Haven) con un grabado hundido o una lámina metálica. Portado de
// ideas/colecciones/materia.js. El grabado era una función de dibujo; aquí es una lista de
// operaciones (receta.dibujo) para que el diseño se pueda guardar.
//
// Las texturas se cargan del CDN de Poly Haven (manda CORS): 1k en pantalla y 4k para imprimir.
// La máscara del grabado se dibuja a la resolución pedida, en unidades de portada, y el sombreado
// trabaja en coordenadas de la portada, así que el relieve sale igual a cualquier tamaño.

import { A, H, rgb, color, numero, lienzo2d, soltar, cargarFuente, FAMILIAS } from './util.js';

const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;varying vec2 v;uniform sampler2D nor,dif,mas;uniform vec3 col,foil;uniform float rep,prof,brillo,usaFoil,asp,fuerza;uniform vec2 off;
float m(vec2 u){return texture2D(mas,u).r;}
void main(){vec2 q=vec2(v.x,v.y/asp)*rep+off;vec3 n=texture2D(nor,q).xyz*2.-1.;n.xy*=fuerza;
vec2 e=vec2(1./740.,1./1050.);float b=0.,gx=0.,gy=0.;
for(int i=1;i<=4;i++){float k=float(i)*1.1;gx+=m(v+vec2(e.x*k,0.))-m(v-vec2(e.x*k,0.));gy+=m(v+vec2(0.,e.y*k))-m(v-vec2(0.,e.y*k));}
float a=texture2D(mas,v).g;
n=mix(n,vec3(n.xy*.35,n.z),a*usaFoil);
n.xy+=vec2(gx,gy)*prof;n=normalize(n);
vec3 L=normalize(vec3(-.55+(v.x-.5)*.3,.72,.62)),V=vec3(0.,0.,1.),Hv=normalize(L+V);
float d=max(dot(n,L),0.)/L.z;vec3 t=texture2D(dif,q).rgb;float lum=dot(t,vec3(.3,.59,.11));
vec3 base=col*mix(.72,1.28,lum);base*=mix(1.,.82,a*(1.-usaFoil));
vec3 c=base*(.28+.72*d)+vec3(pow(max(dot(n,Hv),0.),28.)*brillo);
float r=n.x*.9+n.y*1.1+(v.x*1.4-v.y*1.7);float refl=.55+.45*sin(r*4.2+1.);refl=mix(refl,pow(max(dot(n,Hv),0.),6.)*1.5,.4);
vec3 fo=mix(foil*.5,mix(foil,vec3(1.),.45),clamp(refl,0.,1.));
c=mix(c,fo,a*usaFoil);c*=1.04-.22*length(v-vec2(.35,.7));gl_FragColor=vec4(c,1.);}`;

const TEXTURA = /^[a-z0-9_]{2,64}$/;
const ALINEACIONES = ['left', 'center', 'right', 'start', 'end'];

function cargar(src) {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.decoding = 'async';
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error(`no cargó la textura ${src}`));
    i.src = src;
  });
}

// ---------- Grabado ----------
// receta.dibujo: lista de operaciones en unidades de portada (740 × 1050), en este orden:
//   { t: 'texto', texto, familia, peso?, tam, x, y, alin?, espacio?, cabe? }
//       texto centrado en vertical en y; si mide más que `cabe` (por defecto 0,78 del ancho) se
//       reduce de 4 en 4 hasta 20, como en el muestrario. espacio = interletra en unidades.
//   { t: 'marco', x, y, w, h, grosor }   rectángulo de línea
//   { t: 'caja', x, y, w, h }            rectángulo lleno
function operaciones(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, 40).filter((o) => o && typeof o === 'object').map((o) => {
    const n = (v, d, a = -2000, b = 3000) => numero(v, d, a, b);
    if (o.t === 'texto' && typeof o.texto === 'string' && o.texto.trim()) {
      return {
        t: 'texto', texto: o.texto.slice(0, 80),
        familia: FAMILIAS.includes(o.familia) ? o.familia : 'Mona Sans',
        peso: Math.round(n(o.peso, 700, 100, 1000)), tam: n(o.tam, 80, 4, 1200),
        x: n(o.x, A / 2), y: n(o.y, H / 2), alin: ALINEACIONES.includes(o.alin) ? o.alin : 'center',
        espacio: n(o.espacio, 0, -100, 200), cabe: n(o.cabe, A * 0.78, 10, 4000)
      };
    }
    if (o.t === 'marco' || o.t === 'caja') {
      return { t: o.t, x: n(o.x, 0), y: n(o.y, 0), w: n(o.w, 0), h: n(o.h, 0), grosor: n(o.grosor, 2, 0, 200) };
    }
    return null;
  }).filter(Boolean);
}

function grabar(g, ops) {
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  for (const o of ops) {
    if (o.t === 'texto') {
      const fuente = (t) => `${o.peso} ${t}px "${o.familia}"`;
      let t = o.tam;
      g.font = fuente(t); g.textAlign = o.alin; g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = o.espacio + 'px';
      while (g.measureText(o.texto).width > o.cabe && t > 20) { t -= 4; g.font = fuente(t); }
      g.fillText(o.texto, o.x, o.y);
    } else if (o.t === 'marco') {
      g.lineWidth = o.grosor; g.strokeRect(o.x, o.y, o.w, o.h);
    } else g.fillRect(o.x, o.y, o.w, o.h);
  }
}

// El filtro blur() del canvas no existe en todos los Safari: si no se aplica, se difumina
// reduciendo y ampliando, que para la altura del relieve es suficiente
function difuminar(origen, radio) {
  const [k, z] = lienzo2d(origen.width, origen.height);
  z.filter = `blur(${radio}px)`;
  if (z.filter && z.filter !== 'none') { z.drawImage(origen, 0, 0); z.filter = 'none'; return k; }
  const f = Math.max(1, radio * 1.5);
  const [p, w] = lienzo2d(origen.width / f, origen.height / f);
  w.imageSmoothingQuality = 'high';
  w.drawImage(origen, 0, 0, p.width, p.height);
  z.imageSmoothingQuality = 'high';
  z.drawImage(p, 0, 0, k.width, k.height);
  soltar(p);
  return k;
}

// ---------- WebGL ----------
function programa(g) {
  const s = (tipo, codigo) => {
    const o = g.createShader(tipo); g.shaderSource(o, codigo); g.compileShader(o);
    if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error('el shader de materia no compiló: ' + g.getShaderInfoLog(o));
    return o;
  };
  const pr = g.createProgram();
  g.attachShader(pr, s(g.VERTEX_SHADER, VS)); g.attachShader(pr, s(g.FRAGMENT_SHADER, FS));
  g.linkProgram(pr);
  if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error('el programa de materia no enlazó');
  g.useProgram(pr);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const l = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
  return pr;
}

function textura(g, i, fuente, repetir) {
  const t = g.createTexture();
  g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, fuente);
  const w = repetir ? g.REPEAT : g.CLAMP_TO_EDGE;
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, w); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, w);
  if (repetir) { g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); }
  else g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  return t;
}

// receta: { textura (Poly Haven), color, foil?, rep?, prof?, brillo?, fuerza?, desplazar?: [x, y], dibujo: [...] }
// Sin foil, el grabado se hunde y oscurece; con foil, es una lámina de ese color.
export async function materia(ctx, r, semilla, hoja) {
  const tx = TEXTURA.test(r.textura || '') ? r.textura : 'fabric_leather_01';
  const col = color(r.color, '#7b3a1e'), foil = color(r.foil, '');
  const rep = numero(r.rep, 1.6, 0.05, 40), prof = numero(r.prof, 0.5, -4, 4), brillo = numero(r.brillo, 0.1, 0, 4), fuerza = numero(r.fuerza, 1, 0, 8);
  const desplazar = Array.isArray(r.desplazar) && r.desplazar.length === 2 ? r.desplazar.map((v) => numero(v, 0, -100, 100)) : [0, 0];
  const ops = operaciones(r.dibujo);

  const res = Math.max(hoja.ancho, hoja.alto) > 1600 ? '4k' : '1k';
  const u = (k) => `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/${res}/${tx}/${tx}_${k}_${res}.jpg`;
  const textos = ops.filter((o) => o.t === 'texto');
  const [nor, dif] = await Promise.all([
    cargar(u('nor_gl')),
    cargar(u('diff')),
    ...textos.map((o) => cargarFuente(o.familia, o.peso, o.texto))
  ]);

  const W = hoja.ancho, Hh = hoja.alto, s = hoja.s;
  const lienzos = [];
  const nuevo = () => { const l = lienzo2d(W, Hh); lienzos.push(l[0]); return l; };
  let g = null, cv = null;
  try {
    // Máscara: rojo = altura difuminada, verde = silueta nítida
    const [nit, x] = nuevo();
    x.setTransform(s, 0, 0, s, 0, 0);
    grabar(x, ops);
    const [mas, y] = nuevo();
    y.fillStyle = '#000'; y.fillRect(0, 0, W, Hh);
    const tinte = (c, blur) => {
      const k = blur ? difuminar(nit, blur) : nit;
      const [t, z] = nuevo();
      z.drawImage(k, 0, 0);
      if (k !== nit) soltar(k);
      z.globalCompositeOperation = 'source-in'; z.fillStyle = c; z.fillRect(0, 0, W, Hh);
      return t;
    };
    y.globalCompositeOperation = 'lighter';
    // 2,5 px a densidad 2 en el muestrario = 1,25 unidades de portada
    y.drawImage(tinte('#f00', 1.25 * s), 0, 0);
    y.drawImage(tinte('#0f0', 0), 0, 0);

    cv = document.createElement('canvas');
    cv.width = W; cv.height = Hh;
    g = cv.getContext('webgl2', { preserveDrawingBuffer: true }) || cv.getContext('webgl', { preserveDrawingBuffer: true });
    if (!g) throw new Error('no hay WebGL');
    if (Math.max(W, Hh) > g.getParameter(g.MAX_TEXTURE_SIZE)) throw new Error('la máscara pasa del tamaño de textura de WebGL');
    const pr = programa(g);
    g.viewport(0, 0, W, Hh);
    textura(g, 0, nor, true); textura(g, 1, dif, true); textura(g, 2, mas, false);
    ['nor', 'dif', 'mas'].forEach((k, i) => g.uniform1i(g.getUniformLocation(pr, k), i));
    const f = (k, v) => g.uniform1f(g.getUniformLocation(pr, k), v);
    f('rep', rep); g.uniform2fv(g.getUniformLocation(pr, 'off'), desplazar); f('prof', prof); f('brillo', brillo);
    f('usaFoil', foil ? 1 : 0); f('asp', A / H); f('fuerza', fuerza);
    g.uniform3fv(g.getUniformLocation(pr, 'col'), rgb(col).map((v) => v / 255));
    g.uniform3fv(g.getUniformLocation(pr, 'foil'), rgb(foil || '#ffffff').map((v) => v / 255));
    g.drawArrays(g.TRIANGLES, 0, 3);
    if (g.isContextLost()) throw new Error('se perdió el contexto WebGL');
    ctx.drawImage(cv, 0, 0, A, H);
  } finally {
    lienzos.forEach(soltar);
    g?.getExtension('WEBGL_lose_context')?.loseContext();
    soltar(cv);
  }
}
