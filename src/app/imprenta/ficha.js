// Ficha de taller: una hoja con todo lo que el taller necesita para fabricar un pedido.
// Los materiales salen de infoMateriales, las medidas de calcularGeometria y el precio de
// calcularImporte (src/comun/materiales.js). Aquí solo se ordenan en secciones y se pintan.

import { infoMateriales, calcularImporte, esCubiertaEstampada } from '../../comun/materiales.js';

const coma = (v) => String(+(+v).toFixed(2)).replace('.', ',');
const mm = (v) => `${coma(v)} mm`;
const siNo = (v) => (v ? 'Sí' : 'No');

function pesos(valor, moneda) {
  try {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: moneda || 'COP', maximumFractionDigits: 0 }).format(valor);
  } catch {
    return `${valor} ${moneda || ''}`.trim();
  }
}

/**
 * Devuelve las secciones de la ficha: [{ titulo, filas: [{ etiqueta, valor, color?, nota? }] }].
 *   materiales   objeto de materiales del diseño (se normaliza dentro de infoMateriales)
 *   tapa         resultado de geometriaTapa
 *   paleta       paleta del diseño ({ fondo, tonos, acento })
 *   lomo         texto del lomo ya resuelto
 *   contra       { ficha, hex } color de la contraportada
 *   atras        { elementos, color } lo que se diseñó en la contraportada
 *   lamina       { cobrada, lleva, elementos, enSeco, arte, lomo, aviso } lo que va en lámina o estampado
 *   paginas      resumen de componerAgenda
 *   importePedido  importe que guardó el servidor con el pedido, si lo hay
 */
