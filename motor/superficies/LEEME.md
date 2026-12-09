# Superficies escaneadas del visor 3D

El visor de `/agenda-3d` usa dos escaneos de dominio público (CC0) de Poly Haven para el relieve y el tono de la tapa:

| Familia | Escaneo | Autores | Tamaño real | Carpeta servida |
|---|---|---|---|---|
| Tela | [`rough_linen`](https://polyhaven.com/a/rough_linen) | colormass (foto), Rico Cilliers (proceso) | 271 × 271 mm | `public/agenda3d/superficies/lino/` |
| Cuero | [`leather_white`](https://polyhaven.com/a/leather_white) | Rob Tuytel | 300 × 300 mm | `public/agenda3d/superficies/cuero-liso/` |

Cada carpeta tiene `normal-2k.webp` y `tono-2k.webp` (computador), `normal-1k.webp` y `tono-1k.webp` (celular) y `escaneo.json` con fuente, licencia, autores, medidas y el MD5 de los archivos originales. El color de la tapa no sale del escaneo: es el del catálogo, y el tono solo lo modula.

La licencia CC0 no obliga a dar crédito, pero en Colombia el autor conserva el derecho moral a ser reconocido. Por eso la página `/agenda-3d` muestra los créditos y nunca debemos presentarnos como autores de estas texturas.

Los originales (4K, JPG) y su registro de procedencia, con la captura de la licencia del día de descarga, están fuera del repositorio, en `Paca/referencias/texturas-cc0/`.

Para regenerar los mapas desde esos originales:

```sh
python3 -I motor/superficies/generar.py <carpeta del escaneo> rough_linen diff public/agenda3d/superficies/lino "Lino (rough_linen)"
python3 -I motor/superficies/generar.py <carpeta del escaneo> leather_white diff public/agenda3d/superficies/cuero-liso "Cuero liso (leather_white)"
```

Necesita Python con NumPy y Pillow (con WebP).
