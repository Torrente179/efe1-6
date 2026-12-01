// Configuración del servidor de pedidos. Todo sale de variables de entorno (ver .env.example).
//
// Sin configurar, el sitio no recibe pedidos: la página de pedido lo dice y las rutas /api
// responden 503. Así un despliegue no puede aceptar pedidos de mentira por descuido.

const leer = (nombre) => {
  const deProceso = typeof process !== 'undefined' && process.env ? process.env[nombre] : '';
  return String(deProceso || import.meta.env[nombre] || '').trim();
};

// PACA_MODO=prueba: pedidos guardados en una carpeta de este equipo, pago simulado y correos
// escritos en archivos. Es el único modo completo por ahora; sirve para probar, no para vender.
export const modoPrueba = () => leer('PACA_MODO') === 'prueba';

export const carpetaDatos = () => leer('PACA_DATOS') || '.datos';

// Frase de paso del panel privado. Con menos de 12 caracteres el panel queda desactivado.
export const clavePanel = () => {
  const c = leer('PACA_PANEL_CLAVE');
  return c.length >= 12 ? c : '';
};

// Adónde llega el aviso de cada pedido pagado
export const correoPedidos = () => leer('PACA_CORREO_PEDIDOS');

export const secretoConfigurado = () => leer('PACA_SECRETO');

// ¿Puede este servidor recibir pedidos ahora mismo?
export const pedidosDisponibles = () => modoPrueba();
