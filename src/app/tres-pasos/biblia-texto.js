// La Biblia de la mesa, sin pantalla: libros, citas («Juan 3:16»), textos y búsqueda.
//
// Los textos están en /biblia/<version>/<LIBRO>.json y se piden por libro, cuando hacen falta. De las versiones con
// dueño y sin licencia todavía solo hay unos versículos sueltos, juntos en /biblia/<version>/seleccion.json.
// Un pasaje se escribe «PSA.23.1-3»: libro (código USFM), capítulo y versículos.
import datos from '../../contenido/biblia.json';
import { versionDe, esSeleccion } from '../../comun/biblia.js';
import { llano } from './catalogo.js';

export const LIBROS = datos.libros;
export const SECCIONES = datos.secciones;
export const LARGO_MAXIMO = 1200;   // letras: más que eso no se lee bien impreso
const POR_ID = new Map(LIBROS.map((l) => [l.id, l]));
export const libroDe = (id) => POR_ID.get(id);

// ---------- Citas ----------
const pegado = (t) => llano(t).replace(/[^a-z0-9]/g, '');
const NOMBRES = new Map();
for (const l of LIBROS) for (const n of [l.es, l.en, l.id, ...(l.cita ? Object.values(l.cita) : []), ...l.alias]) if (!NOMBRES.has(pegado(n))) NOMBRES.set(pegado(n), l);
const ORDINALES = [[/^(?:primer[ao]?|first|1ra|1st|i)\s+(?:de\s+|a\s+(?:los\s+)?)?/, '1'], [/^(?:segund[ao]|second|2da|2nd|ii)\s+(?:de\s+|a\s+(?:los\s+)?)?/, '2'], [/^(?:tercer[ao]?|third|3ra|3rd|iii)\s+(?:de\s+)?/, '3']];

/** Libros que pueden ser ese nombre, el más probable primero */
export function buscarLibros(nombre) {
  let n = llano(nombre).trim();
  for (const [de, a] of ORDINALES) n = n.replace(de, a);
  n = pegado(n);
  if (!n) return [];
  const exacto = NOMBRES.get(n);
  const parecidos = n.length < 2 ? [] : LIBROS.filter((l) => l !== exacto && [l.es, l.en].some((x) => pegado(x).startsWith(n) || pegado(x).replace(/^\d/, '').startsWith(n)));
  return exacto ? [exacto, ...parecidos] : parecidos;
}

/**
 * Entiende «Juan 3:16», «jn 3.16-18», «1 cor 13», «Psalm 23», «salmos».
 * @returns {{ libro, cap?: number, de?: number, a?: number, otros: object[] } | null}
 */
export function leerCita(escrito) {
  const t = llano(escrito).replace(/[–—]/g, '-').replace(/^\s*(?:(?:el\s+)?evangelio\s+(?:de|segun)\s+)?(?:san|st\.?|saint)\s+/, '').trim();
  const m = /^((?:[123]\s*)?[a-z][a-z.\s]*?)\s*(?:(\d{1,3})(?:\s*[:.,\s]\s*(\d{1,3}))?(?:\s*(?:-|a|al|y|to)\s*(\d{1,3}))?)?$/.exec(t);
  if (!m) return null;
  const [libro, ...otros] = buscarLibros(m[1]);
  if (!libro) return null;
  let [cap, de, a] = [m[2], m[3], m[4]].map((x) => (x ? +x : undefined));
  // «Judas 5» y «Judas 24-25» son versículos: la carta tiene un solo capítulo
  if (libro.caps === 1 && !de && (cap > 1 || a)) { de = cap; cap = 1; }
  if (cap !== undefined && (cap < 1 || cap > libro.caps)) return { libro, otros, fuera: true };
  if (de === 0) de = undefined;
  if (a !== undefined && !(a > de)) a = undefined;
  return { libro, cap, de, a: de ? a || de : undefined, otros };
}

