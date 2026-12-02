// Limpia un diseño que viene de fuera antes de guardarlo o de pintarlo.
//
// El diseño de un pedido lo escribe el navegador del cliente, así que para el panel es un dato
// que no es de fiar: quien lo manipule no debe poder colar nada en los estilos ni en el DOM.
// Aquí se queda solo lo que el editor sabe pintar, con cada valor comprobado: números en rango,
// identificadores limpios, colores #rrggbb o fichas de paleta, imágenes por assetId o data:,
// vectores SVG geométricos puros sin scripts ni enlaces, materiales normalizados y retoques por fecha.
// La parte física viaja con el diseño: `materiales` (objeto del catálogo), `lomo` (el texto del
// lomo; '' = automático) y `contra` (color de la contratapa como ficha de la paleta).

import { normalizarMateriales } from './materiales.js';

const NOMBRE = /^[A-Za-z0-9_-]{1,48}$/;
const HEX = /^#[0-9a-f]{6}$/i;
const COLOR = /^(?:tinta|auto|papel|fondo|acento|oro|tono[0-4]|#[0-9a-f]{3}|#[0-9a-f]{6})$/i;
const IMAGEN = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const ASSET_ID = /^img_[a-f0-9]{16,40}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CLAVE_RETOQUE = /^(?:m(?:[0-9]|1[01])|s\d{4}-\d{2}-\d{2})$/;
const CLAVE_AVANZADO = /^(?:portada|paginas|mes|dia|notas|m(?:[0-9]|1[01]))$/;
const FICHAS_CONTRA = ['tono0', 'tono1', 'tono2', 'tono3', 'tono4', 'fondo', 'acento'];
const ARCHIVO_AVANZADO = /^avanzado-(?:portada|paginas|mes|dia|notas|m(?:[0-9]|1[01]))\.(?:png|pdf|designcraft)$/;
const SUPERFICIES = ['portada', 'paginas', 'mes', 'dia', 'notas'];
const TIPOS = ['texto', 'forma', 'imagen', 'versiculo', 'modulo', 'svg'];
const MAX_ELEMENTOS = 600;
const MAX_CLAVES_RETOQUE = 80;
const MAX_IMAGEN = 14 * 1024 * 1024;
const MAX_SVG_BYTES = 64 * 1024;

const ETIQUETAS_SVG = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'g']);
const ATRIBUTOS_NUM_SVG = new Set([
  'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height',
  'stroke-width', 'stroke-miterlimit', 'stroke-dashoffset', 'opacity', 'fill-opacity', 'stroke-opacity'
]);

const numero = (v, min, max) => {
  if (v == null || v === '' || typeof v === 'boolean') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};
const nombre = (v) => (typeof v === 'string' && NOMBRE.test(v) ? v : undefined);
const texto = (v, max) => (v == null ? undefined : String(v).slice(0, max));
const textoLinea = (v, max) => (v == null ? undefined : String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max));
const color = (v) => (typeof v === 'string' && COLOR.test(v) ? v : undefined);
const hex = (v) => (typeof v === 'string' && HEX.test(v) ? v : undefined);
const logico = (v) => (typeof v === 'boolean' ? v : undefined);

// [propiedad, mínimo, máximo]
const NUMEROS = [
  ['x', -3, 4], ['y', -3, 4], ['w', 0, 6], ['h', 0, 9], ['rot', -3600, 3600], ['z', 0, 100000], ['tam', 0, 3],
  ['radio', 0, 3], ['trazo', 0, 1], ['opacidad', 0, 1], ['sombra', 0, 1], ['interlinea', 0, 6], ['espaciado', -1, 3],
  ['ang', -3600, 3600], ['ajMin', 0, 20], ['ajMax', 0, 20], ['ar', 0.02, 50], ['anchoPx', 1, 20000], ['altoPx', 1, 20000]
];
const NOMBRES = ['id', 'forma', 'estilo', 'familia', 'peso', 'modulo', 'alin', 'mascara', 'grupo', 'ligado'];
const LOGICOS = ['mayus', 'vx', 'vy', 'oculto', 'bloqueado'];

