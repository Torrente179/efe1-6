# Servidor de pedidos

Las páginas del sitio son estáticas. Lo único que se ejecuta en el servidor son las rutas de
`src/pages/api/`, que usan el código de esta carpeta.

## Qué hace hoy

Con `PACA_MODO=prueba` (ver `.env.example`) el pedido funciona de principio a fin:

1. «Pedir esta agenda» congela el diseño y abre `/pedido`.
2. El cliente escribe sus datos de contacto y de entrega. `POST /api/pedidos` los valida y crea
   el pedido como pendiente, con un importe provisional.
3. El navegador envía los archivos del diseño. Primero el diseño (`diseno.json`), al servidor,
   que lo limpia y recalcula con él los materiales y el importe. Después lo pesado (imágenes,
   portada, artes del modo avanzado), directamente al almacén si está en R2 (ver «Subida directa»).
4. `POST /api/pedidos/<id>/pago` cierra el pedido: el servidor vuelve a leer el diseño guardado,
   comprueba sus archivos, pone el importe firme y dice adónde ir a pagar. Un pedido cerrado no
   admite más archivos.
5. El cliente va a `/pago-prueba`, que ocupa el lugar de la pasarela. Al aprobar, el servidor
   vuelve a hacer la cuenta y, si lo cobrado es el importe del pedido, lo marca como pagado y
   escribe dos correos: la confirmación al cliente y el aviso al negocio.
6. `/panel` enseña la lista de pedidos y deja descargar sus archivos. Pide la clave de
   `PACA_PANEL_CLAVE`.

Sin `PACA_MODO` el sitio no recibe pedidos: `/pedido` lo dice y las rutas responden 503.

## Dónde se guarda

Si están las credenciales de Cloudflare R2 (`R2_*`) y no se pone `PACA_ALMACEN=disco`, todo va al
bucket; si no, a la carpeta `.datos/` de este equipo, que no se sube al repositorio.

| En el bucket (`<prefijo>` es `R2_PREFIJO`, por defecto `paca`) | Contenido |
|---|---|
| `<prefijo>/pedidos/<id>/pedido.json` | La ficha del pedido: cliente, entrega, materiales, importe, estado y archivos apuntados. |
| `<prefijo>/pedidos/<id>/archivos/<nombre>` | Archivos firmes del pedido. Solo los escribe el servidor. |
| `<prefijo>/entrada/<id>/<nombre>` | Adonde sube el navegador. Lo confirmado sale de aquí; lo que queda es de pedidos abandonados a medias. |
| `<prefijo>/correos/…`, `<prefijo>/datos/…` | Correos del modo de prueba y datos sueltos del servidor. |
| `motor-avanzado/<revisión>/…` | El motor del modo avanzado (lo sube `npm run r2:motor`). |

## Archivos de cada pedido

| Archivo | Contenido |
|---|---|
| `diseno.json` | Todo el diseño, ya limpio: nombre, versículo, fechas, portada, páginas, retoques por mes y por semana, materiales, texto del lomo y color de la contratapa. Con él se puede rehacer la agenda. |
| `portada-fondo.jpg` | Fondo de la portada a 300 ppp con la sangre (portada hecha en la mesa). |
| `portada.pdf`, `portada.png`, `portada.designcraft` | Portada del modo avanzado: PDF con sangre, imagen a 300 ppp y documento para seguir editándola. |
| `activo-<imagen>.jpg`, `.png` o `.webp` | Cada imagen que el cliente colocó, a resolución de imprenta. |
| `avanzado-<sección>.png`, `.pdf`, `.designcraft` | Arte del modo avanzado de una sección del interior (`paginas`, `mes`, `dia`, `notas` o un mes, `m0`…`m11`). |

Solo se aceptan esos nombres, con tope de tamaño y comprobación de formato, y de los dos últimos
grupos solo los que el diseño guardado usa. Cada pedido admite como mucho 260 archivos y 1,5 GB.

## Subida directa al almacén

Las funciones de Vercel no aceptan cuerpos de más de 4,5 MB, así que con el almacén en R2 lo
pesado no pasa por el servidor (`src/pages/api/pedidos/[id]/subida.js`, `src/app/pedido/envio.js`):

1. El navegador calcula la huella SHA-256 del archivo y pide una dirección de subida diciendo su
   nombre, su tamaño y esa huella.
2. El servidor responde con una dirección firmada que solo sirve para subir ese contenido (el
   tipo, el tamaño exacto y la huella van en la firma, y R2 los comprueba), una sola vez, a la
   carpeta de entrada del pedido, y que caduca a los 2 minutos.
