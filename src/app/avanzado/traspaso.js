// Lleva el diseño de la mesa de trabajo a la página del modo avanzado.
// Va en IndexedDB y no en localStorage: la portada lleva el fondo a resolución de imprenta
// y las imágenes que subió el cliente, que no caben en los 5 MB de localStorage.

const BD = 'paca';
const ALMACEN = 'traspasos';
const CLAVE = 'avanzado';

function abrir() {
  return new Promise((resolver, rechazar) => {
    const p = indexedDB.open(BD, 1);
    p.onupgradeneeded = () => p.result.createObjectStore(ALMACEN);
    p.onsuccess = () => resolver(p.result);
    p.onerror = () => rechazar(p.error);
    p.onblocked = () => rechazar(new Error('La base de datos está ocupada en otra pestaña'));
  });
}

export async function guardarTraspaso(diseno) {
  const bd = await abrir();
  try {
    await new Promise((resolver, rechazar) => {
      const tx = bd.transaction(ALMACEN, 'readwrite');
      tx.objectStore(ALMACEN).put(diseno, CLAVE);
      tx.oncomplete = resolver;
      tx.onerror = tx.onabort = () => rechazar(tx.error);
    });
  } finally {
    bd.close();
  }
}

export async function leerTraspaso() {
  let bd;
  try { bd = await abrir(); } catch { return null; }
  try {
    return await new Promise((resolver) => {
      const p = bd.transaction(ALMACEN, 'readonly').objectStore(ALMACEN).get(CLAVE);
      p.onsuccess = () => resolver(p.result || null);
      p.onerror = () => resolver(null);
    });
  } finally {
    bd.close();
  }
}
