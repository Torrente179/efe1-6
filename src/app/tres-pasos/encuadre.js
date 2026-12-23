// Cuentas para reencuadrar una foto dentro de su marco. Todo son funciones puras.
//
// Una «ventana» es [x, y, w, h] en fracciones de la imagen entera: lo que se ve por el marco. Se guarda tal
// cual en `recorte`, con la proporción exacta del marco, y así la mesa, el libro, las miniaturas y la
// imprenta enseñan lo mismo. `W` y `H` son el ancho y el alto del marco, en la unidad que sea.

const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
const cinco = (v) => Math.round(v * 1e5) / 1e5;
// Borde de la obra que no se usa: ahí suelen estar el marco del cuadro o el filo del escaneo
const ORILLA = 0.015;
const PPP_MINIMO = 200;

/** Lo que se ve hoy, con el recorte y el encuadre de siempre (cubrir el marco). `ar` = ancho / alto de la imagen. */
export function ventanaDe(recorte, encuadre, ar, W, H) {
  const r = Array.isArray(recorte) && recorte.length === 4 ? recorte : [0, 0, 1, 1];
  const [px, py] = Array.isArray(encuadre) && encuadre.length === 2 ? encuadre : [0.5, 0.5];
  const k = Math.max(W / (r[2] * ar), H / r[3]);
  const w = W / (ar * k);
  const h = H / k;
  return [r[0] + (r[2] - w) * px, r[1] + (r[3] - h) * py, w, h];
}

/** Parte de la imagen que se puede enseñar: todo menos la orilla, y siempre lo que ya se veía. */
export function zonaUtil(inicial) {
  const x0 = Math.max(0, Math.min(ORILLA, inicial[0]));
  const y0 = Math.max(0, Math.min(ORILLA, inicial[1]));
  const x1 = Math.min(1, Math.max(1 - ORILLA, inicial[0] + inicial[2]));
  const y1 = Math.min(1, Math.max(1 - ORILLA, inicial[1] + inicial[3]));
  return [x0, y0, x1 - x0, y1 - y0];
}

/** Puntos por pulgada con que se imprime una ventana de `w` (fracción) en un marco de `mm` de ancho. */
export const pppVentana = (w, pxAncho, mm) => (pxAncho > 0 && mm > 0 ? (w * pxAncho) / (mm / 25.4) : 0);

/** Anchos de ventana permitidos [mínimo, máximo]: no más cerca de lo que se imprime bien, no más lejos que la zona. */
export function limitesVentana(inicial, zona, pxAncho, mm) {
  const prop = inicial[3] / inicial[2];
  const maximo = Math.min(zona[2], zona[3] / prop);
  const nitido = pxAncho > 0 ? (PPP_MINIMO * mm) / 25.4 / pxAncho : 0.08;
  // Si ya empieza por debajo de lo nítido no se le deja acercar más, pero tampoco se la aleja sola
  return [Math.min(maximo, Math.min(inicial[2], Math.max(nitido, 0.04))), maximo];
}

/** Mueve la ventana (la imagen va al revés). `dx` y `dy` en la misma unidad que W y H, ya en los ejes del marco. */
export const moverVentana = (v, dx, dy, W, H) => [v[0] - (dx / W) * v[2], v[1] - (dy / H) * v[3], v[2], v[3]];

/** Acerca (k > 1) dejando quieto el punto [fx, fy] del marco (0 a 1). */
export function acercarVentana(v, k, fx = 0.5, fy = 0.5) {
  const w = v[2] / k;
  const h = v[3] / k;
  return [v[0] + (v[2] - w) * fx, v[1] + (v[3] - h) * fy, w, h];
}

/** Devuelve la ventana dentro de sus límites. */
export function sujetarVentana(v, zona, [min, max]) {
  let r = v;
  if (r[2] < min) r = acercarVentana(r, r[2] / min);
  if (r[2] > max) r = acercarVentana(r, r[2] / max);
  return [limitar(r[0], zona[0], zona[0] + zona[2] - r[2]), limitar(r[1], zona[1], zona[1] + zona[3] - r[3]), r[2], r[3]];
}

/** Lista para guardar en `recorte`. */
export const redondearVentana = (v) => {
  const w = Math.min(1, cinco(v[2]));
  const h = Math.min(1, cinco(v[3]));
  return [cinco(limitar(v[0], 0, 1 - w)), cinco(limitar(v[1], 0, 1 - h)), w, h];
};

/** Gira un desplazamiento de la pantalla a los ejes de un marco girado o volteado. */
export function aEjesDelMarco(dx, dy, rot, volteoX, volteoY) {
  const a = (-(rot || 0) * Math.PI) / 180;
  const x = dx * Math.cos(a) - dy * Math.sin(a);
  const y = dx * Math.sin(a) + dy * Math.cos(a);
  return [volteoX ? -x : x, volteoY ? -y : y];
}

/**
 * Ventana cuando el marco pasa de W0 × H0 a W × H. La imagen conserva su escala y el punto [fx, fy] del marco
 * (0 o 1: el lado que no se toca) enseña lo mismo que antes. Si la imagen no alcanza, se amplía lo justo.
 */
export function estirarVentana(v, W0, H0, W, H, fx, fy) {
  let w = v[2] * (W / W0);
  let h = v[3] * (H / H0);
  const k = Math.min(1, 1 / w, 1 / h);
  w *= k; h *= k;
  return [limitar(v[0] + (v[2] - w) * fx, 0, 1 - w), limitar(v[1] + (v[3] - h) * fy, 0, 1 - h), w, h];
}
