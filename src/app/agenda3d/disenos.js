// Lo que va pintado en la tapa y el lomo de la agenda 3D. Lo usan el visor y el paso «Tu agenda».
// Cada función pinta con el color que ya tenga el lienzo: blanco si es la máscara de un estampado.

export function ajustarFuente(g, texto, peso, tam, max) {
  let t = tam;
  g.font = `${peso} ${t}px Archivo`;
  while (g.measureText(texto).width > max && t > 8) { t *= 0.94; g.font = `${peso} ${t}px Archivo`; }
}

/** La portada de la mesa, 148 × 210 mm centrados en el cartón y cubriéndolo entero, como el papel que da la vuelta */
export function colocarDiseno(g, w, h, img, M) {
  const mm = w / M.WB, k = Math.max(M.WB / 148, M.HB / 210), dw = 148 * k * mm, dh = 210 * k * mm;
  g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** El texto del lomo que eligió el cliente, centrado a lo largo. El lienzo mide 60 mm de ancho con el lomo al centro. */
export function textoLomo(g, w, h, texto) {
  const mm = w / 60;
  g.save();
  g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.letterSpacing = `${0.3 * mm}px`;
  g.translate(w / 2 + 2 * mm, h / 2); g.rotate(Math.PI / 2);
  ajustarFuente(g, texto, 600, 5.6 * mm, 170 * mm); g.fillText(texto, 0, 0);
  g.restore();
}
