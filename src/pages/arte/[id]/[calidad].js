// Imagen de una obra del catálogo (src/contenido/arte/obras.json): /arte/<id>/<calidad>.
//
// Nunca pasan los bytes por aquí (las funciones de Vercel no admiten cuerpos de más de 4,5 MB):
// se responde con una redirección. Si el almacén (R2) tiene la copia, a una dirección firmada del
// bucket; si no, a la imagen del museo.
//
// La dirección firmada lleva dentro la hora de la firma. Para que sea la misma toda la semana (y el
// navegador reutilice lo que ya bajó) se firma con el lunes a las 00:00 UTC y vale 7 días.
import { OBRAS, CALIDADES, claveR2, urlFuente, recorteDeClave } from '../../../comun/arte.js';
import { configR2 } from '../../../servidor/entorno.js';
import { r2Activo, r2Cabeza, firmarUrlR2, r2AceptaOrigen } from '../../../servidor/r2.js';

export const prerender = false;

const SEMANA_S = 7 * 24 * 3600;
const DIA_S = 24 * 3600;
const RECUERDO_MS = 10 * 60 * 1000;

// Si una copia está o no en el almacén se recuerda 10 minutos en esta instancia
const existencias = new Map();
async function enAlmacen(clave) {
  const ahora = Date.now();
  const sabido = existencias.get(clave);
  if (sabido && sabido.hasta > ahora) return sabido.existe;
  let existe = false;
  try {
    existe = !!(await r2Cabeza(clave));
  } catch {
    // Con el almacén caído se va al museo, y se vuelve a preguntar en un minuto
    existencias.set(clave, { existe: false, hasta: ahora + 60 * 1000 });
    return false;
  }
  if (existencias.size > 2000) existencias.clear();
  existencias.set(clave, { existe, hasta: ahora + RECUERDO_MS });
  return existe;
}

// Con ?cors=1 la imagen se va a leer desde un canvas (mosaico, trama, letras rellenas): solo se manda
// a R2 si su regla de CORS acepta el origen de la página; si no, al museo. Se recuerda 10 minutos.
const corsPorOrigen = new Map();
async function r2LeePara(origen) {
  const ahora = Date.now();
  const sabido = corsPorOrigen.get(origen);
  if (sabido && sabido.hasta > ahora) return sabido.vale;
  const vale = await r2AceptaOrigen(origen, { metodo: 'GET', cabeceras: [] }).catch(() => false);
  if (corsPorOrigen.size > 50) corsPorOrigen.clear();
  corsPorOrigen.set(origen, { vale, hasta: ahora + RECUERDO_MS });
  return vale;
}

// Lunes de esta semana a las 00:00 UTC
function inicioSemana(ahora = new Date()) {
  const dia = (ahora.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() - dia));
}

const cache = (segundos) => {
  const mitad = Math.max(0, Math.floor(segundos / 2));
  return { 'Cache-Control': `public, max-age=${mitad}`, 'Vercel-CDN-Cache-Control': `max-age=${mitad}` };
};

const noEncontrado = () => new Response('No existe esa imagen.', {
  status: 404,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', ...cache(600) }
});

// Con ?cors=1 la respuesta depende del origen de la página: se marca con Vary para que ninguna caché
// compartida dé a un origen la redirección decidida para otro
//
// La respuesta se guarda también en la red de Vercel, cerca de cada visitante: solo la primera
// petición de una zona despierta la función y pregunta a R2. El plazo se reparte a medias entre esa
// caché y el navegador, así la suma nunca pasa de lo que vale la firma.
const redirigir = (destino, segundos, porOrigen = false) => new Response(null, {
  status: 302,
  headers: {
    Location: destino,
    ...cache(segundos),
    'Referrer-Policy': 'no-referrer',
    ...(porOrigen ? { Vary: 'Origin' } : {})
  }
});

export async function GET({ params, request, url }) {
  const obra = typeof params.id === 'string' && Object.hasOwn(OBRAS, params.id) ? OBRAS[params.id] : null;
  const calidad = CALIDADES.includes(params.calidad) ? params.calidad : null;
  if (!obra || !calidad) return noEncontrado();
  // Una foto con la licencia pendiente solo existe como vista previa: ni original ni copia de imprenta
  if (obra.licenciaPendiente && (calidad === 'maestra' || calidad === 'impresion')) return noEncontrado();

  // «impresion» lleva la región en ?r=x_y_w_h
  const recorte = calidad === 'impresion' ? recorteDeClave(url && url.searchParams.get('r')) : null;
  if (calidad === 'impresion' && !recorte) return noEncontrado();

  const paraCanvas = url && url.searchParams.has('cors');
  if (r2Activo()) {
    // Si el almacén aún no tiene la copia media, la de pantalla sirve mejor que el museo
    const candidatas = [claveR2(obra.id, calidad, recorte), ...(calidad === 'media' ? [claveR2(obra.id, 'pantalla')] : [])]
      .map((k) => `${configR2().prefijo}/${k}`);
    const origen = (request && request.headers.get('origin')) || (url && url.origin) || '';
    let clave = '';
    for (const k of candidatas) if (await enAlmacen(k)) { clave = k; break; }
    if (clave && (!paraCanvas || (origen && await r2LeePara(origen)))) {
      try {
        const desde = inicioSemana();
        const url = firmarUrlR2({
          metodo: 'GET', clave, expiraSegundos: SEMANA_S, desde,
          // Para canvas, otra dirección: si fuera la misma, el navegador reutilizaría la copia que guardó
          // sin permiso de CORS (R2 no la marca con Vary) y la lectura fallaría
          consulta: paraCanvas ? [['x-id', 'GetObject']] : []
        });
        // La redirección no se guarda más allá de lo que le queda a la firma (con una hora de margen)
        const quedan = (desde.getTime() + SEMANA_S * 1000 - Date.now()) / 1000 - 3600;
        return redirigir(url, Math.min(2 * DIA_S, quedan), paraCanvas);
      } catch {
        // Sin datos de firma válidos se cae al museo
      }
    }
  }
  // La copia de una región solo existe en el almacén: sin ella, el editor se queda con la que ya tiene
  if (calidad === 'impresion') return noEncontrado();
  const destino = urlFuente(obra, calidad);
  return destino ? redirigir(destino, paraCanvas ? 1200 : 7200, paraCanvas) : noEncontrado();
}

export function HEAD(contexto) {
  return GET(contexto);
}
