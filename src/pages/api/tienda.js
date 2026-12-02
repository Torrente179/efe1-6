// Lo que la página de pedido necesita saber antes de enseñar el formulario, incluyendo el
// importe autoritativo calculado con el catálogo de materiales.
import tienda from '../../contenido/tienda.json' with { type: 'json' };
import { CATALOGO_MATERIALES, normalizarMateriales } from '../../comun/materiales.js';
import { subidaDirectaDisponible, subidaDirectaLista } from '../../servidor/almacen.js';
import { pedidosDisponibles, modoPrueba } from '../../servidor/entorno.js';
import { proveedorDePago } from '../../servidor/pagos.js';
import { importe } from '../../servidor/pedidos.js';
import { json } from '../../servidor/respuestas.js';

export const prerender = false;

export async function GET({ url }) {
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
  // Solo para enseñar un precio orientativo: el del pedido lo calcula el servidor con el diseño
  const llevaOro = q ? q.get('llevaOro') === '1' || q.get('llevaOro') === 'true' : false;
  // Con el almacén en R2 los archivos suben directamente desde el navegador, y eso solo funciona
  // si el bucket acepta este origen (su CORS). null = no se pudo preguntar.
  const subidaDirecta = subidaDirectaDisponible();
  const subidaLista = subidaDirecta ? await subidaDirectaLista(url.origin) : null;

  return json({
    disponible: pedidosDisponibles(),
    prueba: modoPrueba(),
    subidaDirecta,
    subidaLista,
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
