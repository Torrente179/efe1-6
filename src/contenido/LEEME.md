# Contenido del editor

En esta carpeta están las plantillas, los versículos, las paletas, las tipografías y las formas
que ofrece la mesa de trabajo. Para añadir algo se añade o se edita un archivo de aquí; no hace
falta tocar el código. Después, ejecuta `npm run build` (o `npm run dev` para verlo al momento).

| Archivo | Qué contiene |
|---|---|
| `plantillas/<id>.json` | Una plantilla de portada por archivo. |
| `plantillas/retiradas/` | Plantillas que ya no se ofrecen. El sitio solo lee `plantillas/*.json`, así que lo que está aquí no sale en la mesa; se guardan por si vuelven. |
| `demos.json` | Las agendas terminadas del paso 2: plantilla de portada, materiales y pliegos de dentro de cada una. Cada `portada` tiene que ser una plantilla de `plantillas/`. |
| `versiculos.json` | Los versículos del módulo «Versículo del mes» y de las ideas de la contraportada. |
| `biblia.json` | Los 66 libros en español y en inglés, con sus capítulos y las abreviaturas que entiende el buscador de la pestaña «Biblia». |
| `biblia-versiones.json` | Las versiones de la Biblia que se ofrecen, con sus comillas, su licencia y el aviso que hay que imprimir. Los textos están en `public/biblia/`; para añadir una, mira su `LEEME.md`. |
| `calendario-2027.json` | Festivos de Colombia de 2027 (fecha, nombre que se imprime y nombre oficial), fechas cristianas de la página del año y versículo de cada mes. |
| `paletas.json` | Las paletas de color. |
| `tipografias.json` | Las letras que se pueden elegir. |
| `formas/formas.json` y `formas/<id>.svg` | La lista de formas y el dibujo de cada una. |
| `kits.json` | Los kits de la pestaña «Piezas»: fondos, piezas y textos para armar una portada. |
| `arte/*.json` | El catálogo de obras de arte (`obras.json`, `piezas.json`…). |
| `agenda.json` | La estructura de la agenda impresa. |
| `tienda.json`, `departamentos.json` | Datos del pedido: precio, país y departamentos. |

## La agenda impresa

`agenda.json` dice qué lleva por dentro la agenda que va a imprenta:

```json
{ "anio": 2027, "estructura": "semanal", "pliegosDeNotas": 4, "multiploDePaginas": 4 }
```

- `estructura`: `semanal` (presentación, año y, por cada mes, su pliego y sus semanas) o `mensual`
  (sin semanas).
- `pliegosDeNotas`: pliegos de notas al final.
- `multiploDePaginas`: el total se completa hasta ese múltiplo con más notas.

`tienda.json` lleva el país, la moneda, el precio de la agenda y la dirección de la política de datos.

## Si algo está mal escrito

- Si a una entrada le falta un dato obligatorio (por ejemplo `id`, `nombre` o `elementos`), el
  editor no la carga y sigue con las demás. En la consola del navegador aparece un aviso que
  empieza por `[contenido]` y dice qué archivo es y qué le falta.
- Un error de sintaxis JSON (una coma de más, unas comillas sin cerrar) detiene `npm run build`.
  El error dice la línea y la columna, pero no el archivo: revisa el último que cambiaste.

## Añadir una plantilla

Crea un archivo en `plantillas/`. El nombre del archivo es libre; lo que cuenta es el `id` de
dentro. Lo más rápido es copiar una plantilla parecida y cambiarla.

```json
{
  "id": "sencilla",
  "nombre": "Sencilla",
  "orden": 90,
  "fondo": { "motivo": "liso", "paleta": "mar", "liso": 0, "lamina": true },
  "elementos": [
    { "tipo": "forma", "forma": "circulo", "x": 0.5, "y": 0.35, "w": 0.4, "h": 0.4, "rot": 0, "color": "tono2" },
    { "tipo": "texto", "texto": "Tu nombre", "ligado": "nombre", "ajustar": true, "x": 0.5, "y": 0.7, "w": 0.8, "rot": 0, "estilo": "ancha-negra", "tam": 0.08, "mayus": true, "alin": "centro", "color": "tono4" }
  ]
}
```

