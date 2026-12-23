// Diseño con el que empieza quien llega por primera vez. Lo usan la página de inicio (que lo trae ya
// pintado en el HTML, LibroInicial.astro) y tres-pasos.js.

// Portada: el id de una plantilla de src/contenido/plantillas/
export const PORTADA_INICIAL = 'demo-cumbre';

// Parte física: sin elástico, que taparía la lámina de la portada, la cinta dorada y el lomo del
// color del fondo. Nada de esto cambia el precio.
export const MATERIA_INICIAL = { materiales: { papel: 'marfil', elastico: false, tonoDetalle: 'dorado' }, contra: 'fondo' };

// Nombre de muestra que lleva el libro hasta que el visitante escribe el suyo
export const NOMBRE_MUESTRA = 'Sara';
