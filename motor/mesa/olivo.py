# La sombra de una rama de olivo para la contraportada «A la sombra» (Salmo 121:5).
#
#   python3 motor/mesa/olivo.py        (numpy, scipy y Pillow)
#
# Escribe dos imágenes con transparencia, para que sirvan sobre cualquier color de tapa:
#   public/atras/sombra.webp  la sombra, para tapas claras y medias
#   public/atras/luz.webp     el sol de una ventana con la misma rama tapándolo, para tapas oscuras
# Cada hoja está a una altura y se desenfoca según ella: la punta casi toca la tapa y sale nítida; lo
# que está más lejos se deshace. Es la penumbra que da el sol, no un desenfoque parejo.
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

W, H, M, SS = 1480, 2100, 260, 2          # la rama se dibuja a este tamaño y se guarda al 75 %
SALE = (1110, 1575)
NIVELES = 9                               # alturas sobre la tapa
SEMILLA = 11
AQUI = Path(__file__).resolve().parents[2] / 'public' / 'atras'

capas = [Image.new('L', ((W + 2 * M) * SS, (H + 2 * M) * SS), 0) for _ in range(NIVELES)]
dibujos = [ImageDraw.Draw(c) for c in capas]
puntos = lambda p: [((x + M) * SS, (y + M) * SS) for x, y in p]


def hoja(x, y, ang, largo, ancho, curva, nivel):
    a, b, n, th = [], [], 26, ang
    for i in range(n + 1):
        t = i / n
        w = ancho * .5 * (math.sin(math.pi * min(1, t ** .82)) ** .86) * (1 - .10 * t)
        a.append((x - math.sin(th) * w, y + math.cos(th) * w))
        b.append((x + math.sin(th) * w, y - math.cos(th) * w))
        th += curva / n
        x += math.cos(th) * largo / n
        y += math.sin(th) * largo / n
    dibujos[nivel].polygon(puntos(a + b[::-1]), fill=255)


def rama(x, y, ang, largo, n0, n1, esc, curva, lateral=False):
    pasos, th, s, sig = int(largo / 6), ang, 0, random.uniform(24, 44) * esc
    for i in range(pasos):
        t = i / pasos
        nivel = int(round(n0 + (n1 - n0) * t))
        th += curva / pasos + random.gauss(0, .006)
        nx, ny = x + math.cos(th) * 6, y + math.sin(th) * 6
        g = max(1.6, (4.5 if lateral else 7.5) * esc * (1 - t * .8))
        dibujos[nivel].line(puntos([(x, y), (nx, ny)]), fill=255, width=int(g * SS) + 1)
        x, y, s = nx, ny, s + 6
        if s < sig or t <= .06:
            continue
        s, sig = 0, random.uniform(56, 88) * esc
        for lado in (-1, 1):                                  # las hojas del olivo salen de a dos
            if random.random() < .08:
                continue
            lar = random.uniform(150, 235) * esc * (1 - .42 * t)
            anc = lar * random.choice([.10, .15, .19, .21, .22])   # de canto o de frente
            abre = random.uniform(.50, .98) * (1 - .25 * t)
            hoja(x, y, th + lado * abre, lar, anc, -lado * random.uniform(.05, .5), max(0, min(NIVELES - 1, nivel + random.choice([-1, 0, 0, 1]))))
        if not lateral and random.random() < .20 and t < .6:
            lado = random.choice([-1, 1])
            rama(x, y, th + lado * random.uniform(.45, .75), largo * (1 - t) * .55, nivel, max(0, nivel - 2), esc * .86, -lado * .35, True)
        if random.random() < .14:                             # una aceituna
            r = random.uniform(20, 26) * esc
            ox, oy = x + random.uniform(-34, 34) * esc, y + random.uniform(26, 46) * esc
            dibujos[nivel].line(puntos([(x, y), (ox, oy - r)]), fill=255, width=int(2.4 * esc * SS))
            dibujos[nivel].ellipse([c for p in puntos([(ox - r * .78, oy - r), (ox + r * .78, oy + r)]) for c in p], fill=255)
    hoja(x, y, th, 150 * esc * .62, 24 * esc, .1, max(0, int(n1)))


random.seed(SEMILLA)
rama(1700, -70, math.radians(146), 1900, 5, 0, 1.42, -.50)
rama(1130, -300, math.radians(120), 900, 7, 5, 1.30, .35)
rama(1760, 830, math.radians(196), 620, 7, 4, 1.30, -.5)

pasa = np.ones((H, W), np.float32)
for i, c in enumerate(capas):
    a = np.asarray(c.resize((W + 2 * M, H + 2 * M), Image.LANCZOS), np.float32) / 255
    pasa *= 1 - gaussian_filter(a, 2.0 + i * 2.6 + max(0, i - 5) * 3.0)[M:M + H, M:M + W]
S = np.asarray(Image.fromarray(1 - pasa).resize(SALE, Image.LANCZOS)).clip(0, 1)

# Junto al lomo todo se apaga en los últimos 13 mm: en el pliego la imagen acaba en la bisagra y, si no, la
# sombra quedaría cortada a cuchillo
xs = np.linspace(0, 1, SALE[0], dtype=np.float32)
lomo = np.clip((1 - xs) / .09, 0, 1)
lomo = lomo * lomo * (3 - 2 * lomo)


def guarda(alfa, rgb, nombre):
    im = np.zeros((*alfa.shape, 4), np.uint8)
    im[..., :3] = rgb
    im[..., 3] = np.round(alfa * lomo * 255).astype(np.uint8)
    Image.fromarray(im).save(AQUI / nombre, quality=60, method=6, alpha_quality=100, exact=True)


AQUI.mkdir(parents=True, exist_ok=True)
guarda(S * .46, (22, 12, 18), 'sombra.webp')

# El sol entra en diagonal por una ventana y la rama se recorta en él
w, h = SALE
y, x = np.mgrid[0:h, 0:w].astype(np.float32)
u = x + y * .42
v = ((u > 430) & (u < 1330) & (y + x * .10 < 1290)).astype(np.float32)
v = gaussian_filter(np.asarray(Image.fromarray(v).resize((w // 4, h // 4))), 6.5, mode='nearest')
v = np.asarray(Image.fromarray(v).resize(SALE, Image.BICUBIC)).clip(0, 1)
guarda((1 - S) * v * .25, (255, 230, 192), 'luz.webp')
