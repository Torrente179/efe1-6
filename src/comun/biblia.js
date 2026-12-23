// Las versiones de la Biblia que se pueden poner en una agenda, con sus comillas y su crédito.
// Todas permiten imprimir y vender: lo explica public/biblia/LEEME.md.
import VERSIONES from '../contenido/biblia-versiones.json';

export { VERSIONES };

/** Los versículos de antes de que hubiera versiones no llevan ninguna: son de la Reina-Valera 1909 */
export const versionDe = (id) => VERSIONES.find((v) => v.id === id) || VERSIONES[0];

/** El texto de un elemento de tipo «versiculo» tal como se imprime, entre las comillas de su idioma */
export function entreComillas(el) {
  const [abre, cierra] = versionDe(el.version).comillas;
  return `${abre}${el.texto || ''}${cierra}`;
}

/**
 * Línea de créditos para la agenda impresa, con las versiones que usa. La Nueva Biblia Viva exige su aviso
 * completo en la página del título; las de dominio público van por cortesía.
 */
export function creditoBiblias(listas) {
  const ids = new Set();
  for (const lista of listas) for (const el of lista || []) if (el && el.tipo === 'versiculo' && !el.oculto) ids.add(versionDe(el.version).id);
  const usadas = VERSIONES.filter((v) => ids.has(v.id));
  const libres = usadas.filter((v) => !v.aviso).map((v) => v.nombre);
  return [libres.length ? `Textos bíblicos: ${libres.join(', ')} (dominio público).` : '', ...usadas.map((v) => v.aviso)].filter(Boolean).join(' ');
}

/**
 * Los versículos que lleva un diseño, en orden y sin repetir: la tapa, atrás, las páginas y sus retoques.
 * `propio` es el que viene con el motivo de la portada ({ cita, texto }), si lo trae.
 */
export function versiculosDe(modelo, propio = null) {
  const m = modelo || {};
  const listas = [m.portada, m.contraportada, m.paginas, m.mes, m.dia, m.notas, ...Object.values(m.retoques || {})];
  const vistos = new Map(propio && propio.cita ? [[propio.cita, { ref: propio.cita, texto: propio.texto }]] : []);
  for (const lista of listas) for (const el of Array.isArray(lista) ? lista : []) {
    if (el && el.tipo === 'versiculo' && !el.oculto && el.texto && !vistos.has(el.ref || el.texto)) vistos.set(el.ref || el.texto, el);
  }
  return [...vistos.values()];
}

/** Las citas en una línea que cabe en `largo` letras: «Juan 3:16, Salmo 23:1 y 2 más» */
export function resumirCitas(versiculos, largo = 80) {
  const citas = versiculos.map((v) => v.ref).filter(Boolean);
  for (let n = citas.length; n > 0; n--) {
    const faltan = citas.length - n;
    const linea = faltan ? `${citas.slice(0, n).join(', ')} y ${faltan} más` : citas.join(', ');
    if (linea.length <= largo) return linea;
  }
  return '';
}

/** El comienzo de un versículo, entre comillas, para los resúmenes: un pasaje largo se corta en una palabra */
export function muestraVersiculo(el, largo = 180) {
  const t = String(el.texto || '');
  return entreComillas({ ...el, texto: t.length > largo ? t.slice(0, t.lastIndexOf(' ', largo)).replace(/[\s,.;:]+$/, '') + '…' : t });
}
