# Efe1:6

Sitio para diseñar agendas cristianas: el visitante escribe su nombre, elige un versículo y marca
sus fechas, y la agenda se arma delante de él. Después puede cambiarlo todo en la mesa de trabajo.

## Ejecutar

```bash
npm install
npm run dev      # desarrollo, en http://localhost:4321
npm run build    # genera el sitio estático en dist/
npm run preview  # sirve dist/ para comprobarlo
```

Las páginas son estáticas (Astro). Las rutas `/api` se ejecutan en el servidor: en Vercel con su
adaptador y en este equipo con el de Node.

Para probar el pedido completo en este equipo, con pago simulado:

```bash
cp .env.example .env   # y pon una clave para el panel
npm run build
PACA_MODO=prueba PACA_PANEL_CLAVE="una clave larga" npm run preview
```

## Estructura

| Ruta | Contenido |
|---|---|
| `src/pages/index.astro` | Página de inicio: las cinco hojas (nombre, versículo, fechas, mesa de trabajo, tu agenda). |
| `src/layouts/Base.astro` | Cabecera HTML común. |
| `src/estilos/` | Hojas de estilo: base del sitio, hojas de papel, editor y página de inicio. |
| `src/app/generativa/motivos.js` | Motor de portadas: dibujos, paletas y el lienzo que los anima. |
| `src/app/anio/motor.js` | El año 2027 que baja de año a mes, semana y día, y las páginas fijas de la agenda. |
| `src/app/tres-pasos/papel-motor.js` | Paso de una hoja a otra (un fundido, sin papel que se doble ni esquinas que se levanten), encuadernación y agenda que se hojea. |
| `src/app/tres-pasos/editor.js` | Mesa de trabajo: plantillas, formas, textos, imágenes, capas y pliegos. |
| `src/app/tres-pasos/contraportada.js` | Diseños para empezar la contraportada, que se edita en la mesa como la portada. Su color es el de la tapa de atrás y el lomo. La sombra de olivo (`public/atras/`) la dibuja `motor/mesa/olivo.py`. |
| `src/app/tres-pasos/mesa-luz.js`, `public/mesa/`, `motor/mesa/roble.py` | Superficie y luz de la mesa (WebGL). Se carga desde el paso 2 y se queda quieta cuando no hay movimiento. El roble es una imagen a escala real que genera `roble.py` (Python con numpy, scipy y pillow; semilla 34) y que aquí se ilumina según la hora; sin tarjeta gráfica queda de fondo. |
| `src/app/tres-pasos/catalogo.js` | Familias y búsqueda de la bandeja de plantillas. |
| `src/app/tres-pasos/tres-pasos.js` | Une todo lo anterior y guarda el estado del diseño. |
| `src/pages/avanzado.astro` y `src/app/avanzado/` | Modo avanzado: lleva la portada de la mesa de trabajo a un editor de maquetación completo. |
| `src/app/tres-pasos/sonido.js` y `coro-nubes.js` | Sonido opcional: papel, avisos y el coro que canta cuando se abren las nubes entre pasos. |
| `public/voces/` | Las voces de ese coro (licencia MIT). Mira su `LEEME.md`. |
| `src/pages/pedido/`, `src/pages/pago-prueba.astro`, `src/pages/panel.astro` | Pedido, pago simulado, confirmación y panel privado de pedidos. |
| `src/pages/panel/imprenta.astro` y `src/app/imprenta/` | Compone la agenda completa de un pedido, con sus fechas, y la deja lista para guardarla como PDF de imprenta. |
| `src/estilos/inicio.css`, `src/app/tres-pasos/nombre-cielo.js` | La primera hoja: el valle del Cocora, el nombre del visitante en el cielo y el movimiento de los planos. La foto recortada está en `public/inicio/` (una copia normal, una de teléfono y una de 3000 px para pantallas densas), con la mesa donde se apoya el libro (`mesa*.webp`, el roble de `mesa-luz.js` pintado en perspectiva). |
| `public/inicio/compartir.jpg` | La imagen que sale al compartir un enlace del sitio (1200 × 630): la primera hoja con «Tu nombre» en el campo y sin la barra ni los textos. Las etiquetas están en `src/layouts/Base.astro`. |
| `src/componentes/LibroInicial.astro` | El libro del primer paso, ya pintado en el HTML mientras arranca el código. La portada se elige en `src/comun/portada-inicial.js`. |
| `src/servidor/` y `src/pages/api/` | Servidor de pedidos: validación, almacén, pago y correo. Mira `src/servidor/LEEME.md`. |
| `src/contenido/` | Plantillas, versículos, paletas, tipografías y formas, como archivos de datos. Para añadir contenido, mira su `LEEME.md`. |
| `public/fuentes/` | Archivos de las tipografías (licencia OFL) para el modo avanzado y la imprenta. |
| `motor/modo-avanzado/` | El motor del modo avanzado: parche sobre DesignCraft, página que lo aloja y guion para compilarlo. Mira su `LEEME.md`. |
| `public/motor-avanzado/` | El motor ya compilado (unos 95 MB), tal como lo deja `motor/modo-avanzado/compilar.sh`. No se edita a mano. |
| `motor/puente-designcraft/` | Primera prueba del motor de DesignCraft sin interfaz, con las mediciones; base para el PDF de imprenta. |

## Pendiente

- Pedido y pago: funcionan en modo de prueba. Para vender faltan la pasarela, pegar la regla CORS en el bucket de R2 y poner sus variables en Vercel (ver `src/servidor/LEEME.md`; `npm run r2:cors` la comprueba), el correo, el precio definitivo y la política de datos.
- PDF de imprenta: se generan desde el panel con el diálogo de impresión de Chrome. Falta ajustarlos a lo que pida la imprenta y, si hace falta, generarlos sin intervención.
- Los textos bíblicos de `versiculos.json` y de las plantillas son de Reina-Valera 1909 y hay que cotejarlos con la fuente antes de publicar. La Biblia completa de la mesa (`public/biblia/`) sale de fuentes publicadas: mira su `LEEME.md`.
