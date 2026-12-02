// Lo que la página de pedido necesita saber antes de enseñar el formulario, incluyendo el
// importe autoritativo calculado con el catálogo de materiales.
import tienda from '../../contenido/tienda.json';
import { CATALOGO_MATERIALES, normalizarMateriales } from '../../comun/materiales.js';
import { subidaDirectaDisponible } from '../../servidor/almacen.js';
import { pedidosDisponibles, modoPrueba } from '../../servidor/entorno.js';
import { proveedorDePago } from '../../servidor/pagos.js';
import { importe } from '../../servidor/pedidos.js';
import { json } from '../../servidor/respuestas.js';

export const prerender = false;

export function GET({ url }) {
  const proveedor = proveedorDePago();
  const q = url?.searchParams;
  const hayConsultaMaterial = q && (q.has('encuadernacion') || q.has('acabado') || q.has('papel') || q.has('estampado'));
  const materiales = hayConsultaMaterial
    ? normalizarMateriales({
        encuadernacion: q.get('encuadernacion') || undefined,
        anillo: q.get('anillo') || undefined,
        acabado: q.get('acabado') || undefined,
        tonoCubierta: q.get('tonoCubierta') || undefined,
        estampado: q.get('estampado') || undefined,
        papel: q.get('papel') || undefined
      })
    : null;
  const llevaOro = q ? q.get('llevaOro') === '1' || q.get('llevaOro') === 'true' : false;

  return json({
    disponible: pedidosDisponibles(),
    prueba: modoPrueba(),
    subidaDirecta: subidaDirectaDisponible(),
    pago: proveedor ? proveedor.id : null,
    pais: tienda.pais,
    moneda: tienda.moneda || 'COP',
    envioIncluido: tienda.envioIncluido !== false,
    precioFijo: typeof tienda.precio === 'number' && tienda.precio > 0 ? Math.round(tienda.precio) : null,
    importe: importe(materiales, llevaOro),
    catalogoMateriales: CATALOGO_MATERIALES,
    politicaDatos: typeof tienda.politicaDatos === 'string' ? tienda.politicaDatos : ''
  });
}