- `id`: único y sin espacios. `nombre`: el que se ve en la bandeja.
- `orden`: las plantillas salen de menor a mayor. Si dos coinciden, o si falta, se ordenan por nombre (las que no tienen `orden` van al final).
- `fondo`: `motivo` es `liso`, `alba`, `aguas`, `montes`, `olivar`, `estrellas` o `senda`; `paleta` es un `id` de `paletas.json`; `liso` (solo con el motivo `liso`) es 0 para el color de fondo de la paleta o de 1 a 5 para uno de sus tonos; `lamina` activa la lámina dorada.
- `elementos`: se pintan en el orden de la lista, el primero debajo. Cada uno necesita `tipo` (`forma`, `texto` o `versiculo`), `x`, `y` y `w`.
  - `x`, `y`: centro del elemento, de 0 a 1 (0 es el borde izquierdo o el de arriba; 1, el derecho o el de abajo).
  - `w`, `h`, `tam`: fracción del ancho de la portada. La portada mide 148 × 210 mm, así que su alto completo es `h: 1.419`.
  - `color`: `tono0` a `tono4` (los cinco tonos de la paleta), `fondo`, `acento`, `tinta`, `papel`, `oro` o un color `#rrggbb`.
  - En una forma, `forma` es un `id` de `formas/formas.json`.
  - En un texto, `estilo` es `ancha-negra`, `ancha-fina`, `normal`, `estrecha-negra`, `estrecha-fina` o `contorno`; `alin` es `izq`, `centro` o `der`. Con `"ligado": "nombre"` el texto muestra el nombre del cliente, y con `"ligado": "cita"`, la línea «Agenda 2027 · cita».
  - Los elementos con el mismo `grupo` se mueven juntos.

El resto de propiedades está descrito al principio de `src/app/tres-pasos/editor.js`, y las plantillas que ya hay sirven de ejemplo.

### Colecciones, versiones y obras de arte

- `coleccion`: nombre del grupo en la bandeja. Las plantillas sin colección salen al final, en «Básicas». Las colecciones se reúnen en familias (Efe1:6, Colombia, Cielo…) en `familias-plantillas.json`; una colección que no esté allí sale en la familia «Más».
- `variantes`: otras versiones de la misma portada, cada una `{ "fondo"?: {…}, "elementos": [ … ] }`. En la bandeja se abren en una tira bajo la plantilla cuando se elige.
- El nombre va siempre en una línea: si no cabe, la letra se encoge hasta el 30 % de su `tam`. En las portadas de una misma fila conviene repetir la altura (`y`) del nombre para que se vean alineadas.
- `credito`: líneas de texto que se añaden al crédito de la plantilla (por ejemplo, la herramienta de un dibujo generado).
- Al elegir una plantilla, una cartela sobre la mesa muestra la obra, el autor, el año y la institución de cada obra que usa. No se imprime en la agenda.

Una imagen de una obra del catálogo (`arte/obras.json`) se escribe así:

```json
{ "tipo": "imagen", "arte": "cma-1958-206-1", "recorte": [0.26, 0, 0.32, 1], "encuadre": [0.5, 0.5], "x": 0.5, "y": 0.5, "w": 1, "h": 1.419 }
```

- `recorte`: región de la obra entera, `[x, y, ancho, alto]` en fracciones de 0 a 1. La región cubre la caja del elemento; `encuadre` la coloca como `object-position`.
- `filtro`: `{ "colores": ["#…", …], "contraste": 1.5 }` recolorea la obra de lo oscuro a lo claro con esos colores (de 2 a 5).
- `ajustes`: `brillo`, `contraste`, `saturacion` (0–3), `gris`, `invertir`, `sepia` (0–1) y `tono` (grados).
- `mezcla`: modo de fusión con lo que hay debajo (`multiply`, `screen`, `overlay`, `soft-light`, `hard-light`, `darken`, `lighten`, `luminosity`, `color`).
- `mosaico`: la región se repite como tesela de ese ancho (fracción del ancho de la portada).