export const escribirPasaje = (p) => `${p.libro}.${p.cap}.${p.de}${p.a > p.de ? '-' + p.a : ''}`;
export function leerPasaje(t) {
  const m = /^([A-Z0-9]{3})\.(\d{1,3})\.(\d{1,3})(?:-(\d{1,3}))?$/.exec(t || '');
  return m && POR_ID.has(m[1]) && +m[2] >= 1 && +m[2] <= POR_ID.get(m[1]).caps ? { libro: m[1], cap: +m[2], de: +m[3], a: +(m[4] || m[3]) } : null;
}
/** Pasaje de un versículo que ya está en la agenda; en los de antes se saca de la cita escrita */
export function pasajeDe(el) {
  const p = leerPasaje(el.pasaje);
  if (p) return p;
  const c = leerCita(el.ref || '');
  return c && c.cap && c.de ? { libro: c.libro.id, cap: c.cap, de: c.de, a: c.a } : null;
}

/** «Salmo 23», «Psalm 23», «1 Corintios 13» */
export function nombreCapitulo(libro, cap, version) {
  const l = POR_ID.get(libro);
  const { idioma } = versionDe(version);
  return `${(l.cita || l)[idioma]} ${cap}`;
}
/** «Juan 3:16». Una cita sin licencia lleva detrás las siglas de su versión, como piden los dueños: «Salmo 90:12 NVI» */
export function nombreCita(p, version) {
  const cita = `${nombreCapitulo(p.libro, p.cap, version)}:${p.de}${p.a > p.de ? '-' + p.a : ''}`;
  return esSeleccion(version) ? `${cita} ${versionDe(version).sigla}` : cita;
}

// ---------- Textos ----------
const guardados = new Map();
function traer(k) {
  if (!guardados.has(k)) {
    const p = fetch(`/biblia/${k}.json`).then((r) => { if (!r.ok) throw new Error(`Biblia ${k}: ${r.status}`); return r.json(); });
    p.catch(() => guardados.delete(k));   // el siguiente intento lo vuelve a pedir
    guardados.set(k, p);
  }
  return guardados.get(k);
}

/** Los versículos sueltos de una versión sin licencia, en el orden de la Biblia: [{ libro, cap, de, a, texto }, …] */
export const traerSeleccion = (version) => traer(`${version}/seleccion`).then((d) => d.map(([pasaje, texto]) => ({ ...leerPasaje(pasaje), texto })));

/** Un libro con la forma de los archivos completos y solo los versículos de la selección */
export function libroSuelto(seleccion, libro) {
  const c = Array.from({ length: libroDe(libro).caps }, () => []);
  for (const x of seleccion) if (x.libro === libro) for (let v = x.de; v <= x.a; v++) c[x.cap - 1][v - 1] = v === x.de ? x.texto : 0;
  return { c: c.map((vs) => Array.from(vs, (t) => t ?? '')) };
}

export const traerLibro = (version, libro) => (esSeleccion(version) ? traerSeleccion(version).then((s) => libroSuelto(s, libro)) : traer(`${version}/${libro}`));

/** Versículos de un capítulo. Los que la versión traduce juntos salen en una sola pieza ({ de: 2, a: 3 }) */
export function piezasDe(datosLibro, cap) {
  const salida = [];
  datosLibro.c[cap - 1].forEach((texto, i) => {
    if (texto === 0 && salida.length) salida[salida.length - 1].a = i + 1;
    else if (texto) salida.push({ de: i + 1, a: i + 1, texto });
  });
  return salida;
}

/**
 * Las comillas de un versículo sacado de su página. La que se abrió en otro versículo se abre aquí, y la que se
 * cierra más adelante se cierra al final. Las que envuelven todo el texto sobran, porque en la agenda ya va entre
 * comillas; las de dentro pasan al signo que toca (« “ ” » en español, “ ‘ ’ ” en inglés).
 */
