// Medidas físicas de portada y pliegos interiores que comparten la mesa de trabajo y /avanzado.

import datosAgenda from '../../contenido/agenda.json';

const ANCHO_HOJA = Number(datosAgenda.anchoMm) || 148;
const ALTO_HOJA = Number(datosAgenda.altoMm) || 210;
const SANGRE_HOJA = Number(datosAgenda.sangreMm) || 3;

export const PT_POR_MM = 72 / 25.4;
export const PAGINA = { ancho: ANCHO_HOJA, alto: ALTO_HOJA, sangre: SANGRE_HOJA, margen: 12 }; // milímetros
export const PLIEGO = { ancho: ANCHO_HOJA * 2, alto: ALTO_HOJA, sangre: SANGRE_HOJA, margen: 10 }; // milímetros

export const mm = (v) => +(v * PT_POR_MM).toFixed(3);

// En puntos tipográficos (unidad nativa del motor de maquetación)
export const ANCHO_PT = mm(PAGINA.ancho);
export const ALTO_PT = mm(PAGINA.alto);
export const SANGRE_PT = mm(PAGINA.sangre);
export const MARGEN_PT = mm(PAGINA.margen);

export const ANCHO_PLIEGO_PT = mm(PLIEGO.ancho);
export const ALTO_PLIEGO_PT = mm(PLIEGO.alto);
export const MARGEN_PLIEGO_PT = mm(PLIEGO.margen);
export const ESCALA_300_PPP = +(300 / 72).toFixed(4);

// Fondo de la portada con sangre incluida a 300 píxeles por pulgada
export const FONDO_PX = {
  ancho: Math.round(((PAGINA.ancho + PAGINA.sangre * 2) / 25.4) * 300),
  alto: Math.round(((PAGINA.alto + PAGINA.sangre * 2) / 25.4) * 300)
};

export const PLIEGO_PX = {
  ancho: Math.round((PLIEGO.ancho / 25.4) * 300),
  alto: Math.round((PLIEGO.alto / 25.4) * 300),
  anchoConSangre: Math.round(((PLIEGO.ancho + PLIEGO.sangre * 2) / 25.4) * 300),
  altoConSangre: Math.round(((PLIEGO.alto + PLIEGO.sangre * 2) / 25.4) * 300)
};

const NOMBRES_MES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const ETIQUETAS_BASE = {
  portada: `Portada (${PAGINA.ancho} × ${PAGINA.alto} mm)`,
  paginas: `Semana · pliego (${PLIEGO.ancho} × ${PLIEGO.alto} mm)`,
  mes: `Mes · pliego (${PLIEGO.ancho} × ${PLIEGO.alto} mm)`,
  dia: `Día · pliego (${PLIEGO.ancho} × ${PLIEGO.alto} mm)`,
  notas: `Notas · pliego (${PLIEGO.ancho} × ${PLIEGO.alto} mm)`
};

export function etiquetaSeccion(seccion) {
  if (ETIQUETAS_BASE[seccion]) return ETIQUETAS_BASE[seccion];
  const m = /^m([0-9]|1[01])$/.exec(String(seccion || ''));
  if (m) return `${NOMBRES_MES[Number(m[1])]} ${datosAgenda.anio || 2027} (${PLIEGO.ancho} × ${PLIEGO.alto} mm)`;
  return ETIQUETAS_BASE.portada;
}

export function nombreCortoSeccion(seccion) {
  if (seccion === 'portada') return 'Portada';
  if (seccion === 'paginas') return 'Semana';
  if (seccion === 'mes') return 'Mes';
  if (seccion === 'dia') return 'Día';
  if (seccion === 'notas') return 'Notas';
  const m = /^m([0-9]|1[01])$/.exec(String(seccion || ''));
  if (m) return `${NOMBRES_MES[Number(m[1])]} ${datosAgenda.anio || 2027}`;
  return 'Portada';
}

export function superficieBaseDeSeccion(seccion) {
  if (seccion === 'portada') return 'portada';
  if (seccion === 'paginas' || seccion === 'dia' || seccion === 'notas' || seccion === 'mes') return seccion;
  if (/^m(?:[0-9]|1[01])$/.test(String(seccion || ''))) return 'mes';
  return 'portada';
}

export function medidasSeccion(seccion = 'portada') {
  const esPortada = seccion === 'portada';
  const base = esPortada ? PAGINA : PLIEGO;
  return {
    seccion,
    esPortada,
    superficie: superficieBaseDeSeccion(seccion),
    anchoMm: base.ancho,
    altoMm: base.alto,
    sangreMm: base.sangre,
    margenMm: base.margen,
    anchoPt: mm(base.ancho),
    altoPt: mm(base.alto),
    sangrePt: mm(base.sangre),
    margenPt: mm(base.margen),
    escala300: ESCALA_300_PPP,
    etiqueta: etiquetaSeccion(seccion),
    nombreCorto: nombreCortoSeccion(seccion)
  };
}
