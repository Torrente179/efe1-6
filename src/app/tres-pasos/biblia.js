// Pestaña «Biblia» de la mesa: se abre un capítulo, se lee como en una Biblia de papel y se subraya el
// versículo que va para la agenda. Tiene índice de libros, búsqueda por cita o por palabras y varias versiones.
// De las versiones con dueño y sin licencia hay solo una selección: se lee como una lista de versículos sueltos.
//
// Se carga la primera vez que se abre la pestaña. El editor pone el versículo; aquí solo se elige.
import '../../estilos/biblia.css';
import { VERSIONES, versionDe, esSeleccion } from '../../comun/biblia.js';
import { LIBROS, SECCIONES, LARGO_MAXIMO, libroDe, leerCita, buscarLibros, leerPasaje, pasajeDe, escribirPasaje, nombreCapitulo, traerLibro, traerSeleccion, libroSuelto, piezasDe, armarPasaje, buscarPalabras, resaltar } from './biblia-texto.js';

const ALMACEN = 'paca-biblia';
// Salmos, Proverbios y compañía van en renglones aparte, como en una Biblia impresa
const POESIA = new Set(['JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'LAM']);
const MAX_HALLADOS = 60;
const DICHO = {
  es: { libros: 'Libros', versiculo: 'Versículo', capitulos: (n) => (n === 1 ? '1 capítulo' : `${n} capítulos`) },
  en: { libros: 'Books', versiculo: 'Verse', capitulos: (n) => (n === 1 ? '1 chapter' : `${n} chapters`) }
};

const nodo = (etiqueta, clase, texto) => { const n = document.createElement(etiqueta); if (clase) n.className = clase; if (texto != null) n.textContent = texto; return n; };
const boton = (clase, texto, datos = {}) => { const b = nodo('button', clase, texto); b.type = 'button'; Object.assign(b.dataset, datos); return b; };

/**
 * @param {object} o
 * @param {(nombre: string) => string} o.icono
 * @param {string} o.cita                  cita con la que se abre la primera vez («Salmo 23:1»)
 * @param {() => string} o.lugar           dónde va a caer: «la portada», «la página»…
 * @param {() => object|null} o.elegido    versículo elegido en la agenda, si hay uno
 * @param {() => void} o.cambiar           pone lo subrayado en lugar del elegido
 * @param {() => boolean} o.fueArrastre    ¿el clic que llega es el final de un arrastre?
 * @param {(texto: string) => void} o.decir
 */
export function crearBiblia(o) {
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem(ALMACEN)) || {}; } catch { /* sin almacén: se abre como la primera vez */ }
  const inicio = leerPasaje(guardado.pasaje) || pasajeDe({ ref: o.cita }) || leerPasaje('PSA.23.1');
  const E = { version: versionDe(guardado.version).id, libro: inicio.libro, cap: inicio.cap, de: 0, a: 0, datos: null, seleccion: null, vista: 'leer', indice: null, turno: 0, volver: '' };
  const ultima = { es: 'rv1909', en: 'kjv', [versionDe(E.version).idioma]: E.version };
  const guardar = () => { try { localStorage.setItem(ALMACEN, JSON.stringify({ version: E.version, pasaje: escribirPasaje({ ...E, de: E.de || 1, a: E.a || 1 }) })); } catch { /* sin almacén */ } };

  const raiz = nodo('div', 'bib');
  raiz.innerHTML = `
    <div class="bib-cab">
      <label class="ed-buscar bib-buscar">${o.icono('buscar')}<input type="search" placeholder="Juan 3:16 o «paz»" aria-label="Buscar en la Biblia" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
      <div class="bib-idioma" role="group" aria-label="Idioma">
        <button type="button" data-idioma="es" lang="es" aria-label="Español"><span>Español</span><abbr aria-hidden="true">ES</abbr></button>
        <button type="button" data-idioma="en" lang="en" aria-label="English"><span>English</span><abbr aria-hidden="true">EN</abbr></button>
      </div>
    </div>
    <div class="bib-folio">
      <button type="button" class="bib-paso" data-paso="-1" aria-label="Capítulo anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg></button>
      <button type="button" class="bib-lugar" aria-expanded="false"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>
      <button type="button" class="bib-paso" data-paso="1" aria-label="Capítulo siguiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></button>
      <label class="bib-version"><select aria-label="Versión de la Biblia"></select><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></label>
    </div>
    <div class="bib-hoja"></div>
    <div class="bib-pie" hidden></div>`;
  const q = (s) => raiz.querySelector(s);
  const campo = q('.bib-buscar input');
  const lugar = q('.bib-lugar');
  const eligeVersion = q('.bib-version select');
  const hoja = q('.bib-hoja');
  const pie = q('.bib-pie');

  const idioma = () => versionDe(E.version).idioma;
  const suelta = () => esSeleccion(E.version);
  const eleccion = () => (E.datos && E.de ? armarPasaje(E.version, E, E.datos) : null);

  // ---------- Cabecera ----------
  function pintarCabecera() {
    const id = idioma();
    for (const b of raiz.querySelectorAll('[data-idioma]')) b.setAttribute('aria-pressed', String(b.dataset.idioma === id));
    if (eligeVersion.dataset.idioma !== id) {
      eligeVersion.dataset.idioma = id;
      eligeVersion.replaceChildren(...VERSIONES.filter((v) => v.idioma === id).map((v) => new Option(esSeleccion(v.id) ? `${v.nombre} (selección)` : v.nombre, v.id)));
    }
    eligeVersion.value = E.version;
    const leyendo = E.vista === 'leer';
    const lista = leyendo && suelta();   // en una selección no hay capítulos que pasar ni índice que abrir
    raiz.classList.toggle('bib-suelta', lista);
    lugar.disabled = lista;
    lugar.firstElementChild.textContent = lista ? (E.seleccion ? `${E.seleccion.length} versículos` : 'Versículos') : leyendo ? nombreCapitulo(E.libro, E.cap, E.version) : E.vista === 'capitulos' ? libroDe(E.indice)[id] : DICHO[id].libros;
    lugar.setAttribute('aria-expanded', String(!leyendo));
    if (lista) lugar.removeAttribute('aria-label'); else lugar.setAttribute('aria-label', leyendo ? `${lugar.textContent.trim()}. Cambiar de libro o de capítulo` : 'Volver a la lectura');
    for (const b of raiz.querySelectorAll('[data-paso]')) b.disabled = !leyendo || lista || !vecino(+b.dataset.paso);
    raiz.dataset.vista = E.vista;
    hoja.lang = id;
  }
  function vecino(paso) {
    const i = LIBROS.findIndex((l) => l.id === E.libro);
    const cap = E.cap + paso;
    if (cap >= 1 && cap <= LIBROS[i].caps) return { libro: E.libro, cap };
    const l = LIBROS[i + paso];
    return l ? { libro: l.id, cap: paso > 0 ? 1 : l.caps } : null;
  }

  // ---------- Lectura ----------
  /** Abre un capítulo. Con `de`, además lo subraya y lo deja a la vista */
  async function ir({ libro, cap, de = 0, a = 0 }, { marcar = true, mirar = de, mismo = false } = {}) {
    if (suelta()) { irSuelta({ libro, cap, de, a }, marcar); return; }
    const turno = ++E.turno;
    const altura = hoja.scrollTop;
    Object.assign(E, { libro, cap, vista: 'leer', de: marcar ? de : 0, a: marcar ? a || de : 0 });
    pintarCabecera();
    const espera = setTimeout(() => { if (turno === E.turno) { E.datos = null; hoja.replaceChildren(nodo('div', 'bib-espera')); pintarPie(); } }, 140);
    let datos = null;
    try { datos = await traerLibro(E.version, libro); } catch { /* se avisa abajo */ }
    clearTimeout(espera);
    if (turno !== E.turno) return;
    E.datos = datos;
    if (!datos) { sinConexion('No se pudo abrir este capítulo.'); return; }
    // La versión puede traer juntos los versículos que en otra van separados
    if (E.de) { const p = armarPasaje(E.version, E, datos); if (p) Object.assign(E, leerPasaje(p.pasaje)); else E.de = E.a = 0; }
    pintarCapitulo();
    if (mismo) hoja.scrollTop = altura;
    const n = mirar && [...hoja.querySelectorAll('.bib-v')].find((x) => +x.dataset.a >= mirar);
    if (!mismo) hoja.scrollTop = 0;
    if (n && (!mismo || !seVe(n))) hoja.scrollTop = Math.max(0, n.offsetTop - (n.offsetTop < hoja.clientHeight * 0.55 ? n.offsetTop : hoja.clientHeight * 0.2 + (E.volver ? 20 : 0)));
    pintarPie();
    guardar();
  }
  function sinConexion(que) {
    const p = nodo('p', 'bib-aviso', `${que} Revisa la conexión. `);
    p.append(boton('bib-enlace', 'Intentar otra vez', { bib: 'reintentar' }));
    hoja.replaceChildren(p);
    pintarPie();
  }
  const seVe = (n) => n.offsetTop >= hoja.scrollTop && n.offsetTop + Math.min(n.offsetHeight, 60) <= hoja.scrollTop + hoja.clientHeight;

  function pintarCapitulo() {
    const id = idioma();
    const piezas = piezasDe(E.datos, E.cap);
    const cuerpo = nodo('div', `bib-texto${POESIA.has(E.libro) ? ' bib-verso' : ''}`);
    const titulo = E.datos.t && E.datos.t[E.cap];
    const partes = [];
    if (E.volver) partes.push(boton('bib-enlace bib-volver bib-fija', `‹ Volver a «${E.volver}»`, { bib: 'volver' }));
    if (titulo) partes.push(nodo('p', 'bib-encabezado', titulo));
    cuerpo.append(nodo('span', `bib-capitular${E.cap > 99 ? ' bib-tres' : ''}`, E.cap));
    for (const x of piezas) {
      const v = nodo('span', 'bib-v');
      v.dataset.de = x.de;
      v.dataset.a = x.a;
      v.dataset.clase = 'versiculo';
      v.dataset.clave = '@';
      v.setAttribute('role', 'button');
      const n = x.a > x.de ? `${x.de}-${x.a}` : String(x.de);
      v.setAttribute('aria-label', `${DICHO[id].versiculo} ${n}. ${x.texto}`);
      if (x.de > 1 || x.a > 1) v.append(nodo('sup', 'bib-n', n));
      v.append(nodo('span', 'bib-tinta', x.texto));
      cuerpo.append(v, ' ');
    }
    partes.push(cuerpo);
    const s = vecino(1);
    if (s) partes.push(boton('bib-enlace bib-sigue', `${nombreCapitulo(s.libro, s.cap, E.version)} ›`, { paso: 1 }));
    hoja.replaceChildren(...partes);
    marcar(true);
  }

  // ---------- Selección: los versículos sueltos de una versión que todavía no se puede poner completa ----------
  /** Abre la lista. Con `de`, o con un capítulo buscado, lleva a ese pasaje; si no está, dice en qué versiones leerlo */
  async function irSuelta({ libro, cap, de, a }, subraya) {
    const turno = ++E.turno;
    Object.assign(E, { libro, cap, vista: 'leer', de: 0, a: 0, datos: null, seleccion: null });
    pintarCabecera();
    try { E.seleccion = await traerSeleccion(E.version); } catch { E.seleccion = null; }
    if (turno !== E.turno) return;
    if (!E.seleccion) { sinConexion('No se pudieron abrir estos versículos.'); return; }
    pintarCabecera();
    E.datos = libroSuelto(E.seleccion, libro);
    const x = subraya && E.seleccion.find((v) => v.libro === libro && v.cap === cap && (!de || (v.a >= de && v.de <= (a || de))));
    if (x && de) [E.de, E.a] = [x.de, x.a];
    pintarSuelta(subraya && !x ? { libro, cap, de, a } : null);
    const n = x && [...hoja.querySelectorAll('.bib-v')][E.seleccion.indexOf(x)];
    hoja.scrollTop = n && n.offsetTop > hoja.clientHeight * 0.55 ? n.offsetTop - hoja.clientHeight * 0.2 : 0;
    pintarPie();
    guardar();
  }
  function pintarSuelta(falta) {
    const v = versionDe(E.version);
    const partes = [];
    if (E.volver) partes.push(boton('bib-enlace bib-volver bib-fija', `‹ Volver a «${E.volver}»`, { bib: 'volver' }));
    if (falta) {
      const cita = nombreCapitulo(falta.libro, falta.cap, E.version) + (falta.de ? `:${falta.de}${falta.a > falta.de ? '-' + falta.a : ''}` : '');
      const otra = VERSIONES.find((x) => x.idioma === v.idioma && !esSeleccion(x.id));
      const p = nodo('p', 'bib-aviso bib-falta', `${cita} no está entre los versículos escogidos de esta versión. `);
      p.append(boton('bib-enlace', `Leerlo en la ${otra.nombre}`, { version: otra.id, pasaje: escribirPasaje({ ...falta, de: falta.de || 1, a: falta.a || falta.de || 1 }), entero: falta.de ? '' : 'si' }));
      partes.push(p);
    }
    const cuerpo = nodo('div', 'bib-texto bib-sueltos');
    cuerpo.append(...E.seleccion.map((x) => {
      const n = nodo('div', 'bib-v');
      Object.assign(n.dataset, { libro: x.libro, cap: x.cap, de: x.de, a: x.a, clase: 'versiculo', clave: '@' });
      const cita = `${nombreCapitulo(x.libro, x.cap, E.version)}:${x.de}${x.a > x.de ? '-' + x.a : ''}`;
      n.setAttribute('role', 'button');
      n.setAttribute('aria-label', `${cita}. ${x.texto}`);
      n.append(nodo('b', '', cita), nodo('span', 'bib-tinta', x.texto));
      return n;
    }));
    const derechos = nodo('p', 'bib-derechos', `${v.aviso} `);
    if (v.enlace) { const l = nodo('a', '', v.enlace.replace(/^https?:\/\//, '')); l.href = v.enlace; l.target = '_blank'; l.rel = 'noopener'; derechos.append(l); }
    partes.push(cuerpo, derechos);
    hoja.replaceChildren(...partes);
    marcar(true);
  }

  function marcar(quieto) {
    hoja.classList.toggle('bib-quieta', !!quieto);
    const vs = [...hoja.querySelectorAll('.bib-v')];
    for (const v of vs) v.setAttribute('aria-pressed', String(!!E.de && +v.dataset.de >= E.de && +v.dataset.a <= E.a && (!v.dataset.libro || (v.dataset.libro === E.libro && +v.dataset.cap === E.cap))));
    const foco = vs.find((v) => v === document.activeElement) || vs.find((v) => v.getAttribute('aria-pressed') === 'true') || vs[0];
    for (const v of vs) v.tabIndex = v === foco ? 0 : -1;
    if (quieto) requestAnimationFrame(() => hoja.classList.remove('bib-quieta'));
  }

  // Un toque subraya. El versículo de al lado se suma; uno lejano empieza de nuevo; los de las puntas se quitan
  function tocar(v, seguido) {
    const de = +v.dataset.de;
    const a = +v.dataset.a;
    const antes = [E.de, E.a];
    let corto = '';
    const { libro, cap } = v.dataset;
    if (libro && (libro !== E.libro || +cap !== E.cap)) Object.assign(E, { libro, cap: +cap, de: 0, a: 0, datos: libroSuelto(E.seleccion, libro) });
    if (!E.de) [E.de, E.a] = [de, a];
    else if (de >= E.de && a <= E.a) {
      if (de === E.de && a === E.a) E.de = E.a = 0;
      else if (de === E.de) E.de = a + 1;
      else if (a === E.a) E.a = de - 1;
      else [E.de, E.a] = [de, a];
    } else if (seguido || de === E.a + 1 || a === E.de - 1) {
      [E.de, E.a] = [Math.min(E.de, de), Math.max(E.a, a)];
      const p = eleccion();
      if (p && p.texto.length > LARGO_MAXIMO) { [E.de, E.a] = antes; corto = 'Hasta ahí llega lo que se lee bien impreso.'; }
    } else [E.de, E.a] = [de, a];
    // Entre dos versículos juntos pueden faltar números (algunas versiones los dejan fuera)
    const p = eleccion();
    if (p) Object.assign(E, leerPasaje(p.pasaje));
    marcar();
    pintarPie(corto);
    guardar();
    if (p) o.decir(`${p.ref}, subrayado`);
  }

  // ---------- Pie: lo subrayado y qué hacer con ello ----------
  let pieEscrito = '';
  function pintarPie(aviso = '') {
    const p = E.vista === 'leer' ? eleccion() : null;
    const el = o.elegido();
    const donde = o.lugar();
    const firma = JSON.stringify([p, el && [el.id, el.version, el.pasaje, el.ref], donde, aviso]);
    if (firma === pieEscrito) return;
    pieEscrito = firma;
    pie.hidden = !p;
    if (!p) { pie.replaceChildren(); return; }
    const suyo = el && pasajeDe(el);
    const puesto = suyo && escribirPasaje(suyo) === p.pasaje && versionDe(el.version).id === p.version;
    const partes = [];
    if (puesto) {
      partes.push(nodo('p', 'bib-nota', `${p.ref} ya está en ${donde}. Elige otro versículo o cambia de versión.`));
    } else if (el) {
      const b = boton('bib-poner', null, { bib: 'cambiar' });
      b.append(nodo('b', '', p.ref), nodo('span', '', `Ponerlo en lugar de ${el.ref}`));
      partes.push(b, ponedor(p, 'bib-aparte', 'Poner aparte'));
    } else {
      partes.push(ponedor(p, 'bib-poner', `Poner en ${donde}`));
    }
    if (aviso) partes.push(nodo('p', 'bib-nota', aviso));
    pie.replaceChildren(...partes);
  }
  // Es también una pieza de la bandeja: se puede arrastrar hasta su sitio
  function ponedor(p, clase, texto) {
    const b = boton(`ed-item ${clase}`, null, { clase: 'versiculo', clave: '@' });
    if (clase === 'bib-poner') b.append(nodo('b', '', p.ref), nodo('span', '', texto)); else b.textContent = texto;
    return b;
  }

  // ---------- Índice ----------
  function verLibros() {
    if (suelta()) { ir(E, { marcar: false }); return; }
    const id = idioma();
    E.turno += 1;
    E.vista = 'libros';
    pintarCabecera();
    hoja.replaceChildren(...SECCIONES.map((s, i) => {
      const sec = nodo('section', 'bib-seccion');
      const lista = nodo('div', 'bib-libros');
      lista.append(...LIBROS.filter((l) => l.s === i).map((l) => { const b = boton('', l[id], { libro: l.id }); if (l.id === E.libro) b.setAttribute('aria-current', 'true'); return b; }));
      sec.append(nodo('h5', '', s[id]), lista);
      return sec;
    }));
    const actual = hoja.querySelector('[aria-current]');
    hoja.scrollTop = actual && actual.offsetTop > hoja.clientHeight * 0.7 ? actual.offsetTop - hoja.clientHeight * 0.4 : 0;
    pintarPie();
  }
  function verCapitulos(libro) {
    const l = libroDe(libro);
    if (l.caps === 1) { ir({ libro, cap: 1 }); return; }
    E.turno += 1;
    E.vista = 'capitulos';
    E.indice = libro;
    pintarCabecera();
    const rejilla = nodo('div', 'bib-capitulos');
    rejilla.append(...Array.from({ length: l.caps }, (_, i) => { const b = boton('', String(i + 1), { cap: i + 1 }); if (libro === E.libro && i + 1 === E.cap) b.setAttribute('aria-current', 'true'); return b; }));
    hoja.replaceChildren(boton('bib-enlace bib-volver', `‹ ${DICHO[idioma()].libros}`, { bib: 'libros' }), rejilla);
    hoja.scrollTop = 0;
    pintarPie();
  }

  // ---------- Búsqueda ----------
  let corte = null;
  let reloj = 0;
  function buscar(ya) {
    clearTimeout(reloj);
    const escrito = campo.value.trim();
    if (corte) corte.abort();
    if (!escrito) { if (E.vista === 'buscar') { E.volver = ''; ir(E, { mismo: false }); } return; }
    const cita = leerCita(escrito);
    if (cita && cita.cap) { reloj = setTimeout(() => { E.volver = ''; ir({ libro: cita.libro.id, cap: cita.cap, de: cita.de, a: cita.a }); }, ya ? 0 : 260); return; }
    if (escrito.length < 2) return;
    reloj = setTimeout(() => porPalabras(escrito, cita), ya ? 0 : cita ? 200 : 420);
  }
  async function porPalabras(escrito, cita) {
    const turno = ++E.turno;
    const id = idioma();
    E.vista = 'buscar';
    pintarCabecera();
    lugar.firstElementChild.textContent = `«${escrito}»`;
    pintarPie();
    const arriba = nodo('div', 'bib-sugeridos');
    if (cita && cita.fuera) arriba.append(nodo('p', 'bib-aviso', `${cita.libro[id]} tiene ${DICHO.es.capitulos(cita.libro.caps)}.`));
    const libros = suelta() ? [] : /\d/.test(escrito) && !cita ? [] : cita ? [cita.libro, ...cita.otros] : buscarLibros(escrito);
    arriba.append(...libros.slice(0, 4).map((l) => { const b = boton('', null, { libro: l.id }); b.append(nodo('b', '', l[id]), nodo('span', '', DICHO[id].capitulos(l.caps))); return b; }));
    const cuenta = nodo('p', 'bib-cuenta', '');
    const lista = nodo('div', 'bib-hallados');
    hoja.replaceChildren(...(arriba.childNodes.length ? [arriba] : []), cuenta, lista);
    hoja.scrollTop = 0;
    if (cita && cita.fuera) { cuenta.remove(); return; }
    cuenta.textContent = 'Buscando…';
    corte = new AbortController();
    const { signal } = corte;
    let pintado = 0;
    const pintar = ({ listos, hallados, total }) => {
      if (signal.aborted || turno !== E.turno) return;
      const fin = listos === LIBROS.length;
      if (!fin && listos - pintado < 12) return;
      pintado = listos;
      cuenta.textContent = !total ? (fin ? `«${escrito}» no aparece en ${suelta() ? 'los versículos escogidos de esta versión' : `la ${versionDe(E.version).nombre}`}. Prueba con otra palabra o con otra versión.` : 'Buscando…')
        : total === 1 ? 'Un versículo' : `${total.toLocaleString('es-CO')} versículos${total > MAX_HALLADOS ? `. Estos son los primeros ${MAX_HALLADOS}` : ''}`;
      lista.replaceChildren(...hallados.slice(0, MAX_HALLADOS).map((x) => {
        const b = boton('bib-hallado', null, { pasaje: escribirPasaje(x) });
        const t = nodo('span');
        const trozos = resaltar(x.texto, escrito);
        // Si la palabra está lejos del comienzo, se enseña desde un poco antes
        const antes = trozos[0][1] ? '' : trozos[0][0];
        if (antes.length > 70) trozos[0][0] = '… ' + antes.slice(antes.indexOf(' ', antes.length - 46) + 1);
        t.append(...trozos.map(([s, si]) => (si ? nodo('mark', '', s) : s)));
        b.append(nodo('b', '', `${nombreCapitulo(x.libro, x.cap, E.version)}:${x.de}${x.a > x.de ? '-' + x.a : ''}`), t);
        return b;
      }));
    };
    try { await buscarPalabras(E.version, escrito, pintar, signal); } catch { if (!signal.aborted && turno === E.turno) cuenta.textContent = 'No se pudo buscar. Revisa la conexión e inténtalo otra vez.'; }
  }

  // ---------- Versión ----------
  function ponerVersion(id) {
    if (id === E.version) return;
    const antes = suelta();
    E.version = id;
    ultima[idioma()] = id;
    if (E.vista === 'leer') ir(E, { mismo: !antes, mirar: E.de, marcar: !!E.de });
    else if (E.vista === 'libros') verLibros();
    else if (E.vista === 'capitulos' && !suelta()) verCapitulos(E.indice);
    else if (E.vista === 'capitulos') verLibros();
    else porPalabras(campo.value.trim(), leerCita(campo.value.trim()));
    guardar();
  }

  // ---------- Entradas ----------
  raiz.addEventListener('click', (ev) => {
    const b = ev.target.closest('button, .bib-v');
    if (!b || !raiz.contains(b)) return;
    if (b.classList.contains('bib-v')) { if (!o.fueArrastre()) tocar(b, ev.shiftKey); return; }
    const d = b.dataset;
    if (d.version) { E.version = d.version; ultima[idioma()] = d.version; ir(leerPasaje(d.pasaje), { marcar: !d.entero }); }
    else if (d.idioma) ponerVersion(ultima[d.idioma]);
    else if (b === lugar) { if (E.vista === 'leer') { campo.value = ''; E.volver = ''; verLibros(); } else ir(E); }
    else if (d.paso) { const s = vecino(+d.paso); if (s) { E.volver = ''; ir(s); } }
    else if (d.libro) { campo.value = ''; verCapitulos(d.libro); }
    else if (d.cap) ir({ libro: E.indice, cap: +d.cap });
    else if (d.pasaje) { E.volver = campo.value.trim(); ir(leerPasaje(d.pasaje)); }
    else if (d.bib === 'volver') { campo.value = E.volver; E.volver = ''; buscar(true); }
    else if (d.bib === 'libros') verLibros();
    else if (d.bib === 'reintentar') ir(E);
    else if (d.bib === 'cambiar') o.cambiar();
  });
  campo.addEventListener('input', () => buscar(false));
  eligeVersion.addEventListener('change', () => ponerVersion(eligeVersion.value));
  // Las teclas de aquí son para leer, no atajos de la mesa
  raiz.addEventListener('keydown', (ev) => {
    if (ev.target === campo) {
      if (ev.key === 'Enter') { ev.preventDefault(); buscar(true); if (matchMedia('(pointer: coarse)').matches) campo.blur(); }
      else if (ev.key === 'Escape' && campo.value) { campo.value = ''; buscar(true); }
      ev.stopPropagation();
      return;
    }
    if (ev.ctrlKey || ev.metaKey) return;
    const v = ev.target.closest('.bib-v');
    if (v && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); tocar(v, ev.shiftKey); }
    else if (v && ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(ev.key)) {
      ev.preventDefault();
      const otro = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? v.nextElementSibling : v.previousElementSibling;
      if (otro && otro.classList.contains('bib-v')) { v.tabIndex = -1; otro.tabIndex = 0; otro.focus(); }
    }
    ev.stopPropagation();
  });

  ir(inicio, { marcar: false });

  return {
    nodo: raiz,
    eleccion,
    /** Pone la lectura en el versículo que ya está en la agenda, subrayado y en su versión */
    abrir(el) {
      const p = pasajeDe(el);
      campo.value = '';
      E.volver = '';
      E.version = versionDe(el.version).id;
      ultima[idioma()] = E.version;
      if (p) ir(p); else verLibros();
    },
    /** Cambió lo elegido en la agenda, o la tapa que se está haciendo */
    refrescar: () => pintarPie(),
    /** Un versículo que se va a arrastrar queda subrayado; si ya lo estaba, con sus vecinos, no cambia nada */
    subrayar(v) { if (v.classList.contains('bib-v') && v.getAttribute('aria-pressed') !== 'true') { E.de = E.a = 0; tocar(v); } },
    /** Lo que se lleva el puntero al arrastrar */
    fantasma() {
      const p = eleccion();
      const n = nodo('div', 'bib-fantasma');
      if (p) n.append(nodo('p', '', p.texto), nodo('b', '', p.ref));
      return n;
    }
  };
}
