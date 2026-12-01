// Página de imprenta: pinta todas las páginas de una agenda a su tamaño real, con sangre, para
// guardarlas como PDF desde el diálogo de impresión del navegador. Usa el mismo código que
// pinta las páginas en la mesa de trabajo, así que el PDF sale igual que lo que vio el cliente,
// con el texto como texto y las tipografías incrustadas.
//
// El diseño llega de un pedido (/panel/imprenta#PA-XXXXXXXX, con la sesión del panel) o, sin
// número de pedido, del diseño que este navegador preparó al pulsar «Pedir esta agenda».

import { leerPedidoLocal } from '../avanzado/traspaso.js';
import { pintarElementos, FORMAS, PALETAS } from '../tres-pasos/editor.js';
import { instantanea } from '../anio/motor.js';
import { componerAgenda } from './componer.js';
import { sanearDiseno } from '../../comun/sanear-diseno.js';

const $ = (s) => document.querySelector(s);
const estado = $('#imp-estado');
const hojas = $('#imp-hojas');
const botonInterior = $('#imp-interior');
const botonPortada = $('#imp-portada');
// El editor mide todo en cqw (centésimas del ancho de su superficie). Al paginar para imprimir,
// el navegador no resuelve bien esa unidad, así que antes de imprimir cada medida se pasa a
// milímetros con el ancho real de su superficie (148 mm la portada, 296 mm un pliego).
function enMilimetros() {
  for (const raiz of hojas.querySelectorAll('[data-ancho-mm]')) {
    const uno = Number(raiz.dataset.anchoMm) / 100;
    raiz.style.setProperty('--ed-u', `${uno}mm`);
    for (const n of raiz.querySelectorAll('[style*="cqw"]')) {
      n.style.cssText = n.style.cssText.replace(/(-?\d*\.?\d+(?:e-?\d+)?)cqw/g, (_, v) => `${+(v * uno).toFixed(4)}mm`);
    }
  }
}

// Sangre de la portada: un bloque de color que llega al borde de la página tiene que seguir
// 3 mm más allá, o al cortar puede asomar un filo del fondo. Se alargan solo los rectángulos
// sin girar (bandas, cajas y líneas) que tocan un borde; el resto se queda como está.
const SANGRE = 3;
const ANCHO = 148;
const ALTO = 210;
function sangrarPortada(corte, elementos) {
  const capa = corte.querySelector('.ed-capa');
  if (!capa) return;
  capa.style.overflow = 'visible';
  elementos.forEach((el, i) => {
    const nodo = capa.children[i];
    const forma = el && el.tipo === 'forma' ? FORMAS[el.forma] : null;
    if (!nodo || !forma || !forma.libre || forma.clase || el.rot || el.oculto || el.h == null) return;
    let x0 = (el.x - el.w / 2) * ANCHO;
    let x1 = (el.x + el.w / 2) * ANCHO;
    let y0 = el.y * ALTO - (el.h * ANCHO) / 2;
    let y1 = el.y * ALTO + (el.h * ANCHO) / 2;
    const toca = x0 <= 0.5 || x1 >= ANCHO - 0.5 || y0 <= 0.5 || y1 >= ALTO - 0.5;
    if (!toca) return;
    if (x0 <= 0.5) x0 = -SANGRE;
    if (x1 >= ANCHO - 0.5) x1 = ANCHO + SANGRE;
    if (y0 <= 0.5) y0 = -SANGRE;
    if (y1 >= ALTO - 0.5) y1 = ALTO + SANGRE;
    Object.assign(nodo.style, { left: `${x0}mm`, top: `${y0}mm`, width: `${x1 - x0}mm`, height: `${y1 - y0}mm`, transform: 'none' });
  });
}

const ocioso = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 200 }) : setTimeout(r, 16)));

// Limpia el diseño y, si su paleta no era válida, le pone la de su fondo o la primera del sitio
function prepararDiseno(crudo) {
  const diseno = sanearDiseno(crudo);
  if (!diseno.contexto.paleta) {
    const deSuFondo = diseno.contexto.fondo && PALETAS[diseno.contexto.fondo.paleta];
    diseno.contexto.paleta = deSuFondo || Object.values(PALETAS)[0];
  }
  return diseno;
}

async function leerDiseno() {
  const id = location.hash.slice(1);
  if (/^PA-[A-Z0-9]{8}$/.test(id)) {
    const r = await fetch(`/api/panel/pedidos/${id}`);
    if (r.status === 401) throw new Error('Entra al panel para ver este pedido.');
    if (!r.ok) throw new Error('No existe ese pedido.');
    const pedido = await r.json();
    const tiene = (nombre) => pedido.archivos.some((a) => a.nombre === nombre);
    if (!tiene('diseno.json')) throw new Error('El pedido no tiene el archivo del diseño.');
    const archivo = (nombre) => fetch(`/api/panel/pedidos/${id}/archivos/${nombre}`);
    // El diseño lo escribió el navegador de un cliente: se limpia antes de pintarlo
    const diseno = prepararDiseno(await (await archivo('diseno.json')).json());
    const fondo = tiene('portada-fondo.jpg') ? await (await archivo('portada-fondo.jpg')).blob() : null;
    return { titulo: `Pedido ${id}`, diseno, fondo, portadaLista: tiene('portada.pdf') };
  }
  const local = await leerPedidoLocal().catch(() => null);
  if (!local || !local.modelo) throw new Error('No hay ningún diseño preparado. Abre un pedido desde el panel.');
  return { titulo: 'Diseño de este navegador', diseno: prepararDiseno(local), fondo: local.portada && local.portada.fondo instanceof Blob ? local.portada.fondo : null, portadaLista: !!(local.portada && local.portada.pdf) };
}

