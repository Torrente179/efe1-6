// Redirige la descarga del binario WebAssembly (~95 MB) del modo avanzado a Cloudflare R2
// (0 bytes transferidos por la función del servidor), con respaldo al archivo local.
//
// La página del motor comprueba la huella SHA-256 de lo que descarga contra motor.json, venga
// de donde venga, así que aquí solo se decide de dónde conviene traerlo.

// El mismo motor.json que acompaña al motor publicado: de él sale en qué carpeta del bucket está
// la copia (subir-r2.mjs la sube a motor-avanzado/<12 primeras cifras de la revisión>/).
import motor from '../../../public/motor-avanzado/motor.json' with { type: 'json' };
import { configR2 } from '../../servidor/entorno.js';
import { r2Activo, firmarUrlR2 } from '../../servidor/r2.js';

export const prerender = false;

const RUTA_LOCAL_RESPALDO = '/motor-avanzado/designcraft-web_bg.wasm';
const REVISION = /^[0-9a-f]{12,40}$/.test(String(motor.revision || '')) ? String(motor.revision).slice(0, 12) : '';
export const CLAVE_MOTOR_WASM = REVISION ? `motor-avanzado/${REVISION}/designcraft-web_bg.wasm` : '';

// Una dirección firmada lleva dentro la hora en que se firmó: firmando con la hora de cada
// visita saldría una dirección distinta cada vez y el navegador volvería a bajar los 95 MB.
// Por eso se firma con la hora del principio de una ventana: todas las visitas de esa ventana
// reciben la misma dirección y el navegador reutiliza lo que ya tiene. La dirección vale dos
// ventanas, así que a quien la recibe le queda siempre, como poco, una entera.
const VENTANA_S = 6 * 3600;
const VALIDEZ_S = 2 * VENTANA_S;

function resolverDestinoWasm() {
  const { wasmUrlPublica } = configR2();
  if (wasmUrlPublica) return wasmUrlPublica;
  if (CLAVE_MOTOR_WASM && r2Activo()) {
    try {
      const ventana = VENTANA_S * 1000;
      return firmarUrlR2({
        metodo: 'GET',
        clave: CLAVE_MOTOR_WASM,
        expiraSegundos: VALIDEZ_S,
        desde: new Date(Math.floor(Date.now() / ventana) * ventana)
      });
    } catch {
      // Cae a la ruta local si faltan datos válidos de firma
    }
  }
  return RUTA_LOCAL_RESPALDO;
}

export function GET() {
  return new Response(null, {
    status: 302,
    headers: {
      Location: resolverDestinoWasm(),
      // La redirección no se guarda (es barata y así un despliegue nuevo se nota enseguida);
      // lo que el navegador guarda es el binario, bajo su dirección estable
      'Cache-Control': 'no-store'
    }
  });
}

export function HEAD() {
  return GET();
}
