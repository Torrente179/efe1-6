// Ideas para empezar la contraportada. Cada una es una lista de elementos como los de la mesa: al
// tocarla queda puesta y desde ahí todo se mueve, se cambia o se borra como cualquier pieza.
//
// Los colores van en «auto» (claro u oscuro, lo que contraste con el color de atrás) para que sirvan
// sobre cualquier color y también estampadas en tela o cuero, donde todo va en un solo tono.
import versiculos from '../../contenido/versiculos.json';
import calendario from '../../contenido/calendario-2027.json';

const ALTO = 210 / 148;
const alto = (y) => y / 210;          // milímetros desde arriba, a fracción del alto
const texto = (y, w, tam, t, mas) => ({ tipo: 'texto', x: 0.5, y: alto(y), w, tam, rot: 0, texto: t, estilo: 'normal', mayus: false, alin: 'centro', color: 'auto', ...mas });
const izquierda = (x, w) => ({ x: x + w / 2, w, alin: 'izq' });

// Lo que en la portada va a sangre debajo de todo: la foto, la obra o el dibujo. Un velo de color no cuenta
const aSangre = (e) => (e.tipo === 'imagen' || e.tipo === 'lienzo') && !e.oculto && !e.grupo && !e.rot && e.w >= 0.98 && e.h >= ALTO - 0.02
  && Math.abs(e.x - 0.5) < 0.03 && Math.abs(e.y - 0.5) < 0.03;

/** El arte de la portada en espejo, para que siga por el lomo. Vacío si la portada no lleva uno a sangre. */
export function arteEnEspejo(portada) {
  const arte = (portada || []).filter(aSangre);
  if (!arte.length) return [];
  return arte.map((e) => { const c = { ...structuredClone(e), x: 1 - e.x }; delete c.id; delete c.bloqueado; if (e.vx) delete c.vx; else c.vx = true; return c; });
}

/** En una tapa oscura la sombra no se ve: va el sol de una ventana, con la misma rama tapándolo. */
export const olivoPara = (olivo, claridad) => (claridad < 0.24 ? olivo.luz : olivo.sombra);

// ---------- Letra grande ----------
// Parte un texto en renglones y busca el tamaño más grande con el que cabe en w × h (fracción del ancho).
// Los cortes van escritos en el texto: así la altura se conoce y la pieza queda puesta en su sitio exacto.
const GRANDE = 0.16;
function llenar(t, w, h, { max, interlinea, ...letra }, ancho) {
  const el = { tam: GRANDE, ...letra };
  const palabras = t.split(/\s+/).map((p) => [p, ancho(p, el)]);
  const espacio = Math.max(0.1, ancho('n n', el) - ancho('nn', el));
  for (let tam = max; tam > 0.04; tam -= 0.002) {
    const cabe = w / tam;
    const filas = [];
    let largo = Infinity;
    for (const [p, a] of palabras) {
      if (largo + espacio + a <= cabe) { filas[filas.length - 1] += ' ' + p; largo += espacio + a; } else { filas.push(p); largo = a; }
      if (a > cabe) { largo = -1; break; }
    }
    // Que ninguna palabrita («él») se quede sola en su renglón: se trae la de antes
    for (let k = 1; k < filas.length; k++) {
      const corte = filas[k - 1].lastIndexOf(' ');
      if (filas[k].length <= 3 && corte > 0) { filas[k] = filas[k - 1].slice(corte + 1) + ' ' + filas[k]; filas[k - 1] = filas[k - 1].slice(0, corte); }
    }
    if (largo >= 0 && filas.length * interlinea * tam <= h) return { texto: filas.join('\n'), tam: +tam.toFixed(4), alto: filas.length * interlinea * tam };
  }
  return { texto: t, tam: 0.04, alto: interlinea * 0.04 * 6 };
}