En un texto, `peso` puede ser un número (100–1000), `ancho` es el ancho de la letra en % (en las familias que lo admiten), `halo` es `{ "color", "r" }` (un resplandor de radio `r`) y `rellenoArte` (`{ "arte", "encuadre"?, "escala"? }`) rellena las letras con una obra.
Con `"cursiva": true` sale la cursiva verdadera de la letra; la familia tiene que pedirla en `tipografias.json` (`google` con el eje `ital`).

### Grabado en seco

En una tapa de tela o cuero, un elemento con `"seco": true` se hunde en el material sin lámina: se ve por la sombra, no por el brillo. El resto del diseño sigue en lámina. Así están hechas `demo-herencia` y `demo-salmo-23`. En la página de imprenta la máscara sale en dos hojas, una para la lámina y otra para el golpe en seco, porque son dos planchas. En una tapa impresa `seco` no hace nada.

### Imágenes que llegan al borde

Una imagen sin girar que toca el borde de la portada se prolonga en espejo sobre la vuelta de la tapa. Conviene que sobresalga unos 3 mm (`"w": 1.0489, "h": 1.4889` centrada) y que el `recorte` no incluya el filo del cuadro.

## El catálogo de obras

`arte/obras.json` es una lista de obras. Cada una lleva `id` (letras minúsculas, cifras y guiones), `obra`, `autor`, `anio`, `institucion`, `licencia`, `creditoExigido` (la línea que pide la licencia, si pide alguna), `px` (`[ancho, alto]` del original) y `fuente`:

- `{ "tipo": "iiif", "iiif": "https://…" }`: la dirección base IIIF de la obra, sin `/info.json`.
- `{ "tipo": "url", "mini"?: "…", "pantalla": "…", "maestra": "…" }`: direcciones directas.

El catálogo junta todos los archivos de `arte/`. `arte/piezas.json` lleva las láminas de los kits que no estaban en `obras.json`; una obra que ya está en otro archivo no se repite.

El sitio pide las copias a la red de Cloudflare, que las lee de R2 (`motor/arte-r2/LEEME.md`). Lo que allí no esté, y los originales (`maestra`), los pide a `/arte/<id>/<calidad>`. Esa ruta redirige a la copia del almacén R2 (`arte/<id>/<calidad>.jpg` dentro del prefijo configurado) si existe, y si no, al museo. La página de imprenta usa `maestra`.

## Añadir un versículo

Añade una línea al final de la lista de `versiculos.json`, con la referencia y el texto copiado de la fuente:

```json
{ "ref": "Libro 0:0", "texto": "Texto del versículo." }
```

- Añádelos al final. En la mesa, el cliente escoge de la Biblia completa y no de esta lista.
- El módulo «Versículo del mes» de las páginas busca por referencia el versículo de cada mes en `calendario-2027.json` (`versiculosPorMes`, de enero a diciembre). Para cambiar el de un mes, escribe ahí una referencia que exista en esta lista.
- Las plantillas guardan su propio texto del versículo. Cambiarlo aquí no cambia las plantillas.

## Añadir una paleta

Añade un objeto a la lista de `paletas.json`:

```json
{
  "id": "ejemplo",
  "nombre": "Ejemplo",
  "fondo": "#f2f2f2",
  "tonos": ["#d9d9d9", "#b3b3b3", "#808080", "#4d4d4d", "#1a1a1a"],
  "acento": "#c9993a"
}
```

- Todos los colores van como `#rrggbb`, con seis cifras.
- `tonos` lleva exactamente cinco colores. En las plantillas se llaman `tono0` a `tono4`, en ese orden.
- La paleta aparece en la pestaña «Fondo» y se puede usar en una plantilla con su `id`.
- Tiene que quedar al menos una paleta. `alba` y `arcilla` son las que el editor usa cuando falta la que se pide; si las quitas, usa la primera de la lista.

## Añadir una tipografía

