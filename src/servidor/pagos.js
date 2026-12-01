// Pasarela de pago. Cada proveedor es un objeto con la misma forma:
//   id                      nombre corto
//   iniciar(pedido, ficha, origen) → { tipo, url }   adónde va el cliente a pagar
// El aviso de pago de cada proveedor llega a su propia ruta en src/pages/api/pagos/ y termina
// llamando a marcarPagado() de pedidos.js.
//
// Por ahora solo existe el pago simulado, que funciona únicamente en modo de prueba.

import { modoPrueba } from './entorno.js';

const simulado = {
  id: 'simulado',
  // La ficha va detrás de # para que no llegue al servidor ni a sus registros
  iniciar: (pedido, ficha) => ({ tipo: 'simulado', url: `/pago-prueba#pedido=${pedido.id}&ficha=${ficha}` })
};

export const proveedorDePago = () => (modoPrueba() ? simulado : null);
