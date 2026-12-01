# Motor del modo avanzado

El modo avanzado (`/avanzado`) es un editor de maquetación completo: páginas maestras, estilos de
texto, capas, guías, efectos y exportación a PDF. El motor es una versión modificada de
[DesignCraft](https://github.com/storytold/designcraft) (MIT o Apache-2.0), compilada a
WebAssembly.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `designcraft-web.patch` | Nuestros cambios sobre DesignCraft: el puente de órdenes, la carga de tipografías y la retirada de las marcas de ArtCraft. |
| `index.html` | La página que aloja el motor dentro de un `<iframe>` y habla con el sitio por `postMessage`. |
| `compilar.sh` | Descarga DesignCraft en la revisión probada, aplica el parche, compila y deja el resultado en `public/motor-avanzado/`. |
| `AVISO.txt` | Aviso de versión modificada que se publica junto al motor, con las licencias. |

## Compilar

```bash
sh motor/modo-avanzado/compilar.sh
```

Hace falta Rust con el destino `wasm32-unknown-unknown`, `wasm-bindgen-cli` 0.2.129 y `wasm-opt`
(binaryen). La primera compilación tarda varios minutos. El resultado pesa unos 95 MB (unos 23 MB
al descargarse comprimido con Brotli) y no se guarda en el repositorio.

## Publicarlo

El motor no viaja con el código, así que un despliegue hecho desde GitHub no lo incluye: en ese
caso `/avanzado` muestra un aviso y el resto del sitio funciona igual. Hay dos maneras de publicarlo:

1. **Con el sitio.** Compilar el motor en este equipo y desplegar desde aquí el resultado ya
   construido (`dist/` incluye `motor-avanzado/`).
2. **Aparte.** Subir la carpeta `public/motor-avanzado/` a cualquier alojamiento de archivos
   estáticos y poner su dirección en la variable `PUBLIC_MOTOR_AVANZADO` al construir el sitio.
   La página y el motor se hablan por `postMessage`, así que pueden estar en dominios distintos.

Los límites de tamaño por archivo de cada alojamiento hay que comprobarlos antes de elegir.

## Cómo llega la portada

1. En la mesa de trabajo, «Modo avanzado» describe la portada con todo resuelto
   (`src/app/avanzado/describir.js`): medidas en puntos, colores, tipografías y cada forma como SVG.
   El fondo se pinta a 300 ppp con la sangre incluida.
2. La descripción se guarda en IndexedDB (`traspaso.js`) y se abre `/avanzado`.
3. `avanzado.js` espera a que el motor arranque y reconstruye la portada con órdenes del motor: un
   documento A5 con 3 mm de sangre, el fondo en su propia capa bloqueada, y encima cada forma,
   imagen y texto como objeto editable.

Lo que no llega igual: la lámina dorada pasa a un color oro plano; los degradados de dos colores
solo llegan en formas de una sola pieza (en textos y en formas compuestas llega el primer color).

## Mensajes entre la página y el motor

| Dirección | Mensaje |
|---|---|
| página → motor | `{ paca: 'control', id, metodo, parametros }`: una orden del protocolo de control de DesignCraft (`docs/control-protocol.md` en su repositorio). |
| página → motor | `{ paca: 'fuente', id, bytes }`: añade una tipografía TTF u OTF. |
| motor → página | `{ paca: 'progreso', recibido, total }` mientras se descarga. |
| motor → página | `{ paca: 'lista' }`, `{ paca: 'fallo', detalle }` y `{ paca: 'respuesta', id, respuesta }`. |

## Licencia y marcas

DesignCraft permite usarlo y modificarlo. Su licencia de marca pide que las versiones modificadas
no lleven las marcas de ArtCraft ni se presenten como producto suyo; el parche las retira y
`AVISO.txt` dice de dónde viene el programa. Las licencias y los avisos de terceros se copian junto
al motor.
