// Lo que la bandeja necesita para ordenar y buscar entre las plantillas: las familias
// (src/contenido/familias-plantillas.json, que juntan colecciones) y el texto por el que se busca.
// No toca el DOM.
import datos from '../../contenido/familias-plantillas.json';

export const FAMILIA_TODAS = 'todas';
const OTRAS = { id: 'otras', nombre: 'Más', colecciones: [] };
const deColeccion = new Map(datos.flatMap((f) => f.colecciones.map((c) => [c, f.id])));

/** Id de la familia de una colección; las que nadie ha colocado van a «Más». */
export const familiaDe = (coleccion) => deColeccion.get(coleccion) || OTRAS.id;

/** Familias que tienen alguna plantilla, en el orden del archivo. */
export function familiasCon(colecciones) {
  const usadas = new Set(colecciones.map(familiaDe));
  return [...datos, OTRAS].filter((f) => usadas.has(f.id)).map(({ id, nombre }) => ({ id, nombre }));
}

/** Sin tildes ni mayúsculas, para que «paramo» encuentre «Páramo». */
export const llano = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** ¿Están en el texto todas las palabras de la búsqueda? */
export function coincide(texto, busqueda) {
  return llano(busqueda).split(/\s+/).filter(Boolean).every((p) => texto.includes(p));
}
