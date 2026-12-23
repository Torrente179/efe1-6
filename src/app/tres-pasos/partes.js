// La parte física de la agenda sobre la mesa de trabajo: cada pieza (tapa, lomo, contraportada,
// hojas, elástico, cinta, anillos) se puede tocar y cambiar. También pinta la bandeja de
// materiales y las medidas (regla, cotas y margen de seguridad), que aparecen con un clic.
//
// El editor (editor.js) lo crea con crearPartes(e) y le avisa cuando mide, repinta o cambia de
// superficie. El estado vive en materia.js; aquí solo se lee y se pide cambiarlo.
import { materia, mezclarHex } from './materia.js';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const pesos = (n) => '$' + Math.round(n).toLocaleString('es-CO');
const masMenos = (n) => (n > 0 ? '+ ' + pesos(n) : 'Incluido');
const T = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
const ICONO_REGLA = `<svg viewBox="0 0 20 20" width="17" height="17" ${T} aria-hidden="true"><rect x="2.5" y="7" width="15" height="6" rx="1.2"/><path d="M6 7v2.5M9 7v3.5M12 7v2.5M15 7v3.5"/></svg>`;

const NOMBRE_PARTE = {
  tapa: 'Tapa', lomo: 'Lomo', contra: 'Contraportada', papel: 'Hojas', elastico: 'Cierre elástico', cinta: 'Cinta separadora', anillos: 'Anillos'
};
const NOMBRE_CORTO = { elastico: 'Elástico', cinta: 'Cinta' };   // en la lista del pie, donde el sitio es justo
const NOMBRE_ENC = { libro: 'Libro cosido', argolla: 'Argolla', flexible: 'Flexible' };
const FICHAS_CONTRA = ['tono0', 'tono1', 'tono2', 'tono3', 'tono4', 'fondo', 'acento'];
const NOMBRE_FICHA = { tono0: 'Tono 1', tono1: 'Tono 2', tono2: 'Tono 3', tono3: 'Tono 4', tono4: 'Tono 5', fondo: 'Color de fondo', acento: 'Color de acento' };