const PAREJA = { '»': '«', '”': '“', '’': '‘' };
export function limpiarComillas(texto, version) {
  const { comillas, dentro } = versionDe(version);
  const niveles = [dentro, dentro[0] === '“' ? ['‘', '’'] : ['“', '”']];
  // Un » detrás de un espacio no cierra nada: marca que la cita sigue en otro párrafo
  const letras = [...texto.replace(/(^|\s)»(?=\S)/g, '$1').trim()];
  const antes = [];
  const medio = [];
  const abiertas = [];
  const parejas = [];
  letras.forEach((c, i) => {
    const signo = { c };
    if ('«“‘'.includes(c)) {
      if (abiertas.some((x) => x.c === c)) return;   // en inglés cada párrafo de una cita vuelve a abrirla
      abiertas.push(signo);
    } else if (PAREJA[c]) {
      const j = abiertas.findLastIndex((x) => x.c === PAREJA[c]);
      if (c === '’' && (/\p{L}/u.test(letras[i + 1] || '') || (j < 0 && !/[.,;:!?—”»]/.test(letras[i - 1] || '')))) { medio.push(signo); return; }   // apóstrofo
      let abre = abiertas[j];
      if (!abre) { abre = { c: PAREJA[c] }; antes.unshift(abre); }
      else for (const x of abiertas.splice(j)) if (x !== abre) x.c = '';
      parejas.push([abre, signo]);
    }
    medio.push(signo);
  });
  const despues = abiertas.reverse().map((abre) => { const cierra = { c: '' }; parejas.push([abre, cierra]); return cierra; });
  const todo = [...antes, ...medio, ...despues].filter((x) => x.c || despues.includes(x));
  const lugar = new Map(todo.map((x, i) => [x, i]));
  let vivas = parejas;
  let ultimo = todo.length - 1;
  while (ultimo > 0 && '.,;'.includes(todo[ultimo].c) && todo[ultimo].c) ultimo -= 1;   // en español el punto va después de cerrar
  if (!parejas.some((x) => x[1] === todo[ultimo])) ultimo = todo.length - 1;
  for (let i = 0, f = ultimo; i < f; i++, f--) {
    const entera = vivas.find(([x, y]) => x === todo[i] && y === todo[f]);
    if (!entera) break;
    entera[0].c = entera[1].c = '';
    vivas = vivas.filter((x) => x !== entera);
  }
  for (const [x, y] of vivas) {
    const nivel = vivas.filter(([v, w]) => lugar.get(v) < lugar.get(x) && lugar.get(w) > lugar.get(y)).length % 2;
    [x.c, y.c] = niveles[nivel];
  }
  const limpio = todo.map((x) => x.c).join('').replace(/\s+/g, ' ').trim();
  return comillas[0] === '«' ? limpio.replace(/^—\s*/, '') : limpio;
}

/**
 * El pasaje listo para la agenda. Si la versión junta versículos, se estira hasta donde llegan.
 * @returns {{ texto, ref, version, pasaje } | null}
 */
// La edición de 1909 empieza cada versículo con mayúscula aunque la frase venga del anterior. En un pasaje seguido
// parecería una errata: «no se ensancha; No es injuriosa». Solo se bajan palabras que nunca son un nombre, y nunca
// tras dos puntos, donde suele empezar a hablar alguien
const EN_MITAD = /([,;\p{Ll}]) (Y|E|O|Ni|Que|Porque|Para|Por|Pues|Mas|Pero|Empero|Sino|Si|Así|Como|Cuando|Donde|Antes|Entonces|Asimismo|También|Además|Hasta|Desde|Entre|Sobre|Según|Conforme|Con|Sin|En|De|Del|A|Al|El|La|Lo|Los|Las|Un|Una|Su|Sus|Se|Es|No|Aun|Sabiendo|Teniendo|Todo|Todos|Este|Estos|[A-ZÁÉÍÓÚ]\p{Ll}+(?:ando|iendo|yendo|ándo\p{Ll}+|iéndo\p{Ll}+|yéndo\p{Ll}+))(?![\p{L}])/gu;
const unir = (piezas, version) => piezas.reduce((t, x) => (t && version === 'rv1909' ? t + `${t.at(-1)} ${x.texto}`.replace(/^(\S \S+)/u, (m) => m.replace(EN_MITAD, (_, a, b) => `${a} ${b.toLowerCase()}`)).slice(1) : t ? `${t} ${x.texto}` : x.texto), '');

