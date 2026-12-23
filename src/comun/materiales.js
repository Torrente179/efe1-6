// Catálogo físico de materiales, geometría 1:1 en milímetros y cálculo de precio en COP.

import datosMateriales from '../contenido/materiales.json' with { type: 'json' };
import datosAgenda from '../contenido/agenda.json' with { type: 'json' };
import datosTienda from '../contenido/tienda.json' with { type: 'json' };

function indexarLista(lista) {
  const copia = Array.isArray(lista) ? lista.map((item) => ({ ...item })) : [];
  for (const item of copia) {
    if (item && typeof item.id === 'string' && !(item.id in copia)) {
      Object.defineProperty(copia, item.id, { value: item, enumerable: false });
    }
    if (Array.isArray(item?.tonos)) item.tonos = indexarLista(item.tonos);
    if (Array.isArray(item?.anillos)) item.anillos = indexarLista(item.anillos);
  }
  return copia;
}

const encuadernaciones = indexarLista(datosMateriales.encuadernaciones);
const acabados = indexarLista(datosMateriales.acabados);
const estampados = indexarLista(datosMateriales.estampados);
const papeles = indexarLista(datosMateriales.papeles);
const anillos = indexarLista(datosMateriales.anillos || encuadernaciones.find((e) => e.id === 'argolla')?.anillos || []);
const tonosDetalle = indexarLista(datosMateriales.detalles?.tonosDetalle || []);

export const CATALOGO_MATERIALES = {
  encuadernaciones,
  acabados,
  estampados,
  papeles,
  anillos,
  detalles: {
    ...datosMateriales.detalles,
    tonosDetalle,
    estampados
  }
};

const porId = (lista, id, respaldo) => lista.find((x) => x.id === id) || lista.find((x) => x.id === respaldo) || lista[0];

const TODOS_TONOS_CUBIERTA = acabados.flatMap((a) => a.tonos || []);

export function esCubiertaEstampada(materiales) {
  const acabado = typeof materiales === 'string' ? materiales : materiales?.acabado;
  const obj = acabados.find((a) => a.id === acabado);
  return obj ? !obj.admiteFondoArte : (acabado === 'tela' || acabado === 'cuero');
}

export function normalizarMateriales(entrada) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const encObj = porId(encuadernaciones, e.encuadernacion, 'libro');
  const anilloObj = porId(anillos, e.anillo, 'laton');
  const acabadoObj = porId(acabados, e.acabado, 'mate');
  const estampadoObj = porId(estampados, e.estampado, 'oro');
  const papelObj = porId(papeles, e.papel, 'blanco');
  const detalleObj = porId(tonosDetalle, e.tonoDetalle, 'auto');

  let tonoCubierta = 'medianoche';
  if (Array.isArray(acabadoObj.tonos) && acabadoObj.tonos.length > 0) {
    tonoCubierta = (acabadoObj.tonos.find((t) => t.id === e.tonoCubierta) || acabadoObj.tonos[0]).id;
  } else if (typeof e.tonoCubierta === 'string' && TODOS_TONOS_CUBIERTA.some((t) => t.id === e.tonoCubierta)) {
    tonoCubierta = e.tonoCubierta;
  }

  const cinta = encObj.admiteCinta === false
    ? false
    : (typeof e.cinta === 'boolean' ? e.cinta : (datosMateriales.detalles?.cinta?.porDefecto ?? true));
  const elastico = encObj.admiteElastico === false
    ? false
    : (typeof e.elastico === 'boolean' ? e.elastico : (datosMateriales.detalles?.elastico?.porDefecto ?? true));

  return {
    encuadernacion: encObj.id,
    anillo: anilloObj.id,
    acabado: acabadoObj.id,
    tonoCubierta,
    estampado: estampadoObj.id,
    papel: papelObj.id,
    cinta,
    elastico,
    tonoDetalle: detalleObj.id
  };
}

