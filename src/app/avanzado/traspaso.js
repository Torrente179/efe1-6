// Lo que viaja entre la mesa de trabajo, el modo avanzado y la página de pedido.
// Mantiene la base IndexedDB 'paca' en versión 1 para no bloquear otras pestañas abiertas.
// Las artes avanzadas por sección se guardan bajo 'arte-avanzado:<seccion>' en el almacén 'traspasos'.

const BD = 'paca';
const ALMACEN = 'traspasos';
const CLAVE_TRASPASO = 'avanzado';
const CLAVE_PORTADA = 'portada-avanzada';
const CLAVE_PEDIDO = 'pedido';
const PREFIJO_ARTE = 'arte-avanzado:';
const RE_SECCION = /^(?:portada|paginas|mes|dia|notas|m(?:[0-9]|1[01]))$/;

export const SECCIONES_AVANZADO = [
  'portada', 'paginas', 'mes', 'dia', 'notas',
  'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11'
];

export const esSeccionAvanzada = (s) => typeof s === 'string' && RE_SECCION.test(s);

function tieneIndexedDB() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function abrir() {
  if (!tieneIndexedDB()) return Promise.reject(new Error('IndexedDB no disponible en este entorno'));
  return new Promise((resolver, rechazar) => {
    const p = indexedDB.open(BD, 1);
    p.onupgradeneeded = () => {
      if (!p.result.objectStoreNames.contains(ALMACEN)) {
        p.result.createObjectStore(ALMACEN);
      }
    };
    p.onsuccess = () => resolver(p.result);
    p.onerror = () => rechazar(p.error);
    p.onblocked = () => rechazar(new Error('La base de datos está ocupada en otra pestaña'));
  });
}

async function escribir(hacer) {
  if (!tieneIndexedDB()) return;
  const bd = await abrir();
  try {
    await new Promise((resolver, rechazar) => {
      const tx = bd.transaction(ALMACEN, 'readwrite');
      hacer(tx.objectStore(ALMACEN));
      tx.oncomplete = resolver;
      tx.onerror = tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

async function leer(clave) {
  if (!tieneIndexedDB()) return null;
  let bd;
  try { bd = await abrir(); } catch { return null; }
  try {
    return await new Promise((resolver) => {
      const p = bd.transaction(ALMACEN, 'readonly').objectStore(ALMACEN).get(clave);
      p.onsuccess = () => resolver(p.result || null);
      p.onerror = () => resolver(null);
    });
  } finally {
    bd.close();
  }
}

export const guardarTraspaso = (diseno) => escribir((a) => a.put(diseno, CLAVE_TRASPASO));
export const leerTraspaso = () => leer(CLAVE_TRASPASO);

export const guardarPortadaAvanzada = (portada) => escribir((a) => {
  const registro = portada && typeof portada === 'object'
    ? { ...portada, seccion: 'portada', png: portada.png || portada.imagen || null }
    : portada;
  a.put(registro, CLAVE_PORTADA);
  if (registro) a.put(registro, PREFIJO_ARTE + 'portada');
});

export const leerPortadaAvanzada = async () => {
  const directa = await leer(CLAVE_PORTADA);
  if (directa) return directa;
  return leer(PREFIJO_ARTE + 'portada');
};

export const borrarPortadaAvanzada = () => escribir((a) => {
  a.delete(CLAVE_PORTADA);
  a.delete(PREFIJO_ARTE + 'portada');
});

export async function guardarArteAvanzado(seccion, datos) {
  const s = esSeccionAvanzada(seccion) ? seccion : 'portada';
  const registro = datos && typeof datos === 'object'
    ? {
      ...datos,
      seccion: s,
      imagen: datos.imagen || datos.png || null,
      png: datos.png || datos.imagen || null,
      fecha: datos.fecha || Date.now()
    }
    : null;
  if (!registro) return borrarArteAvanzado(s);
  await escribir((a) => {
    a.put(registro, PREFIJO_ARTE + s);
    if (s === 'portada') a.put(registro, CLAVE_PORTADA);
  });
}

export async function leerArteAvanzado(seccion) {
  if (!esSeccionAvanzada(seccion)) return null;
  const arte = await leer(PREFIJO_ARTE + seccion);
  if (arte) return arte;
  if (seccion === 'portada') return leer(CLAVE_PORTADA);
  return null;
}

export async function borrarArteAvanzado(seccion) {
  if (!esSeccionAvanzada(seccion)) return;
  await escribir((a) => {
    a.delete(PREFIJO_ARTE + seccion);
    if (seccion === 'portada') a.delete(CLAVE_PORTADA);
  });
}

export async function leerTodosArtesAvanzados() {
  if (!tieneIndexedDB()) return {};
  let bd;
  try { bd = await abrir(); } catch { return {}; }
  try {
    return await new Promise((resolver) => {
      const resultado = {};
      const tx = bd.transaction(ALMACEN, 'readonly');
      const os = tx.objectStore(ALMACEN);
      const pPortada = os.get(CLAVE_PORTADA);
      const peticiones = SECCIONES_AVANZADO.map((sec) => [sec, os.get(PREFIJO_ARTE + sec)]);
      tx.oncomplete = () => {
        for (const [sec, req] of peticiones) {
          if (req.result) resultado[sec] = req.result;
        }
        if (!resultado.portada && pPortada.result) {
          resultado.portada = { ...pPortada.result, seccion: 'portada', png: pPortada.result.png || pPortada.result.imagen || null };
        }
        resolver(resultado);
      };
      tx.onerror = tx.onabort = () => resolver(resultado);
    });
  } finally {
    bd.close();
  }
}

// Lo que lleva el visor 3D (/agenda-3d): la portada de la mesa como imagen y la parte física
const CLAVE_VISTA_3D = 'vista-3d';
export const guardarVista3d = (datos) => escribir((a) => a.put(datos, CLAVE_VISTA_3D));
export const leerVista3d = () => leer(CLAVE_VISTA_3D);

export const guardarPedidoLocal = (pedido) => escribir((a) => a.put(pedido, CLAVE_PEDIDO));
export const leerPedidoLocal = () => leer(CLAVE_PEDIDO);
export const borrarPedidoLocal = () => escribir((a) => a.delete(CLAVE_PEDIDO));
