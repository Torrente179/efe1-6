// Intenta poner las reglas de CORS del bucket de R2 con las credenciales de .env y, si R2 no lo
// permite con ese token, enseña el JSON listo para pegar en el panel de Cloudflare.
// Uso:  node src/servidor/configurar-cors.mjs [https://dominio-del-sitio ...]
// No imprime claves ni secretos.

import { configR2 } from './entorno.js';
import { r2Activo, r2ConfigurarCors, r2AceptaOrigen } from './r2.js';
import { origenesCors, reglasCors, xmlCors, CABECERAS_SUBIDA } from './cors-r2.js';

const extra = process.argv.slice(2).map((a) => { try { return new URL(a).origin; } catch { return ''; } }).filter(Boolean);
const origenes = origenesCors(extra);
const reglas = reglasCors(origenes);

if (!r2Activo()) {
  console.error('Faltan las credenciales de R2 en el entorno (.env).');
  process.exit(1);
}

const { bucket } = configR2();
const comprobar = async () => {
  const filas = [];
  for (const origen of origenes) {
    const acepta = await r2AceptaOrigen(origen, { cabeceras: CABECERAS_SUBIDA.map((c) => c.toLowerCase()) }).catch(() => false);
    filas.push(`  ${acepta ? 'sí' : 'no'}  ${origen}`);
  }
  return filas.join('\n');
};

console.log(`Bucket «${bucket}». ¿Acepta hoy subidas directas desde cada origen?`);
console.log(await comprobar());

try {
  await r2ConfigurarCors(xmlCors(reglas));
  console.log('\nReglas de CORS guardadas por la interfaz S3. Tardan hasta 30 segundos en aplicarse:');
  await new Promise((r) => setTimeout(r, 5000));
  console.log(await comprobar());
} catch (e) {
  if (e.estado !== 403) {
    console.error(`\nNo se pudieron guardar las reglas: ${e.message}`);
    process.exit(1);
  }
  console.log([
    '',
    'El token de .env no puede cambiar el CORS del bucket (R2 respondió AccessDenied): solo lee y',
    'escribe objetos. Hay que pegarlo a mano, una vez, con la cuenta dueña del bucket:',
    '',
    '  1. Panel de Cloudflare → R2 object storage → Overview.',
    `  2. Abrir el bucket «${bucket}» → Settings.`,
    '  3. En «CORS Policy», pulsar «Add CORS policy» (o «Edit»).',
    '  4. En la pestaña JSON, pegar esto y pulsar «Save»:',
    '',
    JSON.stringify(reglas, null, 2),
    '',
    'Después, este mismo guion debe responder «sí» en cada origen.'
  ].join('\n'));
}
