// Compone la agenda completa a partir del diseño del cliente: qué página va en qué orden y con
// qué fecha. Las plantillas del cliente (pliego de mes, de semana y de notas) se repiten una vez
// por cada mes y por cada semana del año, y el editor las rellena con esa fecha.
//
// La estructura sale de src/contenido/agenda.json:
//   estructura         "semanal" (cada mes: su pliego y sus semanas) o "mensual" (solo los meses)
//   pliegosDeNotas     pliegos de notas al final
//   multiploDePaginas  el total se completa hasta este múltiplo (la imprenta suele pedir 4)

// Con el atributo, este módulo también lo puede cargar el servidor en Node sin pasar por Vite
import ajustes from '../../contenido/agenda.json' with { type: 'json' };

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const iso = (f) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;

// Los lunes de todas las semanas que tocan el año: desde el lunes de la semana del 1 de enero
export function lunesDelAnio(anio) {
  const uno = new Date(anio, 0, 1);
  let lunes = new Date(anio, 0, 1 - ((uno.getDay() + 6) % 7));
  const fin = new Date(anio, 11, 31);
  const lista = [];
  while (lunes <= fin) {
    lista.push(lunes);
    lunes = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 7);
  }
  return lista;
}

/**
 * Devuelve { paginas, resumen }. Cada página es
 *   { tipo: 'presentacion' | 'anio' | 'blanca' }  o
 *   { tipo: 'pliego', superficie: 'mes' | 'paginas' | 'notas', lado: 'izq' | 'der', fecha }
 * más un `rotulo` para identificarla. La primera página es impar (a la derecha al abrir), y cada
 * pliego empieza en página par para que sus dos mitades queden enfrentadas.
 */
export function componerAgenda(diseno, opciones = ajustes) {
  const anio = Number(opciones.anio) || 2027;
  const estructura = opciones.estructura === 'mensual' ? 'mensual' : 'semanal';
  const modelo = (diseno && diseno.modelo) || {};
  const marcas = ((diseno && diseno.estado && diseno.estado.fechas) || [])
    .filter((m) => m && /^\d{4}-\d{2}-\d{2}$/.test(m.fecha))
    .map((m) => ({ fecha: m.fecha, texto: String(m.texto || '') }));

  const paginas = [];
  const cuenta = { meses: 0, semanas: 0, notas: 0 };
  const pliego = (superficie, fecha, rotulo) => {
    if (!Array.isArray(modelo[superficie])) return false;
    paginas.push({ tipo: 'pliego', superficie, lado: 'izq', fecha, rotulo }, { tipo: 'pliego', superficie, lado: 'der', fecha, rotulo });
    return true;
  };

  // La presentación abre la agenda; su reverso queda en blanco y el año cae a la derecha
  paginas.push({ tipo: 'presentacion', rotulo: 'Presentación' }, { tipo: 'blanca', rotulo: 'En blanco' }, { tipo: 'anio', rotulo: `Año ${anio}` });

  const semanas = lunesDelAnio(anio);
  for (let mes = 0; mes < 12; mes++) {
    if (pliego('mes', { anio, mes, marcas, clave: `m${mes}` }, MESES[mes])) cuenta.meses++;
    if (estructura !== 'semanal') continue;
    for (const lunes of semanas) {
      // Cada semana va con el mes en que empieza; la primera, que empieza en diciembre, con enero
      const suMes = lunes.getFullYear() < anio ? 0 : lunes.getMonth();
      if (suMes !== mes) continue;
      const fecha = { anio, mes, lunes: iso(lunes), marcas, clave: `s${iso(lunes)}` };
      if (pliego('paginas', fecha, `Semana del ${lunes.getDate()} de ${MESES[lunes.getMonth()].toLowerCase()}`)) cuenta.semanas++;
    }
  }
  for (let i = 0; i < Math.max(0, Number(opciones.pliegosDeNotas) || 0); i++) if (pliego('notas', null, 'Notas')) cuenta.notas++;

  // Completar hasta el múltiplo: con más notas y, si queda una página suelta, en blanco al final
  const multiplo = Math.max(1, Number(opciones.multiploDePaginas) || 1);
  let faltan = (multiplo - (paginas.length % multiplo)) % multiplo;
  while (faltan >= 2 && pliego('notas', null, 'Notas')) { cuenta.notas++; faltan -= 2; }
  while (faltan-- > 0) paginas.push({ tipo: 'blanca', rotulo: 'En blanco' });

  return { paginas, resumen: { anio, estructura, total: paginas.length, ...cuenta } };
}