export function armarPasaje(version, p, datosLibro) {
  const piezas = piezasDe(datosLibro, p.cap).filter((x) => x.a >= p.de && x.de <= p.a);
  if (!piezas.length) return null;
  const justo = { ...p, de: piezas[0].de, a: piezas[piezas.length - 1].a };
  return { texto: limpiarComillas(unir(piezas, version).replace(/\s*[,;:]$/, ''), version), ref: nombreCita(justo, version), version, pasaje: escribirPasaje(justo) };
}

// ---------- Búsqueda por palabras ----------
const llanos = new Map();   // «version/LIBRO» → [[cap, de, a, texto, texto llano], …]
async function lineasDe(version, libro) {
  const k = `${version}/${libro}`;
  if (!llanos.has(k)) {
    const d = await traerLibro(version, libro);
    llanos.set(k, d.c.flatMap((_, i) => piezasDe(d, i + 1).map((x) => [i + 1, x.de, x.a, x.texto, llano(x.texto)])));
  }
  return llanos.get(k);
}
// «amor» también encuentra «amores», pero «fe» no encuentra «feliz»
const entera = (p) => p + (p.length < 4 ? '\\b' : '[a-z0-9]*');
const partir = (t) => llano(t).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Busca en toda la Biblia. Primero los versículos con la frase tal cual, después los que tienen todas las palabras.
 * @param {(avance: { listos: number, hallados: object[], total: number }) => void} alAvanzar
 * @param {AbortSignal} senal
 */
export async function buscarPalabras(version, escrito, alAvanzar, senal) {
  const palabras = partir(escrito);
  if (!palabras.length) return [];
  const frase = new RegExp('\\b' + palabras.slice(0, -1).map((p) => p + '[^a-z0-9]+').join('') + entera(palabras.at(-1)));
  const sueltas = palabras.map((p) => new RegExp('\\b' + entera(p)));
  const porLibro = new Array(LIBROS.length);
  let siguiente = 0;
  let listos = 0;
  const juntar = () => {
    const todos = porLibro.flat().filter(Boolean);
    return { listos, hallados: palabras.length > 1 ? [...todos.filter((x) => x.frase), ...todos.filter((x) => !x.frase)] : todos, total: todos.length };
  };
  const obrero = async () => {
    while (siguiente < LIBROS.length) {
      const i = siguiente++;
      const lineas = await lineasDe(version, LIBROS[i].id);
      if (senal.aborted) return;
      porLibro[i] = [];
      for (const [cap, de, a, texto, plano] of lineas) {
        const junta = frase.test(plano);
        if (junta || sueltas.every((r) => r.test(plano))) porLibro[i].push({ libro: LIBROS[i].id, cap, de, a, texto, frase: junta });
      }
      listos += 1;
      alAvanzar(juntar());
    }
  };
  await Promise.all(Array.from({ length: 8 }, obrero));
  return juntar().hallados;
}

/** Trozos de un texto con las palabras buscadas aparte: [['En el ', false], ['principio', true], …] */
export function resaltar(texto, escrito) {
  const palabras = partir(escrito);
  if (!palabras.length) return [[texto, false]];
  // `llano` quita las tildes: se busca en una copia de igual largo, letra por letra
  const plano = [...texto].map((c) => llano(c).slice(0, 1) || c).join('');
  const r = new RegExp('\\b(?:' + palabras.map(entera).join('|') + ')', 'g');
  const salida = [];
  let fin = 0;
  for (const m of plano.matchAll(r)) {
    if (m.index > fin) salida.push([texto.slice(fin, m.index), false]);
    salida.push([texto.slice(m.index, m.index + m[0].length), true]);
    fin = m.index + m[0].length;
  }
  if (fin < texto.length) salida.push([texto.slice(fin), false]);
  return salida;
}
