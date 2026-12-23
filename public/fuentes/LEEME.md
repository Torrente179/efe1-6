# Tipografías del sitio

Archivos de las letras que ofrece la mesa de trabajo. El navegador las pide a Google Fonts para
pintar la portada; estas copias las usa el modo avanzado (y las usará el PDF de imprenta), que
necesitan el archivo completo de cada letra.

Todas tienen la licencia SIL Open Font License 1.1, que permite usarlas y redistribuirlas. El texto
de cada licencia está en `licencias/`. Se descargaron del repositorio
[google/fonts](https://github.com/google/fonts/tree/main/ofl) el 1 de diciembre de 2026.

| Archivo | Letra | Origen en google/fonts |
|---|---|---|
| `archivo.ttf` | Archivo (variable: peso y ancho) | `ofl/archivo/Archivo[wdth,wght].ttf` |
| `bricolage.ttf` | Bricolage Grotesque (variable) | `ofl/bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf` |
| `fraunces.ttf` | Fraunces (variable) | `ofl/fraunces/Fraunces[SOFT,WONK,opsz,wght].ttf` |
| `playfair.ttf` | Playfair Display (variable) | `ofl/playfairdisplay/PlayfairDisplay[wght].ttf` |
| `dmserif.ttf` | DM Serif Display | `ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf` |
| `bebas.ttf` | Bebas Neue | `ofl/bebasneue/BebasNeue-Regular.ttf` |
| `nunito.ttf` | Nunito (variable) | `ofl/nunito/Nunito[wght].ttf` |
| `jetbrains.ttf` | JetBrains Mono (variable) | `ofl/jetbrainsmono/JetBrainsMono[wght].ttf` |
| `caveat.ttf` | Caveat (variable) | `ofl/caveat/Caveat[wght].ttf` |
| `dancing.ttf` | Dancing Script (variable) | `ofl/dancingscript/DancingScript[wght].ttf` |

## `web/`: las letras del arranque

Archivo, Fraunces, Instrument Sans, Mona Sans y Martian Mono en WOFF2, las mismas letras que sirve
Google Fonts, repartidas por alfabetos. Fraunces e Instrument Sans son las de la portada de inicio y
salen de los paquetes `@fontsource-variable/…`. Las usa todo el sitio desde `src/estilos/letras.css`, para no esperar a otro servidor
antes de pintar la primera pantalla. El navegador las guarda un año (`vercel.json`): si cambias una,
ponle otro nombre. Lo mismo vale para lo que hay en `public/nubes/`, `public/inicio/` y `public/agenda3d/`.

Para añadir una letra, mira `src/contenido/LEEME.md`.
