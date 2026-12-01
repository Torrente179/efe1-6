// Lo que viaja entre la mesa de trabajo y el modo avanzado, en los dos sentidos:
//  · traspaso: la portada de la mesa descrita para reconstruirla en el modo avanzado, o el
//    aviso de que hay que seguir con la que ya se guardó;
//  · portada avanzada: la portada terminada en el modo avanzado (imagen para el sitio,
//    documento para seguir editándola y PDF para la imprenta).
//  · pedido: el diseño tal como estaba al pulsar «Pedir esta agenda», para la página de pedido.
// Va en IndexedDB y no en localStorage: lleva imágenes a resolución de imprenta, que no caben
// en los 5 MB de localStorage.

const BD = 'paca';
const ALMACEN = 'traspasos';
const CLAVE_TRASPASO = 'avanzado';
const CLAVE_PORTADA = 'portada-avanzada';
const CLAVE_PEDIDO = 'pedido';

function abrir() {
  return new Promise((resolver, rechazar) => {
    const p = indexedDB.open(BD, 1);
    p.onupgradeneeded = () => p.result.createObjectStore(ALMACEN);
    p.onsuccess = () => resolver(p.result);
    p.onerror = () => rechazar(p.error);
    p.onblocked = () => rechazar(new Error('La base de datos está ocupada en otra pestaña'));
  });
}

// Escribe con `hacer(almacén)` y espera a que la transacción termine
async function escribir(hacer) {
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

// Devuelve null si no hay nada o si el navegador no deja usar IndexedDB
async function leer(clave) {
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

export const guardarPortadaAvanzada = (portada) => escribir((a) => a.put(portada, CLAVE_PORTADA));
export const leerPortadaAvanzada = () => leer(CLAVE_PORTADA);
export const borrarPortadaAvanzada = () => escribir((a) => a.delete(CLAVE_PORTADA));

export const guardarPedidoLocal = (pedido) => escribir((a) => a.put(pedido, CLAVE_PEDIDO));
export const leerPedidoLocal = () => leer(CLAVE_PEDIDO);
export const borrarPedidoLocal = () => escribir((a) => a.delete(CLAVE_PEDIDO));