function validarViewBox(vb) {
  if (typeof vb !== 'string') return null;
  const partes = vb.trim().split(/[\s,]+/).map(Number);
  if (partes.length !== 4 || !partes.every(Number.isFinite)) return null;
  const [x0, y0, w, h] = partes;
  if (Math.abs(x0) > 100000 || Math.abs(y0) > 100000 || w <= 0 || h <= 0 || w > 100000 || h > 100000) return null;
  const limpio = (n) => +n.toFixed(4);
  return `${limpio(x0)} ${limpio(y0)} ${limpio(w)} ${limpio(h)}`;
}

function atributoSvgSeguro(clave, valorCrudo) {
  const k = clave.toLowerCase();
  if (k.startsWith('on') || k === 'style' || k === 'href' || k === 'xlink:href' || k.includes(':')) return null;
  const v = valorCrudo.trim();
  if (!v || /[<>"'`\u0000-\u001f]|url\s*\(|javascript:|data:|expression\s*\(/i.test(v)) return null;

  if (ATRIBUTOS_NUM_SVG.has(k)) {
    return /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?%?$/i.test(v) && v.length <= 32 ? [k, v] : null;
  }
  if (k === 'd') {
    return v.length <= 32768 && /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/.test(v) ? ['d', v.replace(/\s+/g, ' ')] : null;
  }
  if (k === 'points') {
    return v.length <= 16384 && /^[0-9eE.,+\-\s]+$/.test(v) ? ['points', v.replace(/\s+/g, ' ')] : null;
  }
  if (k === 'transform') {
    return v.length <= 512 && /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\(\s*[-+0-9.eE,\s]+\)\s*)+$/.test(v)
      ? ['transform', v.replace(/\s+/g, ' ')]
      : null;
  }
  if (k === 'fill-rule' || k === 'clip-rule') {
    return v === 'nonzero' || v === 'evenodd' ? [k, v] : null;
  }
  if (k === 'stroke-linecap') {
    return v === 'butt' || v === 'round' || v === 'square' ? [k, v] : null;
  }
  if (k === 'stroke-linejoin') {
    return v === 'miter' || v === 'round' || v === 'bevel' ? [k, v] : null;
  }
  if (k === 'stroke-dasharray') {
    return v.length <= 120 && /^[0-9.,\s]+$/.test(v) ? [k, v.replace(/\s+/g, ' ')] : null;
  }
  if (k === 'fill' || k === 'stroke') {
    if (/^none$/i.test(v)) return [k, 'none'];
    if (/^(?:currentColor|black|#[0-9a-f]{3}|#[0-9a-f]{6})$/i.test(v)) return [k, '#000000'];
    return null;
  }
  return null;
}

function limpiarCuerpoGeometricoSvg(cuerpo) {
  // Elimina comentarios, declaraciones y bloques peligrosos completos con su contenido
  const sinBloques = cuerpo
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<![^>]*>/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<(script|style|foreignObject|iframe|object|embed|image|use|text|defs|symbol|pattern|mask|clipPath|filter|linearGradient|radialGradient|a)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|foreignObject|iframe|object|embed|image|use|text|a)\b[^>]*\/?>/gi, '');

  const salida = [];
  let gruposAbiertos = 0;
  const reEtiqueta = /<(\/?)([A-Za-z][A-Za-z0-9:-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = reEtiqueta.exec(sinBloques)) !== null) {
    const esCierre = m[1] === '/';
    const etiqueta = m[2].toLowerCase();
    const crudoAtributos = m[3] || '';
    const autoCierre = m[4] === '/';

    if (!ETIQUETAS_SVG.has(etiqueta)) continue;

    if (esCierre) {
      if (etiqueta === 'g' && gruposAbiertos > 0) {
        salida.push('</g>');
        gruposAbiertos--;
      }
      continue;
    }

    const attrs = [];
    const reAttr = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let ma;
    while ((ma = reAttr.exec(crudoAtributos)) !== null) {
      const val = ma[2] ?? ma[3] ?? ma[4] ?? '';
      const par = atributoSvgSeguro(ma[1], val);
      if (par) attrs.push(`${par[0]}="${par[1]}"`);
    }
    const sufijoAttr = attrs.length ? ' ' + attrs.join(' ') : '';

    if (etiqueta === 'g') {
      if (!autoCierre) {
        salida.push(`<g${sufijoAttr}>`);
        gruposAbiertos++;
      }
    } else if (attrs.length > 0) {
      salida.push(`<${etiqueta}${sufijoAttr}/>`);
    }
  }
  while (gruposAbiertos > 0) {
    salida.push('</g>');
    gruposAbiertos--;
  }
  return salida.join('');
}

export function extraerSvgSeguro(textoSvg, vbRespaldo = '') {
  if (typeof textoSvg !== 'string' || !textoSvg || textoSvg.length > MAX_SVG_BYTES) return null;
  let cuerpo = textoSvg;
  let vbDetectado = '';

  const mSvg = /<svg\b([^>]*)>([\s\S]*?)<\/svg\s*>/i.exec(textoSvg);
  if (mSvg) {
    cuerpo = mSvg[2];
    const mVb = /\bviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(mSvg[1]);
    if (mVb) {
      vbDetectado = validarViewBox(mVb[1] ?? mVb[2] ?? '') || '';
    }
    if (!vbDetectado) {
      const mW = /\bwidth\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(mSvg[1]);
      const mH = /\bheight\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(mSvg[1]);
      const w = mW ? parseFloat(mW[1] ?? mW[2]) : NaN;
      const h = mH ? parseFloat(mH[1] ?? mH[2]) : NaN;
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        vbDetectado = validarViewBox(`0 0 ${w} ${h}`) || '';
      }
    }
  }

  const vb = validarViewBox(vbRespaldo) || vbDetectado || '0 0 24 24';
  const svg = limpiarCuerpoGeometricoSvg(cuerpo);
  if (!svg || svg.length > MAX_SVG_BYTES) return null;
  const [, , w, h] = vb.split(' ').map(Number);
  return { vb, ar: +(w / h).toFixed(4), svg };
}

