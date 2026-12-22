# Motor del modo avanzado

El modo avanzado (`/avanzado`) es un editor de maquetación completo: páginas maestras, estilos de
texto, capas, guías, efectos y exportación a PDF. El motor es una versión modificada de
[DesignCraft](https://github.com/storytold/designcraft) (MIT o Apache-2.0), compilada a
WebAssembly. Con él se edita la portada o una sección del interior (la semana, el mes, el día,
las notas o un mes concreto).

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `designcraft-web.patch` | Nuestros cambios sobre DesignCraft: el puente de órdenes, la carga de tipografías y la retirada de las marcas de ArtCraft. |
| `index.html` | La página que aloja el motor dentro de un `<iframe>` y habla con el sitio por `postMessage`. Se copia tal cual a `public/motor-avanzado/index.html`: las dos tienen que ser idénticas. |
| `compilar.sh` | Descarga DesignCraft en la revisión probada, aplica el parche, compila y deja el resultado en `public/motor-avanzado/`, con su `motor.json`. |
| `subir-r2.mjs` | Sube `public/motor-avanzado/` al bucket de R2 (`npm run r2:motor`), después de comprobar que el binario es el de `motor.json`. |
| `AVISO.txt` | Aviso de versión modificada que se publica junto al motor, con las licencias. |

## Compilar

```bash
sh motor/modo-avanzado/compilar.sh
```

Hace falta Rust con el destino `wasm32-unknown-unknown`, `wasm-bindgen-cli` 0.2.129 y `wasm-opt`
(binaryen). La primera compilación tarda varios minutos. El resultado pesa unos 95 MB (unos 23 MB
al descargarse comprimido con Brotli) y queda en `public/motor-avanzado/`.

`compilar.sh` escribe además `public/motor-avanzado/motor.json`, que acompaña siempre al motor:

| Campo | Para qué sirve |
|---|---|
| `bytes` | Tamaño del `.wasm`. La página lo usa para el avance de la descarga y no admite un binario de otro tamaño. |
| `sha256` | Huella del `.wasm`. La página solo ejecuta el binario que da esta huella. |
| `revision` | Revisión de DesignCraft de la que sale. |
| `anfitriones` | Sitios que pueden dar órdenes al motor además del suyo (`PACA_ANFITRIONES`). |
| `hostsWasm` | Hosts de los que se admite descargar el binario, además del propio (`PACA_HOSTS_WASM`). Vacío: solo el mismo origen. |

Si el `.wasm` cambia sin volver a generar `motor.json`, el modo avanzado deja de abrirse y dice que
el archivo del motor no es el esperado.

## Publicarlo

El motor compilado se guarda en el repositorio, dentro de `public/motor-avanzado/`, y se publica
con el resto del sitio en cada despliegue. Después de volver a compilarlo hay que subir esa
carpeta como cualquier otro cambio.

El binario se pide primero a `/api/motor-wasm`, que con R2 configurado redirige a la copia del
bucket (`npm run r2:motor` la sube a `motor-avanzado/<revisión>/`; la revisión sale de
`motor.json`), y si eso falla se usa el archivo que acompaña a la página. La dirección del bucket
es la misma durante seis horas, para que el navegador guarde el binario y no vuelva a bajarlo en
cada visita. Para que el navegador pueda leerlo del bucket hace falta su
regla de CORS (ver `src/servidor/LEEME.md`); sin ella se usa siempre la copia del sitio.

A tener en cuenta:

- GitHub rechaza archivos de más de 100 MiB. El `.wasm` reducido con `wasm-opt` ocupa unos
  90 MiB; sin reducir pesa 149 MB y no se puede subir. `compilar.sh` avisa si el resultado se pasa.
- Cada versión del motor que se sube añade unos 35 MB al historial del repositorio.
- Si falta la carpeta, `/avanzado` muestra un aviso y el resto del sitio funciona igual.

Si el motor crece por encima de ese límite, se puede alojar aparte: subir la carpeta
`public/motor-avanzado/` a cualquier alojamiento de archivos estáticos y poner su dirección en la
variable `PUBLIC_MOTOR_AVANZADO` al construir el sitio. La página y el motor se hablan por
`postMessage`, así que pueden estar en dominios distintos. En ese caso hay que compilar el motor
diciéndole qué sitio puede darle órdenes
(`PACA_ANFITRIONES=https://tu-dominio sh motor/modo-avanzado/compilar.sh`, varios separados por
comas) y ese alojamiento tiene que permitir que el sitio lo muestre dentro de un marco.

## Cómo llega cada sección

En `/avanzado` se elige qué se edita: la portada (148 × 210 mm) o un pliego del interior
(296 × 210 mm): la semana, el mes (todos los meses), el día, las notas o un mes concreto. La
sección también se puede pedir en la dirección, con `?seccion=`.

Antes de descargar el motor, en pantallas estrechas (menos de 820 px) o equipos con poca memoria
(4 GB o menos), la página pregunta: son 95 MB.

El binario se sube a R2 comprimido con Brotli (unos 25 MB por la red) y el navegador lo guarda ya
comprobado (Cache API, `paca-motor-avanzado`), así que solo se baja la primera vez.

**Portada**

1. En la mesa de trabajo, «Modo avanzado» describe la portada con todo resuelto
   (`src/app/avanzado/describir.js`): medidas en puntos, colores, tipografías y cada forma como SVG.
   El fondo se pinta a 300 ppp con la sangre incluida.
2. La descripción se guarda en IndexedDB (`traspaso.js`) y se abre `/avanzado`.
3. `avanzado.js` espera a que el motor arranque y reconstruye la portada con órdenes del motor: un
   documento A5 con 3 mm de sangre, el fondo en su propia capa bloqueada, y encima cada forma,
   imagen y texto como objeto editable.

Lo que no llega igual: la lámina dorada pasa a un color oro plano; los degradados de dos colores
solo llegan en formas de una sola pieza (en textos y en formas compuestas llega el primer color).

**Interior**

El calendario del cliente para esa sección llega como una imagen en
la capa bloqueada «Calendario (guía)», que no se imprime ni se exporta. Encima queda libre la capa
«Diseño». Los elementos que el pliego ya tiene en la mesa no se traen como objetos: se ven en la
guía y se siguen pintando desde la mesa, así no salen dos veces.

## El camino de vuelta

1. «Usar en mi agenda» guarda la sección en IndexedDB (`traspaso.js`). Solo acepta un documento
   con las medidas de la sección. Guarda tres cosas:
   - una imagen PNG a 300 ppp: de la portada, la página entera sin sangre; de un pliego del
     interior, solo lo que el cliente dibujó, con fondo transparente y con la sangre;
   - el documento del motor, para seguir editándolo otro día;
   - un PDF de la página con la sangre (si el motor no llega a generarlo, se guarda sin él).
2. La portada queda en la clave `portada-avanzada`; cada sección del interior, en
   `arte-avanzado:<sección>` (`paginas`, `mes`, `dia`, `notas`, `m0`…`m11`).
3. Vuelve a la mesa de trabajo. Mientras la portada del modo avanzado exista, la mesa y la agenda
   encuadernada muestran su imagen, y las herramientas de portada de la mesa se cambian por una nota.
   «Seguir en el modo avanzado» reabre el documento guardado. «Volver a la portada de la mesa»
   lo borra, después de confirmarlo. «Empezar de nuevo» también lo borra.
4. Al pedir la agenda, la página de pedido sube lo guardado: de la portada, `portada.pdf`,
   `portada.png` y `portada.designcraft`; de cada sección del interior, `avanzado-<sección>.png`
   (y su `.pdf` y su `.designcraft`). La imprenta pone cada arte de sección en las páginas de esa
   sección, a pliego entero y debajo del calendario; el de un mes concreto manda sobre el de
   todos los meses.

A tener en cuenta: los tres primeros pasos (nombre, versículo y fechas) siguen mostrando la portada
de la mesa, y cambiar allí el nombre o el versículo no cambia la portada del modo avanzado. Si el
cliente sale del modo avanzado o cambia de sección con cambios sin guardar, se le pregunta; si
cierra la pestaña, se pierden. El PDF va sin marcas de corte: habrá que ajustarlo a lo que pida la
imprenta. Una portada del modo avanzado no lleva lámina dorada, y en el pedido solo cuenta como
tal si su imagen (`portada.png`) llega al almacén; sin ella el pedido no se puede cerrar (ver
`src/servidor/LEEME.md`).

## Mensajes entre la página y el motor

| Dirección | Mensaje |
|---|---|
| página → motor | `{ paca: 'control', id, metodo, parametros }`: una orden del protocolo de control de DesignCraft (`docs/control-protocol.md` en su repositorio). |
| página → motor | `{ paca: 'lote', id, ordenes: [{ metodo, parametros, detenerSiFalla }] }`: varias órdenes en un solo mensaje. Se ejecutan en orden; con `detenerSiFalla`, el lote se corta en la primera que falle. La respuesta trae `resultados`, uno por orden. |
| página → motor | `{ paca: 'fuente', id, bytes }`: añade una tipografía TTF u OTF. |
| motor → página | `{ paca: 'progreso', recibido, total }` mientras se descarga. |
| motor → página | `{ paca: 'lista' }`, `{ paca: 'fallo', detalle }` y `{ paca: 'respuesta', id, respuesta }`. |

## Seguridad

- El motor es código que se ejecuta dentro del sitio, así que la página no ejecuta cualquier
  binario. Solo lo descarga de su mismo origen o, por https, de un host escrito tal cual en
  `hostsWasm` de `motor.json`: una dirección puesta en `?wasm=` no puede apuntar a otro sitio. Y
  venga de donde venga, sus bytes tienen que dar el tamaño y la huella SHA-256 de `motor.json`
  antes de arrancar; si no coinciden, no se ejecuta y la página avisa.
- El motor solo atiende a la página que lo aloja, y solo si su origen es el suyo propio o uno de
  los `anfitriones` de `motor.json`. Abierto suelto o incrustado por otro sitio, no obedece a nadie.
- La página solo envía la portada al origen del motor y solo acepta respuestas que vengan de él.
- `vercel.json` añade la cabecera `Content-Security-Policy: frame-ancestors 'self'`: ningún otro
  sitio puede mostrar estas páginas dentro de un marco.

## Licencia y marcas

DesignCraft permite usarlo y modificarlo. Su licencia de marca pide que las versiones modificadas
no lleven las marcas de ArtCraft ni se presenten como producto suyo; el parche las retira y
`AVISO.txt` dice de dónde viene el programa. Las licencias y los avisos de terceros se copian junto
al motor.
