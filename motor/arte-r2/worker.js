// Worker de Cloudflare que entrega las portadas del bucket de R2 a la web, sin firmas ni
// redirecciones: https://<dominio>/v1/<id de la obra>/<archivo>. Cada imagen queda guardada en el
// centro de datos de Cloudflare más cercano al visitante; al bucket solo se va la primera vez.
//
// El bucket también guarda los pedidos. Por eso aquí solo se leen los nombres de archivo de abajo,
// dentro de la carpeta de las obras: ninguna otra dirección llega al bucket.
//
// Enlaces que necesita (Settings → Bindings): ARTE = bucket de R2 «efe16».
const RUTA = /^\/v1\/([a-z0-9-]{3,48})\/(mini\.jpg|media\.webp|pantalla\.jpg|r-[0-9.]{1,6}_[0-9.]{1,6}_[0-9.]{1,6}_[0-9.]{1,6}\.webp)$/;
const CARPETA = 'paca/arte';

// Para cualquier origen: son imágenes públicas, y así la copia guardada vale también para leerla
// desde un canvas
const COMUNES = {
  'Access-Control-Allow-Origin': '*',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Timing-Allow-Origin': '*',
  'X-Content-Type-Options': 'nosniff'
};
const nada = (estado, segundos) => new Response(null, { status: estado, headers: { ...COMUNES, 'Cache-Control': `public, max-age=${segundos}` } });

export default {
  async fetch(peticion, env, ctx) {
    if (peticion.method !== 'GET' && peticion.method !== 'HEAD') return nada(405, 0);
    const { origin, pathname } = new URL(peticion.url);
    const partes = RUTA.exec(pathname);
    if (!partes) return nada(404, 300);

    // Sin la consulta: ?loquesea no puede llenar la caché de copias repetidas
    const clave = new Request(origin + pathname);
    const guardada = await caches.default.match(clave);
    if (guardada) return guardada;

    const objeto = await env.ARTE.get(`${CARPETA}/${partes[1]}/${partes[2]}`);
    if (!objeto) return nada(404, 300);
    const respuesta = new Response(objeto.body, {
      headers: {
        ...COMUNES,
        'Content-Type': pathname.endsWith('.webp') ? 'image/webp' : 'image/jpeg',
        'Content-Length': String(objeto.size),
        'Cache-Control': 'public, max-age=31536000, immutable',
        ETag: objeto.httpEtag
      }
    });
    ctx.waitUntil(caches.default.put(clave, respuesta.clone()));
    return respuesta;
  }
};