Añade un objeto a la lista de `tipografias.json`. La letra tiene que estar en Google Fonts (las que
llevan `"propia": true` se sirven desde `public/fuentes/web/`, mira su `LEEME.md`; no lo pongas en una nueva):

```json
{
  "id": "lora",
  "nombre": "Lora",
  "google": "Lora:wght@400..700",
  "pila": "\"Lora\", Georgia, serif",
  "pesos": { "normal": 400, "negro": 700 }
}
```

- `google`: lo que va después de `family=` en la dirección que da Google Fonts.
- `pila`: el nombre de la letra entre comillas y, después, una letra de reserva.
- `pesos`: `normal` es obligatorio; `fino` y `negro` son opcionales. No admite otros nombres.
- `tr` (espacio entre letras, en em) y `alto` (interlineado) son opcionales.
- `archivo` es la letra del sitio. No la quites.
- Para que la letra llegue también al modo avanzado, guarda su archivo TTF en `public/fuentes/` y
  añade `"motor": { "fuente": "lora.ttf", "ejes": { "wght": [400, 700] } }`. `ejes` solo va en las
  letras variables y lleva el mínimo y el máximo de cada eje. Sin `motor`, en el modo avanzado ese
  texto sale con la letra por defecto.

## Añadir una forma

1. Guarda el dibujo en `formas/<id>.svg`. Tiene que llevar `viewBox`. El editor pinta la forma de un solo color, así que solo cuenta la silueta; usa `fill="currentColor"` o `stroke="currentColor"` para que la miniatura de la bandeja se vea bien.

   ```svg
   <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
   <path d="M50 2L93 26V74L50 98L7 74V26Z" fill="currentColor"/>
   </svg>
   ```

2. Añade su entrada a `formas/formas.json`, con el mismo `id` que el nombre del archivo:

   ```json
   { "id": "hexagono", "nombre": "Hexágono", "grupo": "Básicas", "orden": 75 }
   ```

- `grupo`: uno de los que ya hay o uno nuevo. Un grupo nuevo sale con su propio título en la bandeja.
- `orden`: igual que en las plantillas. Los grupos salen en el orden de su primera forma.
- Las formas con `"libre": true` (banda, línea, caja, marcos y tramas) no tienen `.svg`: el editor las pinta con CSS. Para añadir una de ese tipo hay que tocar también `src/estilos/editor.css`.
- `circulo` es la forma que se pinta cuando un diseño guardado nombra una que ya no existe.
- Los íconos `ph-*` son de Phosphor (licencia MIT, en `formas/LICENCIA-PHOSPHOR.txt`). Los florones
  `kit-floron*` son contornos de glifos de Noto Sans Symbols 2 (SIL Open Font License).

## Kits de piezas (pestaña «Piezas»)

`kits.json` es una lista de kits. Cada uno lleva `id`, `nombre`, `letra` y tres listas: `fondos`,
`piezas` y `textos`. Cada entrada lleva `id` y `nombre` (el que se ve al pasar el ratón):

```json
{ "id": "verjurado", "nombre": "Papel verjurado", "elemento": { "tipo": "lienzo", "motor": "kit.verjurado", "receta": { "base": "#efe5cf" } } }
{ "id": "cartela", "nombre": "Cartela", "elementos": [
  { "tipo": "forma", "forma": "caja", "w": 0.64, "h": 0.2688, "color": "#f3ead6" },
  { "tipo": "forma", "forma": "kit-cartela", "w": 0.64, "h": 0.2688, "color": "#1c1a17" }
] }
```

- Un fondo tiene un solo `elemento` (una obra del catálogo o un `lienzo`). Va a sangre debajo de todo y
  sustituye a los fondos a sangre que ya hubiera abajo. No sale en las páginas.
- Una pieza o un texto tiene `elementos`, con el mismo formato que en las plantillas pero sin `x` ni
  `y`: van donde se suelta la pieza (o al centro). Si son varios, se agrupan. `dx` y `dy` los apartan
  del centro (en fracción del ancho y del alto de la portada). Con `x` e `y` la pieza va siempre ahí.
