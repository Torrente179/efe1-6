// Ideas para empezar la contraportada. Cada una es una lista de elementos como los de la mesa: al
// tocarla queda puesta y desde ahí todo se mueve, se cambia o se borra como cualquier pieza.
//
// Los colores van en «auto» (claro u oscuro, lo que contraste con el color de atrás) para que sirvan
// sobre cualquier color y también estampadas en tela o cuero, donde todo va en un solo tono.
import versiculos from '../../contenido/versiculos.json';

const ALTO = 210 / 148;
const alto = (y) => y / 210;          // milímetros desde arriba, a fracción del alto
const texto = (y, w, tam, t, mas) => ({ tipo: 'texto', x: 0.5, y: alto(y), w, tam, rot: 0, texto: t, estilo: 'normal', mayus: false, alin: 'centro', color: 'auto', ...mas });
const forma = (id, y, w, ar, mas) => ({ tipo: 'forma', forma: id, x: 0.5, y: alto(y), w, h: +(w / ar).toFixed(4), rot: 0, color: 'auto', ...mas });

// Lo que en la portada va a sangre debajo de todo: la foto, la obra o el dibujo. Un velo de color no cuenta
const aSangre = (e) => (e.tipo === 'imagen' || e.tipo === 'lienzo') && !e.oculto && !e.grupo && !e.rot && e.w >= 0.98 && e.h >= ALTO - 0.02
  && Math.abs(e.x - 0.5) < 0.03 && Math.abs(e.y - 0.5) < 0.03;

/** El arte de la portada en espejo, para que siga por el lomo. Vacío si la portada no lleva uno a sangre. */
export function arteEnEspejo(portada) {
  const arte = (portada || []).filter(aSangre);
  if (!arte.length) return [];
  return arte.map((e) => { const c = { ...structuredClone(e), x: 1 - e.x }; delete c.id; delete c.bloqueado; if (e.vx) delete c.vx; else c.vx = true; return c; });
}

/**
 * @param {object} o
 * @param {object} o.paleta      paleta del diseño ({ fondo, tonos, acento })
 * @param {string} o.base        color de la contraportada, #rrggbb
 * @param {string} o.nombre      nombre del cliente
 * @param {string} o.cita        cita elegida («Salmo 23:1»), o ''
 * @param {boolean} o.estampada  tela o cuero: sin fotos
 * @param {object[]} o.portada   elementos de la portada
 * @param {(hex: string) => number} o.luz  luminancia 0…1
 * @returns {{ id: string, nombre: string, elementos: object[], foto?: boolean }[]}
 */
export function ideasContraportada({ paleta, base, nombre, cita, estampada, portada, luz }) {
  const quien = nombre || 'Tu nombre';
  const v = versiculos.find((x) => x.ref === cita) || versiculos.find((x) => x.ref === 'Lamentaciones 3:23') || versiculos[0];
  const espejo = estampada ? [] : arteEnEspejo(portada);
  // La franja va en el color de la paleta que más se separa del de atrás, empezando por el de acento
  const franja = ['acento', 'tono0', 'fondo', 'tono4'].map((k) => [k, k === 'acento' ? paleta.acento : k === 'fondo' ? paleta.fondo : paleta.tonos[+k[4]]])
    .map(([k, hex], i) => [k, Math.abs(luz(hex) - luz(base)) - i * 0.04]).sort((a, b) => (b[1] > 0.16) - (a[1] > 0.16))[0][0];
  const inicial = [...quien.trim()][0]?.toLocaleUpperCase('es') || 'A';
  return [
    { id: 'blanco', nombre: 'Solo color', elementos: [] },
    ...(espejo.length ? [{ id: 'sigue', nombre: 'Sigue la portada', elementos: espejo }] : []),
    ...(estampada ? [] : [{ id: 'foto', nombre: 'Tu foto', elementos: [], foto: true }]),
    { id: 'versiculo', nombre: 'Versículo', elementos: [
      { tipo: 'versiculo', x: 0.5, y: 0.47, w: 0.72, tam: v.texto.length > 70 ? 0.052 : 0.064, rot: 0, texto: v.texto, ref: v.ref, estilo: 'normal', familia: 'fraunces', peso: 'normal', mayus: false, alin: 'centro', color: 'auto' },
      forma('kit-filete-rombo', 140, 0.3, 200 / 12)
    ] },
    { id: 'dedicatoria', nombre: 'Dedicatoria', elementos: [
      texto(84, 0.74, 0.074, `Para ${quien},`, { familia: 'fraunces', peso: 'normal' }),
      texto(108, 0.7, 0.043, 'que este año esté lleno\nde días buenos.', { familia: 'fraunces', peso: 'normal', interlinea: 1.4 }),
      texto(134, 0.6, 0.032, 'Con cariño,')
    ] },
    { id: 'inicial', nombre: 'Tu inicial', elementos: [
      forma('kit-monograma', 100, 0.36, 1),
      texto(100, 0.3, 0.16, inicial, { familia: 'fraunces', peso: 'normal' }),
      texto(136, 0.5, 0.034, '2027', { espaciado: 0.18 })
    ] },
    { id: 'franja', nombre: 'Franja', elementos: [
      { tipo: 'forma', forma: 'caja', grupo: 'franja', x: 0.5, y: alto(176), w: 1, h: +(30 / 148).toFixed(4), radio: 0, rot: 0, color: franja },
      texto(172.5, 0.8, 0.058, 'Tu nombre', { grupo: 'franja', ligado: 'nombre', ajustar: true, estilo: 'ancha-negra', mayus: true }),
      texto(182, 0.8, 0.03, 'Agenda 2027', { grupo: 'franja', ligado: 'cita', ajustar: true })
    ] },
    { id: 'contacto', nombre: 'Si la encuentras', elementos: [
      forma('linea', 168, 0.1, 40, { h: 0.0025 }),
      texto(176, 0.8, 0.034, 'Si encuentras esta agenda, escríbeme:'),
      texto(184, 0.8, 0.034, 'tu correo o tu teléfono', { peso: 'negro' })
    ] },
    { id: 'olivo', nombre: 'Corona de olivo', elementos: [
      forma('demo-olivo', 110.5, 0.62, 148 / 210),
      texto(100, 0.3, 0.05, '2027', { familia: 'fraunces', peso: 'normal', espaciado: 0.12 })
    ] }
  ];
}
