// Geometría del pliego de tapa: contraportada, lomo y portada en una sola hoja, en milímetros.
// Todas las medidas salen de calcularGeometria (src/comun/materiales.js); aquí solo se colocan.
//
// Con lomo (libro cosido y pasta flexible), de izquierda a derecha, vista por fuera:
//   vuelta · contraportada · bisagra · lomo · bisagra · portada · vuelta
// Sin lomo (argolla): las dos tapas sueltas, cada una con su sangre, separadas por un hueco.
//
// Las coordenadas son las del pliego (la cubierta extendida). La hoja del PDF añade alrededor
// una franja de MARGEN_MARCAS para las marcas de corte y de doblez, que quedan fuera del pliego.

import { calcularGeometria } from '../../comun/materiales.js';

export const MARGEN_MARCAS = 10;
const r1 = (v) => +(+v).toFixed(2);

export function geometriaTapa(materiales, totalPaginas = 144) {
  const g = calcularGeometria(materiales, totalPaginas);
  const anchoTapa = g.anchoMm + g.cejaMm;
  const altoTapa = g.altoMm + g.cejaMm * 2;
  // El diseño de la portada (148 × 210) va centrado en su tapa: la ceja se reparte alrededor
  const desfaseX = (anchoTapa - g.anchoMm) / 2;
  const desfaseY = (altoTapa - g.altoMm) / 2;
  const conLomo = !!g.tieneLomo;
  // Lo que el arte sobresale de cada tapa: la vuelta que se pega por dentro o la sangre de corte
  const borde = conLomo ? g.vueltaMm : g.sangreMm;
  const alto = altoTapa + borde * 2;
  const yTapa = borde;
  let ancho;
  let paneles;
  let zonaPortada;
  let zonasContra;
  let zonaAtras;
  let cortes;
  let dobleces = [];
  let perforaciones = [];

  if (conLomo) {
    const xContra = borde;
    const xBisagra1 = xContra + anchoTapa;
    const xLomo = xBisagra1 + g.bisagraMm;
    const xBisagra2 = xLomo + g.lomoMm;
    const xPortada = xBisagra2 + g.bisagraMm;
    ancho = xPortada + anchoTapa + borde;
    // El arte de la portada entra un poco en la bisagra (lo que le queda de su propia sangre),
    // para que un desajuste al montar no deje un filo del color del lomo sobre la tapa
    const entra = Math.min(Math.max(0, g.sangreMm - desfaseX), g.bisagraMm / 2);
    paneles = [
      { id: 'contra', nombre: 'Contraportada', x: xContra, ancho: anchoTapa },
      { id: 'bisagra', nombre: 'Bisagra', x: xBisagra1, ancho: g.bisagraMm },
      { id: 'lomo', nombre: 'Lomo', x: xLomo, ancho: g.lomoMm },
      { id: 'bisagra', nombre: 'Bisagra', x: xBisagra2, ancho: g.bisagraMm },
      { id: 'portada', nombre: 'Portada', x: xPortada, ancho: anchoTapa }
    ];
    zonaPortada = { x: xPortada - entra, y: 0, ancho: ancho - (xPortada - entra), alto };
    // Atrás, el color sigue por el lomo; el arte de la contraportada es el espejo del de la portada
    zonasContra = [{ x: 0, y: 0, ancho: xPortada - entra, alto }];
    zonaAtras = { x: 0, y: 0, ancho: xBisagra1 + entra, alto };
    cortes = { xs: [xContra, xPortada + anchoTapa], ys: [yTapa, yTapa + altoTapa] };
    dobleces = [xBisagra1, xLomo, xBisagra2, xPortada];
  } else {
    const hueco = MARGEN_MARCAS * 2;
    const pieza = anchoTapa + borde * 2;
    const xContra = borde;
    const xPortada = pieza + hueco + borde;
    ancho = pieza * 2 + hueco;
    paneles = [
      { id: 'contra', nombre: 'Contraportada', x: xContra, ancho: anchoTapa },
      { id: 'portada', nombre: 'Portada', x: xPortada, ancho: anchoTapa }
    ];
    zonaPortada = { x: xPortada - borde, y: 0, ancho: pieza, alto };
    zonasContra = [{ x: 0, y: 0, ancho: pieza, alto }];
    zonaAtras = zonasContra[0];
    cortes = { xs: [xContra, xContra + anchoTapa, xPortada, xPortada + anchoTapa], ys: [yTapa, yTapa + altoTapa] };
    // Las perforaciones van en los cantos que quedan enfrentados: el derecho de la contraportada
    // (vista por fuera) y el izquierdo de la portada
    if (g.perforacionMm > 0) perforaciones = [xContra + anchoTapa - g.perforacionMm, xPortada + g.perforacionMm];
  }

  const portada = paneles.find((p) => p.id === 'portada');
  const contra = paneles.find((p) => p.id === 'contra');
  const lomo = paneles.find((p) => p.id === 'lomo') || null;
  const redondear = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? r1(v) : v]));

  return {
    geometria: g,
    conLomo,
    borde: r1(borde),
    anchoTapa: r1(anchoTapa),
    altoTapa: r1(altoTapa),
    yTapa: r1(yTapa),
    pliego: { ancho: r1(ancho), alto: r1(alto) },
    hoja: { ancho: r1(ancho + MARGEN_MARCAS * 2), alto: r1(alto + MARGEN_MARCAS * 2), margen: MARGEN_MARCAS },
    paneles: paneles.map(redondear),
    zonaPortada: redondear(zonaPortada),
    zonasContra: zonasContra.map(redondear),
    zonaAtras: redondear(zonaAtras),
    // Dónde cae la página del diseño (148 × 210) dentro del pliego
    diseno: { x: r1(portada.x + desfaseX), y: r1(yTapa + desfaseY), ancho: g.anchoMm, alto: g.altoMm },
    disenoAtras: { x: r1(contra.x + desfaseX), y: r1(yTapa + desfaseY), ancho: g.anchoMm, alto: g.altoMm },
    lomo: lomo ? { x: r1(lomo.x), y: r1(yTapa), ancho: r1(lomo.ancho), alto: r1(altoTapa) } : null,
    marcas: {
      cortes: { xs: cortes.xs.map(r1), ys: cortes.ys.map(r1) },
      dobleces: dobleces.map(r1),
      perforaciones: perforaciones.map(r1)
    }
  };
}

const coma = (v) => String(r1(v)).replace('.', ',');

// Una línea con las medidas del pliego, para el margen de la hoja
export function leyendaTapa(t) {
  const partes = t.paneles.map((p) => `${p.nombre.toLowerCase()} ${coma(p.ancho)}`);
  const borde = t.conLomo ? `vuelta ${coma(t.borde)} por lado` : `sangre ${coma(t.borde)} por lado`;
  return `${partes.join(' · ')} · alto de tapa ${coma(t.altoTapa)} · ${borde} · pliego ${coma(t.pliego.ancho)} × ${coma(t.pliego.alto)} mm`;
}