export function seccionesFicha({ materiales, tapa, paleta, lomo, contra, atras, lamina, paginas, importePedido, portadaAvanzada }) {
  const i = infoMateriales(materiales);
  const m = i.materiales;
  const g = tapa.geometria;
  const estampada = esCubiertaEstampada(m);
  const detalle = i.tonoDetalleObj;
  const tonoDetalle = detalle && detalle.hex ? { valor: `${detalle.nombre} (${detalle.hex})`, color: detalle.hex } : { valor: detalle ? detalle.nombre : 'Acorde a la paleta' };
  const enc = i.encuadernacionObj;

  const encuadernacion = [
    { etiqueta: 'Encuadernación', valor: enc.nombre, nota: enc.descripcion },
    m.encuadernacion === 'argolla'
      ? { etiqueta: 'Anillos', valor: `${i.anilloObj.nombre} (${i.anilloObj.hex})`, color: i.anilloObj.hex }
      : { etiqueta: 'Anillos', valor: 'No lleva' },
    { etiqueta: 'Cinta separadora', valor: enc.admiteCinta === false ? 'No lleva (esta encuadernación no la admite)' : siNo(m.cinta) },
    { etiqueta: 'Cierre elástico', valor: enc.admiteElastico === false ? 'No lleva (esta encuadernación no lo admite)' : siNo(m.elastico) }
  ];
  if (m.cinta || m.elastico) encuadernacion.push({ etiqueta: 'Tono de cinta y elástico', ...tonoDetalle });

  const cubierta = [{ etiqueta: 'Acabado', valor: i.acabadoObj.nombre, nota: i.acabadoObj.descripcion }];
  if (estampada) {
    const tono = i.tonoCubiertaObj;
    cubierta.push(
      { etiqueta: 'Tono', valor: tono ? `${tono.nombre} (${tono.hex}), código «${tono.id}»` : 'Sin tono', color: tono ? tono.hex : null },
      { etiqueta: 'Estampado', valor: i.estampadoObj.nombre, nota: `Todo el diseño de la portada y la contraportada y el texto del lomo van estampados${lamina.enSeco ? `; ${lamina.enSeco} ${lamina.enSeco === 1 ? 'elemento va' : 'elementos van'} en seco, con su propia plancha` : ''}. No se imprime color sobre el material.` }
    );
  } else {
    cubierta.push(
      { etiqueta: 'Tono', valor: 'No aplica: la tapa va impresa a todo color' },
      { etiqueta: 'Estampado', valor: lamina.lleva ? 'Lámina dorada, según la máscara' : 'No lleva', nota: lamina.sinCobrar ? 'Sin cobrar: el importe no incluye el suplemento de lámina dorada. No estampar sin revisarlo.' : null },
      { etiqueta: 'Color de la contraportada y el lomo', valor: contra.ficha === contra.hex ? contra.hex : `${contra.hex} (${contra.ficha} de la paleta)`, color: contra.hex }
    );
  }
  cubierta.push({ etiqueta: 'Contraportada', valor: atras && atras.elementos ? `Diseñada: ${atras.elementos} ${atras.elementos === 1 ? 'elemento' : 'elementos'}, en el pliego de tapa` : 'Lisa, sin nada impreso' });
  cubierta.push({ etiqueta: 'Texto del lomo', valor: tapa.conLomo ? `«${lomo}»` : 'No lleva: esta encuadernación no tiene lomo' });
  if (portadaAvanzada) cubierta.push({ etiqueta: 'Portada', valor: 'Hecha en el modo avanzado: llega como imagen y PDF propios' });

  const papel = i.papelObj;
  const interior = [
    { etiqueta: 'Papel', valor: papel.nombre, nota: papel.descripcion },
    { etiqueta: 'Calibre', valor: `${String(papel.calibreMm).replace('.', ',')} mm por hoja` },
    { etiqueta: 'Páginas', valor: `${paginas.total} (${g.hojas} hojas), ${g.multiploPaginas > 2 ? `en cuadernillos de ${g.multiploPaginas} páginas` : 'en hojas sueltas perforadas'}` },
    { etiqueta: 'Contenido', valor: `${paginas.meses} meses, ${paginas.semanas} semanas y ${paginas.notas} pliegos de notas` },
    { etiqueta: 'Impresión', valor: 'Sin fondo: el PDF deja el papel en blanco y el tono lo pone el papel elegido' }
  ];

  const medidas = [
    { etiqueta: 'Página', valor: `${coma(g.anchoMm)} × ${coma(g.altoMm)} mm, más ${coma(g.sangreMm)} mm de sangre por lado` },
    { etiqueta: 'Taco (grosor de las hojas)', valor: mm(g.tacoMm) },
    { etiqueta: 'Lomo', valor: tapa.conLomo ? mm(g.lomoMm) : `No lleva lomo imprimible (canto de ${coma(g.lomoMm)} mm con el anillo)` },
    { etiqueta: 'Cartón de las tapas', valor: mm(g.cartonMm) },
    { etiqueta: 'Tapa', valor: `${coma(tapa.anchoTapa)} × ${coma(tapa.altoTapa)} mm cada una` },
    { etiqueta: 'Ceja', valor: g.cejaMm > 0 ? mm(g.cejaMm) : 'Sin ceja: corte al ras' },
    { etiqueta: 'Bisagra', valor: g.bisagraMm > 0 ? mm(g.bisagraMm) : 'No lleva' },
    { etiqueta: 'Radio de las esquinas', valor: mm(g.radioMm) },
    tapa.conLomo
      ? { etiqueta: 'Vuelta', valor: `${coma(g.vueltaMm)} mm por lado` }
      : { etiqueta: 'Perforación', valor: `Franja de ${coma(g.perforacionMm)} mm junto al canto del anillo` },
    { etiqueta: 'Margen del centro en el interior', valor: mm(g.margenCentroMm) },
    tapa.conLomo
      ? { etiqueta: 'Cubierta extendida', valor: `${coma(g.anchoCubiertaExtendidaMm)} × ${coma(g.altoCubiertaExtendidaMm)} mm` }
      : { etiqueta: 'Cada tapa con su sangre', valor: `${coma(g.anchoCubiertaExtendidaMm)} × ${coma(g.altoCubiertaExtendidaMm)} mm` }
  ];

  const imp = calcularImporte(m, lamina.cobrada);
  const precio = [{ etiqueta: `Base: ${enc.nombreCorto || enc.nombre}`, valor: pesos(imp.base, imp.moneda) }];
  for (const s of imp.suplementos) precio.push({ etiqueta: s.nombre, valor: `+ ${pesos(s.valor, imp.moneda)}` });
  precio.push({ etiqueta: 'Total', valor: `${pesos(imp.total, imp.moneda)}${imp.envioIncluido ? ', envío incluido' : ''}`, fuerte: true });
  if (importePedido && typeof importePedido.total === 'number' && importePedido.total !== imp.total) {
    precio.push({ etiqueta: 'Importe guardado con el pedido', valor: pesos(importePedido.total, importePedido.moneda || imp.moneda), nota: 'No coincide con el cálculo de arriba: revisar antes de fabricar.' });
  }

  const archivos = [
    { etiqueta: 'Interior', valor: `PDF de ${paginas.total} páginas, hojas de ${coma(g.anchoMm + g.sangreMm * 2)} × ${coma(g.altoMm + g.sangreMm * 2)} mm` },
    { etiqueta: 'Pliego de tapa', valor: `PDF de una hoja de ${coma(tapa.hoja.ancho)} × ${coma(tapa.hoja.alto)} mm: el pliego de ${coma(tapa.pliego.ancho)} × ${coma(tapa.pliego.alto)} mm y ${coma(tapa.hoja.margen)} mm de margen con las marcas` }
  ];
  if (lamina.lleva) {
    const piezas = [];
    if (lamina.elementos) piezas.push(`${lamina.elementos} ${lamina.elementos === 1 ? 'elemento' : 'elementos'} de la portada`);
    if (lamina.atras) piezas.push(`${lamina.atras} ${lamina.atras === 1 ? 'elemento' : 'elementos'} de la contraportada`);
    if (lamina.lomo) piezas.push('el texto del lomo');
    if (lamina.arte) piezas.push('el oro del arte del fondo');
    archivos.push({
      etiqueta: estampada ? 'Máscara de estampado' : 'Máscara de lámina',
      valor: `PDF ${lamina.enSeco ? 'de dos hojas, la lámina y el golpe en seco, iguales al' : 'con la misma hoja que el'} pliego de tapa, solo en negro: ${piezas.join(', ') || 'sin piezas'}`,
      nota: [lamina.sinCobrar ? 'Lámina sin cobrar: no estampar sin revisarlo.' : '', lamina.aviso || ''].filter(Boolean).join(' ') || null
    });
  } else {
    archivos.push({ etiqueta: 'Máscara de lámina', valor: 'No hace falta: el diseño no lleva lámina ni estampado' });
  }

  const colores = [
    { etiqueta: 'Fondo', valor: paleta.fondo, color: paleta.fondo },
    ...paleta.tonos.map((c, k) => ({ etiqueta: `Tono ${k + 1}`, valor: c, color: c })),
    { etiqueta: 'Acento', valor: paleta.acento, color: paleta.acento }
  ];

  return [
    { titulo: 'Encuadernación', filas: encuadernacion },
    { titulo: 'Tapa', filas: cubierta },
    { titulo: 'Interior', filas: interior },
    { titulo: 'Medidas', filas: medidas },
    { titulo: 'Precio', filas: precio },
    { titulo: 'Archivos de este pedido', filas: archivos },
    { titulo: 'Paleta del diseño', filas: colores, enLinea: true }
  ];
}

