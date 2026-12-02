// El arte generativo de la portada, vuelto a pintar aquí con el mismo motor que la mesa de
// trabajo. Sirve para dos cosas:
//   · sacar la máscara de la lámina dorada del arte (lo que el motor pinta con oro), y
//   · tener el fondo de la portada cuando el pedido no lo trae.
//
// La mesa pinta el fondo de imprenta con el tiempo parado (t = 4), sin inclinación y con la
// semilla «nombre|motivo|variación», así que con esos datos el dibujo se repite igual. Lo único
// que el diseño no guarda es el ancho que tenía la portada en la pantalla del cliente, que
// algunos motivos usan: se parte del ancho habitual y, si el resultado no coincide con el fondo
// guardado, se busca el ancho que sí coincide. La comparación queda en `registro`, para que
// quien prepara los archivos sepa si la máscara está comprobada.

import { Lienzo, TODOS } from '../generativa/motivos.js';
import { FONDO_PX, PAGINA } from '../avanzado/pagina.js';

const BLANCO = { fondo: [255, 255, 255], tonos: [0, 1, 2, 3, 4].map(() => [255, 255, 255]), acento: [255, 255, 255] };
const ANCHO_HABITUAL = 420;
// La comparación se hace en miniatura. El repintado se hace cuatro veces más grande y luego se
// reduce, igual que el fondo guardado: así las líneas finas se suavizan de la misma manera.
const MINIATURA = 160;
const ANCHO_PRUEBA = MINIATURA * 4;
// Diferencia media por canal (0-255) entre el fondo guardado y el repintado. Un JPEG del mismo
// dibujo queda por debajo; otro dibujo (otra variación, otro nombre), muy por encima.
const TOLERANCIA = 3.2;
const proporcion = FONDO_PX.alto / FONDO_PX.ancho;

/** Datos del arte que hacen falta para repetirlo, o null si la portada no lleva arte generativo. */
export function datosDelArte(diseno) {
  const e = (diseno && diseno.estado) || {};
  const f = (diseno && diseno.contexto && diseno.contexto.fondo) || {};
  const motivo = f.motivo || e.motivo;
  if (!motivo || !TODOS.some((m) => m.id === motivo)) return null;
  return {
    motivo,
    paleta: f.paleta || e.paleta,
    liso: (f.liso ?? e.liso) | 0,
    lamina: (f.lamina ?? e.lamina) !== false,
    clave: `${String(diseno.nombre || '').trim().toLowerCase()}|${motivo}|${e.variacion | 0}`
  };
}

// `vista` es el ancho en píxeles de pantalla que tenía la portada en la mesa; `anchoPx`, el
// ancho del lienzo que se quiere (el fondo de imprenta mide FONDO_PX.ancho)
function pintar(arte, { vista = ANCHO_HABITUAL, anchoPx = FONDO_PX.ancho, lamina = arte.lamina, enBlanco = false } = {}) {
  const lienzo = document.createElement('canvas');
  const ancho = (vista * (PAGINA.ancho + PAGINA.sangre * 2)) / PAGINA.ancho;
  const alto = ancho * proporcion;
  const dpr = anchoPx / ancho;
  lienzo.width = Math.round(ancho * dpr);
  lienzo.height = Math.round(alto * dpr);
  const L = new Lienzo(lienzo);
  L.w = ancho; L.h = alto; L.dpr = dpr;
  if (enBlanco) L.filtro = () => BLANCO;
  L.fijar({ motivo: arte.motivo, paleta: arte.paleta, clave: arte.clave, lamina }, true);
  L.liso = arte.liso;
  L.t = 4;
  L.pintar();
  return lienzo;
}

function reducir(origen, ancho) {
  const c = document.createElement('canvas');
  c.width = ancho;
  c.height = Math.round(ancho * proporcion);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(origen, 0, 0, c.width, c.height);
  return c;
}

