// Limpia un diseño que viene de fuera antes de guardarlo o de pintarlo.
//
// El diseño de un pedido lo escribe el navegador del cliente, así que para el panel es un dato
// que no es de fiar: quien lo manipule no debe poder colar nada en los estilos ni en el DOM.
// Aquí se queda solo lo que el editor sabe pintar, con cada valor comprobado: números en rango,
// identificadores limpios, colores #rrggbb o fichas de paleta, imágenes por assetId o data:,
// materiales normalizados y retoques por fecha.
// No hay elementos de tipo «svg»: la mesa no los crea ni el editor los pinta (un SVG que sube el
// cliente se guarda como imagen de píxeles), así que un elemento así se descarta sin mirarlo.
// Todo el saneo es de coste lineal con el tamaño de lo que llega.
// La parte física viaja con el diseño: `materiales` (objeto del catálogo), `lomo` (el texto del
// lomo; '' = automático) y `contra` (color de la contraportada y del lomo: ficha de la paleta o
// #rrggbb).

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
const SUPERFICIES = ['portada', 'contraportada', 'paginas', 'mes', 'dia', 'notas'];
const TIPOS = ['texto', 'forma', 'imagen', 'versiculo', 'modulo', 'lienzo', 'letras'];
const PASAJE = /^[A-Z0-9]{3}\.\d{1,3}\.\d{1,3}(?:-\d{1,3})?$/;
const MOTOR = /^[a-z]+(?:\.[a-z]+)?$/;
const MAX_ELEMENTOS = 600;
const MAX_CLAVES_RETOQUE = 80;
const MAX_IMAGEN = 14 * 1024 * 1024;
// Obras del catálogo (src/contenido/arte/obras.json) y sus ajustes
const ID_ARTE = /^[a-z0-9-]{3,48}$/;
const HEX_ALFA = /^#[0-9a-f]{8}$/i;
const MEZCLAS = ['multiply', 'screen', 'overlay', 'soft-light', 'hard-light', 'darken', 'lighten', 'luminosity', 'color'];
const AJUSTES = [['brillo', 0, 3], ['contraste', 0, 3], ['gris', 0, 1], ['invertir', 0, 1], ['sepia', 0, 1], ['tono', -360, 360], ['saturacion', 0, 3]];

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
  ['ang', -3600, 3600], ['ajMin', 0, 20], ['ajMax', 0, 20], ['ar', 0.02, 50], ['anchoPx', 1, 20000], ['altoPx', 1, 20000],
  ['mosaico', 0, 2], ['ancho', 25, 200]
];
const NOMBRES = ['id', 'forma', 'estilo', 'familia', 'peso', 'modulo', 'alin', 'mascara', 'grupo', 'ligado'];
const LOGICOS = ['mayus', 'cursiva', 'seco', 'vx', 'vy', 'oculto', 'bloqueado'];

const fracciones = (v, n) => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? v.map((x) => Math.min(1, Math.max(0, x))) : undefined);
const idArte = (v) => (typeof v === 'string' && ID_ARTE.test(v) ? v : undefined);

function filtro(f) {
  if (!f || typeof f !== 'object' || !Array.isArray(f.colores)) return undefined;
  const colores = f.colores.slice(0, 5).map(hex).filter(Boolean);
  if (colores.length < 2) return undefined;
  return { colores, contraste: numero(f.contraste, 0.2, 4) ?? 1 };
}

function ajustes(a) {
  if (!a || typeof a !== 'object') return undefined;
  const s = {};
  for (const [k, min, max] of AJUSTES) { const v = numero(a[k], min, max); if (v !== undefined) s[k] = v; }
  return Object.keys(s).length ? s : undefined;
}

function rellenoArte(r) {
  if (!r || typeof r !== 'object' || !idArte(r.arte)) return undefined;
  const s = { arte: r.arte };
  const rec = fracciones(r.recorte, 4);
  if (rec) s.recorte = rec;
  const enc = fracciones(r.encuadre, 2);
  if (enc) s.encuadre = enc;
  const esc = numero(r.escala, 0.2, 8);
  if (esc !== undefined) s.escala = esc;
  return s;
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
  if (e.tipo === 'versiculo') {
    pon('version', nombre(e.version));
    if (typeof e.pasaje === 'string' && PASAJE.test(e.pasaje)) s.pasaje = e.pasaje;
  }
  pon('color', color(e.color));
  pon('color2', color(e.color2));
  // El peso de un texto de plantilla puede ser un número (100–1000)
  if (typeof e.peso === 'number') pon('peso', numero(e.peso, 100, 1000));
  if (MEZCLAS.includes(e.mezcla)) s.mezcla = e.mezcla;
  if (e.halo && typeof e.halo === 'object') {
    const r = numero(e.halo.r, 0, 0.5);
    const c = color(e.halo.color) || (typeof e.halo.color === 'string' && HEX_ALFA.test(e.halo.color) ? e.halo.color : undefined);
    if (r !== undefined && c) s.halo = { color: c, r };
  }
  pon('rellenoArte', rellenoArte(e.rellenoArte));
  if (e.tipo === 'lienzo' || e.tipo === 'letras') {
    // Portada generada: el motor, su receta (datos acotados) y la semilla
    if (typeof e.motor !== 'string' || !MOTOR.test(e.motor)) return null;
    s.motor = e.motor;
    s.receta = e.receta && typeof e.receta === 'object' && !Array.isArray(e.receta) ? datos(e.receta) : {};
    s.semilla = Math.round(numero(e.semilla, 0, 4294967295) || 0);
  }
  if (e.ajustar === true || e.ajustar === 'llenar') s.ajustar = e.ajustar;
  if (e.borde && typeof e.borde === 'object') {
    const g = numero(e.borde.g, 0, 1);
    if (g !== undefined) s.borde = { g, color: color(e.borde.color) || 'tinta' };
  }
  if (e.tipo === 'imagen') {
    const tieneAsset = typeof e.assetId === 'string' && ASSET_ID.test(e.assetId);
    const tieneSrc = typeof e.src === 'string' && e.src.length <= MAX_IMAGEN && IMAGEN.test(e.src);
    const arte = idArte(e.arte);
    if (!tieneAsset && !tieneSrc && !arte) return null;
    if (tieneAsset) s.assetId = e.assetId;
    if (tieneSrc) s.src = e.src;
    if (arte) s.arte = arte;
    // Las fotos del cliente también se reencuadran y se ajustan. Su recorte solo vale con la proporción
    // de la foto entera (`ar`): sin ella no se sabe qué región es
    if (arte || s.ar > 0) {
      pon('recorte', fracciones(e.recorte, 4));
      pon('encuadre', fracciones(e.encuadre, 2));
    }
    pon('filtro', filtro(e.filtro));
    pon('ajustes', ajustes(e.ajustes));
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
    contra: FICHAS_CONTRA.includes(d.contra) ? d.contra : hex(d.contra) || 'tono4',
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
    // De la portada solo se guarda de dónde sale. Su descripción para el modo avanzado
    // (`elementos`, con cada foto incrustada) no la lee nadie fuera del navegador del cliente.
    portada: { origen: p.origen === 'avanzado' ? 'avanzado' : 'mesa' },
    artesAvanzados: sanearArtesAvanzados(d.artesAvanzados)
  };
}
