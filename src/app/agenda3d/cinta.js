// La cinta separadora: por dentro va tendida sobre la página que marca y, donde sale por el pie,
// cuelga como una cuerda con peso que resbala por el canto de la tapa y descansa en la mesa.
import * as THREE from 'three';
import { lerp, curvaHoja, enCurva } from './forma.js';

const DENTRO = 14;                    // puntos sobre la página
const SUELO = 0.35;
const _w = new THREE.Vector3(), _c = [0, 0], _c1 = [0, 0];

export class Cinta {
  constructor(M, total, cola = 58) {
    this.M = M; this.n = total - DENTRO; this.paso = cola / (this.n - 1);
    this.pts = Array.from({ length: total }, () => [0, 0, 0]);
    this.anc = Array.from({ length: total }, () => [1, 0, 0]);
    this.p = Array.from({ length: this.n }, () => new THREE.Vector3());
    this.q = this.p.map((v) => v.clone());
    this.curva = null; this.hondo = 0.3; this.puesta = false; this.lado = 1; this.viaje = 1;
    // en la mano la agenda puede quedar más abajo que la mesa, que ahí no se ve: el suelo baja con ella
    // (enEspera: todavía no empieza a bajar)
    this.enMano = this.enEspera = false; this.suelo = SUELO;
    this.a = new THREE.Vector3(); this.b = new THREE.Vector3();
  }

  /** Tramos que ya no se ven: los tapa la hoja de encima */
  get escondida() { return this.hondo < 0 ? DENTRO - 2 : 0; }

  // Tramo de dentro, en coordenadas de la agenda. marca: índice del pliego; lado: página en la que está
  dentro(B, marca, lado) {
    const M = this.M;
    this.curva = curvaHoja(M, B, marca - 0.5, lado, this.curva || undefined, this.hondo);
    for (let k = 0; k < DENTRO; k++) {
      const t = k / (DENTRO - 1), z = lerp(-M.H / 2 - 0.4, M.H / 2 + 0.6, t);
      const s = 5 + 19 * Math.pow(t, 0.8) + 2.6 * Math.sin(t * 5.2);
      enCurva(M, this.curva, s, _c); enCurva(M, this.curva, s + 1.5, _c1);
      const l = Math.hypot(_c1[0] - _c[0], _c1[1] - _c[1]) || 1, a = this.anc[k];
      const p = this.pts[k]; p[0] = _c[0]; p[1] = _c[1]; p[2] = z;
      a[0] = lado * (_c1[0] - _c[0]) / l; a[1] = lado * (_c1[1] - _c[1]) / l; a[2] = 0;
    }
  }

