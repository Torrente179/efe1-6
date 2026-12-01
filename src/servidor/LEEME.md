# Servidor de pedidos

Las páginas del sitio son estáticas. Lo único que se ejecuta en el servidor son las rutas de
`src/pages/api/`, que usan el código de esta carpeta.

## Qué hace hoy

Con `PACA_MODO=prueba` (ver `.env.example`) el pedido funciona de principio a fin en este equipo:

1. «Pedir esta agenda» congela el diseño y abre `/pedido`.
2. El cliente escribe sus datos de contacto y de entrega. `POST /api/pedidos` los valida, pone
   el precio de `src/contenido/tienda.json` y crea el pedido como pendiente.
3. El navegador sube los archivos del diseño (`PUT /api/pedidos/<id>/archivos/<nombre>`).
4. El cliente va a `/pago-prueba`, que ocupa el lugar de la pasarela. Al aprobar, el pedido pasa
   a pagado y se escriben dos correos: la confirmación al cliente y el aviso al negocio.
5. `/panel` enseña la lista de pedidos y deja descargar los archivos. Pide la clave de
   `PACA_PANEL_CLAVE`.

En modo de prueba los pedidos, los archivos y los correos se guardan en la carpeta `.datos/`,
que no se sube al repositorio. Sin `PACA_MODO=prueba` el sitio no recibe pedidos: `/pedido` lo
dice y las rutas responden 503.

## Archivos de cada pedido

| Archivo | Contenido |
|---|---|
| `diseno.json` | Todo el diseño: nombre, versículo, fechas, portada y páginas. Con él se puede rehacer la agenda. |
| `portada-fondo.jpg` | Fondo de la portada a 300 ppp con la sangre (portada hecha en la mesa). |
| `portada.pdf` | Portada lista para imprenta, con sangre (portada hecha en el modo avanzado). |
| `portada.png`, `portada.designcraft` | Imagen y documento de la portada del modo avanzado. |

## Qué falta para vender

Cada punto es una pieza que se cambia sin tocar el resto:

- **Almacén** (`almacen.js`): hoy escribe en disco. En Vercel no se puede; hace falta la misma
  interfaz sobre una base de datos y un almacén de archivos (Postgres y Blob). Las funciones de
  Vercel no aceptan cuerpos de más de 4,5 MB, así que los archivos tendrán que subir directamente
  al almacén.
- **Pasarela** (`pagos.js`): hoy solo existe el pago simulado. Una pasarela nueva es un objeto con
  `iniciar()` y una ruta en `src/pages/api/pagos/` que reciba su aviso y llame a `marcarPagado()`.
- **Correo** (`correo.js`): hoy escribe los correos en archivos. Hay que conectar un servicio de envío.
- **Precio** (`src/contenido/tienda.json`): `precio` está vacío. Con una pasarela de verdad el
  servidor se niega a crear pedidos sin precio.
- **Datos personales**: el formulario pide autorización para usar los datos en el pedido. Falta el
  texto de la política de tratamiento de datos; su dirección va en `politicaDatos` de `tienda.json`.
- **Abuso**: no hay límite de pedidos por visitante ni comprobación de que sea una persona.
  El freno de intentos de clave del panel cuenta en la memoria de un solo proceso; en Vercel
  tiene que contar en el almacén compartido, por dirección del visitante y con un tope global.
- **PDF de imprenta sin intervención**: hoy los genera una persona desde el panel (ver abajo).

## PDF de imprenta

En el panel, cada pedido tiene el enlace «Preparar los PDF de imprenta». Abre `/panel/imprenta`,
que compone la agenda completa a partir de `diseno.json` y la pinta a tamaño real: cada hoja mide
154 × 216 mm (A5 con 3 mm de sangre por lado). Sus dos botones abren el diálogo de impresión del
navegador para guardar el interior y la portada como PDF («Guardar como PDF», sin márgenes y con
los gráficos de fondo activados). Usar Chrome.

- **Interior**: qué páginas lleva lo decide `src/contenido/agenda.json` (hoy, semanal: presentación,
  año, y por cada mes su pliego y sus semanas, más notas; 144 páginas). `src/app/imprenta/componer.js`
  repite las plantillas del cliente una vez por mes y por semana, y el editor las rellena con esa
  fecha: el mes, el número de semana, los días y las fechas que el cliente marcó.
- **Portada**: la de la mesa de trabajo se pinta aquí, con el fondo hasta la sangre; los bloques de
  color que tocan el borde se alargan 3 mm. La del modo avanzado ya trae su PDF en el pedido.
- Los textos de muestra de las plantillas («Enero», «2027», «Enero 2027», «Semana 1 · del 4 al 10»)
  se cambian por los de cada fecha. Un texto que el cliente reescribió se imprime tal cual.

Límites conocidos:

- El navegador redondea el tamaño de hoja a 154,2 × 215,9 mm y el PDF no lleva las cajas de corte y
  de sangre; la zona de corte sí está en su sitio (a 3 mm de la esquina superior izquierda).
- Colores en RGB. El texto es vectorial, con las letras incrustadas.
- La página del año es una imagen a 300 ppp; el resto del interior es vectorial.
- Está comprobado generando los PDF con Chrome sin ventana; el diálogo de impresión usa el mismo motor.
- La estructura diaria (una página por día) no está hecha: las plantillas de día no se rellenan con fecha.
- La agenda que se hojea en el sitio sigue enseñando una muestra, no las 144 páginas.

## Seguridad

- El navegador recibe una ficha secreta por pedido; con ella sube los archivos y consulta el estado.
  El servidor guarda solo su resumen. La ficha viaja detrás de `#` en las direcciones, que no se
  envía al servidor.
- Solo se aceptan los nombres de archivo de la tabla, con tope de tamaño y comprobación de formato.
- El panel usa una galleta firmada que los guiones de la página no pueden leer, caduca a las 12
  horas y limita los intentos de clave. Las descargas salen siempre como archivo adjunto.
- Las rutas que cambian algo rechazan peticiones que vengan de otro sitio.
- El diseño de un pedido lo escribe el navegador del cliente, así que no es de fiar. Se limpia
  al recibirlo (`src/comun/sanear-diseno.js`): solo quedan los datos que el editor sabe pintar, con
  números en rango, colores escritos como `#rrggbb` e imágenes incrustadas completas. La página de
  imprenta lo limpia otra vez al leerlo, y el editor valida colores e imágenes al pintar.
- Las páginas del panel llevan una política de contenido que solo deja cargar archivos del propio
  sitio, imágenes incrustadas y las letras de Google Fonts: aunque algo se colara en un diseño, no
  podría pedir nada a otro sitio.