3. El navegador sube el archivo a R2 y avisa. El servidor comprueba lo que llegó (tamaño, huella
   y formato), lo copia a los archivos firmes del pedido y apunta en el pedido su tamaño y sus
   huellas. Desde ahí cada lectura vuelve a compararlos: un archivo cambiado después no se entrega.

**CORS del bucket.** El navegador solo puede subir a R2 si el bucket acepta peticiones del sitio.
Esa regla (`cors-r2.js`) es del bucket y el token de objetos no puede ponerla: la pega una vez el
dueño de la cuenta en el panel de Cloudflare. `node src/servidor/configurar-cors.mjs` la enseña
lista para copiar, con los pasos, y dice si cada origen ya está aceptado. El dominio del sitio se
pone en `PACA_ORIGENES_SITIO`. Mientras falte, `/pedido` avisa de que no puede recibir el pedido
en vez de dejar que el envío falle a medias (`/api/tienda` lo comprueba: `subidaLista`).

Con el almacén en disco no hay subida directa: todos los archivos van por
`PUT /api/pedidos/<id>/archivos/<nombre>`.

## Precio

El importe lo pone siempre el servidor (`pedidos.js`) con la cuenta de `src/comun/materiales.js`:
la base de la encuadernación más los suplementos de acabado, papel y lámina dorada.

- Los materiales los elige el cliente y viajan en el diseño. Lo demás no se le pregunta al
  navegador: si la portada lleva lámina dorada se saca del diseño ya limpio que está guardado.
- Lleva lámina un elemento de la portada de color oro o con el borde de oro, o el arte del fondo
  con su lámina. Un degradado que termina en dorado se imprime y no cuenta. En tapas de tela o
  cuero no hay lámina aparte: el estampado va en el precio del acabado.
- Una portada hecha en el modo avanzado no lleva lámina, pero solo cuenta como tal si su archivo
  (`portada.pdf` o `portada.png`) está apuntado en el pedido y sigue en el almacén. Si el diseño
  lo dice y el archivo no está, se cobra y se fabrica como portada de la mesa, y el panel lo avisa.
- El importe se calcula al recibir el diseño, otra vez al cerrar el pedido y otra al confirmar el
  pago. Si la pasarela dice haber cobrado otra cantidad, el pedido no se marca como pagado: queda
  pendiente con la nota «Revisar pago» en el panel.

## Qué falta para vender

Cada punto es una pieza que se cambia sin tocar el resto:

- **CORS del bucket**: sin él no hay subida directa desde el navegador (ver arriba).
- **Variables en el despliegue**: las de `.env.example` tienen que estar también en Vercel.
- **Pasarela** (`pagos.js`): hoy solo existe el pago simulado. Una pasarela nueva es un objeto con
  `iniciar()` y una ruta en `src/pages/api/pagos/` que reciba su aviso y llame a `marcarPagado()`
  con el importe cobrado.
- **Correo** (`correo.js`): hoy escribe los correos en el almacén. Hay que conectar un servicio de envío.
- **Precios** (`src/contenido/materiales.json`): son los del catálogo. `precio` en
  `src/contenido/tienda.json`, si se pone, fija un precio único para todas las agendas.
- **Datos personales**: el formulario pide autorización para usar los datos en el pedido. Falta el
  texto de la política de tratamiento de datos; su dirección va en `politicaDatos` de `tienda.json`.
- **Abuso**: no hay límite de pedidos por visitante ni comprobación de que sea una persona, y los
  pedidos que no se pagan no se borran solos. Lo que queda en `<prefijo>/entrada/` se puede
  caducar con una regla de ciclo de vida del bucket (un día basta). El freno de intentos de clave
  del panel cuenta en la memoria de un solo proceso; en Vercel tiene que contar en el almacén
  compartido, por dirección del visitante y con un tope global.
- **PDF de imprenta sin intervención**: hoy los genera una persona desde el panel (ver abajo).

## PDF de imprenta

En el panel, cada pedido con diseño tiene el enlace «Preparar los PDF de imprenta». Abre
`/panel/imprenta#<pedido>` (`src/app/imprenta/`), que lee del pedido el diseño, las imágenes del
cliente a 300 ppp, los artes del modo avanzado y el fondo o la imagen de la portada, y prepara
hasta cinco partes. Cada una tiene su botón, que abre el diálogo de impresión del navegador para
guardarla como PDF («Guardar como PDF», sin márgenes y con los gráficos de fondo activados) con
su tamaño de hoja. Usar Chrome.

