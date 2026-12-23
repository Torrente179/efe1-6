"""Roble macizo a escala real: un tronco simulado, cortado en tablas y aceitado.
Uso: roble.py salida.png [ancho_px alto_px px_por_mm semilla]

La mesa publicada: roble.py roble.png 2560 1600 4.8 34, aclarada un 2 % y guardada en WebP a calidad 80
(public/mesa/roble.webp). roble-vertical.webp, para el teléfono, es el recorte de 900 x 1600 que empieza
en x = 1300, a calidad 78."""
import sys
import numpy as np
from scipy.ndimage import zoom, gaussian_filter, map_coordinates, gaussian_filter1d
from scipy.interpolate import CubicSpline
from PIL import Image

sal = sys.argv[1]
W, H = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (2560, 1600)
P = float(sys.argv[4]) if len(sys.argv) > 4 else 4.8
SEM = int(sys.argv[5]) if len(sys.argv) > 5 else 7
rng = np.random.default_rng(SEM)
f32 = np.float32


def ruido(h, w, sx, sy, r):
    """Ruido suave de media 0 y desviación 1; sx, sy en mm (a lo largo y a lo ancho de la veta)."""
    px, py = max(sx * P / 2, 1), max(sy * P / 2, 1)
    gw, gh = int(w / px) + 6, int(h / py) + 6
    g = gaussian_filter(r.standard_normal((gh, gw)).astype(f32), 1.0)
    ox, oy = r.random(2) * 1.5 + 1
    yy = np.arange(h, dtype=f32) / py + oy
    xx = np.arange(w, dtype=f32) / px + ox
    # Separable: primero a lo ancho y luego a lo largo
    a = map_coordinates(g, np.meshgrid(yy, np.arange(gw, dtype=f32), indexing='ij'), order=3, mode='nearest')
    b = map_coordinates(a, np.meshgrid(np.arange(h, dtype=f32), xx, indexing='ij'), order=3, mode='nearest') if h * w < 3e5 else np.stack([np.interp(xx, np.arange(gw), fila) for fila in a]).astype(f32) if px < 1.01 else zoom_x(a, xx)
    return (b - b.mean()) / (b.std() + 1e-6)


def zoom_x(a, xx):
    # Catmull-Rom a lo largo
    i = np.floor(xx).astype(int); t = (xx - i).astype(f32)
    i = np.clip(i, 1, a.shape[1] - 3)
    p0, p1, p2, p3 = a[:, i - 1], a[:, i], a[:, i + 1], a[:, i + 2]
    return p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))


def trazos(h, w, n, largo, grueso, r, fuerza=(.45, 1.)):
    """Rayitas a lo largo de la veta: poros abiertos y radios. largo y grueso en mm."""
    y0 = r.random(n) * h
    x0 = r.random(n) * (w + 60 * P) - 30 * P
    L = np.exp(r.normal(np.log(largo), .62, n)).clip(.8, largo * 4.5) * P
    A = r.uniform(*fuerza, n)
    G = r.uniform(.7, 1.35, n) * grueso * P
    cae = r.normal(0, .006, n)
    pasos = np.maximum(3, (L / .9)).astype(int)
    idx = np.repeat(np.arange(n), pasos)
    k = np.arange(pasos.sum()) - np.repeat(np.cumsum(pasos) - pasos, pasos)
    t = k / np.repeat(pasos - 1, pasos)
    x = x0[idx] + t * L[idx]
    y = y0[idx] + (t - .5) * L[idx] * cae[idx] + np.sin(t * 5 + idx) * .18
    punta = np.clip(np.minimum(t, 1 - t) * 7, 0, 1)
    img = np.zeros(h * w, f32)
    for d in (-1, 0, 1):
        yy = np.floor(y).astype(int) + d
        c = np.clip(G[idx] / 2 + .5 - np.abs(yy + .5 - y), 0, 1) * A[idx] * punta
        xx = x.astype(int)
        ok = (yy >= 0) & (yy < h) & (xx >= 0) & (xx < w) & (c > 0)
        img += np.bincount(yy[ok] * w + xx[ok], c[ok] * .9, h * w).astype(f32)
    return np.clip(img.reshape(h, w), 0, 1.25)


