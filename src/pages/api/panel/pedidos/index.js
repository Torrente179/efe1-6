// Lista de pedidos para el panel (requiere sesión)
import { GALLETA, sesionValida } from '../../../../servidor/seguridad.js';
import { listarPedidos } from '../../../../servidor/almacen.js';
import { json, fallo } from '../../../../servidor/respuestas.js';

export const prerender = false;

export async function GET({ cookies }) {
  if (!(await sesionValida(cookies.get(GALLETA)?.value))) return fallo(401, 'sesion', 'Entra al panel.');
  const pedidos = await listarPedidos();
  return json({
    pedidos: pedidos.map((p) => ({
      id: p.id, estado: p.estado, creado: p.creado, pagado: p.pagado, importe: p.importe,
      cliente: p.cliente.nombre, ciudad: p.envio.ciudad, departamento: p.envio.departamento,
      portada: p.diseno.portada, archivos: p.archivos.length, revisar: p.revisar ? p.revisar.motivo : ''
    }))
  });
}