// Píxeles de la miniatura. Lo que llega más grande que el lienzo de prueba pasa antes por ese
// tamaño, para que el fondo guardado y el repintado se reduzcan por el mismo camino.
function miniatura(origen) {
  const ancho = origen.width;
  const medio = ancho > ANCHO_PRUEBA ? reducir(origen, ANCHO_PRUEBA) : origen;
  const c = reducir(medio, MINIATURA);
  return c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
}

function diferencia(a, b) {
  let suma = 0;
  for (let i = 0; i < a.length; i += 4) suma += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  return suma / ((a.length / 4) * 3);
}

async function imagenDe(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Busca con qué ancho de pantalla se pintó el fondo guardado. Devuelve
 * { vista, diferencia, coincide } o, sin fondo con el que comparar, { vista, coincide: null }.
 */
export async function registrarArte(arte, fondoBlob) {
  if (!(fondoBlob instanceof Blob)) return { vista: ANCHO_HABITUAL, diferencia: null, coincide: null };
  let guardado;
  try {
    // El navegador reduce una imagen y un lienzo con filtros distintos. El fondo guardado se
    // copia primero a un lienzo, píxel a píxel, para reducirlo igual que el repintado.
    const img = await imagenDe(fondoBlob);
    const pleno = document.createElement('canvas');
    pleno.width = img.naturalWidth;
    pleno.height = img.naturalHeight;
    pleno.getContext('2d').drawImage(img, 0, 0);
    guardado = miniatura(pleno);
  } catch {
    return { vista: ANCHO_HABITUAL, diferencia: null, coincide: null };
  }
  const medir = (vista) => diferencia(guardado, miniatura(pintar(arte, { vista, anchoPx: ANCHO_PRUEBA })));
  let mejor = { vista: ANCHO_HABITUAL, diferencia: medir(ANCHO_HABITUAL) };
  if (mejor.diferencia > TOLERANCIA) {
    // De 8 en 8 y luego de 1 en 1 alrededor del mejor
    for (let v = 160; v <= 1200; v += 8) { const d = medir(v); if (d < mejor.diferencia) mejor = { vista: v, diferencia: d }; }
    const centro = mejor.vista;
    for (let v = Math.max(120, centro - 8); v <= centro + 8; v++) { const d = medir(v); if (d < mejor.diferencia) mejor = { vista: v, diferencia: d }; }
  }
  return { vista: mejor.vista, diferencia: +mejor.diferencia.toFixed(2), coincide: mejor.diferencia <= TOLERANCIA };
}

/** El fondo de la portada a tamaño de imprenta (con su sangre), repintado. */
export const repintarArte = (arte, vista) => pintar(arte, { vista });

/**
 * Máscara de la lámina del arte: un lienzo del tamaño del fondo de imprenta con negro opaco
 * donde el motor pinta oro y transparente en todo lo demás. null si el arte no lleva lámina.
 * Se pinta dos veces con todos los colores en blanco, una con lámina y otra sin ella: lo que
 * cambia entre las dos es justo lo que va en oro, ya recortado por lo que el dibujo le pone encima.
 */
export function mascaraDelArte(arte, vista) {
  if (!arte || !arte.lamina || arte.motivo === 'liso') return null;
  const con = pintar(arte, { vista, lamina: true, enBlanco: true });
  const sin = pintar(arte, { vista, lamina: false, enBlanco: true });
  const g = con.getContext('2d', { willReadFrequently: true });
  const a = g.getImageData(0, 0, con.width, con.height);
  const b = sin.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sin.width, sin.height).data;
  const p = a.data;
  let negros = 0;
  // El oro del motor siempre lleva poco azul; el blanco, todo
  for (let i = 0; i < p.length; i += 4) {
    const oro = b[i + 2] - p[i + 2] > 28;
    p[i] = 0; p[i + 1] = 0; p[i + 2] = 0; p[i + 3] = oro ? 255 : 0;
    if (oro) negros++;
  }
  if (!negros) return null;
  g.putImageData(a, 0, 0);
  return con;
}