- `"soloPortada": true` quita la pieza de la bandeja de las páginas (por ejemplo, una orla a la medida
  de la portada). En las páginas, las demás salen al 60 % de su tamaño.
- En un texto, `"inicial": true` pone las iniciales del nombre del cliente (el monograma).
- Cada vez que se pone un `lienzo` sale con una semilla nueva; la miniatura usa siempre la misma.

Los motores `kit.…` (`src/app/generativa/portadas/kits.js`) son:

| Motor | Receta |
|---|---|
| `kit.verjurado`, `kit.tela`, `kit.papel` | `base` (color del papel o de la tela); `kit.papel` admite `fuerza` del grano (0–3) |
| `kit.curvas` | `papel`, `tinta`, `n` (número de curvas de nivel, 8–60) |
| `kit.marmoleado` | `colores` (el primero es el baño), `veta`, `gotas`, `peine` (`true` para peinarlo) |
| `kit.acuarela` | `papel`, `colores` (de 1 a 6) |
| `kit.grano` | `fondo`, `colores`, `forma`, `suave`, `inten`, `ruido`, `cuadro` (sin `cuadro`, la semilla elige el fotograma) |
| `kit.pincel`, `kit.rasgado`, `kit.mancha` | `color` y, en las piezas, `"transparente": true` para que el lienzo no lleve color de fondo |

El color de un lienzo va en su receta. En las piezas con `"transparente": true`, el color que se elige
en la mesa (el `color` del elemento) manda sobre el de la receta; los fondos generados no se recolorean.

## Festivos y fechas cristianas

`calendario-2027.json` tiene tres listas:

- `festivos`: los festivos de Colombia de 2027 ya movidos al lunes por la Ley Emiliani. `nombre` es lo que se imprime y `oficial` es el nombre de la ley. Los festivos con nombre de santo, mariano, eucarístico o de los Reyes Magos se imprimen solo como «Festivo». En la página del año y en la rejilla del mes el número va en rojo; en la semana el nombre va bajo el día.
- `fechasCristianas`: llevan un disco de color en la página del año y su nombre en la semana.
- `versiculosPorMes`: doce referencias, una por mes, que tienen que existir en `versiculos.json`.

Para otro año hay que hacer un archivo nuevo con sus fechas y cambiar las importaciones de `src/app/anio/motor.js` y `src/app/tres-pasos/editor.js`.

## Colección Efe1:6 y fotos en el propio sitio

- Las portadas del paso 2 son plantillas `demo-*.json`; cuál lleva cada agenda y con qué `materiales` está en `demos.json`.
  Las que están pensadas para cuero (`demo-herencia`, `demo-salmo-23`) usan lámina y grabado en seco.
- La familia Efe1:6 tiene cinco colecciones más: «Escenas de la Biblia», «Tesoros de la Palabra», «Escrito está» y
  «Cuadros y cielos» (las 51 portadas del 23 de diciembre de 2026) y, al final, «Primeras portadas»: las `demo-*` más
  antiguas (Cumbre, Olivo…), con sus dibujos `demo-*.svg` del tamaño de la portada. `demo-cumbre` es además la portada
  de la primera pantalla.
- Una plantilla puede llevar `"contra"`: el color del lomo y de la contratapa, como ficha de su paleta (`tono0` a
  `tono4`, `fondo` o `acento`; sin él, `fondo`). En esas 51 sigue a la imagen: si la cambias, revisa paleta y `contra`.
- `arte/taller.json` son las imágenes hechas para estas portadas: texturas, imágenes 3D propias y fotos CC0 o de dominio
  público retocadas, cada una con su crédito. Van como obra local, con una maestra de 2100 × 2980.
- Una forma con `"calada": true` es un dibujo de líneas: en tela y cuero se estampa aunque tenga un texto encima.
- Una obra con `"fuente": { "tipo": "local" }` se sirve desde `public/arte-local/<id>/` (`mini.jpg`, `pantalla.jpg`,
  `maestra.jpg` y, con `"media": true`, `media.webp`), sin depender de ningún museo.
