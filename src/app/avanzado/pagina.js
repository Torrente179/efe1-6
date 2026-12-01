// Medidas de la portada que comparten la mesa de trabajo y el modo avanzado.
// La agenda es A5 vertical; la imprenta pide 3 mm de sangre.

export const PT_POR_MM = 72 / 25.4;
export const PAGINA = { ancho: 148, alto: 210, sangre: 3, margen: 12 }; // milímetros

export const mm = (v) => +(v * PT_POR_MM).toFixed(3);

// En puntos, que es la unidad del motor de maquetación
export const ANCHO_PT = mm(PAGINA.ancho);
export const ALTO_PT = mm(PAGINA.alto);
export const SANGRE_PT = mm(PAGINA.sangre);
export const MARGEN_PT = mm(PAGINA.margen);

// Fondo de la portada con la sangre incluida, a 300 píxeles por pulgada
export const FONDO_PX = {
  ancho: Math.round(((PAGINA.ancho + PAGINA.sangre * 2) / 25.4) * 300),
  alto: Math.round(((PAGINA.alto + PAGINA.sangre * 2) / 25.4) * 300)
};