def suave(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def tabla(h, w, tipo, r, nudo=None):
    """Una tabla. tipo: 'catedral' (corte tangencial), 'recta' (cuarto) o 'mixta'."""
    M = 14 * P   # margen para poder torcer la fibra
    M = int(M)
    hh = h + 2 * M
    y, x = np.mgrid[0:hh, 0:w].astype(f32)
    xm, ym = x / P, (y - M) / P
    an = h / P
    # La fibra no va recta: ondula despacio y rodea el nudo
    disp = ruido(hh, w, 210, 46, r) * 1.5 + ruido(hh, w, 70, 16, r) * .28
    kn = None
    if nudo:
        kx, ky, kr = nudo
        dx, dy = (xm - kx), (ym - ky)
        env = np.exp(-(dx / (kr * 5.2)) ** 2 - (dy / (kr * 3.4)) ** 2)
        disp += -np.sign(dy) * (1 - np.exp(-np.abs(dy) / (kr * .5))) * env * kr * 1.15
        kn = np.hypot(dx * .82, dy)
    v = ym + disp
    s = r.random()
    # Médula: por debajo de la cara, con el tronco un poco torcido
    ola = CubicSpline(np.linspace(-40, w / P + 40, 9), gaussian_filter1d(r.standard_normal(9), .8))(xm[0]).astype(f32)
    if tipo == 'catedral':
        vc = an * (.40 + .22 * s) + ola * 7
        zc = 20 + 15 * np.sin(xm[0] / 150 + s * 6.3) + ola * 6 + (xm[0] / (w / P)) * 16
    elif tipo == 'mixta':
        vc = an * (1.10 + .2 * s) + ola * 6
        zc = 34 + 12 * np.sin(xm[0] / 210 + s * 5) + ola * 5
    else:
        vc = an * 3.1 + ola * 4
        zc = 46 + ola * 6
    R = np.hypot(v - vc[None], np.maximum(zc, 3)[None])
    R += ruido(hh, w, 120, 14, r) * .85 + ruido(hh, w, 34, 5, r) * .20 + ruido(hh, w, 12, 1.6, r) * .055
    # Anillos: cada año crece distinto
    anchos = np.clip(r.gamma(9, 2.35 / 9, 700) * (1 + .28 * np.sin(np.arange(700) / 7 + s * 9)), .9, 4.6)
    B = np.concatenate([[0], np.cumsum(anchos)])
    t = np.interp(R, B, np.arange(701)).astype(f32)
    anillo = np.floor(t).astype(int)
    f = t - anillo
    gr = np.gradient(R, axis=0) ** 2 + np.gradient(R, axis=1) ** 2
    nit = np.clip(np.sqrt(gr) * P, .05, 1.2)     # 1 = anillos de canto; cerca de 0, la cara los corta al sesgo
    fz = r.uniform(.55, 1., 701)[anillo]
    temprana = suave(0, .05, f) * (1 - suave(.24, .52, f)) + .16 * (1 - suave(.5, .9, f))
    tardia = suave(.45, .98, f) * (1 - suave(.985, 1., f) * .6)
    # Poros: grandes y largos en la madera temprana; menudos en la tardía
    area = hh / P * w / P
    pg = np.maximum(trazos(hh, w, int(area * .42), 5.2, .20, r, (.35, 1.)), trazos(hh, w, int(area * .10), 11, .27, r, (.6, 1.1)))
    pm = trazos(hh, w, int(area * .55), 2.8, .13, r, (.25, .75))
    aire = np.clip(.72 + .34 * ruido(hh, w, 30, 1.6, r), .15, 1.2)
    corte = suave(.10, .55, temprana)
    poros = np.clip(pg * corte * (.55 + .45 * fz) * aire * 1.15 + pm * (.42 - .16 * temprana), 0, 1.1)
    # Radios: en la cara tangencial, husos finos y oscuros
    husos = trazos(hh, w, int(area * .16), 7, .20, r, (.3, .8)) * (0.25 if tipo == 'recta' else .8)
    # Fibra: hebras larguísimas de luz y sombra
    hebra = gaussian_filter1d(gaussian_filter1d(r.standard_normal((hh, w)).astype(f32), 9 * P, axis=1), .55, axis=0)
    hebra /= hebra.std()
    hebra2 = gaussian_filter1d(gaussian_filter1d(r.standard_normal((hh, w)).astype(f32), 26 * P, axis=1), 1.7, axis=0)
    hebra2 /= hebra2.std()
    pelo = gaussian_filter1d(r.standard_normal((hh, w)).astype(f32), 1.5 * P, axis=1)
    pelo /= pelo.std()
    # Torcer lo que se hizo recto para que siga la fibra
    yy = np.clip(y + disp * P * .85, 0, hh - 1)
    if nudo or True:
        def tuerce(a, o=1): return map_coordinates(a, [yy, x], order=o, mode='nearest')
        hebra, hebra2, husos = tuerce(hebra), tuerce(hebra2), tuerce(husos)
    # Color en luz lineal aproximada: base miel, tardía más tostada, vetas de fondo
    base = np.array([.785, .638, .468], f32)
    clara = np.array([.862, .738, .578], f32)
    tosta = np.array([.640, .470, .308], f32)
    honda = np.array([.335, .222, .138], f32)
    m1 = suave(-1.3, 1.5, ruido(hh, w, 230, 20, r))[..., None]
    c = base * (1 - m1 * .55) + clara * m1 * .55
    kt = np.clip(tardia * fz * .50 + suave(.2, 2.2, ruido(hh, w, 300, 9, r)) * .16, 0, 1)[..., None]
    c = c * (1 - kt) + tosta * kt
    savia = suave(.7, 2.4, ruido(hh, w, 420, 13, r))[..., None]
    c = c * (1 - savia * .20) + np.array([.560, .420, .285], f32) * savia * .20
    c *= 1 - (temprana * fz)[..., None] * np.array([.095, .120, .150], f32)
    c *= (1 + hebra * .017 + hebra2 * .020 + pelo * .0115)[..., None]
    # Agua: bandas anchas y suaves cruzadas a la veta (el tornasol de la fibra ondulada)
    c *= (1 + ruido(hh, w, 9, 60, r) * .010 + ruido(hh, w, 46, 90, r) * .012)[..., None]
    if tipo != 'catedral':
        # Espejuelo: placas de los radios, claras y satinadas, atravesadas a la veta
        q = ruido(hh, w, 2.6, 8, r) + .7 * ruido(hh, w, 1.3, 2.6, r)
        q = map_coordinates(q, [y, np.clip(x + (ruido(hh, w, 60, 7, r) * 2.6 + ruido(hh, w, 20, 2.2, r) * .7) * P + (ym - an / 2) * .22 * P, 0, w - 1)], order=1, mode='nearest')
        placa = suave(1.7, 2.7, q) * suave(-.2, 1.2, ruido(hh, w, 70, 24, r)) * np.clip(.75 + .3 * hebra, .2, 1.2)
        placa = gaussian_filter(placa, (P * .20, P * .12)) * (.42 if tipo == 'recta' else .16)
        c = c * (1 - placa[..., None] * .34) + np.array([.905, .775, .600], f32) * placa[..., None] * .34
        poros *= 1 - placa * .75
    hk = np.clip(husos * .20, 0, .4)[..., None]
    c = c * (1 - hk) + honda * hk * 1.25
    pk = np.clip(poros * .60, 0, .74)[..., None]
    c = c * (1 - pk) + honda * pk
    alto = -poros * .9 - husos * .2 + tardia * .16 + hebra * .03
    if nudo:
        kx, ky, kr = nudo
        borde = kn + ruido(hh, w, 5, 5, r) * kr * .10
        dentro = 1 - suave(kr * .80, kr * 1.02, borde)
        halo = np.exp(-np.maximum(borde - kr, 0) / (kr * .55)) * (1 - dentro)
        an2 = .5 + .5 * np.sin(borde / kr * 26 + ruido(hh, w, 4, 4, r) * .7)
        ck = np.array([.440, .285, .165], f32) * (1 + (an2 - .5) * .26)[..., None] * (1 - .32 * np.exp(-(borde / (kr * .28)) ** 2))[..., None]
        c = c * (1 - halo[..., None] * .34) + tosta * .86 * halo[..., None] * .34
        c = c * (1 - dentro[..., None] * .92) + ck * dentro[..., None] * .92
        aro = np.exp(-((borde - kr * .97) / (kr * .055)) ** 2)
        c *= (1 - aro * .42)[..., None]
        ang = np.arctan2(ym - ky, xm - kx)
        for a0, l0 in ((.5, .8), (2.7, .72), (-1.6, .55)):
            d = np.abs(np.sin(ang - a0)) * kn
            raja = (np.cos(ang - a0) > 0) * (1 - suave(.05, .24, d + kn / kr * .06)) * (1 - suave(l0 * kr * .8, l0 * kr, kn))
            c *= (1 - raja * .62)[..., None]
            alto -= raja * 1.2
    tono = 1 + r.normal(0, .034)
    calor = r.normal(0, .014)
    c *= np.array([tono + calor, tono, tono - calor], f32)
    return c[M:M + h], alto[M:M + h]


# Tablas de anchos desiguales, como en una mesa maciza; cada una de otro corte
plan = [(112, 'mixta', None), (128, 'catedral', None), (106, 'recta', None), (120, 'catedral', None), (118, 'mixta', None), (125, 'catedral', None)]
total = np.zeros((H, W, 3), f32)
alt = np.zeros((H, W), f32)
y = 0
for i, (an, tipo, nudo) in enumerate(plan):
    if y >= H: break
    h = int(an * P)
    c, a = tabla(h, W, tipo, np.random.default_rng(SEM * 100 + i), nudo)
    n = min(h, H - y)
    # Junta encolada: un hilo oscuro y el canto apenas matado
    d = np.minimum(np.arange(h) + .5, h - np.arange(h) - .5) / P
    hilo = np.exp(-(d / .17) ** 2) * .62 + np.exp(-(d / .8) ** 2) * .10
    c *= (1 - hilo)[:, None, None]
    a -= (np.exp(-(d / .5) ** 2) * 2.2)[:, None]
    total[y:y + n] = c[:n]; alt[y:y + n] = a[:n]
    y += h
# Pátina general
total *= (1 + ruido(H, W, 190, 150, rng) * .012)[..., None]
img = np.clip(total, 0, 1)
img = (img * 255 + rng.random(img.shape) - .5).clip(0, 255).astype(np.uint8)
Image.fromarray(img).save(sal)
print(sal, img.shape, img.reshape(-1, 3).mean(0).round(1))
