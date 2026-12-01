// Correos del pedido. En modo de prueba no se envía nada: cada correo se escribe en un archivo
// de la carpeta de datos. Para vender hay que conectar aquí un servicio de correo.

import { modoPrueba } from './entorno.js';
import { guardarCorreo } from './almacen.js';

export async function enviarCorreo({ para, asunto, texto }) {
  if (!modoPrueba()) throw new Error('No hay servicio de correo configurado');
  const archivo = await guardarCorreo(`Para: ${para}\nAsunto: ${asunto}\n\n${texto}\n`);
  return { medio: 'archivo', archivo };
}
