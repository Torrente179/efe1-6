// Con qué va vestida la agenda: tela, cuero o tapa impresa, estampado, papel y cinta. Traduce el
// catálogo (materiales.json) a los uniformes de cuerpo.js y pinta lo que va en la tapa y el lomo.
import * as THREE from 'three';

export const IMPRESOS = {
  mate: { rugosidad: 0.58, brillo: 0, fuerza: 0.12, tinte: 0.03 },
  terciopelo: { rugosidad: 0.9, brillo: 0.16, fuerza: 0.06, tinte: 0.02 },
  lino: { rugosidad: 0.7, brillo: 0, fuerza: 0.75, tinte: 0.12 }
};
// color, rugosidad y metal de cada estampado; el último número es cuánto se hunde (o sube) el borde
const ESTAMPADOS = {
  oro: ['#f3cf85', 0.2, 1, 0.5], plata: ['#dfe3ea', 0.19, 1, 0.5], blanco: ['#f3efe6', 0.46, 0, -0.35], relieve: ['#000000', 0.62, 0, 0.95]
};
const SUPERFICIES = { tela: 'lino', cuero: 'cuero-liso' };
const PXMM = 8;

export function crearVestido(agenda, { tactil = false } = {}) {
  const { mats, cuerpo, renderer, ANISO, M } = agenda, D = mats.D;
  const cargador = new THREE.TextureLoader(), superficies = new Map();
  let puesto = {};

  // Escaneos CC0 de Poly Haven: primero el de 1k, y en computador el de 2k cuando ya se está viendo
  function superficie(acabado) {
    const dir = SUPERFICIES[acabado];
    if (!dir) return null;
    let s = superficies.get(dir);
    if (!s) {
      s = {}; superficies.set(dir, s);
      const ruta = `/agenda3d/superficies/${dir}/`;
      const traer = async (res) => {
        const t = await Promise.all(['normal', 'tono'].map((n) => cargador.loadAsync(`${ruta}${n}-${res}.webp`)));
        for (const x of t) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.colorSpace = THREE.NoColorSpace; x.anisotropy = ANISO; renderer.initTexture(x); }
        const viejas = [s.normal, s.tono]; [s.normal, s.tono] = t;
        if (puesto.acabado === acabado) superficiePuesta();
        viejas.forEach((v) => v?.dispose());
      };
      const medida = fetch(`${ruta}escaneo.json`).then((r) => r.json()).then((m) => { s.mm = m.mm; });
      s.lista = Promise.all([traer('1k'), medida]).then(() => { if (puesto.acabado === acabado) superficiePuesta(); if (!tactil) setTimeout(() => traer('2k').catch(() => {}), 1200); }).catch(() => {});
    }
    return s.normal && s.mm ? s : null;
  }

  function superficiePuesta() {
    const { acabado, hex } = puesto, imp = IMPRESOS[acabado], cuero = acabado === 'cuero', esc = superficie(acabado);
    if (imp) {
      D.detalle.value = mats.detallePropio(acabado === 'lino' ? 'tela' : 'papel'); D.conTono.value = 0;
      D.escala.value.setScalar(acabado === 'lino' ? 1 / 5 : 1 / 34); D.fuerza.value = imp.fuerza; D.tinte.value = imp.tinte;
    } else if (esc) {
      D.detalle.value = esc.normal; D.tono.value = esc.tono; D.conTono.value = 1;
      D.escala.value.set(1 / esc.mm[0], 1 / esc.mm[1]); D.fuerza.value = cuero ? 1.15 : 1.1; D.tinte.value = 0.62;
    } else {
      D.detalle.value = mats.detallePropio(cuero ? 'cuero' : 'tela'); D.conTono.value = 0;
      D.escala.value.setScalar(cuero ? 1 / 21 : 1 / 7.5); D.fuerza.value = cuero ? 0.5 : 0.8; D.tinte.value = cuero ? 0.3 : 0.5;
    }
    const base = new THREE.Color(hex);
    D.tinta.value.copy(base);
    D.rug.value = imp ? imp.rugosidad : cuero ? 0.5 : 0.86;
    // pelusa de la tela: el tono de su propio tinte, más claro. Demasiado blanca, lavaría el color
    const b = new THREE.Color(Math.sqrt(base.r), Math.sqrt(base.g), Math.sqrt(base.b)).multiplyScalar(0.62);
    D.brillo.value.copy(imp ? new THREE.Color(imp.brillo, imp.brillo, imp.brillo) : cuero ? new THREE.Color(0, 0, 0) : b);
    D.onda.value = imp ? 0.035 : cuero ? 0.05 : 0.055;
    for (const m of [cuerpo.matPortada, cuerpo.matContra, cuerpo.matLomo, cuerpo.matVuelta]) m.specularIntensity = imp ? 0.7 : cuero ? 0.85 : 0.42;
    agenda.cambiado();
  }

  // ---------- lo que se pinta en la tapa ----------
  const lienzos = new Map();
  function pintar(clave, w, h, espacio, dibujar) {
    let l = lienzos.get(clave);
    if (!l) {
      const cv = document.createElement('canvas'); cv.width = Math.round(w * PXMM); cv.height = Math.round(h * PXMM);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = espacio; t.anisotropy = ANISO;
      l = { cv, t }; lienzos.set(clave, l);
    }
    const g = l.cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, l.cv.width, l.cv.height);
    dibujar(g, l.cv.width, l.cv.height);
    l.t.needsUpdate = true;
    return l.t;
  }
  const negro = cuerpo.matVuelta.userData.u.mascara.value;
  const enNegro = (f) => (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; f(g, w, h); };

  /**
   * @param {object} v  acabado, hex, estampado; tapa, contra y lomo: (g, ancho, alto) => void, en
   *   blanco sobre negro si va estampada y a color si va impresa. El lomo mide 60 mm de ancho, con el
   *   lomo real al centro.
   */
  function poner(v) {
    puesto = { ...puesto, ...v };
    const imp = !!IMPRESOS[puesto.acabado], [color, rug, metal, hondo] = ESTAMPADOS[puesto.estampado] || ESTAMPADOS.oro;
    D.lamColor.value.set(color); D.lamDatos.value.set(rug, metal, hondo);
    const piezas = [[cuerpo.matPortada, 'tapa', M.WB], [cuerpo.matContra, 'contra', M.WB], [cuerpo.matLomo, 'lomo', 60]];
    for (const [m, k, w] of piezas) {
      const u = m.userData.u, f = puesto[k];
      if (imp && f) { u.arte.value = pintar(k + '-c', w, M.HB, THREE.SRGBColorSpace, f); u.conArte.value = 1; u.mascara.value = negro; }
      else { u.conArte.value = 0; u.mascara.value = f && !imp ? pintar(k + '-m', w, M.HB, THREE.NoColorSpace, enNegro(f)) : negro; }
    }
    superficiePuesta();
  }
  return { poner, get listo() { return superficies.get(SUPERFICIES[puesto.acabado])?.lista || Promise.resolve(); }, destruir() { for (const l of lienzos.values()) l.t.dispose(); for (const s of superficies.values()) { s.normal?.dispose(); s.tono?.dispose(); } } };
}