export function crearPartes(e) {
  const { raiz, escenario, mesa, cajaSup, superficieEl, barraSup } = e;
  const C = materia.catalogo;
  const limpiezas = [];
  const oir = (obj, tipo, fn, opc) => { obj.addEventListener(tipo, fn, opc); limpiezas.push(() => obj.removeEventListener(tipo, fn, opc)); };
  const crear = (etiqueta, clase, html = '') => { const n = document.createElement(etiqueta); n.className = clase; n.innerHTML = html; return n; };

  let sel = null;       // parte elegida, o null
  let medidas = false;  // regla, cotas y margen a la vista
  let W = 0;
  let H = 0;

  // ----- nodos -----
  const bajo = crear('div', 'ed-fis-bajo', '<i class="ed-fis-contra"></i><i class="ed-fis-bloque"></i><i class="ed-fis-cinta"></i>');
  cajaSup.insertBefore(bajo, superficieEl);
  const acabadoEl = crear('i', 'ed-fis-acabado');
  const luzEl = crear('i', 'ed-fis-luz');
  const margenEl = crear('i', 'ed-fis-margen');
  margenEl.hidden = true;
  superficieEl.append(acabadoEl, luzEl, margenEl);

  const alto = crear('div', 'ed-fis-alto', `
    <button type="button" class="ed-parte ed-parte-lomo" data-parte="lomo" aria-label="Lomo"></button>
    <button type="button" class="ed-parte ed-parte-elastico" data-parte="elastico" aria-label="Cierre elástico"><i></i><i></i></button>
    <button type="button" class="ed-parte ed-parte-anillos" data-parte="anillos" aria-label="Anillos">${'<i></i>'.repeat(17)}</button>
    <button type="button" class="ed-parte ed-parte-papel" data-parte="papel" aria-label="Hojas"></button>
    <button type="button" class="ed-parte ed-parte-contra" data-parte="contra" aria-label="Contraportada"></button>
    <button type="button" class="ed-parte ed-parte-cinta" data-parte="cinta" aria-label="Cinta separadora"></button>
    <div class="ed-medidas" hidden>
      <i class="ed-cota-v"><b>210 mm</b></i>
      <i class="ed-plomada"><b></b></i>
      <div class="ed-regla"><i class="ed-regla-marcas"></i><span class="ed-regla-nums"></span></div>
    </div>`);
  cajaSup.insertBefore(alto, superficieEl.nextSibling);
  const medidasEl = alto.querySelector('.ed-medidas');
  const reglaEl = alto.querySelector('.ed-regla');
  const parteEl = (id) => alto.querySelector(`[data-parte="${id}"]`);

  const lista = crear('div', 'ed-partes-lista');
  lista.setAttribute('role', 'group');
  lista.setAttribute('aria-label', 'Partes de la agenda');
  mesa.append(lista);

  const capsula = crear('div', 'ed-parte-cap');
  capsula.hidden = true;
  escenario.append(capsula);

  const btMedidas = crear('button', 'ed-medidas-bt', `${ICONO_REGLA}<span>Medidas</span>`);
  btMedidas.type = 'button';
  btMedidas.setAttribute('aria-pressed', 'false');
  barraSup.insertBefore(btMedidas, barraSup.querySelector('.ed-historial'));

  const lateral = crear('aside', 'ed-materia');
  lateral.setAttribute('aria-label', 'Materiales y encuadernación');
  const panel = crear('div', 'ed-mat-panel');
  lateral.append(panel);
  raiz.append(lateral);

  // ----- lectura -----
  // Vista por detrás, la agenda es la misma tapa en espejo: el lomo queda a la derecha y el elástico a la izquierda
  const atras = () => e.superficie() === 'contraportada';
  const enPortada = () => e.superficie() === 'portada' || atras();
  const mat = () => materia.materiales();
  const info = () => materia.info();
  const paleta = () => e.paleta();
  const ficha = (v) => {
    if (esHex(v)) return v;
    const p = paleta();
    if (v === 'fondo') return p.fondo;
    if (v === 'acento') return p.acento;
    const m = /^tono([0-4])$/.exec(v || '');
    return m ? p.tonos[+m[1]] : p.tonos[4];
  };
  // Color con el que se ve la contraportada y el lomo: el del material si va estampada
  const colorContra = () => (materia.estampa() ? materia.estampa().base : ficha(materia.contra()));
  const colorDetalle = () => {
    const t = info().tonoDetalleObj;
    if (t && esHex(t.hex)) return t.hex;
    return materia.estampa() ? mezclarHex(materia.estampa().base, '#000000', 0.3) : paleta().tonos[4];
  };
  // Por detrás, lo que asoma debajo es el filo de la portada
  const colorPortada = () => { const c = !(materia.estampa() || (e.externa && e.externa())) && e.colorPortada ? e.colorPortada() : ''; return materia.estampa() ? materia.estampa().base : c || paleta().tonos[3]; };
  const lomoVisible = () => materia.lomo() || `${e.nombre() || 'Tu nombre'} · 2027`;
  const admite = () => {
    const enc = info().encuadernacionObj;
    return { lomo: !!enc.tieneLomo, cinta: enc.admiteCinta !== false, elastico: enc.admiteElastico !== false, anillos: enc.id === 'argolla' };
  };
  const partesVisibles = () => {
    if (!enPortada()) return ['papel'];
    const a = admite();
    return [!atras() && 'tapa', atras() && 'contra', a.lomo && 'lomo', a.anillos && 'anillos', !atras() && 'contra', 'papel', a.elastico && 'elastico', a.cinta && 'cinta'].filter(Boolean);
  };

  // ----- pintado de lo físico -----
  function pintarFisico() {
    const m = mat();
    const i = info();
    const a = admite();
    const estampa = e.externa && e.externa() ? null : materia.estampa();
    const portada = enPortada();
    const d = colorDetalle();
    raiz.dataset.enc = m.encuadernacion;
    raiz.dataset.acabado = m.acabado;
    if (estampa && portada) raiz.dataset.estampada = estampa.tipo; else delete raiz.dataset.estampada;
    const s = raiz.style;
    s.setProperty('--fis-contra', colorContra());
    s.setProperty('--fis-abajo', atras() ? colorPortada() : colorContra());
    s.setProperty('--fis-canto', i.papelObj.cantoHex || '#eadfc8');
    s.setProperty('--fis-papel', i.papelObj.hexPantalla || '#f4ecdc');
    s.setProperty('--fis-tapa', estampa ? estampa.base : 'transparent');
    s.setProperty('--fis-det-1', mezclarHex(d, '#000000', 0.32));
    s.setProperty('--fis-det-2', mezclarHex(d, '#ffffff', 0.2));
    s.setProperty('--fis-det-3', d);
    const an = esHex(i.anilloObj.hex) ? i.anilloObj.hex : '#d4af5a';
    s.setProperty('--fis-an-1', mezclarHex(an, '#ffffff', 0.45));
    s.setProperty('--fis-an-2', an);
    s.setProperty('--fis-an-3', mezclarHex(an, '#000000', 0.45));
    bajo.hidden = !portada;
    acabadoEl.hidden = luzEl.hidden = !portada;
    parteEl('lomo').hidden = !(portada && a.lomo);
    parteEl('anillos').hidden = !(portada && a.anillos);
    parteEl('elastico').hidden = !(portada && a.elastico && m.elastico);
    parteEl('cinta').hidden = !(portada && a.cinta && m.cinta);
    bajo.querySelector('.ed-fis-cinta').hidden = !(a.cinta && m.cinta);
    parteEl('contra').hidden = !portada || atras();
    parteEl('papel').hidden = !portada;
    const visibles = partesVisibles();
    if (sel && !visibles.includes(sel)) sel = null;
    for (const b of alto.querySelectorAll('[data-parte]')) b.classList.toggle('ed-parte-sel', b.dataset.parte === sel);
    superficieEl.classList.toggle('ed-tapa-sel', sel === 'tapa' || (sel === 'contra' && atras()) || (sel === 'papel' && !portada));
    bajo.classList.toggle('ed-canto-sel', sel === 'papel');
    bajo.classList.toggle('ed-contra-sel', sel === 'contra' && !atras());
    bajo.classList.toggle('ed-cinta-sel', sel === 'cinta');
    lista.innerHTML = visibles.map((id) => `<button type="button" data-parte="${id}" aria-pressed="${id === sel}">${NOMBRE_CORTO[id] || NOMBRE_PARTE[id]}</button>`).join('');
  }

  function pintarMedidas() {
    btMedidas.setAttribute('aria-pressed', String(medidas));
    medidasEl.hidden = margenEl.hidden = !medidas;
    if (!medidas || !W) return;
    const portada = enPortada();
    const anchoMm = portada ? 148 : 296;
    const cm = (W / anchoMm) * 10;
    const libre = Math.max(0, (mesa.clientWidth - W) / 2 - 14);
    const n = Math.max(Math.ceil(anchoMm / 10), Math.min(portada ? 20 : 31, Math.floor((W + libre - 26) / cm)));
    reglaEl.style.width = Math.round(14 + n * cm + 12) + 'px';
    reglaEl.style.top = H + (portada ? 46 : 18) + 'px';
    reglaEl.style.setProperty('--cm', cm + 'px');
    let nums = '';
    const salto = cm < 15 ? 2 : 1;
    for (let k = 0; k <= n; k += salto) nums += `<b style="left:${(14 + k * cm).toFixed(2)}px">${k}</b>`;
    alto.querySelector('.ed-regla-nums').innerHTML = nums;
    const plomada = alto.querySelector('.ed-plomada');
    plomada.style.height = (portada ? 38 : 10) + 'px';
    plomada.querySelector('b').textContent = `${anchoMm} mm`;
    margenEl.style.inset = ((W / anchoMm) * 5).toFixed(1) + 'px';
  }

  // ----- bandeja de materiales -----
  function miniTapa(canvas) {
    const g = canvas.getContext('2d');
    const estampa = materia.estampa();
    const origen = e.fondoLienzo();
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (estampa || !origen || !origen.width) {
      g.fillStyle = estampa ? estampa.base : paleta().tonos[3];
      g.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      try { g.drawImage(origen, 0, 0, canvas.width, canvas.height); } catch { g.fillStyle = paleta().tonos[3]; g.fillRect(0, 0, canvas.width, canvas.height); }
    }
  }

  function pintarPanel() {
    const m = mat();
    const p = paleta();
    const externa = !!(e.externa && e.externa());
    const estampa = externa ? null : materia.estampa();
    const tonos = (lista2, actual, atributo) => lista2.map((t) => `<button type="button" class="ed-mat-tono" data-fis="${atributo}" data-v="${t.id}" aria-pressed="${t.id === actual}" aria-label="${esc(t.nombre)}" title="${esc(t.nombre)}" style="--c:${esHex(t.hex) ? t.hex : paleta().tonos[4]}"></button>`).join('');
    const enc = C.encuadernaciones.map((x) => `
      <button type="button" class="ed-mat-enc ed-mat-enc-${x.id}" data-fis="encuadernacion" data-v="${x.id}" aria-pressed="${x.id === m.encuadernacion}" title="${esc(x.descripcion || '')}">
        <span class="ed-mat-mini"><canvas width="100" height="142"></canvas>${x.id === 'argolla' ? `<i class="ed-mat-aros">${'<i></i>'.repeat(10)}</i>` : ''}</span>
        <b>${esc(NOMBRE_ENC[x.id] || x.nombreCorto || x.nombre)}</b><em>${pesos(x.precioBase)}</em>
      </button>`).join('');
    const acabados = C.acabados.map((x) => {
      const elegido = x.id === m.acabado;
      const impreso = x.admiteFondoArte !== false;
      const tonoObj = !impreso && Array.isArray(x.tonos) ? (x.tonos.find((t) => t.id === m.tonoCubierta) || x.tonos[0]) : null;
      const c = tonoObj ? tonoObj.hex : (x.id === 'terciopelo' ? p.tonos[3] : p.tonos[2]);
      const nombre = (x.nombreCorto || x.nombre) + (elegido && tonoObj ? ' · ' + tonoObj.nombre : '');
      const vetado = !impreso && externa;
      return `<button type="button" class="ed-mat-fila" data-fis="acabado" data-v="${x.id}" aria-pressed="${elegido}" title="${esc(x.descripcion || '')}"${vetado ? ' disabled' : ''}>
          <i class="ed-mat-disco ed-mat-${x.id}" style="--c:${c};--canto:${mezclarHex(c, '#000000', 0.38)}"></i>
          <span><b>${esc(nombre)}</b><em>${vetado ? 'No va con la portada del modo avanzado' : masMenos(x.suplemento)}</em></span>
        </button>`
        + (elegido && !impreso ? `<div class="ed-mat-sub">${tonos(x.tonos || [], m.tonoCubierta, 'tonoCubierta')}</div>` : '');
    }).join('');
    const estampados = estampa ? `<div class="ed-mat-seg" role="group" aria-label="Estampado">${C.estampados.map((x) => `<button type="button" data-fis="estampado" data-v="${x.id}" aria-pressed="${x.id === m.estampado}">${esc(x.nombre.replace('Lámina ', '').replace('Tinta UV ', '').replace('Bajo relieve en seco', 'en seco'))}</button>`).join('')}</div>` : '';
    const papeles = C.papeles.map((x) => `
      <button type="button" class="ed-mat-papel" data-fis="papel" data-v="${x.id}" aria-pressed="${x.id === m.papel}" title="${esc(x.descripcion || '')}">
        <i style="--c:${x.hexPantalla};--fibra:${x.fibra ? 0.3 : 0.08}"></i><b>${esc(x.id === 'cana' ? 'Caña' : x.id === 'blanco' ? 'Blanco' : 'Marfil')}</b><em>${x.gramaje} g</em><em>${masMenos(x.suplemento)}</em>
      </button>`).join('');
    const a = admite();
    const interruptor = (clave, nombre, vale) => `<div class="ed-mat-detalle${vale ? '' : ' ed-mat-no'}"><span>${nombre}</span>${vale
      ? `<button type="button" class="ed-mat-int" data-fis="${clave}" data-v="${m[clave] ? '0' : '1'}" role="switch" aria-checked="${!!m[clave]}" aria-label="${nombre}"></button>`
      : '<em>No lleva</em>'}</div>`;
    panel.innerHTML = `
      <section class="ed-mat-sec" data-seccion="encuadernacion"><h4>Encuadernación</h4><div class="ed-mat-encs">${enc}</div></section>
      <section class="ed-mat-sec" data-seccion="acabado"><h4>Acabado de la tapa</h4>${acabados}${estampados}</section>
      <section class="ed-mat-sec" data-seccion="papel"><h4>Papel <small>${materia.paginas()} páginas</small></h4><div class="ed-mat-papeles">${papeles}</div></section>
      <section class="ed-mat-sec" data-seccion="detalles"><h4>Detalles</h4>
        <div class="ed-mat-par">${interruptor('cinta', 'Cinta', a.cinta)}${interruptor('elastico', 'Elástico', a.elastico)}</div>
        <div class="ed-mat-detalle"><span>Tono</span><span class="ed-mat-tonos">${tonos(C.detalles.tonosDetalle, m.tonoDetalle, 'tonoDetalle')}</span></div>
      </section>`;
    pintarMinis();
    // La página termina de pintar el arte de la portada un instante después: se copia otra vez
    marcarSeccion();
  }

  let esperaMinis = 0;
  // Si el arte aún no está pintado la copia sale vacía: se reintenta unas veces más
  function pintarMinis(intento = 0) {
    let listo = true;
    for (const c of panel.querySelectorAll('.ed-mat-mini canvas')) {
      miniTapa(c);
      try { if (c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 0) listo = false; } catch { /* lienzo no legible: se deja como está */ }
    }
    if (!listo && intento < 14) { clearTimeout(esperaMinis); esperaMinis = setTimeout(() => pintarMinis(intento + 1), 500); }
  }

  const SECCION_DE = { tapa: 'acabado', papel: 'papel', elastico: 'detalles', cinta: 'detalles', anillos: 'encuadernacion', lomo: 'encuadernacion' };
  function marcarSeccion() {
    for (const s of panel.querySelectorAll('.ed-mat-sec')) s.classList.toggle('ed-mat-viva', !!sel && SECCION_DE[sel] === s.dataset.seccion);
  }

  // ----- precio -----
  function pintarPrecio() {
    let importe;
    try { importe = materia.importe(!!e.llevaOro()); } catch { return; }
    const poner = (n, t) => { if (n.textContent !== t) n.textContent = t; };
    for (const n of document.querySelectorAll('[data-precio-vivo]')) poner(n, pesos(importe.total));
    const extras = importe.suplementos.map((x) => x.nombre.split(' · ')[0]).join(', ');
    const detalle = (importe.envioIncluido ? 'Envío incluido' : 'Más envío') + (extras ? ' · con ' + extras.toLowerCase() : '');
    for (const n of document.querySelectorAll('[data-precio-detalle]')) poner(n, detalle);
  }

  // ----- cápsula de la parte elegida -----
  // Los colores que ya usa la portada: tocar uno lo cambia en todas las piezas a la vez
  function coloresPortada() {
    const c = e.colores ? e.colores() : null;
    if (!c) return '';
    const cara = atras() ? 'contraportada' : 'portada';
    return (c.tapa && !atras() ? `<button type="button" class="ed-cap-color" data-fis="color-portada" data-v="@tapa"><i style="--c:${c.tapa}"></i><span>Color de la tapa</span></button>` : '')
      + (c.piezas.length ? `<p class="ed-cap-t">Colores de tus piezas</p><div class="ed-cap-tonos">${c.piezas.map((x) => `<button type="button" class="ed-mat-tono" data-fis="color-portada" data-v="${esc(x.valor)}" aria-label="Cambiar el color ${esc(x.plano)} en toda la ${cara}" title="Cambiar en toda la ${cara}" style="--c:${x.plano}"></button>`).join('')}</div>` : '');
  }
  function contenidoCapsula() {
    const m = mat();
    const i = info();
    const titulo = (t, sub = '') => `<h4><b>${t}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</h4>`;
    const tonosDetalle = `<div class="ed-cap-tonos">${C.detalles.tonosDetalle.map((t) => `<button type="button" class="ed-mat-tono" data-fis="tonoDetalle" data-v="${t.id}" aria-pressed="${t.id === m.tonoDetalle}" aria-label="${esc(t.nombre)}" title="${esc(t.nombre)}" style="--c:${esHex(t.hex) ? t.hex : paleta().tonos[4]}"></button>`).join('')}</div>`;
    const quitar = (clave, nombre) => `<div class="ed-cap-fila"><span>${nombre}</span><button type="button" class="ed-mat-int" data-fis="${clave}" data-v="${m[clave] ? '0' : '1'}" role="switch" aria-checked="${!!m[clave]}" aria-label="${nombre}"></button></div>`;
    if (sel === 'tapa' && e.externa && e.externa()) {
      return titulo('Tapa', i.acabadoObj.nombreCorto || i.acabadoObj.nombre)
        + '<p>La portada se hizo en el modo avanzado y va impresa tal cual. Para cambiarla, ábrela de nuevo allí. El acabado se elige en la bandeja de materiales; la tela y el cuero no admiten una portada impresa.</p>';
    }
    if (sel === 'tapa') {
      const estampa = materia.estampa();
      return titulo('Tapa', i.acabadoObj.nombreCorto || i.acabadoObj.nombre)
        + (estampa
          ? '<p>Sobre tela y cuero el diseño va estampado, sin colores ni fotos. Elige el tono y el estampado en la bandeja de materiales.</p>'
          : coloresPortada() + '<p>El arte y la lámina dorada se cambian en «Fondo». El acabado, en la bandeja de materiales.</p><button type="button" class="ed-cap-bt" data-fis="abrir-fondo">Cambiar el fondo</button>');
    }
    if (sel === 'elastico' || sel === 'cinta') {
      return titulo(NOMBRE_PARTE[sel], i.tonoDetalleObj.nombre) + quitar(sel, sel === 'cinta' ? 'Lleva cinta' : 'Lleva elástico') + tonosDetalle
        + '<p>El tono es el mismo para la cinta y el elástico.</p>';
    }
    if (sel === 'papel') {
      return titulo('Hojas', i.papelObj.nombreCorto || i.papelObj.nombre)
        + `<div class="ed-cap-lista">${C.papeles.map((x) => `<button type="button" data-fis="papel" data-v="${x.id}" aria-pressed="${x.id === m.papel}"><i style="--c:${x.hexPantalla}"></i><span>${esc(x.nombreCorto || x.nombre)}</span><em>${masMenos(x.suplemento)}</em></button>`).join('')}</div>`;
    }
    if (sel === 'anillos') {
      return titulo('Anillos', i.anilloObj.nombre)
        + `<div class="ed-cap-lista">${C.anillos.map((x) => `<button type="button" data-fis="anillo" data-v="${x.id}" aria-pressed="${x.id === m.anillo}"><i style="--c:${x.hex}"></i><span>${esc(x.nombre)}</span></button>`).join('')}</div>`;
    }
    if (sel === 'lomo') {
      const g = materia.geometria();
      return titulo('Lomo', `${String(g.lomoMm).replace('.', ',')} mm`)
        + `<div class="ed-cap-vista ed-cap-vista-lomo" style="--c:${colorContra()}"><span>${esc(lomoVisible())}</span></div>
           <label class="ed-cap-campo"><span>Texto del lomo</span><input type="text" data-fis-campo="lomo" maxlength="40" value="${esc(materia.lomo())}" placeholder="${esc(`${e.nombre() || 'Tu nombre'} · 2027`)}" autocomplete="off" spellcheck="false"></label>
           <p>Déjalo vacío para que lleve tu nombre y el año.</p>`;
    }
    if (sel === 'contra') {
      const disenar = atras() ? '' : '<button type="button" class="ed-cap-bt" data-fis="ir-atras">Diseñar la contraportada</button>';
      const estampa = materia.estampa();
      if (estampa) return titulo('Contraportada', i.tonoCubiertaObj ? i.tonoCubiertaObj.nombre : '') + '<p>Va en el mismo material y tono que la tapa. Lo que pongas en ella va estampado, sin colores ni fotos.</p>' + disenar;
      const actual = materia.contra();
      const otro = esHex(actual) ? actual : '';
      return titulo('Contraportada')
        + `<div class="ed-cap-tonos">${FICHAS_CONTRA.map((f) => `<button type="button" class="ed-mat-tono" data-fis="contra" data-v="${f}" aria-pressed="${f === actual}" aria-label="${NOMBRE_FICHA[f]}" title="${NOMBRE_FICHA[f]}" style="--c:${ficha(f)}"></button>`).join('')}</div>
           ${atras() ? `<button type="button" class="ed-cap-color" data-fis="color-portada" data-v="@tapa"><i style="--c:${otro || colorContra()}"></i><span>Otro color</span></button>${coloresPortada()}` : ''}
           <p>El lomo lleva el mismo color.</p>${disenar}`;
    }
    return '';
  }

  function colocarCapsula() {
    if (capsula.hidden) return;
    const base = escenario.getBoundingClientRect();
    const tapa = cajaSup.getBoundingClientRect();
    const nodo = sel && sel !== 'tapa' && sel !== 'contra' ? parteEl(sel) : null;
    const r = nodo && !nodo.hidden ? nodo.getBoundingClientRect() : tapa;
    const cw = capsula.offsetWidth;
    const ch = capsula.offsetHeight;
    const aLaIzquierda = atras() ? sel === 'elastico' || sel === 'papel' : sel === 'lomo' || sel === 'anillos';
    let x;
    let y;
    if (e.estrecho()) {
      x = (base.width - cw) / 2;
      y = base.height - ch - 8;
    } else {
      const derecha = tapa.right - base.left + 22;
      const izquierda = tapa.left - base.left - cw - 22;
      x = aLaIzquierda && izquierda >= 6 ? izquierda : (derecha + cw <= base.width - 6 ? derecha : (izquierda >= 6 ? izquierda : base.width - cw - 8));
      y = r.top - base.top + r.height / 2 - ch / 2;
      if (sel === 'contra' && !atras()) y = tapa.bottom - base.top - ch;
      if (sel === 'tapa' || (sel === 'contra' && atras())) y = tapa.top - base.top + 8;
    }
    capsula.style.left = Math.round(Math.max(6, Math.min(base.width - cw - 6, x))) + 'px';
    capsula.style.top = Math.round(Math.max(52, Math.min(base.height - ch - 8, y))) + 'px';
  }

  function pintarCapsula(conservarFoco) {
    if (!sel) { capsula.hidden = true; return; }
    const html = contenidoCapsula();
    if (!html) { capsula.hidden = true; return; }
    // Mientras se escribe en la cápsula no se rehace: se perdería el cursor
    if (!(conservarFoco && capsula.contains(document.activeElement) && document.activeElement.matches('input'))) {
      capsula.innerHTML = `<button type="button" class="ed-cap-cerrar" data-fis="cerrar" aria-label="Cerrar">×</button>${html}`;
      capsula.setAttribute('role', 'group');
      capsula.setAttribute('aria-label', NOMBRE_PARTE[sel] || 'Parte de la agenda');
    } else {
      const v = capsula.querySelector('.ed-cap-vista-lomo span');
      if (v) v.textContent = lomoVisible();
    }
    capsula.hidden = false;
    colocarCapsula();
  }

  let firmaPanel = '';
  let esperaPanel = 0;
  function pintar(conservarFoco) {
    pintarFisico();
    const firma = JSON.stringify([materia.leer(), paleta(), e.superficie(), !!(e.externa && e.externa()), sel]);
    if (firma !== firmaPanel) { firmaPanel = firma; pintarPanel(); } else {
      // Nada de la bandeja cambió, pero el arte de la portada puede haberlo hecho: las miniaturas se
      // vuelven a copiar cuando la página lleva un rato quieta
      clearTimeout(esperaPanel);
      esperaPanel = setTimeout(() => pintarMinis(), 400);
    }
    pintarMedidas();
    pintarCapsula(conservarFoco);
    pintarPrecio();
  }

  // ----- selección -----
  function seleccionar(id) {
    const nuevo = id && partesVisibles().includes(id) ? id : null;
    if (nuevo === sel && !capsula.hidden === !!nuevo) return;
    sel = nuevo;
    if (sel && e.alSeleccionar) e.alSeleccionar(sel);
    pintarFisico();
    marcarSeccion();
    pintarCapsula();
  }

  // ----- cambios -----
  function aplicar(clave, valor, ancla) {
    if (clave === 'cerrar') return seleccionar(null);
    if (clave === 'color-portada') { if (e.abrirColor) e.abrirColor(valor, ancla); return undefined; }
    if (clave === 'ir-atras') { if (e.irA) e.irA('contraportada'); return undefined; }
    if (clave === 'abrir-fondo') { if (e.abrirPestana) e.abrirPestana('x-fondo'); return undefined; }
    if (clave === 'contra') return materia.fijar({ contra: valor }, 'mesa');
    if (clave === 'cinta' || clave === 'elastico') return materia.fijar({ materiales: { [clave]: valor === '1' } }, 'mesa');
    if (clave === 'encuadernacion') {
      // Al volver de una encuadernación sin cinta o sin elástico, esas piezas regresan
      const antes = admite();
      const nueva = C.encuadernaciones.find((x) => x.id === valor);
      const vuelve = {};
      if (nueva && nueva.admiteCinta !== false && !antes.cinta) vuelve.cinta = true;
      if (nueva && nueva.admiteElastico !== false && !antes.elastico) vuelve.elastico = true;
      return materia.fijar({ materiales: { encuadernacion: valor, ...vuelve } }, 'mesa');
    }
    const claves = ['acabado', 'tonoCubierta', 'estampado', 'papel', 'anillo', 'tonoDetalle'];
    if (claves.includes(clave)) return materia.fijar({ materiales: { [clave]: valor } }, 'mesa');
    return undefined;
  }

  const devolverFoco = (contenedor, selector) => {
    const n = selector && contenedor.isConnected ? contenedor.querySelector(selector) : null;
    (n && !n.disabled ? n : raiz).focus({ preventScroll: true });
  };
  const alClic = (ev) => {
    const b = ev.target.closest('[data-fis]');
    if (!b || b.disabled) return;
    ev.stopPropagation();
    const contenedor = ev.currentTarget;
    const { fis: clave, v } = b.dataset;
    const interruptor = clave === 'cinta' || clave === 'elastico';
    aplicar(clave, v, b);
    // El control pulsado se ha rehecho: sin esto el foco cae en la página y los atajos dejan de responder
    devolverFoco(contenedor, ['cerrar', 'abrir-fondo', 'ir-atras'].includes(clave) ? '' : interruptor ? `[data-fis="${clave}"]` : `[data-fis="${clave}"][data-v="${v}"]`);
  };
  oir(panel, 'click', alClic);
  oir(capsula, 'click', alClic);
  oir(capsula, 'input', (ev) => {
    const c = ev.target.closest('[data-fis-campo]');
    if (c && c.dataset.fisCampo === 'lomo') materia.fijar({ lomo: c.value }, 'mesa');
  });
  // Dentro de la cápsula las teclas son del campo, no atajos del editor
  oir(capsula, 'keydown', (ev) => { if (ev.key === 'Escape') { seleccionar(null); raiz.focus({ preventScroll: true }); } ev.stopPropagation(); });
  oir(capsula, 'pointerdown', (ev) => ev.stopPropagation());
  oir(alto, 'click', (ev) => {
    const b = ev.target.closest('[data-parte]');
    if (!b) return;
    ev.stopPropagation();
    seleccionar(sel === b.dataset.parte ? null : b.dataset.parte);
  });
  oir(lista, 'pointerdown', (ev) => ev.stopPropagation());
  oir(lista, 'click', (ev) => {
    const b = ev.target.closest('[data-parte]');
    if (!b) return;
    ev.stopPropagation();
    const id = b.dataset.parte;
    seleccionar(sel === id ? null : id);
    devolverFoco(lista, `[data-parte="${id}"]`);
  });
  oir(btMedidas, 'click', (ev) => {
    ev.stopPropagation();
    medidas = !medidas;
    if (e.alMedir) e.alMedir();
    pintarMedidas();
    colocarCapsula();
    btMedidas.focus({ preventScroll: true });
  });

  const quitarOyente = materia.alCambiar(() => {
    pintar(true);
    if (e.alCambiar) e.alCambiar();
  });

  pintar();

  return {
    nodoPanel: panel,
    /** El editor avisa del tamaño en píxeles de la superficie cada vez que mide. */
    medir(ancho, altoPx) { W = ancho; H = altoPx; pintarMedidas(); colocarCapsula(); },
    /** Hueco que la mesa debe dejar libre alrededor de la superficie. */
    reservas() {
      const portada = enPortada();
      return { abajo: portada ? (medidas ? 96 : e.estrecho() ? 22 : 78) : (medidas ? 64 : 0), lados: medidas ? 62 : (portada ? 10 : 0) };
    },
    refrescar: () => pintar(true),
    /** Color #rrggbb de la contraportada y el lomo, con el que se ven. */
    colorContra,
    pintarPrecio,
    seleccionar,
    deseleccionar: () => seleccionar(null),
    seleccion: () => sel,
    get medidas() { return medidas; },
    /** En pantalla estrecha el panel vive en la bandeja, como una pestaña más. */
    ubicar(estrecho) { if (!estrecho && panel.parentNode !== lateral) lateral.append(panel); },
    destruir() {
      clearTimeout(esperaMinis);
      clearTimeout(esperaPanel);
      quitarOyente();
      for (const fn of limpiezas) fn();
      for (const n of [bajo, acabadoEl, luzEl, margenEl, alto, lista, capsula, btMedidas, lateral]) n.remove();
    }
  };
}
