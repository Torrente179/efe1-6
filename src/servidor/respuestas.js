// Respuestas y lectura de peticiones comunes a las rutas /api

const CABECERAS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

export const json = (datos, estado = 200, cabeceras = {}) =>
  new Response(JSON.stringify(datos), { status: estado, headers: { ...CABECERAS, ...cabeceras } });

export const fallo = (estado, codigo, mensaje, extra = {}) => json({ error: codigo, mensaje, ...extra }, estado);

export const noDisponible = () => fallo(503, 'no-disponible', 'Este sitio todavía no recibe pedidos.');

// Respuesta para un resultado { error: 'codigo', … } según una tabla { codigo: [estado, mensaje] }
export function falloDe(tabla, resultado, extra = {}) {
  const [estado, mensaje] = tabla[resultado.error] || [500, 'No se pudo completar la operación.'];
  return fallo(estado, resultado.error, mensaje, extra);
}

// Lee el cuerpo sin pasar de `max` bytes. Devuelve null si es demasiado grande.
export async function leerBytes(request, max) {
  const anunciado = Number(request.headers.get('content-length') || 0);
  if (anunciado > max) return null;
  const bytes = new Uint8Array(await request.arrayBuffer());
  return bytes.byteLength > max ? null : bytes;
}

export async function leerJson(request, max = 64 * 1024) {
  const bytes = await leerBytes(request, max);
  if (!bytes) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

// Las peticiones que cambian algo tienen que venir de las páginas de este mismo sitio
export function mismoOrigen(request, url) {
  const origen = request.headers.get('origin');
  return !origen || origen === url.origin;
}
