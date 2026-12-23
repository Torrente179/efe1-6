// Prepara las Biblias de la mesa de trabajo: lee las fuentes y escribe public/biblia/<version>/<LIBRO>.json
//
//   node motor/biblia/generar.mjs <carpeta de fuentes>
//
// Las fuentes y sus licencias están en public/biblia/LEEME.md. Cada archivo de salida es
//   { "c": [ [versículo 1, versículo 2, …], … ], "t": { "23": "Salmo de David." } }
//   c   capítulos. Un 0 es un versículo que la versión traduce junto con el anterior; '' es uno que no trae
//   t   encabezado de un salmo («Salmo de David.»), que no forma parte del versículo 1
//
// No cambia palabras. En la Reina-Valera 1909 solo pone al día tildes que hoy no se escriben («á», «fué»),
// quita los corchetes de las palabras añadidas y baja las mayúsculas de la letra capitular.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FUENTES = process.argv[2];
if (!FUENTES) { console.error('Falta la carpeta de fuentes. Mira public/biblia/LEEME.md'); process.exit(1); }
const SALIDA = join(AQUI, '../../public/biblia');
const { libros } = JSON.parse(readFileSync(join(AQUI, '../../src/contenido/biblia.json'), 'utf8'));
const IDS = libros.map((l) => l.id);
const leer = (f) => readFileSync(join(FUENTES, f), 'utf8').replace(/^\uFEFF/, '');
const junto = (t) => t.replace(/\s+/g, ' ').replace(/ ([,.;:!?)”’»])/g, '$1').replace(/([(¡¿“‘«]) /g, '$1').trim();
const entidades = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Biblia vacía: libro → { c: capítulos, t: encabezados } */
const nueva = () => Object.fromEntries(IDS.map((id) => [id, { c: [], t: {} }]));
function poner(b, libro, cap, ver, texto) {
  const c = (b[libro].c[cap - 1] ||= []);
  if (c[ver - 1]) throw new Error(`Repetido: ${libro} ${cap}:${ver}`);
  c[ver - 1] = texto;
}

// ---------- Reina-Valera 1909 (eBible.org, spaRV1909_vpl.txt) ----------
const TILDES = { á: 'a', é: 'e', ó: 'o', ú: 'u', fué: 'fue', fuí: 'fui', dió: 'dio', vió: 'vio', ví: 'vi', dí: 'di', tí: 'ti', há: 'ha', hé: 'he', pié: 'pie', piés: 'pies',
  díjo: 'dijo', díce: 'dice', púso: 'puso', púse: 'puse', pusó: 'puso', háce: 'hace', sereís: 'seréis', oid: 'oíd', oidme: 'oídme', oiste: 'oíste', oisteis: 'oísteis', jesus: 'jesús', judios: 'judíos', noemi: 'noemí', saul: 'saúl' };
const comoEra = (de, a) => (de === de.toUpperCase() && de.length > 1 ? a.toUpperCase() : de[0] === de[0].toUpperCase() ? a[0].toUpperCase() + a.slice(1) : a);
const tildes = (t) => t.replace(/\p{L}+/gu, (p) => { const a = TILDES[p.toLowerCase()]; return a ? comoEra(p, a) : p; });
const esCapital = (p) => /\p{L}/u.test(p) && p === p.toUpperCase();
const PROPIOS = new Set(['JEHOVÁ', 'DIOS', 'JAH', 'JESÚS', 'ISRAEL', 'DAVID']);
// «A TI clamaré», «YO DIJE», «¿POR qué»: las primeras palabras de un capítulo venían en mayúsculas
function capitular(t) {
  const partes = t.split(' ');
  if (!esCapital(partes[0].replace(/[^\p{L}]/gu, '')) || (partes[0].replace(/[^\p{L}]/gu, '').length === 1 && !esCapital((partes[1] || '').replace(/[^\p{L}]/gu, '')))) return t;
  for (let i = 0; i < partes.length; i++) {
    const solo = partes[i].replace(/[^\p{L}]/gu, '');
    if (!solo || !esCapital(solo) || (i && solo.length === 1)) break;
    const propio = i === 0 || PROPIOS.has(solo);
    partes[i] = partes[i].replace(/\p{L}+/gu, (p) => (propio ? p[0] + p.slice(1).toLowerCase() : p.toLowerCase()));
    if (/[.:;,!?]$/.test(partes[i])) break;
  }
  return partes.join(' ');
}
// La 1909 divide algunos capítulos en otro punto que las Biblias de hoy, y la copia de eBible.org junta los
// versículos que le sobran al final. Aquí vuelven a la numeración de siempre (la de la Reina-Valera 1960 y las
// demás versiones), para que una cita diga lo mismo en todas. `partir`: palabras con que empieza cada versículo pegado
const REPARTO = [
  { de: ['NUM 13:1-33'], partir: ['También vimos allí'], a: ['NUM 12:16-16', 'NUM 13:1-33'] },
  { de: ['NUM 30:1-16'], partir: ['Estas son las ordenanzas'], a: ['NUM 29:40-40', 'NUM 30:1-16'] },
  { de: ['1SA 24:1-22'], partir: ['Entonces David juró'], a: ['1SA 23:29-29', '1SA 24:1-22'] },
  { de: ['2SA 20:25-25'], partir: ['é Ira Jaireo'], a: ['2SA 20:25-26'] },
  { de: ['2CH 33:10-24'], partir: ['por lo cual Jehová trajo'], a: ['2CH 33:10-25'] },
  { de: ['JOB 35:15-15'], partir: ['por eso Job abrió'], a: ['JOB 35:15-16'] },
  { de: ['JOB 39:1-30', 'JOB 40:1-19'], partir: ['Ella habita', 'Desde allí acecha', 'Sus pollos chupan', 'A más de eso', '¿Es sabiduría', 'Y respondió Job', 'He aquí que yo soy vil', 'Una vez hablé'], a: ['JOB 38:39-41', 'JOB 39:1-30', 'JOB 40:1-24'] },
  { de: ['HOS 12:1-14'], partir: ['Enojado ha'], a: ['HOS 11:12-12', 'HOS 12:1-14'] },
  { de: ['JON 2:1-10'], partir: ['Y mandó Jehová al pez'], a: ['JON 1:17-17', 'JON 2:1-10'] },
  { de: ['ACT 19:40-40'], partir: ['Y habiendo dicho esto'], a: ['ACT 19:40-41'] },
  { de: ['2CO 13:12-13'], partir: ['Todos los santos os'], a: ['2CO 13:12-14'] }
];
const citas = (rangos) => rangos.flatMap((r) => { const m = /^(\w+) (\d+):(\d+)-(\d+)$/.exec(r); return Array.from({ length: m[4] - m[3] + 1 }, (_, i) => `${m[1]}.${m[2]}.${+m[3] + i}`); });
// Notas de imprenta al final de las cartas («Fué escrita de Corinto á los Romanos…»): no son del texto
const COLOFON = /(Amén\.) (?:Fué escrita|La primera|La segunda|Enviada|Escrita|A Tito|A Filemón) .*$/;
function rv1909() {
  const b = nueva();
  const ID = { '1JO': '1JN', '2JO': '2JN', '3JO': '3JN', JOH: 'JHN', JOE: 'JOL', EZE: 'EZK', NAH: 'NAM', SOL: 'SNG', SON: 'SNG', MAR: 'MRK', PHI: 'PHP', JAM: 'JAS' };
  const vistos = new Map();
  let ultima = null;
  for (const l of leer('spaRV1909_vpl.txt').split(/\r?\n/)) {
    if (!l.trim()) continue;
    const m = /^(\w{3}) (\d+):(\d+)\s*(.*)$/.exec(l);
    if (!m) { if (ultima) vistos.set(ultima, vistos.get(ultima) + ' ' + l); continue; }
    const libro = ID[m[1]] || m[1];
    if (!b[libro]) throw new Error('Libro desconocido: ' + m[1]);
    ultima = `${libro}.${m[2]}.${m[3]}`;
    vistos.set(ultima, vistos.has(ultima) ? vistos.get(ultima) + ' ' + m[4] : m[4]);
  }
  const textos = new Map();
  for (const [k, bruto] of vistos) {
    const [libro, cap, ver] = k.split('.');
    let t = junto(bruto.replace(/[[\]]/g, '')).replace(COLOFON, '$1');
    if (!t) continue;
    if (libro === 'PSA') {
      // Las letras hebreas del salmo 119 («NUN.») y los encabezados van pegados al versículo; el texto
      // empieza en la primera palabra en mayúsculas
      if (cap === '119') t = t.replace(/^\p{Lu}+\. /u, '');
      else if (ver === '1') {
        const m = /(?:^|\s)([¡¿]*(?:\p{Lu}{2,}|\p{Lu} \p{Lu}{2,}))/u.exec(t);
        if (!m) throw new Error('Sin letra capitular: salmo ' + cap);
        const i = m.index + (m[0].length - m[1].length);
        const antes = t.slice(0, i).trim();
        if (antes && antes !== 'Aleluya.') { b.PSA.t[cap] = tildes(antes); t = t.slice(i); }
        else if (antes) t = antes + ' ' + capitular(t.slice(i));
      }
    }
    if (ver === '1') t = capitular(t);
    textos.set(k, t);
  }
  for (const { de, partir, a } of REPARTO) {
    const origen = citas(de);
    const destino = citas(a);
    let trozos = origen.map((k) => textos.get(k));
    for (const p of partir) trozos = trozos.flatMap((t) => { const i = t.indexOf(p); return i > 0 ? [t.slice(0, i).trim(), t.slice(i)] : [t]; });
    if (trozos.length !== destino.length || trozos.some((t) => !t)) throw new Error(`No cuadra el reparto de ${de}: ${trozos.length} por ${destino.length}`);
    for (const k of origen) textos.delete(k);
    destino.forEach((k, i) => textos.set(k, trozos[i][0].toUpperCase() + trozos[i].slice(1)));
  }
  for (const [k, t] of textos) { const [libro, cap, ver] = k.split('.'); poner(b, libro, +cap, +ver, tildes(t)); }
  return b;
}

// ---------- Nueva Biblia Viva (Biblica Open, eBible.org spaonbv) ----------
// Lo que puede decir un encabezado de salmo: frases que empiezan así, antes del primer verso
const ENCABEZADO = /^(Al director|Del director|Para el director|Salmo|Cántico|Oración|Sígase|Mictam|Masquil|Poema|Himno|De David|De Salomón|De Asaf|De los hijos|Con |Para |Según |Instrucción|Canción|Lamentación|Súplica|Un |Una |Relacionado|\()/;
function nbv() {
  const b = nueva();
  for (const f of readdirSync(join(FUENTES, 'spaonbv/books'))) {
    const d = JSON.parse(leer('spaonbv/books/' + f));
    if (!b[d.id]) throw new Error('Libro desconocido: ' + d.id);
    for (const c of d.chapters) for (const v of c.verses) {
      let t = junto(v.text).replace(/―/g, '—');   // la raya de diálogo, con el signo que traen las letras de la página
      if (d.id === 'PSA' && v.number === 1 && CON_TITULO.has(c.number)) {
        const frases = t.match(/[^.]+\.»?\s*/g) || [];
        let i = 0;
        let largo = 0;
        while (i < frases.length && ENCABEZADO.test(frases[i].trim())) { largo += frases[i].length; i += 1; }
        if (largo && largo < t.length) { b.PSA.t[c.number] = t.slice(0, largo).trim(); t = t.slice(largo).trim(); }
      }
      poner(b, d.id, c.number, v.number, t);
      for (let n = v.number + 1; n <= (v.endNumber || 0); n++) b[d.id].c[c.number - 1][n - 1] = 0;
    }
  }
  return b;
}

// ---------- King James (OSIS) ----------
const OSIS = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ');
function kjv() {
  const b = nueva();
  let x = leer('eng-kjv.osis.xml').replace(/<note[\s\S]*?<\/note>/g, '');
  for (const m of x.matchAll(/<chapter osisRef="Ps\.(\d+)"[^>]*\/>\s*<title type="psalm"[^>]*>([\s\S]*?)<\/title>/g)) if (m[1] !== '119') b.PSA.t[m[1]] = junto(entidades(m[2].replace(/<[^>]+>/g, '')));
  x = x.replace(/<title[\s\S]*?<\/title>/g, '');
  for (const m of x.matchAll(/<verse osisID="([^".]+)\.(\d+)\.(\d+)" sID="([^"]+)"[^>]*\/>([\s\S]*?)<verse eID="\4" \/>/g)) {
    const i = OSIS.indexOf(m[1]);
    if (i < 0) continue;   // apócrifos
    poner(b, IDS[i], +m[2], +m[3], junto(entidades(m[5].replace(/<[^>]+>/g, ''))).replace(/^¶\s*/, '').replace(/'/g, '’'));
  }
  return b;
}

// ---------- Berean Standard Bible y Versión Biblia Libre (USFX) ----------
function usfx(archivo) {
  const b = nueva();
  let x = leer(archivo).replace(/<f [\s\S]*?<\/f>/g, '').replace(/<x [\s\S]*?<\/x>/g, '').replace(/<s [\s\S]*?<\/s>/g, '').replace(/<p sfm="(?:r|ms|mr|mt|qa|sr|sp|d)\d?"[^>]*>[\s\S]*?<\/p>/g, '');
  for (const m of x.matchAll(/<c id="(\d+)" \/>(?:(?!<c |<v )[\s\S])*?<d [^>]*>([\s\S]*?)<\/d>(?:(?!<v )[\s\S])*?<v id="1" bcv="PSA\./g)) b.PSA.t[m[1]] = junto(entidades(m[2].replace(/<[^>]+>/g, '')));
  x = x.replace(/<d [\s\S]*?<\/d>/g, (d) => (d.includes('<v ') ? d : ''));   // Zacarías 12:1 empieza dentro de uno
  for (const m of x.matchAll(/<v id="[^"]+" bcv="(\w{3})\.(\d+)\.(\d+)" \/>([\s\S]*?)<ve \/>/g)) poner(b, m[1], +m[2], +m[3], junto(entidades(m[4].replace(/<[^>]+>/g, ''))).replace(/([.,;])(?=\p{Lu}\p{Ll})/gu, '$1 '));   // «hermano.Buscó»
  return b;
}

// ---------- Comprobar y escribir ----------
const kj = kjv();
const CON_TITULO = new Set(Object.keys(kj.PSA.t).map(Number));
const biblias = { rv1909: rv1909(), nbv: nbv(), vbl: usfx('spa-vbl.usfx.xml'), kjv: kj, bsb: usfx('eng-bsb.usfx.xml') };
for (const [version, b] of Object.entries(biblias)) {
  let versos = 0, unidos = 0;
  const faltan = [];
  rmSync(join(SALIDA, version), { recursive: true, force: true });
  mkdirSync(join(SALIDA, version), { recursive: true });
  for (const { id, caps } of libros) {
    const l = b[id];
    if (l.c.length !== caps) throw new Error(`${version} ${id}: ${l.c.length} capítulos, se esperaban ${caps}`);
    l.c.forEach((c, i) => {
      const n = kj[id].c[i].length;
      for (let v = 0; v < Math.max(n, c.length); v++) {
        if (c[v] === 0) { unidos += 1; continue; }
        if (!c[v]) { c[v] = ''; faltan.push(`${id} ${i + 1}:${v + 1}`); continue; }
        if (/[<>{}|\\]|\s\s/.test(c[v]) || (version !== 'nbv' && /[[\]]/.test(c[v]))) throw new Error(`Resto de marcas en ${version} ${id} ${i + 1}:${v + 1}: ${c[v]}`);
        versos += 1;
      }
    });
    if (!Object.keys(l.t).length) delete l.t;
    writeFileSync(join(SALIDA, version, id + '.json'), JSON.stringify(l));
  }
  console.log(`${version}: ${versos} versículos${unidos ? `, ${unidos} unidos al anterior` : ''}, ${b.PSA.t ? Object.keys(b.PSA.t).length : 0} encabezados de salmo${faltan.length ? `. No trae: ${faltan.join(', ')}` : ''}`);
}