export function sanearSvgTexto(textoSvg) {
  if (typeof textoSvg !== 'string' || !textoSvg || textoSvg.length > MAX_SVG_BYTES) return '';
  const tieneRaiz = /<svg\b/i.test(textoSvg);
  const res = extraerSvgSeguro(textoSvg);
  if (!res) return '';
  return tieneRaiz ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${res.vb}">${res.svg}</svg>` : res.svg;
}

function elemento(e) {
  if (!e || typeof e !== 'object' || !TIPOS.includes(e.tipo)) return null;
  const s = { tipo: e.tipo };
  const pon = (k, v) => { if (v !== undefined) s[k] = v; };
  for (const [k, min, max] of NUMEROS) pon(k, numero(e[k], min, max));
  for (const k of NOMBRES) pon(k, nombre(e[k]));
  for (const k of LOGICOS) pon(k, logico(e[k]));
  pon('texto', texto(e.texto, 4000));
  pon('ref', texto(e.ref, 160));
  pon('color', color(e.color));
  pon('color2', color(e.color2));
  if (e.ajustar === true || e.ajustar === 'llenar') s.ajustar = e.ajustar;
  if (e.borde && typeof e.borde === 'object') {
    const g = numero(e.borde.g, 0, 1);
    if (g !== undefined) s.borde = { g, color: color(e.borde.color) || 'tinta' };
  }
  if (e.tipo === 'imagen') {
    const tieneAsset = typeof e.assetId === 'string' && ASSET_ID.test(e.assetId);
    const tieneSrc = typeof e.src === 'string' && e.src.length <= MAX_IMAGEN && IMAGEN.test(e.src);
    if (!tieneAsset && !tieneSrc) return null;
    if (tieneAsset) s.assetId = e.assetId;
    if (tieneSrc) s.src = e.src;
  } else if (e.tipo === 'svg') {
    const vbValido = validarViewBox(e.vb);
    const limpio = extraerSvgSeguro(e.svg, vbValido || '');
    if (!limpio || (!vbValido && !/<svg\b/i.test(String(e.svg || '')))) return null;
    s.vb = vbValido || limpio.vb;
    s.svg = limpio.svg;
    if (s.ar === undefined) s.ar = limpio.ar;
  }
  return s;
}

