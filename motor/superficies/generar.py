# Convierte un escaneo CC0 de Poly Haven (4K) en mapas para la web: normal y tono en WebP, a 2K y 1K.
# El mapa completo se repite sin costuras, así que se reduce entero (no se recorta).
# Uso: python3 -I superficies_web.py <carpeta_origen> <id> <sufijo_albedo> <carpeta_destino> <nombre>
import hashlib, json, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
origen, rid, suf, destino, nombre = sys.argv[1:6]
os.makedirs(destino, exist_ok=True)
info = json.load(open(os.path.join(origen, 'info.json')))

def md5(p):
    return hashlib.md5(open(p, 'rb').read()).hexdigest()

f_nor = os.path.join(origen, f'{rid}_nor_gl_4k.jpg')
f_alb = os.path.join(origen, f'{rid}_{suf}_4k.jpg')

# normal: reducir promediando el vector y volver a normalizar
nor = np.asarray(Image.open(f_nor).convert('RGB'), dtype=np.float32) / 255.0 * 2.0 - 1.0
# tono: luminancia lineal del albedo relativa a su media local (la trama, no las manchas grandes)
a = np.asarray(Image.open(f_alb).convert('RGB'), dtype=np.float64) / 255.0
lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
lum = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]
F = Image.fromarray(lum.astype(np.float32), 'F')
bajo = np.asarray(F.resize((max(1, F.width // 48), max(1, F.height // 48)), Image.BOX).resize(F.size, Image.BICUBIC), dtype=np.float64)
rel = lum / np.maximum(bajo, 1e-4)
desv = float(np.std(rel))
tono = np.clip(0.5 + (rel - 1.0) / (4 * desv), 0, 1).astype(np.float32)

H4, W4 = nor.shape[:2]
salida = {}
for etiqueta, ancho in (('2k', 2048), ('1k', 1024)):
    alto = round(H4 * ancho / W4)
    canales = [np.asarray(Image.fromarray(nor[..., c], 'F').resize((ancho, alto), Image.BOX), dtype=np.float32) for c in range(3)]
    v = np.stack(canales, -1)
    v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
    img_n = Image.fromarray(np.clip((v * 0.5 + 0.5) * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB')
    img_t = Image.fromarray(np.clip(np.asarray(Image.fromarray(tono, 'F').resize((ancho, alto), Image.BOX)) * 255 + 0.5, 0, 255).astype(np.uint8), 'L')
    pn, pt = os.path.join(destino, f'normal-{etiqueta}.webp'), os.path.join(destino, f'tono-{etiqueta}.webp')
    img_n.save(pn, 'WEBP', quality=90, method=6)
    img_t.save(pt, "WEBP", quality=74, method=6)
    salida[etiqueta] = {'px': [ancho, alto], 'normal_kb': round(os.path.getsize(pn) / 1024), 'tono_kb': round(os.path.getsize(pt) / 1024)}

meta = {
    'nombre': nombre,
    'fuente': f'https://polyhaven.com/a/{rid}',
    'licencia': 'CC0 1.0 (dominio público)',
    'autores': info['authors'],
    'mm': [round(d, 2) for d in info['dimensions']],
    'origen': {os.path.basename(f_nor): md5(f_nor), os.path.basename(f_alb): md5(f_alb)},
    'mapas': salida,
}
json.dump(meta, open(os.path.join(destino, 'escaneo.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps({'id': rid, 'mapas': salida}, ensure_ascii=False))
