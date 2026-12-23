// Obras del catálogo que se pueden ver en el editor pero todavía no se venden (`venta: false` en
// src/contenido/arte/*.json): por ejemplo, fotos tomadas dentro de parques nacionales, que piden un
// permiso de uso comercial. Un diseño que use alguna no se puede pedir; lo comprueban el navegador
// (página de pedido) y el servidor (al cerrar el pedido). Si se añade un archivo al catálogo,
// impórtalo también aquí.
import obras from '../contenido/arte/obras.json' with { type: 'json' };
import piezas from '../contenido/arte/piezas.json' with { type: 'json' };
import premium from '../contenido/arte/portadas-premium.json' with { type: 'json' };

const TODAS = [...obras, ...piezas, ...premium].filter((o) => o && typeof o.id === 'string');
// Una foto con la licencia pendiente nunca se vende, aunque alguien quite su `venta: false`
const SIN_VENTA = new Set(TODAS.filter((o) => o.venta === false || o.licenciaPendiente === true).map((o) => o.id));
const PENDIENTES = new Set(TODAS.filter((o) => o.licenciaPendiente === true).map((o) => o.id));

// Ids de obra de un elemento: la imagen, el relleno de un texto y las imágenes de una receta
function buscar(v, salida, nivel = 0) {
  if (!v || typeof v !== 'object' || nivel > 8) return;
  if (Array.isArray(v)) { for (const x of v) buscar(x, salida, nivel + 1); return; }
  if (typeof v.arte === 'string' && SIN_VENTA.has(v.arte)) salida.add(v.arte);
  for (const x of Object.values(v)) if (x && typeof x === 'object') buscar(x, salida, nivel + 1);
}

/** Ids de las obras sin venta que usa una lista de elementos (o cualquier estructura que los contenga). */
export function obrasSinVenta(elementos) {
  const salida = new Set();
  buscar(elementos, salida);
  return [...salida];
}

/** Lo mismo para un diseño completo: portada, contraportada, páginas y retoques. */
export function obrasSinVentaDiseno(diseno) {
  const m = (diseno && diseno.modelo) || {};
  return obrasSinVenta([m.portada, m.contraportada, m.paginas, m.mes, m.dia, m.notas, m.retoques]);
}

export const esSinVenta = (id) => SIN_VENTA.has(id);

/** ¿Es una foto de pago con la licencia pendiente (solo vista previa)? */
export const esLicenciaPendiente = (id) => PENDIENTES.has(id);