function paleta(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.tonos) || p.tonos.length !== 5) return undefined;
  const limpia = { fondo: hex(p.fondo), tonos: p.tonos.map(hex), acento: hex(p.acento) };
  return limpia.fondo && limpia.acento && limpia.tonos.every(Boolean) ? limpia : undefined;
}

function fondo(f) {
  if (!f || typeof f !== 'object') return undefined;
  const s = {};
  if (nombre(f.motivo)) s.motivo = f.motivo;
  if (nombre(f.paleta)) s.paleta = f.paleta;
  const liso = numero(f.liso, 0, 5);
  if (liso !== undefined) s.liso = Math.round(liso);
  if (typeof f.lamina === 'boolean') s.lamina = f.lamina;
  return s;
}

const fechas = (lista) => (Array.isArray(lista) ? lista : [])
  .filter((f) => f && typeof f.fecha === 'string' && FECHA.test(f.fecha))
  .slice(0, 400)
  .map((f) => ({ fecha: f.fecha, texto: texto(f.texto, 80) || '' }));

function datos(v, nivel = 0) {
  if (v == null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') return v.length > MAX_IMAGEN ? '' : v;
  if (nivel > 5) return null;
  if (Array.isArray(v)) return v.slice(0, MAX_ELEMENTOS).map((x) => datos(x, nivel + 1));
  if (typeof v === 'object') {
    const s = {};
    for (const k of Object.keys(v).slice(0, 60)) if (/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(k)) s[k] = datos(v[k], nivel + 1);
    return s;
  }
  return null;
}

function sanearRetoques(crudo) {
  const salida = {};
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return salida;
  for (const k of Object.keys(crudo).slice(0, MAX_CLAVES_RETOQUE)) {
    if (!CLAVE_RETOQUE.test(k) || !Array.isArray(crudo[k])) continue;
    const lista = crudo[k].slice(0, MAX_ELEMENTOS).map(elemento).filter(Boolean);
    if (lista.length > 0) salida[k] = lista;
  }
  return salida;
}

function sanearBaseOculta(crudo) {
  const salida = {};
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return salida;
  for (const k of Object.keys(crudo).slice(0, MAX_CLAVES_RETOQUE)) {
    if (CLAVE_RETOQUE.test(k) && crudo[k] === true) salida[k] = true;
  }
  return salida;
}

function sanearArtesAvanzados(crudo) {
  const salida = {};
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return salida;
  for (const k of Object.keys(crudo).slice(0, 24)) {
    if (!CLAVE_AVANZADO.test(k) || !crudo[k]) continue;
    if (crudo[k] === true) {
      salida[k] = { activo: true, seccion: k };
      continue;
    }
    if (typeof crudo[k] === 'object' && crudo[k].activo !== false) {
      const item = { activo: true, seccion: k };
      const f = numero(crudo[k].fecha, 0, 1e14);
      if (f !== undefined) item.fecha = f;
      const anchoMm = numero(crudo[k].anchoMm, 50, 1000);
      if (anchoMm !== undefined) item.anchoMm = anchoMm;
      const altoMm = numero(crudo[k].altoMm, 50, 1000);
      if (altoMm !== undefined) item.altoMm = altoMm;
      const sangreMm = numero(crudo[k].sangreMm, 0, 25);
      if (sangreMm !== undefined) item.sangreMm = sangreMm;
      if (crudo[k].posicion === 'debajo' || crudo[k].posicion === 'encima') item.posicion = crudo[k].posicion;
      if (typeof crudo[k].tienePng === 'boolean') item.tienePng = crudo[k].tienePng;
      if (typeof crudo[k].tienePdf === 'boolean') item.tienePdf = crudo[k].tienePdf;
      if (typeof crudo[k].tieneDesigncraft === 'boolean') item.tieneDesigncraft = crudo[k].tieneDesigncraft;
      if (typeof crudo[k].archivoPng === 'string' && ARCHIVO_AVANZADO.test(crudo[k].archivoPng)) item.archivoPng = crudo[k].archivoPng;
      if (typeof crudo[k].src === 'string' && crudo[k].src.length <= MAX_IMAGEN && IMAGEN.test(crudo[k].src)) item.src = crudo[k].src;
      if (Array.isArray(crudo[k].elementos)) item.elementos = datos(crudo[k].elementos);
      salida[k] = item;
    }
  }
  return salida;
}

export function sanearDiseno(diseno) {
  const d = diseno && typeof diseno === 'object' ? diseno : {};
  const m = d.modelo && typeof d.modelo === 'object' ? d.modelo : {};
  const modelo = {};
  for (const s of SUPERFICIES) {
    if (Array.isArray(m[s])) modelo[s] = m[s].slice(0, MAX_ELEMENTOS).map(elemento).filter(Boolean);
  }
  modelo.lomo = textoLinea(m.lomo, 60) || '';
  modelo.retoques = sanearRetoques(m.retoques);
  modelo.baseOculta = sanearBaseOculta(m.baseOculta);

  const c = d.contexto && typeof d.contexto === 'object' ? d.contexto : {};
  const e = d.estado && typeof d.estado === 'object' ? d.estado : {};
  const v = d.versiculo && typeof d.versiculo === 'object' ? d.versiculo : null;
  const p = d.portada && typeof d.portada === 'object' ? d.portada : {};
  const materiales = normalizarMateriales(d.materiales || e.materiales);

  return {
    version: numero(d.version, 0, 1000) || 1,
    fecha: numero(d.fecha, 0, 1e14) || 0,
    codigo: texto(d.codigo, 24) || '',
    nombre: texto(d.nombre, 60) || '',
    versiculo: v ? { cita: texto(v.cita, 80) || '', texto: texto(v.texto, 400) || '' } : null,
    materiales,
    // El texto del lomo viene suelto ('' = automático) o, en diseños anteriores, dentro del modelo
    lomo: typeof d.lomo === 'string' ? textoLinea(d.lomo, 60) : modelo.lomo,
    contra: FICHAS_CONTRA.includes(d.contra) ? d.contra : 'tono4',
    estado: {
      nombre: texto(e.nombre, 60) || '',
      motivo: nombre(e.motivo) || '',
      paleta: nombre(e.paleta) || '',
      variacion: Math.round(numero(e.variacion, 0, 1e9) || 0),
      lamina: e.lamina !== false,
      liso: Math.round(numero(e.liso, 0, 5) || 0),
      fechas: fechas(e.fechas)
    },
    modelo,
    contexto: { paleta: paleta(c.paleta), nombre: texto(c.nombre, 60) || '', cita: texto(c.cita, 120) || '', fondo: fondo(c.fondo) },
    portada: { origen: p.origen === 'avanzado' ? 'avanzado' : 'mesa', elementos: Array.isArray(p.elementos) ? datos(p.elementos) : null },
    artesAvanzados: sanearArtesAvanzados(d.artesAvanzados)
  };
}
