// Estado de la parte física de la agenda, compartido por la mesa de trabajo, el libro 3D,
// el resumen y el pedido. Una sola fuente: quien cambia algo llama a `fijar` y los demás se
// enteran con `alCambiar`. Se guarda en este navegador.
//
//   materiales  objeto normalizado del catálogo (src/comun/materiales.js):
//               { encuadernacion, anillo, acabado, tonoCubierta, estampado, papel, cinta, elastico, tonoDetalle }
//   lomo        texto del lomo; '' = automático («nombre · 2027»)
//   contra      color de la contraportada y del lomo: ficha de la paleta ('tono0'…'tono4', 'fondo' o
//               'acento') o un color propio #rrggbb
import {
  CATALOGO_MATERIALES, normalizarMateriales, calcularImporte, calcularGeometria, infoMateriales, esCubiertaEstampada
} from '../../comun/materiales.js';

import { componerAgenda } from '../imprenta/componer.js';
import ajustesAgenda from '../../contenido/agenda.json';

const ALMACEN = 'paca-materia-v1';
const FICHAS_CONTRA = ['tono0', 'tono1', 'tono2', 'tono3', 'tono4', 'fondo', 'acento'];
const limpiarLomo = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
const fichaContra = (v) => (FICHAS_CONTRA.includes(v) ? v : typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : 'tono4');

function leerGuardado() {
  try {
    const g = JSON.parse(localStorage.getItem(ALMACEN) || 'null');
    if (g && typeof g === 'object') return g;
  } catch { /* sin almacenamiento: se empieza de cero */ }
  return {};
}

const inicial = leerGuardado();
let guardado = !!inicial.materiales;
const estado = {
  // Sin nada guardado se parte de lo que no suma al precio: papel marfil
  materiales: normalizarMateriales({ papel: 'marfil', ...(inicial.materiales || {}) }),
  lomo: limpiarLomo(inicial.lomo),
  contra: fichaContra(inicial.contra)
};
const oyentes = new Set();
const ORO = 'linear-gradient(118deg, #a8771f 0%, #d2a03a 26%, #fff2be 50%, #dcae45 72%, #946618 100%)';
const PLATA = 'linear-gradient(118deg, #868c95 0%, #c3c8d0 26%, #ffffff 50%, #cfd4dc 72%, #7b818a 100%)';
// Mezcla dos colores #rrggbb: t = 0 da el primero, t = 1 el segundo
export function mezclarHex(a, b, t) {
  const n = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
  const [x, y] = [n(a), n(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const copia = () => ({ materiales: { ...estado.materiales }, lomo: estado.lomo, contra: estado.contra });
const firma = () => JSON.stringify(estado);

function guardar() {
  guardado = true;
  try { localStorage.setItem(ALMACEN, firma()); } catch { /* lleno o bloqueado: sigue en memoria */ }
}

export const materia = {
  catalogo: CATALOGO_MATERIALES,

  /** Copia del estado completo: { materiales, lomo, contra }. */
  leer: copia,
  materiales: () => ({ ...estado.materiales }),
  lomo: () => estado.lomo,
  contra: () => estado.contra,

  /**
   * Cambia una parte del estado: fijar({ materiales: { papel: 'marfil' } }), fijar({ lomo: 'Ana' }).
   * Devuelve true si algo cambió. `origen` llega a los oyentes para que quien cambió no se repinte dos veces.
   */
  fijar(cambios = {}, origen = '') {
    const antes = firma();
    if (cambios.materiales && typeof cambios.materiales === 'object') {
      estado.materiales = normalizarMateriales({ ...estado.materiales, ...cambios.materiales });
    }
    if ('lomo' in cambios) estado.lomo = limpiarLomo(cambios.lomo);
    if ('contra' in cambios) estado.contra = fichaContra(cambios.contra);
    if (firma() === antes) return false;
    guardar();
    const foto = copia();
    for (const fn of [...oyentes]) { try { fn(foto, origen); } catch (e) { console.error('[materia]', e); } }
    return true;
  },

  /** Sustituye el estado entero (deshacer, cargar un diseño). Avisa igual que `fijar`. */
  reponer(foto, origen = '') {
    const f = foto && typeof foto === 'object' ? foto : {};
    return materia.fijar({ materiales: normalizarMateriales(f.materiales), lomo: f.lomo ?? '', contra: f.contra }, origen);
  },

  /**
   * Materiales del diseño de inicio, para quien no ha elegido ninguno. No avisa ni guarda nada: se
   * llama en el arranque, antes de pintar.
   */
  partirDe(foto) {
    if (guardado) return;
    estado.materiales = normalizarMateriales(foto.materiales);
    estado.contra = fichaContra(foto.contra);
  },
  /** Guarda los materiales junto con la portada, aunque sean todavía los de inicio. */
  asegurar() { if (!guardado) guardar(); },

  /** Suscribe fn(estado, origen). Devuelve la función que la quita. */
  alCambiar(fn) { oyentes.add(fn); return () => oyentes.delete(fn); },

  /** { moneda, base, suplementos: [{ id, nombre, valor }], total, envioIncluido } */
  importe: (llevaOro = false) => calcularImporte(estado.materiales, llevaOro),
  info: () => infoMateriales(estado.materiales),
  geometria: (paginas = 144) => calcularGeometria(estado.materiales, paginas),
  /** Páginas que tendrá la agenda con esta encuadernación (144 las cosidas, 142 la de argolla): la misma cuenta que la imprenta. */
  paginas() {
    const multiplo = calcularGeometria(estado.materiales).multiploPaginas;
    return componerAgenda({ modelo: { mes: [], paginas: [], notas: [] } }, { ...ajustesAgenda, multiploDePaginas: multiplo }).resumen.total;
  },
  /** true si la tapa es de tela o cuero: no se imprime arte, el diseño va estampado. */
  estampada: () => esCubiertaEstampada(estado.materiales),

  /**
   * Estampado vigente cuando la tapa es de tela o cuero, o null si la tapa va impresa:
   * { tipo: 'oro'|'plata'|'blanco'|'relieve', base, plano, degradado?, seco }. `base` es el color del material
   * y `seco`, el que toma lo que va grabado en seco (los elementos con `seco: true`).
   * Todo el diseño de la portada toma ese color: sobre tela y cuero no se imprimen colores.
   */
  estampa() {
    if (!esCubiertaEstampada(estado.materiales)) return null;
    const base = infoMateriales(estado.materiales).colorCubiertaHex || '#1b263b';
    const tipo = estado.materiales.estampado, seco = mezclarHex(base, '#000000', 0.36);
    if (tipo === 'oro') return { tipo, base, plano: '#c9993a', degradado: ORO, seco };
    if (tipo === 'plata') return { tipo, base, plano: '#c4c9d1', degradado: PLATA, seco };
    if (tipo === 'blanco') return { tipo, base, plano: '#f5f2eb', seco };
    return { tipo: 'relieve', base, plano: seco, seco };
  },

  /** Lo que el pedido debe llevar dentro del diseño. */
  paraPedido: copia
};
