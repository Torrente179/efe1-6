// La cámara de la agenda. Encuadra sola la agenda cerrada, en la mano o abierta; encima de eso
// lleva lo que pide quien mira: acercarse a un punto, correrse por la página y ladear la vista.
import * as THREE from 'three';
import { clamp, lerp, suave } from './forma.js';

const RAD = Math.PI / 180;
export const ZOOM_MAX = 4;
const MEDIA = { w: 156, h: 111 };                 // media agenda abierta, en mm: lo que se puede recorrer de cerca

/**
 * @param {THREE.PerspectiveCamera} camara
 * @param {object} encuadre  az y pol (grados) con la agenda cerrada, azAbierta y polAbierta, y (altura
 *        a la que mira, en mm) y holgura
 */
export function crearCamara(camara, encuadre) {
  const mira = new THREE.Vector3(0, encuadre.y ?? 8, 0);
  const tam = { w: 1, h: 1, H: 1, lista: false };  // lienzo, y alto de la vista entera
  let marco = null, marcoObj = null;               // zona libre del lienzo donde va la agenda
  let libreV = 1, libreH = 1;                      // parte de la vista que ocupa esa zona
  const TAN = Math.tan(camara.fov * RAD / 2), holgura = encuadre.holgura || 1;
  const s = {
    e: 0, x: 0,                                    // cuánto está abierta y dónde está su centro
    alza: 0, alto: 0,                              // en la mano (0…1) y cuánto subió
    zoom: 1, zoomObj: 1, ancla: null,              // el punto de la página que no se mueve al acercarse
    cx: 0, cz: 0, vx: 0, vz: 0,                    // corrida por la página
    az: 0, pol: 0, azObj: 0, polObj: 0             // ladeo que pidió quien mira
  };

  function distancia() {
    const e = suave(s.e), t = TAN;
    const quieta = Math.max(lerp(104, 160, e) / (t * libreH) + 60, lerp(126, 110, e) / (t * libreV) + lerp(60, 32, e));
    const enMano = Math.max(98 / (t * libreH), 118 / (t * libreV)) + 96;
    return lerp(quieta, enMano, s.alza) * holgura;
  }
  const _p = new THREE.Vector3(), rayo = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function colocar() {
    const e = suave(s.e), cerca = suave(clamp((s.zoom - 1) / 0.9));
    const az = (lerp(encuadre.az ?? -16, encuadre.azAbierta ?? 0, e) + s.az) * RAD;
    // de cerca se mira más de frente, para leer sin que las líneas se fuguen
    const pol = clamp(lerp(lerp(encuadre.pol ?? 42, encuadre.polAbierta ?? 24, e), 4, cerca) + s.pol, 0.5, 82) * RAD;
    const d = distancia();
    mira.set(s.x + s.cx, (encuadre.y ?? 8) + s.alza * s.alto, s.cz);
    camara.position.set(mira.x + d * Math.sin(pol) * Math.sin(az), mira.y + d * Math.cos(pol), mira.z + d * Math.sin(pol) * Math.cos(az));
    camara.lookAt(mira);
    if (camara.zoom !== s.zoom) { camara.zoom = s.zoom; camara.updateProjectionMatrix(); }
    camara.updateMatrixWorld(true);
  }
  // La vista entera se abre alrededor del centro de la zona libre
  function encuadrar() {
    const { w, h } = tam, mx = marco.x + marco.w / 2, my = marco.y + marco.h / 2, W = 2 * Math.max(mx, w - mx), H = 2 * Math.max(my, h - my);
    tam.H = H; camara.aspect = W / H;
    if (Math.abs(W - w) > 0.5 || Math.abs(H - h) > 0.5) camara.setViewOffset(W, H, W / 2 - mx, H / 2 - my, w, h); else camara.clearViewOffset();
    camara.updateProjectionMatrix();
    libreV = marco.h / H; libreH = marco.w / H;
    tam.lista = true; colocar();
  }
  /** Punto del plano a la altura `y` que se ve en (px, py) del lienzo */
  function enPlano(px, py, y, destino = new THREE.Vector3()) {
    ndc.set((px / tam.w) * 2 - 1, -(py / tam.h) * 2 + 1); rayo.setFromCamera(ndc, camara);
    const { origin: o, direction: d } = rayo.ray;
    return destino.copy(d).multiplyScalar((y - o.y) / (d.y || -1e-6)).add(o);
  }
  // Corre la vista para que el punto P de la página quede bajo (px, py)
  function anclar({ P, px, py }) {
    enPlano(px, py, P.y, _p);
    s.cx += P.x - _p.x; s.cz += P.z - _p.z;
    limitar(); colocar();
  }
  function limitar() {
    // lo justo para acercarse a cualquier punto de la agenda sin que se corra; sin acercamiento, al centro
    const f = 1 - 1 / s.zoom, mw = MEDIA.w * f, mh = MEDIA.h * f;
    s.cx = clamp(s.cx, -mw, mw); s.cz = clamp(s.cz, -mh, mh);
  }

  return {
    mira, estado: s, enPlano, colocar, distancia,
    /** Lienzo de w × h y zona libre `nueva`; con `desde`, pasa de aquella zona a la nueva */
    tamano(w, h, nueva, desde) {
      Object.assign(tam, { w, h });
      if (desde && tam.lista) { marco = { ...desde }; marcoObj = nueva; } else { marco = nueva; marcoObj = null; }
      encuadrar();
    },
    get marco() { return { ...marco }; },
    get alto() { return tam.H; },
    get zoom() { return s.zoomObj; },
    /** Se acerca a `z` veces dejando quieto lo que se ve en (px, py) */
    acercar(z, px, py, y, { ya = false } = {}) {
      s.zoomObj = clamp(z, 1, ZOOM_MAX); if (s.zoomObj < 1.03) s.zoomObj = 1;
      s.ancla = { P: enPlano(px, py, y), px, py }; s.vx = s.vz = 0;
      if (ya) { s.zoom = s.zoomObj; colocar(); anclar(s.ancla); s.ancla = null; }
    },
    /** El punto P sigue al dedo o al puntero */
    llevar(P, px, py) { s.ancla = null; s.vx = s.vz = 0; anclar({ P, px, py }); },
    correr(dx, dz) { s.ancla = null; s.cx += dx; s.cz += dz; limitar(); colocar(); },
    impulso(vx, vz) { s.vx = vx; s.vz = vz; },
    ladear(az, pol) {
      const e = suave(s.e), base = lerp(lerp(encuadre.pol ?? 42, encuadre.polAbierta ?? 24, e), 4, suave(clamp((s.zoom - 1) / 0.9)));
      s.azObj = clamp(az, -85, 85); s.polObj = clamp(pol, 0.5 - base, 80 - base);
    },
    /** Vuelve a la vista de siempre, sin acercamiento ni ladeo */
    enderezar() { s.azObj = s.polObj = 0; s.zoomObj = 1; s.ancla = null; s.vx = s.vz = 0; },
    get suelta() { return s.zoomObj === 1 && !s.azObj && !s.polObj; },
    fijar(e, x) { Object.assign(s, { e, x, alza: 0, alto: 0, zoom: 1, zoomObj: 1, cx: 0, cz: 0, vx: 0, vz: 0, az: 0, pol: 0, azObj: 0, polObj: 0, ancla: null }); colocar(); },
    /** Un paso hacia donde debe estar: agenda abierta `e` (0…1) con centro en `x`, y si va en la mano, `alto` */
    avanzar(dt, { e = s.e, x = s.x, enMano = false, alto = 0 }) {
      let mov = false;
      if (marcoObj) {
        const k = 1 - Math.exp(-dt / 0.13); let falta = 0;
        for (const j of ['x', 'y', 'w', 'h']) { const d = marcoObj[j] - marco[j]; falta = Math.max(falta, Math.abs(d)); marco[j] += d * k; }
        if (falta < 0.4) { marco = marcoObj; marcoObj = null; }
        encuadrar(); mov = true;
      }
      const ir = (j, obj, tau, fin) => {
        const d = obj - s[j]; if (!d) return;
        s[j] = Math.abs(d) < fin ? obj : s[j] + d * (1 - Math.exp(-dt / tau)); mov = true;
      };
      ir('e', e, 0.24, 1e-3); ir('x', x, 0.24, 0.05);
      ir('alza', enMano ? 1 : 0, 0.15, 1e-3); if (s.alza || enMano) ir('alto', alto, enMano ? 0.05 : 0.02, 0.02);
      ir('az', s.azObj, 0.09, 0.01); ir('pol', s.polObj, 0.09, 0.01);
      if (s.zoom !== s.zoomObj) {
        // por razones, no por diferencias: acercarse se siente parejo a cualquier distancia
        const r = Math.log(s.zoomObj / s.zoom); s.zoom = Math.abs(r) < 2e-3 ? s.zoomObj : s.zoom * Math.exp(r * (1 - Math.exp(-dt / 0.085))); mov = true;
        colocar(); if (s.ancla) anclar(s.ancla); else limitar();
        if (s.zoom === s.zoomObj) s.ancla = null;
      }
      if (s.vx || s.vz) { s.cx += s.vx * dt; s.cz += s.vz * dt; const f = Math.exp(-dt / 0.16); s.vx *= f; s.vz *= f; if (Math.hypot(s.vx, s.vz) < 4) s.vx = s.vz = 0; limitar(); mov = true; }
      if (mov) colocar();
      return mov;
    }
  };
}