export function calcularGeometria(materiales, totalPaginas = 144) {
  const mat = normalizarMateriales(materiales);
  const encObj = porId(encuadernaciones, mat.encuadernacion, 'libro');
  const papelObj = porId(papeles, mat.papel, 'blanco');

  const anchoMm = Number(datosAgenda.anchoMm) || 148;
  const altoMm = Number(datosAgenda.altoMm) || 210;
  const sangreMm = Number(datosAgenda.sangreMm) || 3;
  const multiploPaginas = Number(encObj.multiploPaginas) || 16;

  const pedidoPaginas = Number.isFinite(Number(totalPaginas)) && Number(totalPaginas) > 0 ? Math.round(Number(totalPaginas)) : 144;
  const paginasAjustadas = Math.max(multiploPaginas, Math.ceil(pedidoPaginas / multiploPaginas) * multiploPaginas);
  const hojas = Math.ceil(paginasAjustadas / 2);

  const factor = mat.encuadernacion === 'argolla' ? 1 : 1.08;
  const tacoMm = +(hojas * papelObj.calibreMm * factor + 0.6).toFixed(1);
  const cartonMm = Number(encObj.cartonMm) || 0;
  const tieneLomo = !!encObj.tieneLomo;
  const lomoMm = mat.encuadernacion === 'argolla'
    ? +(tacoMm + 4.5).toFixed(1)
    : +(tacoMm + cartonMm * 2).toFixed(1);
  const cejaMm = Number(encObj.cejaMm) || 0;
  const bisagraMm = Number(encObj.bisagraMm) || 0;
  const radioMm = Number(encObj.radioMm) || 0;
  const perforacionMm = Number(encObj.perforacionMm) || 0;
  const margenCentroMm = Number(encObj.margenCentroMm) || 6;
  const vueltaMm = 18;

  const anchoTapaMm = anchoMm + cejaMm;
  const altoTapaMm = altoMm + cejaMm * 2;
  const anchoCubiertaExtendidaMm = tieneLomo
    ? +(anchoTapaMm * 2 + bisagraMm * 2 + lomoMm + vueltaMm * 2).toFixed(1)
    : +(anchoTapaMm + sangreMm * 2).toFixed(1);
  const altoCubiertaExtendidaMm = tieneLomo
    ? +(altoTapaMm + vueltaMm * 2).toFixed(1)
    : +(altoTapaMm + sangreMm * 2).toFixed(1);

  return {
    anchoMm,
    altoMm,
    sangreMm,
    hojas,
    totalPaginas: paginasAjustadas,
    tacoMm,
    cartonMm,
    lomoMm,
    tieneLomo,
    cejaMm,
    bisagraMm,
    radioMm,
    perforacionMm,
    margenCentroMm,
    multiploPaginas,
    vueltaMm,
    anchoCubiertaExtendidaMm,
    altoCubiertaExtendidaMm
  };
}


// ¿Lleva lámina dorada la portada o la contraportada de este diseño? (suma al precio, una sola vez)
//
// Usa los mismos criterios que la página de imprenta al sacar la máscara de lámina
// (src/app/imprenta/imprenta.js y oro-arte.js): se cobra lo que se estampa y nada más.
//
// `portadaAvanzadaVerificada` dice si quien llama ha comprobado que la portada del modo avanzado
// existe de verdad:
//   true / false  el servidor, después de mirar el almacén. Con false, que el diseño diga venir
//                 del modo avanzado no cuenta: ese dato lo escribe el navegador y, si bastara,
//                 serviría para no pagar la lámina.
//   null          (por defecto) no se puede comprobar: se cree al diseño. Solo vale para enseñar
//                 un precio orientativo en el navegador, nunca para cobrar.
export function disenoLlevaOro(diseno, { portadaAvanzadaVerificada = null } = {}) {
  if (!diseno || typeof diseno !== 'object') return false;
  const mat = normalizarMateriales(diseno.materiales || diseno.estado?.materiales);

  // Tapa de tela o cuero: no se imprime, va estampada, y el oro es el del estampado elegido
  if (esCubiertaEstampada(mat)) {
    return mat.estampado === 'oro';
  }

  // Va en lámina lo que es entero de oro: un elemento de color oro sin segundo color, o un borde
  // de oro con grosor. Un degradado (cualquier `color2`) se imprime con las demás tintas.
  const enLamina = (el) => !!el && typeof el === 'object' && !el.oculto &&
    ((el.color === 'oro' && !el.color2) || (!!el.borde && el.borde.g > 0 && el.borde.color === 'oro'));
  // La contraportada se hace siempre en la mesa, también cuando la portada viene del modo avanzado
  if (Array.isArray(diseno.modelo?.contraportada) && diseno.modelo.contraportada.some(enLamina)) return true;

  // Portada del modo avanzado: llega como imagen y no lleva lámina. Lo que quede en la portada
  // de la mesa (sus elementos, su fondo) ya no es lo que se fabrica y no se cobra. Solo hay una
  // forma de serlo, la misma que mira la imprenta: `portada.origen === 'avanzado'`.
  const diceAvanzado = diseno.portada?.origen === 'avanzado';
  const esAvanzado = portadaAvanzadaVerificada === null ? diceAvanzado : (diceAvanzado && portadaAvanzadaVerificada === true);
  if (esAvanzado) return false;

  const portada = Array.isArray(diseno.modelo?.portada)
    ? diseno.modelo.portada
    : (Array.isArray(diseno.portada) ? diseno.portada : []);
  if (portada.some(enLamina)) return true;

  // El arte del fondo lleva su parte en oro salvo que sea liso o se le haya quitado la lámina.
  // Cada dato se toma del fondo del diseño y, si ahí no está, del estado: un fondo vacío no tapa
  // lo que dice el estado.
  const f = diseno.contexto?.fondo && typeof diseno.contexto.fondo === 'object' ? diseno.contexto.fondo : {};
  const e = diseno.estado && typeof diseno.estado === 'object' ? diseno.estado : {};
  const motivo = f.motivo || e.motivo;
  const lamina = (f.lamina ?? e.lamina) !== false;
  return !!motivo && motivo !== 'liso' && lamina;
}