| Parte | Hoja | Qué lleva |
|---|---|---|
| Interior | 154 × 216 mm (A5 con 3 mm de sangre por lado) | Todas las páginas, sobre blanco: el tono lo pone el papel elegido. |
| Pliego de tapa | La que indica la ficha de taller | Contratapa, lomo y portada en una hoja, con marcas de corte, de doblez y de perforación en un margen de 10 mm (`tapa.js`). Con argolla, las dos tapas sueltas. |
| Máscara de lámina o de estampado | La misma del pliego de tapa | En negro, lo que va en lámina dorada o estampado. Solo sale si la tapa lo lleva. |
| Ficha de taller | A4 | Materiales, medidas, lámina, páginas e importe del pedido (`ficha.js`). |
| Portada suelta | 154 × 216 mm | La portada de la mesa como una página más. No sale con tapa de tela o cuero ni con portada del modo avanzado. |

- **Interior**: qué páginas lleva lo decide `src/contenido/agenda.json` (hoy, semanal:
  presentación, año y, por cada mes, su pliego y sus semanas, más notas). `componer.js` repite las
  plantillas del cliente una vez por mes y por semana y completa el total hasta el múltiplo de
  páginas que pide la encuadernación. Cada pliego se pinta con su fecha (el mes, los días, las
  fechas que el cliente marcó) y con los retoques de ese mes o de esa semana (`modelo.retoques`,
  claves `m0`…`m11` y `s2027-mm-dd`); `modelo.baseOculta` quita la plantilla general en esa fecha.
- **Imágenes del cliente**: salen de los archivos `activo-…` del pedido. Si falta alguna, la
  página lo avisa y usa la copia ligera del diseño.
- **Artes del modo avanzado**: cada `avanzado-<sección>.png` es una imagen transparente a pliego
  entero que va en las páginas de su sección, debajo del calendario (o encima, si el arte lo
  dice); el de un mes concreto manda sobre el de todos los meses.
- **Tapa**: las medidas salen de `calcularGeometria` según la encuadernación, el papel y el número
  de páginas. El lomo lleva el texto de `lomo` (vacío es «nombre · año») y la contratapa el color
  de `contra`. La portada de la mesa se pinta aquí, con su fondo hasta el borde; la del modo
  avanzado llega como imagen (`portada.png`) y su PDF propio está entre los archivos del pedido.
- **Lámina**: van a la máscara los elementos de la portada de color oro o con el borde de oro y
  el oro del arte del fondo, que se vuelve a pintar con el motor de la mesa y se compara con el
  fondo guardado (`oro-arte.js`); si no coinciden, la página lo avisa. Con tapa de tela o cuero
  la máscara es la del estampado y lleva todo el diseño de la portada.
- La página enseña arriba los avisos de lo que hay que revisar a mano antes de mandar los archivos.

Límites conocidos:

- El PDF sale del diálogo de impresión: no lleva las cajas de corte y de sangre, y los colores van en RGB.
- La página del año es una imagen a 300 ppp; el resto del interior es vectorial, con el texto
  como texto y las letras incrustadas.
- La lámina de una portada del modo avanzado no se puede separar: llega como imagen.
- La estructura diaria (una página por día) no está hecha: las plantillas de día no se rellenan con fecha.

## Seguridad

- El navegador recibe una ficha secreta por pedido; con ella sube los archivos y consulta el estado.
  El servidor guarda solo su resumen. La ficha viaja detrás de `#` en las direcciones, que no se
  envía al servidor.
- El precio no depende de nada que diga el navegador salvo los materiales elegidos (ver «Precio»).
- Una dirección de subida firmada solo sirve para un archivo concreto (nombre, tipo, tamaño y
  huella), una vez y durante 2 minutos, y nunca apunta a los archivos firmes del pedido. Lo
  confirmado queda apuntado con su tamaño y sus huellas, y se vuelve a comprobar al leerlo.
- Los enlaces de descarga del panel salen del bucket, caducan al minuto y entregan siempre el
  archivo como adjunto y con el tipo de su regla, no con el que dijo quien lo subió.
- El panel usa una galleta firmada que los guiones de la página no pueden leer, caduca a las 12
  horas y limita los intentos de clave.
- Las rutas que cambian algo rechazan peticiones que vengan de otro sitio.
- El diseño de un pedido lo escribe el navegador del cliente, así que no es de fiar. Se limpia
  al recibirlo (`src/comun/sanear-diseno.js`): solo quedan los datos que el editor sabe pintar, con
  números en rango, colores escritos como `#rrggbb` e imágenes incrustadas completas. La página de
  imprenta lo limpia otra vez al leerlo, y el editor valida colores e imágenes al pintar.
- Las páginas del panel llevan una política de contenido que solo deja cargar archivos del propio
  sitio, imágenes incrustadas y las letras de Google Fonts: aunque algo se colara en un diseño, no
  podría pedir nada a otro sitio.