const nodo = (etiqueta, clase, texto) => {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
};

/**
 * Pinta la ficha dentro de `destino`. `cabecera` es { titulo, lineas: [texto] } y `alertas`, la
 * lista de cosas que alguien tiene que revisar antes de fabricar: van arriba, en un recuadro.
 */
export function pintarFicha(destino, cabecera, secciones, alertas = []) {
  const caja = nodo('div', 'imp-ficha');
  const cab = nodo('header', 'imp-ficha-cab');
  cab.append(nodo('h2', '', cabecera.titulo));
  for (const linea of cabecera.lineas.filter(Boolean)) cab.append(nodo('p', '', linea));
  const cuerpo = nodo('div', 'imp-ficha-cuerpo');
  caja.append(cab);
  if (alertas.length) {
    const revisar = nodo('section', 'imp-ficha-revisar');
    revisar.append(nodo('h3', '', 'Revisar antes de fabricar'));
    const lista = nodo('ul');
    for (const texto of alertas) lista.append(nodo('li', '', texto));
    revisar.append(lista);
    caja.append(revisar);
  }
  caja.append(cuerpo);
  const muestra = (hex) => {
    const m = nodo('i', 'imp-ficha-muestra');
    m.style.background = hex;
    return m;
  };
  for (const s of secciones) {
    const sec = nodo('section', 'imp-ficha-sec');
    sec.append(nodo('h3', '', s.titulo));
    if (s.enLinea) {
      const fila = nodo('p', 'imp-ficha-linea');
      for (const f of s.filas) {
        const pieza = nodo('span');
        if (f.color) pieza.append(muestra(f.color));
        pieza.append(`${f.etiqueta} ${f.valor}`);
        fila.append(pieza);
      }
      sec.append(fila);
    } else {
      const lista = nodo('dl');
      for (const f of s.filas) {
        const dd = nodo('dd', f.fuerte ? 'imp-ficha-fuerte' : '');
        if (f.color) dd.append(muestra(f.color));
        dd.append(f.valor);
        if (f.nota) dd.append(nodo('small', '', f.nota));
        lista.append(nodo('dt', f.fuerte ? 'imp-ficha-fuerte' : '', f.etiqueta), dd);
      }
      sec.append(lista);
    }
    cuerpo.append(sec);
  }
  destino.append(caja);
  return caja;
}
