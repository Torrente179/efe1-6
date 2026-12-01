// Medidor de fluidez. Se carga solo si la dirección lleva ?medir, para probar
// el sitio en teléfonos y ordenadores reales y copiar el resultado.
const caja = document.createElement('div');
caja.setAttribute('role', 'status');
caja.style.cssText = [
  'position:fixed', 'left:8px', 'bottom:8px', 'z-index:9999', 'max-width:min(92vw,360px)',
  'padding:10px 12px', 'border-radius:12px', 'background:rgba(21,21,23,.92)', 'color:#fbf9f4',
  'font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace', 'white-space:pre-wrap'
].join(';');
const texto = document.createElement('div');
const botones = document.createElement('div');
botones.style.cssText = 'display:flex;gap:6px;margin-top:8px';
const boton = (rotulo, accion) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = rotulo;
  b.style.cssText = 'min-height:36px;padding:0 12px;border:1px solid rgba(255,255,255,.35);border-radius:999px;background:transparent;color:inherit;font:inherit';
  b.addEventListener('click', accion);
  botones.append(b);
  return b;
};
caja.append(texto, botones);
document.body.append(caja);

let ultimo = 0;
let ventana = [];
let m = { cuadros: 0, mas20: 0, mas34: 0, mas50: 0, peor: 0, largos: 0, suma: 0 };

function reiniciar() {
  m = { cuadros: 0, mas20: 0, mas34: 0, mas50: 0, peor: 0, largos: 0, suma: 0 };
  ventana = [];
  ultimo = 0;
}

function cuadro(t) {
  if (ultimo) {
    const d = t - ultimo;
    if (d < 1000) {
      m.cuadros += 1;
      m.suma += d;
      if (d > 20) m.mas20 += 1;
      if (d > 34) m.mas34 += 1;
      if (d > 50) m.mas50 += 1;
      if (d > m.peor) m.peor = d;
      ventana.push(t);
    }
  }
  while (ventana.length && ventana[0] < t - 1000) ventana.shift();
  ultimo = t;
  requestAnimationFrame(cuadro);
}

// Al volver de otra pestaña no se cuenta el hueco como un cuadro lento
document.addEventListener('visibilitychange', () => { ultimo = 0; });

try {
  new PerformanceObserver((lista) => { m.largos += lista.getEntries().length; })
    .observe({ type: 'long-animation-frame', buffered: false });
} catch {
  m.largos = NaN;
}

function informe() {
  const media = m.cuadros ? m.suma / m.cuadros : 0;
  const hz = media ? Math.round(1000 / media) : 0;
  return [
    `Fluidez: ${ventana.length} cuadros en el último segundo`,
    `Cuadros medidos: ${m.cuadros} (media ${media.toFixed(1)} ms, unos ${hz} por segundo)`,
    `Más de 20 ms: ${m.mas20} · más de 34 ms: ${m.mas34} · más de 50 ms: ${m.mas50}`,
    `Peor cuadro: ${m.peor.toFixed(0)} ms · cuadros largos del navegador: ${Number.isNaN(m.largos) ? 'sin dato' : m.largos}`,
    `Pantalla: ${window.innerWidth}×${window.innerHeight} a ${window.devicePixelRatio}x`,
    navigator.userAgent
  ].join('\n');
}

boton('Reiniciar', reiniciar);
const copiar = boton('Copiar', async () => {
  try {
    await navigator.clipboard.writeText(informe());
    copiar.textContent = 'Copiado';
  } catch {
    copiar.textContent = 'No se pudo copiar';
  }
  setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500);
});

setInterval(() => { texto.textContent = informe().split('\n').slice(0, 5).join('\n'); }, 500);
requestAnimationFrame(cuadro);
