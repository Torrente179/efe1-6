# Biblias de la mesa de trabajo

Los textos de la pestaña «Biblia». Hay una carpeta por versión y un archivo por libro (código USFM de tres letras):

```
{ "c": [["versículo 1", "versículo 2", …], …], "t": { "23": "Salmo de David." } }
```

- `c`: los capítulos. Un `0` es un versículo que la versión traduce junto con el anterior. Un `''` es uno que esa versión no trae.
- `t`: los encabezados de los salmos, que no son parte del versículo 1.

## Versiones

Las agendas se imprimen y se venden, así que solo entran completas las versiones con dominio público o con una licencia que permita el uso comercial.

| Carpeta | Versión | Licencia | De dónde sale |
|---|---|---|---|
| `rv1909` | Reina-Valera 1909 | Dominio público | eBible.org, `spaRV1909_vpl.txt` |
| `nbv` | Biblica® Open Nueva Biblia Viva™ | CC BY-SA 4.0, © 2006, 2008 Biblica, Inc. | eBible.org, `spaonbv` |
| `vbl` | Versión Biblia Libre | CC BY-SA 4.0, © Jonathan Gallagher | `spa-vbl.usfx.xml` (github.com/seven1m/open-bibles) |
| `kjv` | King James | Dominio público | `eng-kjv.osis.xml` (github.com/seven1m/open-bibles) |
| `bsb` | Berean Standard Bible | Dominio público desde el 30 de abril de 2023 (berean.bible/licensing.htm) | `eng-bsb.usfx.xml` (github.com/seven1m/open-bibles) |

### Con dueño: solo una selección

La Reina-Valera 1960, la Traducción en lenguaje actual, la NVI y la Nueva Biblia de las Américas tienen dueño y todavía no hay licencia. Están en `src/contenido/biblia-versiones.json` con `"permiso": "cita"`: la mesa enseña unos versículos sueltos, los de `<carpeta>/seleccion.json`, y **el texto completo no se sube al repositorio** hasta tener la licencia por escrito.

| Carpeta | Versión | Lo que el dueño deja citar sin permiso escrito | A quién se le pide lo demás |
|---|---|---|---|
| `rvr60` | Reina-Valera 1960 | 500 versículos, menos de la mitad de un libro y del 25 % de la obra | Sociedades Bíblicas Unidas, ubscopyrights.org |
| `tla` | Traducción en lenguaje actual | Lo mismo | Sociedades Bíblicas Unidas, ubscopyrights.org |
| `nvi` | Nueva Versión Internacional | 500 versículos, ningún libro entero, menos del 25 % de la obra (la página habla de los textos de Biblica y nombra la NIV) | Biblica, biblica.com/permissions |
| `nbla` | Nueva Biblia de las Américas | 500 versículos, ningún libro entero, hasta el 25 % de la obra | The Lockman Foundation, lockman.org. Impresos comerciales: HarperCollins Christian Publishing |

**Hay que revisar estas selecciones antes de abrir ventas.** Los límites son para citar, y las páginas de los dueños piden permiso escrito para varios productos (American Bible Society, en artículos de regalo con la Reina-Valera 1960; Biblica, en mercancía). Si al abrir ventas no ha llegado el permiso de una versión, ponle `"permiso": "pendiente"`: desaparece de la mesa y de los créditos. Los diseños guardados con ella hay que cambiarlos a mano.

Los textos se copiaron el 23 de diciembre de 2026 de las páginas de cada versión en bible.com. Un pasaje termina sin la coma o el punto y coma del original, y 2 Corintios 5:7 va sin los paréntesis que lo unen al versículo anterior. Cada cita lleva las siglas de su versión («Salmo 90:12 NVI»), y el aviso del dueño sale debajo de la lista, en `/creditos` y en la página de presentación impresa.

Cuando llegue una licencia:

1. Convierte el archivo que manden a la misma forma de las demás, en `public/biblia/<carpeta>/`, con un lector en `motor/biblia/generar.mjs`, y borra `seleccion.json`.
2. Pon en `aviso` el texto exacto que pida la licencia.
3. Revisa si la licencia deja quitar la coma final y ajustar comillas (`armarPasaje` y `limpiarComillas`).
4. Quita `"permiso": "cita"`. La versión sale completa, sin la palabra «selección».

### Aviso de la Versión Biblia Libre

Los archivos de `vbl/` se comparten con su misma licencia, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).

> Versión Biblia Libre © Jonathan Gallagher. Traducción de Jonathan Gallagher y Shelly Barrios de Avila. www.freebibleversion.org

Cambios: los encabezados de los salmos van aparte del versículo 1 y se puso el espacio que faltaba tras el punto en 16 versículos («hermano.Buscó»). Las palabras son las mismas.

### Aviso de la Nueva Biblia Viva

Los archivos de `nbv/` se comparten con su misma licencia, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).

> Biblica® Open Nueva Biblia Viva™
> Copyright © 2006, 2008 by Biblica, Inc.
> “Biblica” es una marca registrada en la oficina de Patentes y Marcas de los Estados Unidos por Biblica, Inc. Usado con permiso.
> “Biblica” is a trademark registered in the United States Patent and Trademark Office by Biblica, Inc. Used with permission.
>
> The original Work by its copyright holders is available for free at www.biblica.com and open.bible.

Cambios: los encabezados de los salmos van aparte del versículo 1 y la raya de diálogo usa el signo «—». Las palabras son las mismas. Biblica no respalda este producto.
Cuando una agenda lleva un versículo de esta versión, la imprenta pone el aviso en la página de presentación (`creditoBiblias` en `src/comun/biblia.js`). No se puede quitar.

## Qué se cambia al preparar los textos

- **Reina-Valera 1909**: las tildes que hoy no se escriben («á», «fué», «dió»), los corchetes de las palabras añadidas, las mayúsculas de la letra capitular y las notas de imprenta al final de las cartas («Fué escrita de Corinto…»). En once lugares la edición de 1909 divide los capítulos en otro punto: se pasan a la numeración de las demás versiones. Al juntar varios versículos, la mesa baja además la mayúscula que queda en mitad de la frase, y en todas las versiones quita la coma o los dos puntos con que termina un pasaje cortado (`armarPasaje`, en `src/app/tres-pasos/biblia-texto.js`).
- **King James**: los apóstrofos rectos pasan a curvos.
- Ninguna palabra cambia por otra.

Al sacar un versículo, `limpiarComillas` (`src/app/tres-pasos/biblia-texto.js`) quita o cierra las comillas que quedan sueltas.

## Volver a generarlos

```
node motor/biblia/generar.mjs <carpeta de fuentes>
```

La carpeta lleva `spaRV1909_vpl.txt`, `eng-kjv.osis.xml`, `eng-bsb.usfx.xml`, `spa-vbl.usfx.xml` y `spaonbv/books/*.json`. El programa revisa que estén los 1.189 capítulos y avisa de los versículos que falten.

Para añadir una versión: escribe su lector en `motor/biblia/generar.mjs`, genera los archivos y ponla en `src/contenido/biblia-versiones.json` con su licencia y, si la exige, su `aviso`.
