// La agenda cerrada como un objeto de verdad: pesa, se ladea en la mano, da la vuelta y al soltarla
// cae, apoya primero un canto y se asienta. Un solo cuerpo rígido (una caja) con choque por
// impulsos en sus ocho esquinas. Unidades: mm y segundos.
import * as THREE from 'three';

const G = 9810, REBOTE = 0.12, ROCE = 0.45;
const _r = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

export class CajaRigida {
  constructor(hx, hy, hz) {
    this.h = new THREE.Vector3(hx, hy, hz);
    this.p = new THREE.Vector3(); this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3(); this.w = new THREE.Vector3();
    // masa 1: solo importan los cocientes
    this.inv = new THREE.Vector3(3 / (hy * hy + hz * hz), 3 / (hx * hx + hz * hz), 3 / (hx * hx + hy * hy));
    this.mano = null;               // { p: Vector3, q: Quaternion, wp, wq }: adónde la llevan
  }

  // I⁻¹ · v, en el mundo
  #invI(v, out) {
    _q2.copy(this.q).invert();
    return out.copy(v).applyQuaternion(_q2).multiply(this.inv).applyQuaternion(this.q);
  }

  /** Media altura que ocupa la caja con su giro actual */
  extension(q = this.q) {
    const e = _a.set(0, 1, 0).applyQuaternion(_q2.copy(q).invert());
    return Math.abs(e.x) * this.h.x + Math.abs(e.y) * this.h.y + Math.abs(e.z) * this.h.z;
  }

  paso(dt) {
    const n = Math.max(1, Math.round(dt * 600)), h = dt / n;
    let toca = false;
    for (let s = 0; s < n; s++) {
      const M = this.mano;
      if (M) {
        // resorte amortiguado: la mano pesa, no pega la agenda al dedo
        const kp = M.wp * M.wp, dp = 2 * 0.92 * M.wp;
        this.v.x += (kp * (M.p.x - this.p.x) - dp * this.v.x) * h;
        this.v.y += (kp * (M.p.y - this.p.y) - dp * this.v.y) * h;
        this.v.z += (kp * (M.p.z - this.p.z) - dp * this.v.z) * h;
        _q.copy(this.q).invert().premultiply(M.q);
        if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
        const sen = Math.hypot(_q.x, _q.y, _q.z), ang = 2 * Math.atan2(sen, _q.w), k = sen > 1e-6 ? ang / sen : 0;
        const kq = M.wq * M.wq, dq = 2 * 0.8 * M.wq;
        this.w.x += (kq * _q.x * k - dq * this.w.x) * h;
        this.w.y += (kq * _q.y * k - dq * this.w.y) * h;
        this.w.z += (kq * _q.z * k - dq * this.w.z) * h;
      } else {
        this.v.y -= G * h;
        // colchón de aire: una tapa que cae plana no golpea, resopla
        const plana = Math.abs(_n.set(0, 1, 0).applyQuaternion(this.q).y), hueco = Math.max(0, this.p.y - this.extension());
        if (plana > 0.985 && this.v.y < 0) this.v.y /= 1 + (34 / (hueco + 1.2)) * h;
      }
      toca = this.#suelo(h) || toca;
      this.p.addScaledVector(this.v, h);
      const wl = this.w.length();
      if (wl > 1e-7) { _q.setFromAxisAngle(_t.copy(this.w).multiplyScalar(1 / wl), wl * h); this.q.premultiply(_q).normalize(); }
    }
    return toca;
  }

  #suelo(h) {
    let toca = false;
    for (let it = 0; it < 4; it++) for (let k = 0; k < 8; k++) {
      _r.set(k & 1 ? this.h.x : -this.h.x, k & 2 ? this.h.y : -this.h.y, k & 4 ? this.h.z : -this.h.z).applyQuaternion(this.q);
      const y = this.p.y + _r.y;
      if (y > 0) continue;
      toca = true;
      _v.copy(this.w).cross(_r).add(this.v);
      const sesgo = Math.min(120, Math.max(0, -y - 0.05) * 0.12 / h);
      const obj = _v.y < -90 ? -_v.y * REBOTE : 0;
      const falta = Math.max(obj, sesgo) - _v.y;
      if (falta > 0) {
        this.#impulso(_n.set(0, 1, 0), falta);
        _v.copy(this.w).cross(_r).add(this.v);
        const l = Math.hypot(_v.x, _v.z);
        if (l > 0.5) this.#impulso(_n.set(-_v.x / l, 0, -_v.z / l), Math.min(l, ROCE * falta));
      }
    }
    return toca;
  }

  #impulso(n, dv) {
    // velocidad `dv` en el punto _r y la dirección n
    _t.copy(_r).cross(n);
    this.#invI(_t, _a);
    const j = dv / (1 + _t.dot(_a));
    this.v.addScaledVector(n, j);
    this.w.addScaledVector(_a, j);
  }

  /** ¿Descansa plana? Devuelve 1 boca arriba, −1 boca abajo, 0 si aún se mueve */
  reposo() {
    if (this.mano || this.v.length() > 9 || this.w.length() > 0.12) return 0;
    const y = _n.set(0, 1, 0).applyQuaternion(this.q).y;
    if (Math.abs(y) < 0.9995 || this.p.y - this.h.y > 0.5) return 0;
    return Math.sign(y);
  }
}
