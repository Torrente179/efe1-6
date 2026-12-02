// Redirige la descarga del binario WebAssembly (~95 MB) del modo avanzado a Cloudflare R2
// (0 bytes transferidos por la función del servidor), con respaldo al archivo local.

import { configR2 } from '../../servidor/entorno.js';
import { r2Activo, firmarUrlR2 } from '../../servidor/r2.js';

export const prerender = false;

export const CLAVE_MOTOR_WASM = 'motor-avanzado/a6b58c813537/designcraft-web_bg.wasm';
const RUTA_LOCAL_RESPALDO = '/motor-avanzado/designcraft-web_bg.wasm';

function resolverDestinoWasm() {
  const { wasmUrlPublica } = configR2();
  if (wasmUrlPublica) return wasmUrlPublica;
  if (r2Activo()) {
    try {
      return firmarUrlR2({
        metodo: 'GET',
        clave: CLAVE_MOTOR_WASM,
        expiraSegundos: 3600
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
      'Cache-Control': 'no-store'
    }
  });
}

export function HEAD() {
  return GET();
}