export function calcularImporte(materiales, llevaOro = false, tiendaOpcional = null) {
  const mat = normalizarMateriales(materiales);
  const encObj = porId(encuadernaciones, mat.encuadernacion, 'libro');
  const acabadoObj = porId(acabados, mat.acabado, 'mate');
  const papelObj = porId(papeles, mat.papel, 'blanco');
  const cfgTienda = tiendaOpcional && typeof tiendaOpcional === 'object' ? tiendaOpcional : datosTienda;

  const moneda = cfgTienda?.moneda || 'COP';
  const envioIncluido = cfgTienda?.envioIncluido !== false;
  const base = Math.round(Number(encObj.precioBase) || 119000);
  const suplementos = [];

  const agregar = (id, nombre, valor) => {
    const v = Math.round(Number(valor) || 0);
    if (v > 0) suplementos.push({ id, nombre, concepto: nombre, valor: v, precio: v });
  };

  agregar(acabadoObj.id, acabadoObj.nombre, acabadoObj.suplemento);
  agregar(papelObj.id, papelObj.nombre, papelObj.suplemento);

  const valorOro = Number(datosMateriales.detalles?.laminaDorada?.suplemento) || 14000;
  if (llevaOro && !esCubiertaEstampada(mat)) {
    agregar('laminaDorada', datosMateriales.detalles?.laminaDorada?.nombre || 'Lámina dorada', valorOro);
  }

  const sumaSuplementos = suplementos.reduce((acc, s) => acc + s.valor, 0);
  const precioFijo = typeof cfgTienda?.precio === 'number' && cfgTienda.precio > 0 ? Math.round(cfgTienda.precio) : null;
  const total = precioFijo ?? (base + sumaSuplementos);

  return {
    moneda,
    base,
    suplementos,
    total,
    envioIncluido
  };
}

export function infoMateriales(materiales) {
  const mat = normalizarMateriales(materiales);
  const encuadernacionObj = porId(encuadernaciones, mat.encuadernacion, 'libro');
  const acabadoObj = porId(acabados, mat.acabado, 'mate');
  const papelObj = porId(papeles, mat.papel, 'blanco');
  const anilloObj = porId(anillos, mat.anillo, 'laton');
  const estampadoObj = porId(estampados, mat.estampado, 'oro');
  const tonoDetalleObj = porId(tonosDetalle, mat.tonoDetalle, 'auto');

  const tonoCubiertaObj = Array.isArray(acabadoObj.tonos)
    ? (acabadoObj.tonos.find((t) => t.id === mat.tonoCubierta) || acabadoObj.tonos[0] || null)
    : null;
  const colorCubiertaHex = esCubiertaEstampada(mat) && tonoCubiertaObj ? tonoCubiertaObj.hex : null;

  const parteEnc = mat.encuadernacion === 'argolla'
    ? `${encuadernacionObj.nombreCorto || encuadernacionObj.nombre} (${anilloObj.nombre})`
    : (encuadernacionObj.nombreCorto || encuadernacionObj.nombre);

  const parteAcabado = esCubiertaEstampada(mat) && tonoCubiertaObj
    ? `${acabadoObj.nombreCorto || acabadoObj.nombre} ${tonoCubiertaObj.nombre} · ${estampadoObj.nombre}`
    : (acabadoObj.nombreCorto || acabadoObj.nombre);

  const partePapel = papelObj.nombreCorto || papelObj.nombre;
  const resumenCorto = `${parteEnc} · ${parteAcabado} · ${partePapel}`;

  return {
    materiales: mat,
    encuadernacionObj,
    acabadoObj,
    papelObj,
    anilloObj,
    tonoCubiertaObj,
    estampadoObj,
    tonoDetalleObj,
    colorCubiertaHex,
    resumenCorto
  };
}

export function elementosDePliego(modelo, superficie, clave) {
  const base = clave && modelo?.baseOculta?.[clave]
    ? []
    : (Array.isArray(modelo?.[superficie]) ? modelo[superficie] : []);
  const extra = clave && Array.isArray(modelo?.retoques?.[clave])
    ? modelo.retoques[clave]
    : [];
  return [...base, ...extra];
}
