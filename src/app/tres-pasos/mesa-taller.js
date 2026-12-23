// El taller de la mesa: color, letra, variaciones y ajustes de lo que está elegido.
//
// Todo se prueba antes de aplicarse. Pasar por encima (o deslizar el dedo) viste la pieza sobre la mesa;
// salir la devuelve; tocar la aplica. La prueba se pinta encima y nunca entra en el diseño: guardar,
// deshacer o encuadernar a mitad de una prueba da siempre el diseño de verdad.
//
// Lo carga editor.js al abrir la mesa, junto con mesa-manos.js.

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const esHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GUARDADOS = 'efe16-colores';

// ---------- Color ----------
const canales = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(limitar(v, 0, 255)).toString(16).padStart(2, '0')).join('');
function luminancia(hex) {
  const [r, g, b] = canales(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const x = luminancia(a);
  const y = luminancia(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function hsvDe(hex) {
  const [r, g, b] = canales(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, max ? d / max : 0, max];
}
function hexDeHsv([h, s, v]) {
  const f = (n) => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
  return aHex(f(5), f(3), f(1));
}

// ---------- Trajes de un texto: letra, peso, mayúsculas y espaciado. Texto, color, sitio y ancho no cambian ----------
const TRAJES = [
  { n: 'Clásica', familia: 'fraunces', peso: 'normal' },
  { n: 'De imprenta', familia: 'bodoni-moda', peso: 'normal', mayus: true, espaciado: 0.12 },
  { n: 'Elegante', familia: 'playfair', peso: 'normal' },
  { n: 'Serena', familia: 'mona-sans', peso: 'normal', mayus: true, espaciado: 0.18 },
  { n: 'Con fuerza', estilo: 'ancha-negra' },
  { n: 'Fina', estilo: 'estrecha-fina', mayus: true, espaciado: 0.06 },
  { n: 'Romana', familia: 'kalnia', peso: 'normal', mayus: true, espaciado: 0.08 },
  { n: 'A mano', familia: 'dancing', peso: 'normal' }
];

// ---------- Ajustes que se cambian deslizando: [nombre, mínimo, máximo, de fábrica, unidad, paso] ----------
const AJUSTES = {
  tam: ['Tamaño', 1, 999, null, ' mm', 1],
  espaciado: ['Espaciado', -10, 60, 0, '', 1],
  interlinea: ['Interlínea', 80, 220, null, ' %', 1],
  brillo: ['Luz', 40, 170, 100, ' %', 1],
  contraste: ['Contraste', 40, 180, 100, ' %', 1],
  saturacion: ['Intensidad', 0, 200, 100, ' %', 1],
  radio: ['Esquinas', 0, 100, 0, ' %', 1],
  trazo: ['Grosor', 1, 40, null, '', 0.25],
  borde: ['Contorno', 0, 20, 0, '', 0.25],
  sombra: ['Sombra', 0, 30, 0, '', 0.35],
  opacidad: ['Opacidad', 10, 100, 100, ' %', 1],
  rot: ['Giro', -180, 180, 0, '°', 1]
};

export function crearTaller(e) {
  const { S, raiz, escenario, barra, icono, nodos, lista, porId, seleccion } = e;
  const pop = document.createElement('div');
  pop.className = 'ed-pop ed-taller';
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  escenario.append(pop);
  const limpiezas = [];
  const oir = (obj, tipo, fn, opc) => { obj.addEventListener(tipo, fn, opc); limpiezas.push(() => obj.removeEventListener(tipo, fn, opc)); };

  let ab = null;          // { tipo, ids, ... } ventana abierta
  let mezcla = null;      // { hsv, inicio } mezclador abierto
  const ids = (els) => els.map((x) => x.id);

  // ---------- Color ----------
  // Lo que se tiñe de la selección: en un grupo con placa, la placa; si no, todo lo que lleva color
  function tenibles() {
    if (ab && ab.portada) return [];
    const els = seleccion().filter((x) => !x.bloqueado && e.conColor(x));
    const placas = els.filter((x) => x.tipo === 'forma');
    return placas.length && els.some(e.esTexto) ? placas : els;
  }
  const plano = (v) => e.plano(v).toLowerCase();
  const especial = (v) => v === 'oro' || v === 'auto';
  const mismo = (a, b) => !!a && !!b && (a === b || (!especial(a) && !especial(b) && plano(a) === plano(b)));

  // Cada sitio donde un color vive en una pieza. Los lienzos lo llevan dentro de su receta, escrito en hexadecimal
  function enReceta(r, fn, nivel = 0) {
    if (!r || typeof r !== 'object' || nivel > 6) return;
    for (const k of Object.keys(r)) { if (esHex(r[k])) fn(r, k); else enReceta(r[k], fn, nivel + 1); }
  }
  function cadaColor(el, fn) {
    if (el.tipo === 'modulo') return;
    if (e.conColor(el) && el.color) fn(el, 'color');
    if (el.color2) fn(el, 'color2');
    if (el.borde && el.borde.g > 0 && el.borde.color) fn(el.borde, 'color');
    if (el.halo && el.halo.color && el.halo.color.length === 7) fn(el.halo, 'color');
    if (el.receta) enReceta(el.receta, fn);
  }
  const lleva = (el, v) => { let si = false; cadaColor(el, (o, k) => { if (mismo(o[k], v)) si = true; }); return si; };
  const cambiarEn = (viejo, nuevo) => (el) => cadaColor(el, (o, k) => {
    if (!mismo(o[k], viejo)) return;
    if (o === el) { o[k] = nuevo; return; }
    if (nuevo !== 'oro') o[k] = esHex(nuevo) || o === el.borde ? nuevo : plano(nuevo);
  });
  function usados(sinTapa) {
    const m = new Map();
    const t = sinTapa ? e.tapa() : null;
    for (const el of lista()) {
      if (el.oculto || (t && el.id === t.id)) continue;
      const vistos = new Set();
      cadaColor(el, (o, k) => {
        if (especial(o[k])) return;
        const h = plano(o[k]);
        if (vistos.has(h)) return;
        vistos.add(h);
        const u = m.get(h) || { valor: o[k], n: 0, area: 0 };
        u.n++;
        u.area += el.w * (el.h || 0.1);
        m.set(h, u);
      });
    }
    return [...m.values()].sort((a, b) => b.area * b.n - a.area * a.n);
  }
  function mios() { try { const v = JSON.parse(localStorage.getItem(GUARDADOS) || '[]'); return Array.isArray(v) ? v.filter(esHex).slice(0, 8) : []; } catch { return []; } }
  function guardarMio(hex) {
    if (!esHex(hex)) return;
    const h = hex.toLowerCase();
    try { localStorage.setItem(GUARDADOS, JSON.stringify([h, ...mios().filter((x) => x !== h)].slice(0, 8))); } catch { /* sin almacén: dura lo que dure la visita */ }
  }
  const enTapa = () => ab.portada === '@tapa';
  function actual() {
    if (enTapa()) return (e.tapa() || { valor: 'fondo' }).valor;
    if (ab.portada) return ab.portada;
    const el = tenibles()[0];
    return el ? el.color || 'tinta' : 'tinta';
  }
  function probarColor(v) {
    if (enTapa()) e.probarTapa(v);
    else if (ab.portada || ab.toda) { const viejo = actual(); e.probar(ids(lista().filter((x) => lleva(x, viejo))), cambiarEn(viejo, v)); } else e.probar(ids(tenibles()), (c) => { c.color = v; });
    avisoContraste(v);
  }
  function ponerColor(v, ms = 0) {
    if (enTapa()) { e.ponerTapa(v, ms); e.decir('Color puesto en la tapa'); return; }
    const viejo = actual();
    const fn = ab.portada || ab.toda ? cambiarEn(viejo, v) : (c) => { c.color = v; };
    const quienes = ab.portada || ab.toda ? lista().filter((x) => lleva(x, viejo)) : tenibles();
    if (ab.portada) ab.portada = v;
    e.cambiar(ids(quienes), fn, ms);
    e.decir('Color puesto');
  }
  // Solo avisa cuando se sabe qué hay debajo: sobre una foto no se adivina
  function avisoContraste(v) {
    const n = pop.querySelector('.ed-tl-aviso');
    if (!n) return;
    let mal = false;
    if (v !== 'oro' && v !== 'auto') {
      // Al cambiar la tapa se miran los textos que van directamente sobre ella
      const t = enTapa() ? e.tapa() : null;
      if (t) mal = lista().some((x) => e.esTexto(x) && !x.oculto && !especial(x.color) && e.fondoBajo(x) === plano(t.valor) && contraste(plano(x.color), plano(v)) < 3);
      const textos = ab.portada || ab.toda ? [] : tenibles().filter(e.esTexto);
      for (const t of textos) { const f = e.fondoBajo(t); if (f && contraste(plano(v), f) < 3) mal = true; }
    }
    n.hidden = !mal;
  }

  const ficha = (v, nombre, marcada) => `<button type="button" class="ed-color" data-tl-color="${v}" aria-label="${esc(nombre)}" title="${esc(nombre)}" aria-pressed="${marcada}" tabindex="-1" style="background:${v === 'oro' ? e.ORO : plano(v)}"></button>`;
  function htmlColor() {
    const a = actual();
    const propios = usados().slice(0, 8);
    const t = e.tapa();
    if (t && !t.id && !propios.some((u) => mismo(u.valor, t.valor))) { propios.unshift({ valor: t.valor }); propios.length = Math.min(propios.length, 8); }
    const vistos = new Set();
    const paleta = e.fichas().filter(([k]) => { const h = plano(k); if (k === 'oro' || vistos.has(h)) return false; vistos.add(h); return true; }).slice(0, 8);
    const guardados = mios();
    const cuantas = especial(a) ? 0 : lista().filter((x) => lleva(x, a)).length;
    const grupo = (t, dentro) => `<div class="ed-tl-grupo"><h4>${t}</h4><div class="ed-tl-fichas">${dentro}</div></div>`;
    let h = '';
    if (propios.length) h += grupo(S.sup === 'portada' ? 'En tu portada' : S.sup === 'contraportada' ? 'En tu contraportada' : 'En estas páginas', propios.map((u) => ficha(u.valor, e.NOMBRES_COLOR[u.valor] || u.valor, mismo(u.valor, a))).join(''));
    h += grupo('Paleta', paleta.map(([k]) => ficha(k, e.NOMBRES_COLOR[k], mismo(k, a))).join(''));
    if (guardados.length) h += grupo('Míos', guardados.map((c) => ficha(c, c, mismo(c, a))).join(''));
    if (!enTapa()) {
      const precio = e.precioOro();
      h += `<button type="button" class="ed-tl-oro" data-tl-color="oro" aria-pressed="${a === 'oro'}" tabindex="-1"><i style="background:${e.ORO}"></i><span>Lámina dorada</span>${precio ? `<small>+ ${precio}</small>` : ''}</button>`;
    }
    h += `<div class="ed-tl-pie"><button type="button" data-tl="mezclar" aria-expanded="${!!mezcla}"><i class="ed-tl-arco"></i>Otro color</button>${'EyeDropper' in window ? `<button type="button" data-tl="gotero" aria-label="Tomar un color de la pantalla" title="Tomar un color de la pantalla">${GOTERO}</button>` : ''}</div>`;
    if (mezcla) {
      const hex = hexDeHsv(mezcla.hsv);
      h += `<div class="ed-tl-mezcla"><div class="ed-tl-plano" data-tl-plano tabindex="0" role="slider" aria-label="Intensidad y luz" aria-valuetext="${hex}"><i></i></div><div class="ed-tl-tono" data-tl-tono tabindex="0" role="slider" aria-label="Tono" aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(mezcla.hsv[0])}"><i></i></div><label class="ed-tl-hex"><i style="background:${hex}"></i><input type="text" data-tl-hex value="${hex}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Código del color"></label></div>`;
    }
    if (!ab.portada && cuantas > 1) h += `<label class="ed-tl-toda"><input type="checkbox" data-tl-toda ${ab.toda ? 'checked' : ''}><span>Cambiar en toda la ${S.sup === 'portada' || S.sup === 'contraportada' ? S.sup : 'página'}</span><small>${cuantas} piezas</small></label>`;
    return `${h}<p class="ed-tl-aviso" hidden>${enTapa() ? 'Algún texto se leería poco' : 'Se lee poco sobre ese fondo'}</p>`;
  }
  const GOTERO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11.5 8.5 4 4-7 7H5V16l6.5-7.5Z"/><path d="m13 7 4 4 1.5-1.5a2.1 2.1 0 0 0 0-3l-1-1a2.1 2.1 0 0 0-3 0L13 7Z"/></svg>';
  function pintarMezcla() {
    const m = pop.querySelector('.ed-tl-mezcla');
    if (!m || !mezcla) return;
    const [h, s, v] = mezcla.hsv;
    const hex = hexDeHsv(mezcla.hsv);
    const pl = m.querySelector('[data-tl-plano]');
    const to = m.querySelector('[data-tl-tono]');
    pl.style.setProperty('--h', h.toFixed(0));
    Object.assign(pl.firstElementChild.style, { left: s * 100 + '%', top: (1 - v) * 100 + '%', background: hex });
    pl.setAttribute('aria-valuetext', hex);
    to.firstElementChild.style.left = (h / 360) * 100 + '%';
    to.setAttribute('aria-valuenow', String(Math.round(h)));
    m.querySelector('.ed-tl-hex i').style.background = hex;
    const campo = m.querySelector('[data-tl-hex]');
    if (campo !== document.activeElement) campo.value = hex;
  }
  // Mientras se mezcla se escribe en el diseño y se anota al soltar: es un ajuste, no una muestra
  function mezclar(hsv, ms) { mezcla.hsv = hsv; pintarMezcla(); const hex = hexDeHsv(hsv); avisoContraste(hex); ponerColor(hex, ms); mezcla.usado = hex; }

  // Llevarse un color con la mano: fuera de la ventana la muestra se vuelve una gota y viste lo que toca
  let gota = null;
  function moverGota(ev, valor) {
    if (!gota) {
      gota = document.createElement('div');
      gota.className = 'ed-tl-gota' + (ev.pointerType === 'touch' ? ' ed-tl-gota-dedo' : '');
      gota.style.background = valor === 'oro' ? e.ORO : plano(valor);
      gota.innerHTML = '<span></span>';
      document.body.append(gota);
      raiz.classList.add('ed-con-gota');
    }
    const arriba = ev.pointerType === 'touch' ? 48 : 0;
    gota.style.transform = `translate3d(${ev.clientX}px, ${ev.clientY - arriba}px, 0)`;
    const el = e.piezaEn(ev.clientX, ev.clientY - arriba, (x) => e.conColor(x) && !x.bloqueado);
    const id = el ? el.id : null;
    if (id !== gota._id) {
      gota._id = id;
      if (el) e.probar([id], (c) => { c.color = valor; }); else e.soltarPrueba();
      gota.firstElementChild.textContent = el ? e.nombreDe(el) : '';
    }
  }
  function soltarGota(valor, cancelar, origen) {
    const G = gota;
    gota = null;
    raiz.classList.remove('ed-con-gota');
    if (!G) return;
    const el = !cancelar && G._id ? porId(G._id) : null;
    e.soltarPrueba();
    if (el) { e.cambiar([el.id], (c) => { c.color = valor; }, 0); e.decir(`Color puesto en ${e.nombreDe(el)}`); }
    G.firstElementChild.remove();
    if (e.reducido()) { G.remove(); return; }
    const r = !el && origen && origen.isConnected ? origen.getBoundingClientRect() : null;
    const a = G.animate(el ? [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.2 }] : [{ transform: G.style.transform }, { transform: r ? `translate3d(${r.left + r.width / 2}px, ${r.top + r.height / 2}px, 0)` : G.style.transform, opacity: r ? 1 : 0 }], { duration: el ? 120 : 220, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    a.onfinish = () => G.remove();
  }

  // ---------- Letra ----------
  const muestraDe = () => { const el = seleccion().find(e.esTexto); return el ? e.textoDe(el).replace(/\s+/g, ' ').trim().slice(0, 14) || 'Tu nombre' : 'Tu nombre'; };
  const conFamilia = (id) => (c) => { if (id === 'archivo') { delete c.familia; delete c.peso; } else { c.familia = id; if (!e.FAMILIAS[id].pesos[c.peso]) c.peso = 'normal'; } };
  function htmlLetra() {
    const e0 = seleccion().find(e.esTexto) || {};
    const fam = e0.familia && e.FAMILIAS[e0.familia] ? e0.familia : 'archivo';
    const t = esc(muestraDe());
    const pila = (k) => e.FAMILIAS[k].pila.replace(/"/g, "'");
    let h = '<div class="ed-letra"><div class="ed-familias">' + Object.entries(e.FAMILIAS).map(([k, f]) => `<button type="button" class="ed-familia" data-tl-familia="${k}" aria-pressed="${k === fam}" tabindex="-1"><span style="font-family:${pila(k)}">${t}</span><small>${esc(f.nombre)}</small></button>`).join('') + '</div><div class="ed-variantes">';
    if (fam === 'archivo') {
      h += Object.entries(e.ESTILOS).map(([k, x]) => `<button type="button" class="ed-estilo" data-tl-estilo="${k}" aria-pressed="${k === (e0.estilo || 'normal')}" tabindex="-1" style="font-weight:${x.peso};font-stretch:${x.ancho}%;${x.contorno ? '-webkit-text-stroke:0.6px var(--tinta, #151517);color:transparent;' : ''}">${x.nombre}</button>`).join('');
    } else {
      const pesos = e.FAMILIAS[fam].pesos;
      h += Object.keys(pesos).map((k) => `<button type="button" class="ed-estilo" data-tl-peso="${k}" aria-pressed="${k === (pesos[e0.peso] ? e0.peso : 'normal')}" tabindex="-1" style="font-family:${pila(fam)};font-weight:${pesos[k]}">${e.NOMBRE_PESO[k]}</button>`).join('');
    }
    const al = e0.alin || 'izq';
    h += `</div></div><div class="ed-fila-herr ed-tl-parrafo">${[['izq', 'Alinear a la izquierda'], ['centro', 'Centrar'], ['der', 'Alinear a la derecha']].map(([k, n]) => `<button type="button" class="ed-bt" data-alin="${k}" aria-label="${n}" title="${n}" aria-pressed="${al === k}">${icono(k)}</button>`).join('')}<i class="ed-sep"></i><button type="button" class="ed-bt" data-accion="mayus" aria-pressed="${!!e0.mayus}" aria-label="Mayúsculas" title="Mayúsculas"><b class="ed-aa">AA</b></button></div>`;
    return h;
  }
  // Cada letra se baja cuando su muestra se asoma, no las treinta y tantas a la vez
  let vigia = null;
  function vigilarLetras() {
    vigia?.disconnect();
    const caja = pop.querySelector('.ed-familias');
    if (!caja) return;
    vigia = new IntersectionObserver((vistas) => { for (const v of vistas) if (v.isIntersecting) { vigia.unobserve(v.target); e.cargarFamilia(v.target.dataset.tlFamilia); } }, { root: caja, rootMargin: '60px' });
    caja.querySelectorAll('.ed-familia').forEach((b) => vigia.observe(b));
    const m = caja.querySelector('[aria-pressed="true"]');
    if (m) caja.scrollTop = m.offsetTop - 60;
  }

  // ---------- Variaciones ----------
  const alt = (el) => (el.h != null ? el.h : el.w);
  function vestirTraje(t) {
    return (c) => {
      const antes = e.anchoTexto(c);
      delete c.familia; delete c.peso; delete c.ancho; delete c.espaciado; c.mayus = !!t.mayus;
      c.estilo = t.estilo || 'normal';
      if (t.familia && e.FAMILIAS[t.familia]) { c.familia = t.familia; c.peso = t.peso; }
      if (t.espaciado) c.espaciado = t.espaciado;
      // El ancho que se ve no cambia: la letra crece o encoge lo que haga falta
      const luego = e.anchoTexto(c);
      if (antes > 0 && luego > 0 && c.tam) c.tam = limitar((c.tam * antes) / luego, c.tam * 0.55, c.tam * 1.7);
    };
  }
  const limpiarFoto = (c) => { delete c.filtro; delete c.ajustes; };
  const AIRES = () => {
    const tonos = e.fichas().map(([, v]) => v).filter(esHex).sort((a, b) => luminancia(a) - luminancia(b));
    return [
      { n: 'Natural', fn: limpiarFoto },
      { n: 'Grises', fn: (c) => { limpiarFoto(c); c.ajustes = { gris: 1, contraste: 1.08 }; } },
      { n: 'Cálida', fn: (c) => { limpiarFoto(c); c.ajustes = { sepia: 0.28, saturacion: 1.15, brillo: 1.03 }; } },
      { n: 'Tinta', fn: (c) => { limpiarFoto(c); c.filtro = { colores: [tonos[0], tonos[tonos.length - 1]], contraste: 1.1 }; } },
      { n: 'Suave', fn: (c) => { limpiarFoto(c); c.ajustes = { contraste: 0.84, brillo: 1.1, saturacion: 0.85 }; } },
      { n: 'Intensa', fn: (c) => { limpiarFoto(c); c.ajustes = { contraste: 1.14, saturacion: 1.4 }; } },
      { n: 'Antigua', fn: (c) => { limpiarFoto(c); c.ajustes = { sepia: 0.7, contraste: 0.94 }; } },
      { n: 'De noche', fn: (c) => { limpiarFoto(c); c.ajustes = { brillo: 0.66, contraste: 1.1, saturacion: 0.85 }; } }
    ];
  };
  const MARCOS = [['rect', 'Rectángulo'], ['redondo', 'Redondeado'], ['arco', 'Arco'], ['circulo', 'Círculo']];
  function variaciones() {
    const els = seleccion().filter((x) => !x.bloqueado);
    const el = els[0];
    if (!el) return [];
    if (els.every(e.esTexto)) return TRAJES.filter((t) => !t.familia || e.FAMILIAS[t.familia]).map((t) => ({ n: t.n, fn: vestirTraje(t), familia: t.familia }));
    if (els.some((x) => x.tipo !== el.tipo)) return [];
    if (el.tipo === 'imagen') {
      const aires = AIRES();
      if (e.esASangre(el) || el.mosaico > 0) return aires;
      return [...aires.slice(0, 4), ...MARCOS.map(([k, n]) => ({ n, fn: (c) => { c.mascara = k; if (k === 'circulo') { const l = Math.min(c.w, alt(c)); c.w = l; c.h = l; } } }))];
    }
    if (el.tipo === 'forma') {
      const f = e.FORMAS[el.forma];
      if (!f) return [];
      const deSuGrupo = Object.keys(e.FORMAS).filter((k) => e.FORMAS[k].g === f.g && !!e.FORMAS[k].libre === !!f.libre && k !== el.forma);
      const i = Object.keys(e.FORMAS).indexOf(el.forma);
      const giro = deSuGrupo.length ? i % deSuGrupo.length : 0;
      const otras = [...deSuGrupo.slice(giro), ...deSuGrupo.slice(0, giro)].slice(0, 7);
      return [el.forma, ...otras].map((k) => ({ n: e.FORMAS[k].nombre, fn: (c) => { if (k === c.forma) return; const nueva = e.FORMAS[k]; const caja = [c.w, alt(c)]; c.forma = k; if (!nueva.libre) { c.w = Math.min(caja[0], caja[1] * nueva.ar); c.h = c.w / nueva.ar; } } }));
    }
    if (el.tipo === 'lienzo' || el.tipo === 'letras') {
      const base = el.semilla >>> 0;
      if (!ab.semillas || ab.semillas[-1] !== el.id) { ab.semillas = [base]; for (let i = 1; i < 8; i++) ab.semillas.push(((base + 1) * 2654435761 + i * 40503) >>> 0); ab.semillas[-1] = el.id; }
      return ab.semillas.map((s, i) => ({ n: i ? `Versión ${i + 1}` : 'La de ahora', fn: (c) => { c.semilla = s; } }));
    }
    return [];
  }
  let colaMuestras = 0;
  function htmlVariar() {
    ab.lista = variaciones();
    return `<div class="ed-tl-vari">${ab.lista.map((v, i) => `<button type="button" data-tl-vari="${i}" tabindex="-1" aria-label="${esc(v.n)}"><span class="ed-tl-mini"><span></span></span><small>${esc(v.n)}</small></button>`).join('')}</div>`;
  }
  // Una muestra por cuadro: abrir la ventana no detiene la mesa
  function pintarMuestras() {
    cancelAnimationFrame(colaMuestras);
    const cajas = [...pop.querySelectorAll('.ed-tl-mini')];
    let i = 0;
    const una = () => {
      if (!ab || ab.tipo !== 'variar' || i >= cajas.length) return;
      const v = ab.lista[i];
      const el = seleccion()[0];
      if (!el || !v) return;
      if (v.familia) e.cargarFamilia(v.familia);
      const c = e.copiaDe(el);
      v.fn(c);
      delete c.grupo;
      const L = cajas[i].clientWidth || 72;
      const h = c.h != null ? c.h : Math.max(0.03, (c.tam || 0.05) * 1.3 * String(e.textoDe(c)).split('\n').length);
      const ancho = e.esTexto(c) ? Math.min(c.w, Math.max(0.05, e.anchoTexto(c))) : c.w;
      const W = e.esASangre(c) ? L : Math.min((L * 0.84) / ancho, (L * 0.84) / h);
      const lado = cajas[i].firstElementChild;
      Object.assign(lado.style, { width: W + 'px', height: W / e.prop() + 'px', left: L / 2 - W / 2 + 'px', top: L / 2 - W / e.prop() / 2 + 'px' });
      // Sobre una foto no hay un color que copiar: el fondo de la muestra es el que deje ver la pieza
      cajas[i].style.background = e.fondoBajo(el) || (e.esTexto(c) && (especial(c.color) || contraste(plano(c.color), '#e9e4d8') < 2.5) ? '#2a2d36' : '#e9e4d8');
      c.x = 0.5; c.y = 0.5; c.rot = 0;
      if (e.esTexto(c)) { c.alin = 'centro'; c.w = Math.max(c.w, ancho * 1.05); }
      e.pintarElementos(lado, [c], e.ctxMuestra());
      i++;
      colaMuestras = requestAnimationFrame(una);
    };
    colaMuestras = requestAnimationFrame(una);
  }

  // ---------- Ajustar deslizando ----------
  function camposDe(els) {
    const el = els[0];
    if (!el) return [];
    const todos = (f) => els.every(f);
    const f = el.tipo === 'forma' ? e.FORMAS[el.forma] : null;
    if (e.esASangre(el)) return el.tipo === 'imagen' ? ['brillo', 'contraste', 'saturacion', 'opacidad'] : ['opacidad'];
    if (todos(e.esTexto)) return ['tam', 'espaciado', 'interlinea', 'borde', 'sombra', 'opacidad', 'rot'];
    if (todos((x) => x.tipo === 'imagen')) return ['tam', 'brillo', 'contraste', 'saturacion', 'radio', 'borde', 'sombra', 'opacidad', 'rot'];
    if (todos((x) => x.tipo === 'forma')) return ['tam', ...(f && f.clase ? ['trazo'] : f && f.libre ? ['radio', 'borde'] : ['borde']), 'sombra', 'opacidad', 'rot'];
    if (todos((x) => x.tipo === 'modulo')) return ['tam', 'opacidad'];
    return ['tam', 'sombra', 'opacidad', ...(els.length === 1 ? ['rot'] : [])];
  }
  function valor(campo, els = seleccion()) {
    const el = els[0];
    if (!el) return 0;
    switch (campo) {
      case 'tam': return els.length === 1 && e.esTexto(el) ? Math.round(((el.tam || 0.05) * e.anchoMM()) / 0.352778) : Math.round((els.length > 1 ? e.anchoDe(els) : el.w) * e.anchoMM());
      case 'espaciado': return Math.round((el.espaciado || 0) * 100);
      case 'interlinea': return Math.round((el.interlinea || e.tipografia(el).alto) * 100);
      case 'brillo': case 'contraste': case 'saturacion': { const v = el.ajustes && el.ajustes[campo]; return Math.round((v == null ? 1 : v) * 100); }
      case 'radio': return Math.round(((el.radio || 0) / (Math.min(el.w, alt(el)) / 2 || 1)) * 100);
      case 'trazo': return Math.round((el.trazo || (e.FORMAS[el.forma] || {}).trazo || 0.005) * 4000) / 4;
      case 'borde': return ((el.borde && el.borde.g) || 0) * 1000;
      case 'sombra': return (el.sombra || 0) * 1000;
      case 'opacidad': return Math.round((el.opacidad == null ? 1 : el.opacidad) * 100);
      case 'rot': return Math.round(el.rot || 0);
      default: return 0;
    }
  }
  function letrero(campo, v) {
    if (campo === 'tam') { const el = seleccion(); return Math.round(v) + (el.length === 1 && e.esTexto(el[0]) ? ' pt' : ' mm'); }
    const [, , max, , u] = AJUSTES[campo];
    if (campo === 'borde' || campo === 'sombra' || campo === 'trazo') return Math.round((v / max) * 100) + ' %';
    return Math.round(v) + u;
  }
  const deFabrica = (campo) => (campo === 'interlinea' ? Math.round(e.tipografia(seleccion()[0] || {}).alto * 100) : AJUSTES[campo][3]);
  function limitesDe(campo, v0) { const [, a, b] = AJUSTES[campo]; return campo === 'tam' ? [Math.max(1, v0 * 0.2), v0 * 5] : [a, b]; }

  // Una mano sobre un control: 1 unidad cada 3 px; cuatro veces más fino al alejarse 80 px en vertical
  function mano(campo) {
    const els = seleccion().filter((x) => !x.bloqueado);
    if (!els.length) return null;
    const ini = campo === 'tam' ? e.instantanea(els) : null;
    const v0 = valor(campo, els);
    const [a, b] = limitesDe(campo, v0);
    const cero = deFabrica(campo);
    const poner = (v) => {
      let x = limitar(v, a, b);
      if (cero != null && Math.abs(x - cero) <= 3 * AJUSTES[campo][5] && Math.abs(v0 - cero) > 0.01) x = cero;
      if (ini) e.escalar(ini, x / (v0 || 1)); else e.fijarCampo(campo, x);
      return x;
    };
    return { v0, poner, cambio: false };
  }
  function pintarFila(n, campo) {
    const v = valor(campo);
    const [a, b] = limitesDe(campo, campo === 'tam' ? (n._base || (n._base = v || 1)) : v);
    // El tamaño se mide en veces: el de ahora queda en el centro del carril
    n.style.setProperty('--lleno', limitar(campo === 'tam' ? Math.log(Math.max(v, 0.1) / a) / Math.log(b / a) : (v - a) / (b - a || 1), 0, 1).toFixed(3));
    n.querySelector('output').textContent = letrero(campo, v);
    const s = n.querySelector('[role="slider"]');
    s.setAttribute('aria-valuenow', String(Math.round(v)));
    s.setAttribute('aria-valuetext', letrero(campo, v));
  }
  function htmlAjustar() {
    const campos = camposDe(seleccion());
    return `<div class="ed-tl-carriles">${campos.map((c) => `<div class="ed-tl-carril" data-tl-campo="${c}"><button type="button" class="ed-tl-paso" data-tl-menos aria-label="${AJUSTES[c][0]}: menos">${icono('menos')}</button><div role="slider" tabindex="0" aria-label="${AJUSTES[c][0]}" aria-valuemin="${AJUSTES[c][1]}" aria-valuemax="${AJUSTES[c][2]}"><span>${AJUSTES[c][0]}</span><output></output></div><button type="button" class="ed-tl-paso" data-tl-mas aria-label="${AJUSTES[c][0]}: más">${icono('mas')}</button></div>`).join('')}</div>`;
  }
  const pintarCarriles = () => pop.querySelectorAll('[data-tl-campo]').forEach((n) => pintarFila(n, n.dataset.tlCampo));

  // Con la mano puesta la barra no se rehace: el control que se está deslizando dejaría de existir
  function enMano() {
    const b = barra.querySelector('[data-desliza]');
    if (b) b.textContent = letrero('tam', valor('tam'));
    if (ab && ab.tipo === 'ajustar') pintarCarriles();
  }
  function deslizar(ev, campo, blanco, alClic) {
    const h = mano(campo);
    if (!h) return;
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let x = x0;
    let v = h.v0;
    let movido = false;
    let cuadro = 0;
    const paso = campo === 'tam' ? Math.max(0.5, h.v0 / 90) : AJUSTES[campo][5];
    try { blanco.setPointerCapture(ev.pointerId); } catch { /* el puntero ya no está */ }
    const mover = (m) => {
      if (m.pointerId !== ev.pointerId) return;
      if (!movido && Math.abs(m.clientX - x0) < (m.pointerType === 'touch' ? 6 : 3)) return;
      if (!movido) { movido = true; raiz.classList.add('ed-ajustando'); blanco.classList.add('ed-tl-activo'); }
      v += ((m.clientX - x) / 3) * paso * (Math.abs(m.clientY - y0) > 80 ? 0.25 : 1);
      x = m.clientX;
      const [a, b] = limitesDe(campo, h.v0);
      v = limitar(v, a, b);
      if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; h.poner(v); enMano(); });
    };
    const fin = (m) => {
      if (m.pointerId !== ev.pointerId) return;
      for (const [t, f] of oyentes) blanco.removeEventListener(t, f);
      if (cuadro) { cancelAnimationFrame(cuadro); cuadro = 0; h.poner(v); }
      raiz.classList.remove('ed-ajustando');
      blanco.classList.remove('ed-tl-activo');
      if (!movido) { if (m.type === 'pointerup') alClic?.(); return; }
      if (m.type === 'pointercancel') h.poner(h.v0);
      e.alAjustar();
      e.anotar(0);
    };
    const oyentes = [['pointermove', mover], ['pointerup', fin], ['pointercancel', fin]];
    for (const [t, f] of oyentes) blanco.addEventListener(t, f);
  }
  function pasoCampo(campo, pasos) {
    const h = mano(campo);
    if (!h) return;
    const u = campo === 'tam' ? Math.max(1, h.v0 * 0.04) : campo === 'rot' ? 1 : AJUSTES[campo][5] * (campo === 'opacidad' || campo === 'brillo' || campo === 'contraste' || campo === 'saturacion' || campo === 'radio' ? 5 : 2);
    const [a, b] = limitesDe(campo, h.v0);
    const v = limitar(h.v0 + pasos * u, a, b);
    if (campo === 'tam') h.poner(v); else e.fijarCampo(campo, v);
    e.alAjustar();
    e.anotar(500);
  }

  // ---------- Alinear ----------
  function htmlAlinear() {
    const b = (attr, k, n, ic, extra = '') => `<button type="button" class="ed-bt" ${attr}="${k}" aria-label="${n}" title="${n}" ${extra}>${icono(ic)}</button>`;
    const pocas = e.unidades(seleccion()).length < 3 ? 'disabled' : '';
    return `<div class="ed-fila-herr">${[['izq', 'a-izq', 'Alinear a la izquierda'], ['centro', 'a-centro', 'Centrar en horizontal'], ['der', 'a-der', 'Alinear a la derecha'], ['arriba', 'a-arriba', 'Alinear arriba'], ['medio', 'a-medio', 'Centrar en vertical'], ['abajo', 'a-abajo', 'Alinear abajo']].map(([k, ic, n]) => b('data-alinear', k, n, ic)).join('')}</div><div class="ed-fila-herr">${b('data-distribuir', 'h', 'Repartir en horizontal', 'd-h', pocas)}${b('data-distribuir', 'v', 'Repartir en vertical', 'd-v', pocas)}</div>`;
  }

  // ---------- La ventana ----------
  const TIPOS = {
    color: { nombre: 'Color', html: htmlColor, vale: () => (ab && ab.portada ? !enTapa() || !!e.tapa() : tenibles().length > 0) },
    letra: { nombre: 'Tipo de letra', html: htmlLetra, vale: () => seleccion().length > 0 && seleccion().every(e.esTexto), luego: vigilarLetras },
    variar: { nombre: 'Variaciones', html: htmlVariar, vale: () => variaciones().length > 0, luego: pintarMuestras },
    ajustar: { nombre: 'Ajustar', html: htmlAjustar, vale: () => camposDe(seleccion().filter((x) => !x.bloqueado)).length > 0, luego: pintarCarriles },
    alinear: { nombre: 'Alinear', html: htmlAlinear, vale: () => seleccion().length > 0 }
  };
  // En pantalla estrecha la ventana ocupa el sitio de la bandeja y la agenda se acomoda a lo que queda
  const mudar = (cambio) => { if (S.estrecho) e.alCambiarSitio(cambio); else { cambio(); colocar(); } };
  function abrir(tipo, op = {}) {
    if (ab && ab.tipo === tipo && !op.portada && !op.fijo) { cerrar(true); return; }
    if (ab) cerrar();
    ab = { tipo, ids: ids(seleccion()).join(), portada: op.portada || null, ancla: op.ancla || null, toda: false };
    if (!TIPOS[tipo].vale()) { ab = null; return; }
    if (S.estrecho) { if (pop.parentNode !== raiz) raiz.append(pop); } else if (pop.parentNode !== escenario) escenario.append(pop);
    mudar(() => { pintar(); pop.hidden = false; raiz.classList.add('ed-con-taller'); });
    marcarBoton();
    if (op.foco) enfocarPrimero();
  }
  function pintar() {
    const T = TIPOS[ab.tipo];
    const arriba = pop.querySelector('.ed-familias')?.scrollTop;
    pop.dataset.tipo = ab.tipo;
    const titulo = enTapa() ? (S.sup === 'contraportada' ? 'Color de la contraportada' : 'Color de la tapa') : ab.portada ? 'Cambiar este color en todo' : T.nombre;
    pop.setAttribute('aria-label', titulo);
    pop.innerHTML = `<div class="ed-tl-cab"><b>${titulo}</b><button type="button" class="ed-bt" data-tl="cerrar" aria-label="Cerrar">${icono('cerrar')}</button></div><div class="ed-tl-cuerpo">${T.html()}</div>`;
    T.luego?.();
    if (ab.tipo === 'color') { pintarMezcla(); avisoContraste(actual()); }
    if (arriba != null && ab.tipo === 'letra') pop.querySelector('.ed-familias').scrollTop = arriba;
    const m = pop.querySelector('[data-tl-color][aria-pressed="true"], [data-tl-familia][aria-pressed="true"], [data-tl-color], [data-tl-familia], [data-tl-vari]');
    if (m) m.tabIndex = 0;
  }
  function cerrar(conFoco) {
    if (!ab) return;
    cancelAnimationFrame(colaMuestras);
    clearTimeout(espera);
    vigia?.disconnect();
    e.soltarPrueba();
    if (mezcla && mezcla.usado) guardarMio(mezcla.usado);
    mezcla = null;
    ab = null;
    mudar(() => { pop.hidden = true; pop.innerHTML = ''; raiz.classList.remove('ed-con-taller'); });
    marcarBoton();
    if (conFoco) e.enfocar();
  }
  const marcarBoton = () => barra.querySelectorAll('[data-taller]').forEach((b) => b.setAttribute('aria-expanded', String(!!ab && !ab.portada && b.dataset.taller === ab.tipo && !b.dataset.desliza)));
  // El diseño o la selección cambiaron: la ventana sigue a lo elegido, o se cierra si ya no viene al caso
  function refrescar() {
    if (!ab) { marcarBoton(); return; }
    const ahora = ids(seleccion()).join();
    if (ab.portada ? seleccion().length : !TIPOS[ab.tipo].vale()) { cerrar(); return; }
    if (ahora !== ab.ids) { ab.ids = ahora; ab.toda = false; mezcla = null; pintar(); if (!S.estrecho) colocar(); } else if (ab.tipo === 'ajustar') pintarCarriles();
    else if (ab.tipo === 'color') marcarFichas();
    else if (ab.tipo === 'letra') pintar();
    marcarBoton();
  }
  function marcarFichas() {
    const a = actual();
    pop.querySelectorAll('[data-tl-color]').forEach((b) => b.setAttribute('aria-pressed', String(mismo(b.dataset.tlColor, a))));
  }

  // La ventana se abre donde menos tapa lo que se está cambiando
  function colocar() {
    if (!ab || pop.hidden || S.estrecho) return;
    const re = escenario.getBoundingClientRect();
    const rs = e.superficie().getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const els = seleccion();
    let p;
    if (ab.portada || !els.length) {
      const r = ab.ancla && ab.ancla.isConnected ? ab.ancla.getBoundingClientRect() : rs;
      p = { x0: r.left - re.left, x1: r.right - re.left, y0: r.top - re.top, y1: r.bottom - re.top };
    } else {
      const b = e.aabbDe(els);
      p = { x0: rs.left - re.left + b.x0, x1: rs.left - re.left + b.x1, y0: rs.top - re.top + b.y0, y1: rs.top - re.top + b.y1 };
    }
    const f = barra.hidden ? null : barra.querySelector('.ed-fila-bt').getBoundingClientRect();
    const br = f ? { x0: f.left - re.left, x1: f.right - re.left, y0: f.top - re.top, y1: f.bottom - re.top } : p;
    const cy = (p.y0 + p.y1) / 2;
    const sitios = [[br.x0, br.y0 - h - 8], [br.x0, br.y1 + 8], [(p.x0 + p.x1 - w) / 2, p.y1 + 18], [(p.x0 + p.x1 - w) / 2, p.y0 - h - 18], [p.x1 + 18, cy - h / 2], [p.x0 - w - 18, cy - h / 2], [re.width - w - 8, cy - h / 2], [8, cy - h / 2]];
    const cruce = (x, y, q) => Math.max(0, Math.min(x + w, q.x1) - Math.max(x, q.x0)) * Math.max(0, Math.min(y + h, q.y1) - Math.max(y, q.y0));
    let mejor = null;
    sitios.forEach(([x, y], i) => {
      const X = limitar(x, 8, Math.max(8, re.width - w - 8));
      const Y = limitar(y, 56, Math.max(56, re.height - h - 8));
      const costo = cruce(X, Y, p) + cruce(X, Y, br) * 4 + i * 40;
      if (!mejor || costo < mejor[2]) mejor = [X, Y, costo];
    });
    pop.style.left = Math.round(mejor[0]) + 'px';
    pop.style.top = Math.round(mejor[1]) + 'px';
  }

  // ---------- Probar y aplicar: el mismo gesto para colores, letras y variaciones ----------
  const MUESTRA = '[data-tl-color], [data-tl-familia], [data-tl-estilo], [data-tl-peso], [data-tl-vari]';
  const cambioDe = (d) => (d.tlFamilia ? conFamilia(d.tlFamilia) : d.tlEstilo ? (c) => { c.estilo = d.tlEstilo; delete c.familia; } : d.tlPeso ? (c) => { c.peso = d.tlPeso; } : ab.lista[+d.tlVari].fn);
  const deAhora = () => ids(seleccion().filter((x) => !x.bloqueado));
  function probarMuestra(b) {
    if (!ab || ab.probada === b) return;
    ab.probada = b;
    pop.querySelectorAll('.ed-tl-probada').forEach((n) => n.classList.remove('ed-tl-probada'));
    if (!b) { e.soltarPrueba(); if (ab.tipo === 'color') avisoContraste(actual()); return; }
    b.classList.add('ed-tl-probada');
    if (b.dataset.tlColor) { probarColor(b.dataset.tlColor); return; }
    if (b.dataset.tlFamilia) e.cargarFamilia(b.dataset.tlFamilia);
    e.probar(deAhora(), cambioDe(b.dataset));
  }
  function aplicarMuestra(b) {
    const d = b.dataset;
    const foco = b === document.activeElement;
    ab.probada = null;
    e.soltarPrueba();
    if (d.tlColor) { ponerColor(d.tlColor); if (d.tlColor === 'oro') { pintar(); } else marcarFichas(); avisoContraste(actual()); } else {
      if (d.tlFamilia) e.cargarFamilia(d.tlFamilia);
      e.cambiar(deAhora(), cambioDe(d), 0);
      if (d.tlVari) e.decir('Variación puesta');
    }
    if (foco && !b.isConnected) enfocarPrimero();
  }
  function enfocarPrimero() { (pop.querySelector('.ed-tl-cuerpo [tabindex="0"]') || pop.querySelector('.ed-tl-cuerpo button'))?.focus({ preventScroll: true }); }

  let espera = 0;
  oir(pop, 'pointerover', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.buttons || !ab) return;
    const b = ev.target.closest(MUESTRA);
    clearTimeout(espera);
    if (b === (ab.probada || null)) return;
    espera = setTimeout(() => ab && probarMuestra(b), b ? 60 : 90);
  });
  oir(pop, 'pointerleave', (ev) => { if (ev.pointerType !== 'mouse' || ev.buttons || !ab) return; clearTimeout(espera); probarMuestra(null); });

  oir(pop, 'pointerdown', (ev) => {
    ev.stopPropagation();
    if (!ab || ev.button > 0) return;
    const campo = ev.target.closest('[data-tl-campo]');
    if (campo) {
      const carril = ev.target.closest('[role="slider"]');
      if (carril) { ev.preventDefault(); carril.focus({ preventScroll: true }); deslizar(ev, campo.dataset.tlCampo, carril, null); }
      return;
    }
    const plan = ev.target.closest('[data-tl-plano]');
    const tono = ev.target.closest('[data-tl-tono]');
    if (plan || tono) { ev.preventDefault(); (plan || tono).focus({ preventScroll: true }); mezclarConMano(ev, plan || tono, !!plan); return; }
    const b = ev.target.closest(MUESTRA);
    if (!b) return;
    ev.preventDefault();
    if (S.editando) return;
    clearTimeout(espera);
    // El dedo desliza por las muestras y va probando; fuera de la ventana, un color se lleva en la mano
    const caja = pop.getBoundingClientRect();
    const desplaza = b.closest('.ed-familias, .ed-variantes, .ed-tl-vari');
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    let quien = b;
    let movido = false;
    let suelta = false;
    if (ev.pointerType !== 'mouse' && !desplaza) probarMuestra(b);
    const mover = (m) => {
      if (m.pointerId !== ev.pointerId || !ab) return;
      if (!movido && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      movido = true;
      const fuera = m.clientX < caja.left - 6 || m.clientX > caja.right + 6 || m.clientY < caja.top - 6 || m.clientY > caja.bottom + 6;
      if (b.dataset.tlColor && !ab.portada && (fuera || suelta)) {
        if (!suelta) { suelta = true; probarMuestra(null); pop.classList.add('ed-tl-apartada'); }
        moverGota(m, b.dataset.tlColor);
        return;
      }
      if (desplaza) return;
      const n = document.elementFromPoint(m.clientX, m.clientY);
      quien = n && pop.contains(n) ? n.closest(MUESTRA) : null;
      probarMuestra(quien);
    };
    const fin = (m) => {
      if (m.pointerId !== ev.pointerId) return;
      for (const [t, f] of oyentes) window.removeEventListener(t, f, true);
      pop.classList.remove('ed-tl-apartada');
      if (suelta) { soltarGota(b.dataset.tlColor, m.type !== 'pointerup', b); return; }
      if (!ab) return;
      const n = m.type === 'pointerup' ? document.elementFromPoint(m.clientX, m.clientY) : null;
      const elegido = n && pop.contains(n) ? n.closest(MUESTRA) : null;
      if (elegido && (!desplaza || elegido === b)) aplicarMuestra(elegido); else probarMuestra(null);
    };
    const oyentes = [['pointermove', mover], ['pointerup', fin], ['pointercancel', fin]];
    for (const [t, f] of oyentes) window.addEventListener(t, f, true);
  });

  function mezclarConMano(ev, n, esPlano) {
    const r = n.getBoundingClientRect();
    let cuadro = 0;
    let ultimo = ev;
    const poner = (ms) => {
      const x = limitar((ultimo.clientX - r.left) / r.width, 0, 1);
      const y = limitar((ultimo.clientY - r.top) / r.height, 0, 1);
      if (!mezcla) return;
      const [h, s, v] = mezcla.hsv;
      mezclar(esPlano ? [h, x, 1 - y] : [Math.min(359.9, x * 360), s, v], ms);
    };
    const mover = (m) => { if (m.pointerId !== ev.pointerId) return; ultimo = m; if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; poner(-1); }); };
    const fin = (m) => {
      if (m.pointerId !== ev.pointerId) return;
      for (const [t, f] of oyentes) n.removeEventListener(t, f);
      cancelAnimationFrame(cuadro);
      if (m.type === 'pointerup') ultimo = m;
      poner(0);
      raiz.classList.remove('ed-ajustando');
    };
    const oyentes = [['pointermove', mover], ['pointerup', fin], ['pointercancel', fin]];
    try { n.setPointerCapture(ev.pointerId); } catch { /* ya no está */ }
    for (const [t, f] of oyentes) n.addEventListener(t, f);
    raiz.classList.add('ed-ajustando');
    poner(-1);
  }

  oir(pop, 'click', (ev) => {
    if (!ab) return;
    const t = ev.target.closest('[data-tl]');
    if (t) {
      const que = t.dataset.tl;
      if (que === 'cerrar') cerrar(true);
      else if (que === 'mezclar') {
        if (mezcla) { if (mezcla.usado) guardarMio(mezcla.usado); mezcla = null; } else { const a = actual(); mezcla = { hsv: hsvDe(especial(a) ? '#b8943f' : plano(a)), usado: '' }; }
        mudar(pintar);
        pop.querySelector('[data-tl="mezclar"]').focus({ preventScroll: true });
      } else if (que === 'gotero') {
        new window.EyeDropper().open().then(({ sRGBHex }) => {
          const hex = esHex(sRGBHex) ? sRGBHex : aHex(...(String(sRGBHex).match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number));
          if (!ab) return;
          ponerColor(hex);
          guardarMio(hex);
          pintar();
        }, () => {});
      }
      return;
    }
    const campo = ev.target.closest('[data-tl-campo]');
    if (campo && ev.target.closest('[data-tl-menos]')) pasoCampo(campo.dataset.tlCampo, -1);
    else if (campo && ev.target.closest('[data-tl-mas]')) pasoCampo(campo.dataset.tlCampo, 1);
    // Las muestras se aplican al levantar el puntero; un clic sin puntero viene del teclado o de un lector
    else if (ev.detail === 0) { const b = ev.target.closest(MUESTRA); if (b) aplicarMuestra(b); }
  });
  oir(pop, 'dblclick', (ev) => {
    const campo = ev.target.closest('[data-tl-campo]')?.dataset.tlCampo;
    if (!campo || !ev.target.closest('[role="slider"]') || deFabrica(campo) == null) return;
    e.fijarCampo(campo, deFabrica(campo));
    e.alAjustar();
    e.anotar(0);
  });
  oir(pop, 'change', (ev) => {
    if (!ab) return;
    if (ev.target.matches('[data-tl-toda]')) { ab.toda = ev.target.checked; avisoContraste(actual()); }
  });
  oir(pop, 'input', (ev) => {
    if (!ev.target.matches('[data-tl-hex]') || !mezcla) return;
    const v = ev.target.value.trim().replace(/^#?/, '#');
    if (esHex(v)) mezclar(hsvDe(v), 400);
  });

  oir(pop, 'keydown', (ev) => {
    if (!ab) return;
    const k = ev.key;
    ev.stopPropagation();
    if (k === 'Escape') { ev.preventDefault(); if (ab.probada) probarMuestra(null); else cerrar(true); return; }
    if (ev.target.matches('input')) return;
    if ((ev.ctrlKey || ev.metaKey) && /^[zy]$/i.test(k)) { ev.preventDefault(); e.retroceder(/y/i.test(k) || ev.shiftKey ? 1 : -1); return; }
    const flecha = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    const campo = ev.target.closest('[data-tl-campo]');
    if (campo && ev.target.matches('[role="slider"]')) {
      if (flecha) { ev.preventDefault(); const c = campo.dataset.tlCampo; const h = mano(c); if (!h) return; const u = (flecha[0] || -flecha[1]) * (ev.shiftKey ? 10 : 1) * AJUSTES[c][5]; if (c === 'tam') h.poner(h.v0 + u); else { const [a, b] = limitesDe(c, h.v0); e.fijarCampo(c, limitar(h.v0 + u, a, b)); } e.alAjustar(); e.anotar(500); } else if (k === 'Enter') cerrar(true);
      return;
    }
    if (mezcla && ev.target.matches('[data-tl-plano], [data-tl-tono]')) {
      if (!flecha) return;
      ev.preventDefault();
      const [h, s, v] = mezcla.hsv;
      const f = ev.shiftKey ? 5 : 1;
      mezclar(ev.target.matches('[data-tl-plano]') ? [h, limitar(s + flecha[0] * 0.02 * f, 0, 1), limitar(v - flecha[1] * 0.02 * f, 0, 1)] : [(h + (flecha[0] || -flecha[1]) * 2 * f + 360) % 360, s, v], 500);
      return;
    }
    const b = ev.target.closest(MUESTRA);
    if (b && flecha) {
      ev.preventDefault();
      const todas = [...pop.querySelectorAll(MUESTRA)];
      const r = b.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let mejor = null;
      for (const n of todas) {
        if (n === b) continue;
        const q = n.getBoundingClientRect();
        const dx = q.left + q.width / 2 - cx;
        const dy = q.top + q.height / 2 - cy;
        const hacia = flecha[0] ? dx * flecha[0] : dy * flecha[1];
        const lado = Math.abs(flecha[0] ? dy : dx);
        if (hacia < 4) continue;
        const costo = hacia + lado * 3;
        if (!mejor || costo < mejor[1]) mejor = [n, costo];
      }
      if (mejor) { b.tabIndex = -1; mejor[0].tabIndex = 0; mejor[0].focus(); probarMuestra(mejor[0]); }
    }
  });
  oir(pop, 'focusout', (ev) => { if (ab && ab.probada && ab.probada.contains(ev.target) && !pop.contains(ev.relatedTarget) && ev.relatedTarget) probarMuestra(null); });

  // Un control de la barra: deslizar encima cambia el valor sin abrir nada; un clic abre sus carriles
  oir(barra, 'pointerdown', (ev) => {
    const b = ev.target.closest('[data-desliza]');
    if (!b || ev.button > 0 || S.editando) return;
    ev.preventDefault();
    deslizar(ev, b.dataset.desliza, b, () => abrir('ajustar'));
  });
  oir(barra, 'click', (ev) => {
    const b = ev.target.closest('[data-taller]');
    if (!b) return;
    if (b.dataset.desliza && ev.detail > 0) return;
    abrir(b.dataset.taller, { foco: ev.detail === 0 });
  });
  // Tocar fuera cierra; tocar otra pieza de la mesa solo cambia a quién se viste
  oir(document, 'pointerdown', (ev) => {
    if (!ab || pop.contains(ev.target) || barra.contains(ev.target)) return;
    if (!ab.portada && raiz.contains(ev.target) && ev.target.closest('.ed-mesa, .ed-historial, .ed-aviso')) return;
    cerrar();
  }, true);

  return {
    abrir, cerrar, refrescar, colocar,
    abierto: () => (ab ? ab.tipo : null),
    letrero, valor,
    colores: () => ({ tapa: e.tapa() ? plano(e.tapa().valor) : '', piezas: usados(true).slice(0, 7).map((u) => ({ valor: u.valor, plano: plano(u.valor) })) }),
    destruir() { cerrar(); limpiezas.forEach((f) => f()); pop.remove(); }
  };
}