function nuevaHoja(parte, rotulo) {
  const figura = document.createElement('figure');
  figura.className = 'imp-fig';
  figura.dataset.parte = parte;
  const hoja = document.createElement('section');
  hoja.className = 'imp-hoja';
  const corte = document.createElement('div');
  corte.className = 'imp-corte';
  hoja.append(corte);
  const pie = document.createElement('figcaption');
  pie.textContent = rotulo;
  figura.append(hoja, pie);
  hojas.append(figura);
  return { hoja, corte };
}

function pintarPresentacion(corte, diseno) {
  const caja = document.createElement('div');
  caja.className = 'imp-pertenece';
  const linea = (clase, texto) => { const s = document.createElement('span'); s.className = clase; if (texto != null) s.textContent = texto; return s; };
  const pie = linea('pp-pie');
  pie.append(linea('', 'Agenda 2027'), linea('pp-codigo', diseno.codigo || ''));
  caja.append(
    linea('pp-de', 'Esta agenda es de'),
    linea('pp-nombre', diseno.nombre || ''),
    linea('pp-linea'),
    linea('pp-verso', diseno.versiculo ? `«${diseno.versiculo.texto}»` : ''),
    linea('pp-ref', diseno.versiculo ? `${diseno.versiculo.cita} · Reina-Valera 1909` : ''),
    pie
  );
  corte.append(caja);
}

async function pintarAnio(corte, diseno) {
  const p = diseno.contexto.paleta;
  const colores = [p.tonos[2], p.tonos[3], p.acento, p.tonos[1]];
  const marcas = (diseno.estado.fechas || []).map((f, k) => ({ fecha: f.fecha, texto: f.texto, color: colores[k % 4] }));
  // 874 px de ancho a doble densidad son 1748 px: 300 píxeles por pulgada en los 148 mm de la página
  const lienzo = await instantanea({ nivel: 0, ancho: 874, nombre: diseno.nombre || '', marcas, fiestas: true, fondo: '#ffffff' });
  lienzo.removeAttribute('style');
  corte.append(lienzo);
}

async function componer({ diseno, fondo, portadaLista }) {
  const { paginas, resumen } = componerAgenda(diseno);
  const contexto = diseno.contexto;

  // Portada hecha en la mesa: el fondo llega hasta la sangre y los elementos van sobre la página
  const portadaDeMesa = diseno.portada && diseno.portada.origen !== 'avanzado' && Array.isArray(diseno.modelo.portada);
  let portada = null;
  if (portadaDeMesa) {
    const { hoja, corte } = nuevaHoja('portada', 'Portada');
    if (fondo) {
      const img = document.createElement('img');
      img.className = 'imp-fondo';
      img.alt = '';
      img.src = URL.createObjectURL(fondo);
      hoja.prepend(img);
      await img.decode().catch(() => {});
    }
    corte.dataset.anchoMm = '148';
    corte.classList.add('imp-con-sangre');
    pintarElementos(corte, diseno.modelo.portada, contexto);
    portada = { corte, elementos: diseno.modelo.portada };
  }

  for (let i = 0; i < paginas.length; i++) {
    const pagina = paginas[i];
    const { corte } = nuevaHoja('interior', `${i + 1} · ${pagina.rotulo}`);
    if (pagina.tipo === 'presentacion') pintarPresentacion(corte, diseno);
    else if (pagina.tipo === 'anio') await pintarAnio(corte, diseno);
    else if (pagina.tipo === 'pliego') {
      const pliego = document.createElement('div');
      pliego.className = `imp-pliego ${pagina.lado}`;
      pliego.dataset.anchoMm = '296';
      corte.append(pliego);
      pintarElementos(pliego, diseno.modelo[pagina.superficie], { ...contexto, fecha: pagina.fecha });
    }
    if (i % 12 === 11) {
      estado.textContent = `Componiendo la agenda… ${i + 1} de ${paginas.length} páginas`;
      await ocioso();
    }
  }
  // Las tipografías que faltaban repintan sus textos al llegar: se espera a que estén todas
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 300));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  enMilimetros();
  if (portada) sangrarPortada(portada.corte, portada.elementos);
  return { resumen, portadaDeMesa, portadaLista };
}

function imprimir(parte) {
  document.body.dataset.imprime = parte;
  enMilimetros();
  window.print();
}
// Por si se imprime con el atajo del navegador en vez de con los botones
window.addEventListener('beforeprint', enMilimetros);

let alTerminar;
const lista = new Promise((r) => { alTerminar = r; });
window.__imprenta = { lista, enMilimetros };

try {
  const origen = await leerDiseno();
  $('#imp-titulo').textContent = origen.titulo;
  estado.textContent = 'Componiendo la agenda…';
  const r = await componer(origen);
  const partes = [`${r.resumen.total} páginas interiores: ${r.resumen.meses} meses, ${r.resumen.semanas} semanas y ${r.resumen.notas} pliegos de notas`];
  if (r.portadaLista) partes.push('la portada ya tiene su PDF en el pedido');
  estado.textContent = partes.join(' · ');
  botonInterior.disabled = false;
  botonInterior.addEventListener('click', () => imprimir('interior'));
  if (r.portadaDeMesa) {
    botonPortada.hidden = false;
    botonPortada.disabled = false;
    botonPortada.addEventListener('click', () => imprimir('portada'));
  }
  alTerminar(r);
} catch (e) {
  estado.textContent = e.message;
  alTerminar({ error: e.message });
}