  /**
   * grupo: el Object3D de la agenda (para pasar de la agenda al mundo y volver). Devuelve true si se movió.
   */
  mover(dt, grupo, B, marca, lado, dT, tapada = 0) {
    // con hojas encima va hundida en la pila: a su altura exacta asomaría por la hoja de arriba
    this.hondo += ((tapada ? -Math.min(0.9, 0.1 + tapada * this.M.TP * 0.7) : 0.3) - this.hondo) * (1 - Math.exp(-dt / 0.05));
    this.dentro(B, marca, lado);
    const u = this.pts[DENTRO - 1], v = this.pts[DENTRO - 2];
    this.a.set(u[0], u[1], u[2]).applyMatrix4(grupo.matrixWorld);
    this.b.set(u[0] + (u[0] - v[0]) * 0.2, u[1], u[2] + 2.4).applyMatrix4(grupo.matrixWorld);
    const { p, q, n, paso } = this, libre = Math.min(SUELO, this.a.y - 64);
    // sube cuando la cinta ya cuelga por encima; si no llega, despacio, para no arrugarla
    const S = this.suelo = this.enEspera ? libre : Math.min(SUELO, Math.max(libre, this.suelo + dt * (this.enMano ? 60 : 400)));
    let dx = this.b.x - this.a.x, dz = this.b.z - this.a.z; { const l = Math.hypot(dx, dz); if (l > 0.5) { dx /= l; dz /= l; } else { dx = 0; dz = 1; } }
    if (!this.puesta) {
      for (let k = 0; k < n; k++) { p[k].copy(this.b); p[k].z += k * paso; p[k].x += Math.sin(k * 0.24) * 3; q[k].copy(p[k]); }
      this.puesta = true;
    }
    const sub = 8, h = dt / sub, inv = _m.copy(grupo.matrixWorld).invert();
    let mov = 0;
    for (let s = 0; s < sub; s++) {
      p[0].copy(this.a); p[1].copy(this.b); q[0].copy(p[0]); q[1].copy(p[1]);
      for (let k = 2; k < n; k++) {
        const vx = (p[k].x - q[k].x) * 0.985, vy = (p[k].y - q[k].y) * 0.985, vz = (p[k].z - q[k].z) * 0.985;
        q[k].copy(p[k]);
        p[k].x += vx; p[k].y += vy - 5200 * h * h; p[k].z += vz;
        // el raso planchado tiende a quedar tendido, en una curva suave
        const s_ = k * paso, e = p[k].y - S < 4 ? 0.006 : 0.0015;
        p[k].x += (this.b.x + dx * s_ + 5 * Math.sin(s_ / 17) - p[k].x) * e; p[k].z += (this.b.z + dz * s_ * 0.96 - p[k].z) * e;
      }
      for (let it = 0; it < 5; it++) {
        for (let k = 1; k < n - 1; k++) {
          const d = _w.subVectors(p[k + 1], p[k]), l = d.length() || 1e-6, e = (l - paso) / l, m = k === 1 ? 0 : 0.5;
          p[k].addScaledVector(d, e * m); p[k + 1].addScaledVector(d, -e * (1 - m));
        }
        // el raso tiene cuerpo: no hace esquinas
        for (let k = 0; k < n - 2; k++) {
          const d = _w.subVectors(p[k + 2], p[k]), l = d.length() || 1e-6, min = paso * 1.93;
          if (l < min) { const e = (l - min) / l; if (k > 1) p[k].addScaledVector(d, e * 0.35); p[k + 2].addScaledVector(d, -e * 0.35); }
        }
        for (let k = 2; k < n; k++) this.#chocar(p[k], q[k], grupo.matrixWorld, inv, dT);
      }
    }
    for (let k = 2; k < n; k++) mov = Math.max(mov, p[k].distanceTo(q[k]) / h);
    // a coordenadas de la agenda, que es donde vive la malla
    const w0 = this.anc[DENTRO - 1];
    for (let k = 0; k < n; k++) {
      _w.copy(p[k]).applyMatrix4(inv);
      const d = this.pts[DENTRO + k]; d[0] = _w.x; d[1] = _w.y; d[2] = _w.z;
    }
    for (let k = 0; k < n; k++) {
      const i = DENTRO + k, a = this.pts[i - 1], b = this.pts[Math.min(this.pts.length - 1, i + 1)], an = this.anc[i], pr = this.anc[i - 1] || w0;
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const e = pr[0] * tx + pr[1] * ty + pr[2] * tz;
      const x = pr[0] - tx * e, y = pr[1] - ty * e, z = pr[2] - tz * e, m = Math.hypot(x, y, z) || 1;
      an[0] = x / m; an[1] = y / m; an[2] = z / m;
      // sobre la mesa se acuesta: el ancho queda paralelo a la madera
      const e2 = Math.min(1, Math.max(0, (6 + S - p[k].y) / 5));
      if (e2 > 0) {
        _w.set(an[0], an[1], an[2]).transformDirection(grupo.matrixWorld);
        const gx = p[Math.min(n - 1, k + 1)].x - p[Math.max(0, k - 1)].x, gz = p[Math.min(n - 1, k + 1)].z - p[Math.max(0, k - 1)].z, gl = Math.hypot(gx, gz) || 1;
        let hx = gz / gl, hz = -gx / gl; if (hx * _w.x + hz * _w.z < 0) { hx = -hx; hz = -hz; }
        _w.set(lerp(_w.x, hx, e2), lerp(_w.y, 0, e2), lerp(_w.z, hz, e2)).normalize().transformDirection(inv);
        an[0] = _w.x; an[1] = _w.y; an[2] = _w.z;
      }
    }

    return mov > 2.5;
  }

  #chocar(p, q, mundo, inv, dT) {
    if (p.y < this.suelo) { p.y = this.suelo; p.x += (q.x - p.x) * 0.3; p.z += (q.z - p.z) * 0.3; }
    // tapas: dos tablas. Se mira en coordenadas de cada una y se saca por la cara más cercana
    const M = this.M, HB2 = M.HB / 2 + 0.25;
    _w.copy(p).applyMatrix4(inv);
    let toca = false;
    if (_w.x > M.XQ && _w.x < M.XQ + M.WB && Math.abs(_w.z) < HB2 && _w.y > -0.2 && _w.y < M.C + 0.3) {
      toca = true; const a = M.C + 0.3 - _w.y, z = HB2 - _w.z;
      if (a < z) _w.y += a; else _w.z += z;
    }
    if (dT) {
      const dx = _w.x - dT.Q[0], dy = _w.y - dT.Q[1], x = dx * dT.d[0] + dy * dT.d[1], e = dx * dT.ni[0] + dy * dT.ni[1], m = M.C / 2 + 0.3;
      if (x > 0 && x < M.WB && Math.abs(_w.z) < HB2 && Math.abs(e) < m) {
        toca = true; const a = e > 0 ? m - e : -m - e, z = HB2 - _w.z;
        if (Math.abs(a) < z) { _w.x += dT.ni[0] * a; _w.y += dT.ni[1] * a; } else _w.z += z;
      }
    }
    if (toca) p.copy(_w.applyMatrix4(mundo));
  }
}
const _m = new THREE.Matrix4();

