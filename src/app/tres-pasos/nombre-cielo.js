// El nombre del visitante en el cielo de la primera hoja: lo reparte y lo ajusta para que sea lo más
// grande posible, sube las letras una a una, y mueve cada plano de la escena a su distancia cuando se
// mueve el puntero. El dibujo y las medidas de partida están en estilos/inicio.css.

// Medidas de Archivo, en em: la mayúscula y el hueco entre dos renglones (los mismos de inicio.css)
const CAP = 0.69;
const ENTRE = 0.15;
const ANCHOS = [125, 118, 111, 104, 97, 90, 83, 76, 69, 62]; // de la letra más ancha a la más estrecha
const DESCANSO = 25000; // ms sin actividad hasta que paran las nubes
const SALIDA = 'cubic-bezier(.16,1,.3,1)';

export function crearNombreCielo({ hoja, entrada, reducido }) {
  const cielo = hoja.querySelector('.nombre-cielo');
  const renglones = cielo.querySelector('.renglones');
  const textos = hoja.querySelector('.col-texto');
  const vertical = matchMedia('(max-aspect-ratio: 1/1)'); // la misma condición que en inicio.css
  let activo = true;

  // ---------- Medir ----------
  // Una regla por cada ancho de letra: el nombre se mide en todas a la vez, con un solo cálculo
  const apretado = (a) => +(-0.018 - (0.024 * (a - 62)) / 63).toFixed(4); // cuanto más estrecha, menos se junta
  const caja = document.createElement('div');
  caja.setAttribute('aria-hidden', 'true');
  caja.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden';
  const reglas = ANCHOS.map((a) => {
    const s = document.createElement('span');
    s.style.cssText = `position:absolute;left:0;top:0;white-space:pre;font:850 100px var(--fuente);font-stretch:${a}%;letter-spacing:${apretado(a)}em;font-kerning:none`;
    caja.append(s);
    return s;
  });
  document.body.append(caja);
  const medidas = new Map();
  function medir(texto) {
    if (!medidas.has(texto)) {
      for (const s of reglas) s.textContent = texto;
      medidas.set(texto, reglas.map((s) => s.getBoundingClientRect().width / 100));
    }
    return medidas.get(texto);
  }

  // Prueba el nombre en un renglón y, en vertical, también en dos (en apaisado no hay alto para
  // el segundo). De cada reparto busca el ancho de letra que lo hace más grande sin apretarlo de más.
  function repartir(texto) {
    const ancho = innerWidth - 2 * textos.offsetLeft;
    const alto = cielo.clientHeight;
    const palabras = vertical.matches ? texto.split(' ') : [texto];
    const casos = [[texto]];
    for (let i = 1; i < palabras.length; i++) casos.push([palabras.slice(0, i).join(' '), palabras.slice(i).join(' ')]);
    let mejor = null;
    for (const lineas of casos) {
      // Lo que asoma por encima de la mayúscula: las tildes, o las astas de b, d, l, i…
      const asoma = /[ÁÉÍÓÚÑÜ]/.test(lineas[0]) ? 0.2 : /[bdfhijklíì]/.test(lineas[0]) ? 0.05 : 0;
      // Y lo que cuelga por debajo de la base, para que el libro no lo toque
      const cuelga = /[gjpqyQÇç,]/.test(lineas.at(-1)) ? 0.21 : 0.012;
      // Entre dos renglones caben también las colas del primero y las tildes del segundo
      const entre = lineas.length < 2 ? 0 : ENTRE + (/[gjpqyQÇç]/.test(lineas[0]) ? 0.11 : 0) + (/[ÁÉÍÓÚÑÜ]/.test(lineas[1]) ? 0.1 : 0);
      const mide = CAP * lineas.length + entre + asoma + cuelga;
      const tope = alto / mide;
      const largos = lineas.map(medir);
      for (const [k, a] of ANCHOS.entries()) {
        const tam = Math.min(tope, ancho / (Math.max(...largos.map((l) => l[k])) + 0.09)); // 0,09: el cursor
        const nota = tam * (0.35 + (0.65 * a) / 125) * (lineas.length > 1 ? 0.88 : 1);
        if (!mejor || nota > mejor.nota) mejor = { lineas, a, tam, nota, cuelga, mide, entre };
        if (tam >= tope) break;
      }
    }
    // Si sobra alto, el nombre se queda más cerca del libro que de la barra
    mejor.sube = mejor.tam * mejor.cuelga + (alto - mejor.tam * mejor.mide) * 0.36;
    return mejor;
  }
  function vestir(r) {
    const s = renglones.style;
    s.setProperty('--tam', r.tam.toFixed(2) + 'px');
    s.setProperty('--ancho', r.a + '%');
    s.setProperty('--tr', apretado(r.a) + 'em');
    s.setProperty('--sube', r.sube.toFixed(2) + 'px');
    s.setProperty('--entre', r.entre + 'em');
  }

  // ---------- Pintar ----------
  let visto = renglones.textContent;
  let tam = 0;
  // El cursor late con el campo enfocado y mientras la demostración escribe sola
  let escribeSola = false;
  let enfocado = false;
  const latir = () => cielo.classList.toggle('escribe', escribeSola || enfocado);
  entrada.addEventListener('focus', () => { enfocado = true; latir(); });
  entrada.addEventListener('blur', () => { enfocado = false; latir(); });

  function pintar(texto, { fantasma = false, escribe = false } = {}) {
    cielo.classList.toggle('fantasma', fantasma);
    escribeSola = escribe;
    latir();
    if (texto === visto && tam) return;
    const r = repartir(texto);
    vestir(r);
    if (texto !== visto) {
      // Las letras que ya estaban se quedan quietas; las nuevas suben
      let igual = 0;
      while (igual < texto.length && texto[igual] === visto[igual]) igual++;
      let n = 0;
      renglones.replaceChildren(...r.lineas.map((linea, k) => {
        const fila = document.createElement('span');
        fila.className = 'renglon';
        for (const c of linea) {
          const i = document.createElement('i');
          i.textContent = c;
          if (n++ >= igual) i.className = 'sube';
          fila.append(i);
        }
        n++; // el espacio que separa los dos renglones
        if (k === r.lineas.length - 1) {
          const cursor = document.createElement('b');
          cursor.className = 'cursor';
          fila.append(cursor);
        }
        return fila;
      }));
      if (tam && !reducido && Math.abs(tam / r.tam - 1) > 0.01) {
        renglones.animate([{ transform: `scale(${tam / r.tam})` }, { transform: 'none' }], { duration: 420, easing: SALIDA });
      }
      visto = texto;
    }
    tam = r.tam;
    cielo.classList.add('listo');
  }
  const ajustar = () => { const r = repartir(visto); vestir(r); tam = r.tam; };
  addEventListener('resize', ajustar);
  // Hasta que llega la letra del sitio se mide con la del sistema
  document.fonts?.load('850 100px Archivo').then(() => { medidas.clear(); ajustar(); }).catch(() => {});

  // ---------- Puntero ----------
  if (!reducido && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const planos = [...hoja.querySelectorAll('[data-z]')].map((el) => [el, Number(el.dataset.z)]);
    const va = { x: 0, y: 0 };
    const esta = { x: 0, y: 0 };
    let cuadro = 0;
    let antes = 0;
    let reposo = 0;
    const mover = (ahora) => {
      // El mismo paso a 60 y a 120 cuadros por segundo
      const k = 1 - Math.exp(-Math.min(50, antes ? ahora - antes : 16) / 215);
      antes = ahora;
      esta.x += (va.x - esta.x) * k;
      esta.y += (va.y - esta.y) * k;
      const f = Math.min(1.5, innerWidth / 1440);
      for (const [el, z] of planos) el.style.transform = `translate3d(${(-esta.x * z * f).toFixed(2)}px,${(-esta.y * z * f * 0.32).toFixed(2)}px,0)`;
      const sigue = activo && Math.abs(va.x - esta.x) + Math.abs(va.y - esta.y) > 0.001;
      cuadro = sigue ? requestAnimationFrame(mover) : 0;
      if (!sigue) antes = 0;
    };
    const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(mover); };
    const hayAlguien = () => {
      hoja.classList.remove('descansa');
      clearTimeout(reposo);
      reposo = setTimeout(() => hoja.classList.add('descansa'), DESCANSO);
    };
    addEventListener('pointermove', (ev) => {
      if (!activo || ev.pointerType === 'touch') return;
      va.x = (ev.clientX / innerWidth) * 2 - 1;
      va.y = (ev.clientY / innerHeight) * 2 - 1;
      pedir();
      hayAlguien();
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { va.x = va.y = 0; if (activo) pedir(); });
    entrada.addEventListener('input', hayAlguien);
    hayAlguien();
  }

  // ---------- Teclado del teléfono ----------
  // Mientras se escribe con el teclado en pantalla, el campo sube a pegarse a él y el nombre y el
  // libro se reparten lo que queda a la vista: si no, el navegador los empujaría fuera.
  const vista = window.visualViewport;
  if (vista && matchMedia('(pointer: coarse)').matches) {
    const medirTeclado = () => {
      const tapa = document.documentElement.clientHeight - vista.height - vista.offsetTop;
      if (vista.scale > 1.05 || tapa < 80) return;
      hoja.style.setProperty('--teclado', Math.round(tapa) + 'px');
      hoja.style.setProperty('--corrido', Math.round(vista.offsetTop) + 'px');
      ajustar();
    };
    const abrir = () => { if (vertical.matches) { hoja.classList.add('con-teclado'); ajustar(); medirTeclado(); } };
    const cerrar = () => {
      hoja.classList.remove('con-teclado');
      hoja.style.removeProperty('--corrido');
      ajustar();
    };
    entrada.addEventListener('focus', abrir);
    entrada.addEventListener('blur', cerrar);
    vista.addEventListener('resize', () => { if (hoja.classList.contains('con-teclado')) medirTeclado(); });
    vista.addEventListener('scroll', () => { if (hoja.classList.contains('con-teclado')) medirTeclado(); });
  }

  // ---------- Más nitidez ----------
  // En pantallas grandes o muy densas la foto se cambia por la copia de 3000 px cuando ya está todo
  // quieto. Las nubes pasan a la copia grande, que el velo entre pasos ya ha bajado.
  async function afinar() {
    const red = navigator.connection;
    const foto = hoja.querySelector('#foto-valle');
    if (foto.currentSrc.includes('-movil') || (red && (red.saveData || /2g|3g/.test(red.effectiveType || '')))) return;
    if (foto.getBoundingClientRect().width * devicePixelRatio < 2600) return;
    const traer = async (url) => { const i = new Image(); i.fetchPriority = 'low'; i.src = url; await i.decode(); return url; };
    try {
      foto.src = await traer('/inicio/valle-grande.webp');
      for (const nube of hoja.querySelectorAll('.nube')) nube.src = await traer(nube.getAttribute('src').replace('-movil', ''));
    } catch { /* se queda la copia normal */ }
  }

  return { pintar, ajustar, afinar, activar(si) { activo = si; } };
}