// ---------- El año entero ----------
// Doce columnas (los meses) por 37 filas (los días de la semana, de lunes a domingo): los domingos caen
// siempre en la misma fila. Devuelve dos textos que se montan uno sobre otro: los días y los descansos.
const FIJO = '\u00a0';                 // espacio que no se parte ni se encoge
const celda = (t) => String(t).padStart(2, FIJO) + FIJO.repeat(3);
function anioEnFilas({ anio, festivos }) {
  const descansa = new Set(festivos.map((f) => f.fecha));
  const filas = Array.from({ length: 37 }, () => [Array(12).fill(''), Array(12).fill('')]);
  for (let m = 0; m < 12; m++) {
    const primero = (new Date(Date.UTC(anio, m, 1)).getUTCDay() + 6) % 7;
    const dias = new Date(Date.UTC(anio, m + 1, 0)).getUTCDate();
    for (let d = 1; d <= dias; d++) {
      const fila = primero + d - 1;
      const libre = fila % 7 === 6 || descansa.has(`${anio}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
      filas[fila][libre ? 1 : 0][m] = d;
    }
  }
  const una = (k) => filas.map((f) => f[k].map(celda).join('').trimEnd().padEnd(1, FIJO)).join('\n');
  return { dias: una(0), descansos: una(1) };
}

/**
 * Nueve ideas, cada una de un mundo distinto. La regla: una sola cosa protagonista, mucho aire, algo enorme
 * junto a algo mínimo y ningún dibujo de adorno. Textos bíblicos: Reina-Valera 1909.
 * @param {object} o
 * @param {object} o.paleta      paleta del diseño ({ fondo, tonos, acento })
 * @param {string} o.base        color de la contraportada, #rrggbb
 * @param {string} o.nombre      nombre del cliente
 * @param {string} o.cita        cita elegida («Salmo 23:1»), o ''
 * @param {boolean} o.estampada  tela o cuero: sin fotos
 * @param {object[]} o.portada   elementos de la portada
 * @param {(hex: string) => number} o.luz  luminancia 0…1
 * @param {(texto: string, el: object) => number} o.ancho  ancho de un texto en em
 * @param {{ sombra: string, luz: string }} [o.olivo]  la sombra de la rama (data:image); sin ella no sale «A la sombra»
 * @returns {{ id: string, nombre: string, elementos: object[], foto?: boolean }[]}
 */
export function ideasContraportada({ paleta, base, nombre, cita, estampada, portada, luz, ancho, olivo }) {
  const quien = nombre || 'Tu nombre';
  const v = versiculos.find((x) => x.ref === cita) || versiculos.find((x) => x.ref === 'Lamentaciones 3:23') || versiculos[0];
  const espejo = estampada ? [] : arteEnEspejo(portada);
  // Los colores de la paleta que se leen sobre el de atrás. La inicial va en el primero (el de acento, si se
  // lee); los domingos, en el que menos se confunda con la tinta de los demás días
  const canales = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  const lejos = (a, b) => Math.hypot(...canales(a).map((x, k) => x - canales(b)[k])) / 441;
  const tinta = luz(base) > 0.5 ? '#151517' : '#f4f1ea';
  const legibles = [['acento', paleta.acento], ...paleta.tonos.map((h, k) => ['tono' + k, h]), ['fondo', paleta.fondo]].filter(([, h]) => Math.abs(luz(h) - luz(base)) > 0.17);
  const colorInicial = legibles[0]?.[0] || 'auto';
  const colorDomingo = legibles.map(([k, h], n) => [k, Math.min(Math.abs(luz(h) - luz(base)) * 1.2, lejos(h, base), lejos(h, tinta)) - n * 0.01]).sort((a, b) => b[1] - a[1])[0]?.[0] || 'auto';

  // La inicial se sale por abajo y por el canto, nunca por el lomo. La M, que es muy ancha, va un poco más
  // pequeña, y la que lleva tilde también, para que la tilde no pise el nombre
  const inicial = [...quien.trim().normalize('NFC')][0]?.toLocaleUpperCase('es') || 'A';
  const conTilde = inicial.normalize('NFD').length > 1;
  const letraInicial = { familia: 'fraunces', peso: 'normal' };
  const anchoInicial = ancho(inicial, { ...letraInicial, tam: 1 });
  // La J baja del renglón: si no se le ve el gancho parece una l
  const tamInicial = Math.min(inicial === 'J' ? 1.35 : conTilde ? 1.6 : 1.9, 1.12 / anchoInicial);
  const altoInicial = tamInicial / ALTO;
  const yInicial = Math.max((conTilde ? 0.16 + 0.175 * altoInicial : 0.225) + 0.37 * altoInicial, inicial === 'J' ? 0 : 1.07 - 0.33 * altoInicial);

  // El versículo llena la tapa de arriba abajo, tan grande como dé su largo
  const letraVerso = { familia: 'fraunces', peso: 'fino', interlinea: 0.98, max: 0.24 };
  const verso = llenar(v.texto, 0.8, 1.13, letraVerso, ancho);
  // La nota va a mano. Un nombre largo se parte en dos renglones parejos
  const letraNota = { familia: 'caveat', peso: 'normal', interlinea: 1.1 };
  const mide = (t) => ancho(t, { ...letraNota, tam: 0.092 }) * 0.092;
  const partes = `Para ${quien},`.split(/\s+/);
  const cortes = partes.slice(1).map((_, k) => [partes.slice(0, k + 1).join(' '), partes.slice(k + 1).join(' ')]);
  const saludo = mide(partes.join(' ')) <= 0.8 ? [partes.join(' ')] : cortes.sort((a, b) => Math.max(...a.map(mide)) - Math.max(...b.map(mide)))[0];
  const nota = { texto: [...saludo, 'que este año esté lleno', 'de días buenos.'].join('\n'), alto: (saludo.length + 2) * 0.092 * letraNota.interlinea };
  const anio = anioEnFilas(calendario);
  const numeros = { ...izquierda(0.085, 0.86), tam: 0.0205, interlinea: 1.48, familia: 'martian-mono', peso: 'normal', grupo: 'anio' };

  return [
    { id: 'blanco', nombre: 'Solo color', elementos: [] },
    ...(espejo.length ? [{ id: 'sigue', nombre: 'Sigue la portada', elementos: espejo }] : []),
    ...(estampada ? [] : [{ id: 'foto', nombre: 'Tu foto', elementos: [], foto: true }]),
    // El sol pasa por una rama de olivo y cae sobre la tapa: «tu sombra a tu mano derecha»
    ...(estampada || !olivo ? [] : [{ id: 'sombra', nombre: 'A la sombra', elementos: [
      { tipo: 'imagen', src: olivoPara(olivo, luz(base)), ar: 0.7048, mascara: 'rect', x: 0.5, y: 0.5, w: 1, h: +ALTO.toFixed(4), rot: 0 },
      texto(183, 0, 0.046, 'Jehová es tu sombra\na tu mano derecha.', { ...izquierda(0.09, 0.6), familia: 'fraunces', peso: 'normal', interlinea: 1.22 }),
      texto(196.5, 0, 0.026, 'Salmo 121:5', izquierda(0.09, 0.6))
    ] }]),
    { id: 'versiculo', nombre: 'Versículo', elementos: [
      texto(14 + verso.alto * 74, 0, verso.tam, verso.texto, { ...izquierda(0.09, 0.88), familia: 'fraunces', peso: 'fino', interlinea: letraVerso.interlinea }),
      texto(196.5, 0, 0.026, v.ref, izquierda(0.09, 0.6))
    ] },
    // Los 365 días, uno por uno, y el verso que pide aprender a contarlos
    { id: 'anio', nombre: 'Los 365 días', elementos: [
      texto(15, 0, 0.0205, [...'EFMAMJJASOND'].map(celda).join('').trimEnd(), { ...numeros, peso: 'negro' }),
      texto(104.5, 0, 0.0205, anio.dias, numeros),
      texto(104.5, 0, 0.0205, anio.descansos, { ...numeros, peso: 'negro', color: colorDomingo }),
      texto(196.5, 0, 0.0205, 'Enséñanos de tal modo a contar nuestros días. Salmo 90:12', { ...izquierda(0.085, 0.86), familia: 'martian-mono', peso: 'normal' })
    ] },
    // La letra es más grande que la tapa: se sale por abajo y por el canto
    { id: 'inicial', nombre: 'Tu inicial', elementos: [
      texto(0, 2.6, +tamInicial.toFixed(3), inicial, { x: +Math.min(anchoInicial * tamInicial * 0.41, 0.93 - anchoInicial * tamInicial / 2).toFixed(4), y: +yInicial.toFixed(4), ...letraInicial, color: colorInicial, interlinea: 1 }),
      texto(16, 0, 0.034, 'Tu nombre', { ...izquierda(0.09, 0.82), ligado: 'nombre', ajustar: true })
    ] },
    { id: 'perdi', nombre: 'Me perdí', elementos: [
      texto(48, 0, 0.27, 'Me\nperdí.', { ...izquierda(0.075, 0.9), familia: 'mona-sans', peso: 'negro', interlinea: 0.88 }),
      texto(188, 0, 0.036, `Soy la agenda de ${quien}.\nSi me hallaste, escríbele:\ntu correo o tu teléfono`, { ...izquierda(0.09, 0.82), familia: 'mona-sans', peso: 'normal', interlinea: 1.4 })
    ] },
    // Una nota a mano, como en la primera hoja de un libro regalado
    { id: 'dedicatoria', nombre: 'Dedicatoria', elementos: [
      texto(58 + nota.alto * 74, 0, 0.092, nota.texto, { ...izquierda(0.12, 0.84), rot: -3, ...letraNota }),
      texto(74 + nota.alto * 148, 0, 0.074, 'Con cariño,', { ...izquierda(0.48, 0.4), rot: -3, ...letraNota })
    ] }
  ];
}
