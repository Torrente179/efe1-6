#!/bin/sh
# Compila el motor del modo avanzado: la versión web de DesignCraft con los cambios de Paca
# (designcraft-web.patch), y la deja en public/motor-avanzado/. Esa carpeta se guarda en el
# repositorio para que el sitio publicado la incluya: después de compilar hay que subirla.
# GitHub rechaza archivos de más de 100 MiB y el .wasm reducido pesa unos 95 MB; el guion avisa
# si el resultado se pasa.
#
# Requisitos: Rust estable con el destino wasm32-unknown-unknown, wasm-bindgen-cli 0.2.129 y,
# para reducir el peso, wasm-opt (binaryen). Sin wasm-opt el motor funciona igual y pesa 149 MB.
# Uso: sh motor/modo-avanzado/compilar.sh [carpeta-de-trabajo]
set -e

REVISION=a6b58c81353749dfcfeaa5a50666af0053b87b1b
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
TRABAJO="${1:-$RAIZ/.motor-trabajo}"
SALIDA="$RAIZ/public/motor-avanzado"
PATH="$HOME/.cargo/bin:$PATH"

if [ ! -d "$TRABAJO/.git" ]; then
  git clone https://github.com/storytold/designcraft "$TRABAJO"
fi
cd "$TRABAJO"
git fetch --quiet
git checkout --quiet --force "$REVISION"
git apply "$RAIZ/motor/modo-avanzado/designcraft-web.patch"

cargo build -p designcraft-web --release --target wasm32-unknown-unknown

PASO="$(mktemp -d)"
wasm-bindgen --target web --out-dir "$PASO" target/wasm32-unknown-unknown/release/designcraft-web.wasm

rm -rf "$SALIDA"
mkdir -p "$SALIDA"
cp "$PASO/designcraft-web.js" "$SALIDA/"
cp -R "$PASO/snippets" "$SALIDA/"
if command -v wasm-opt >/dev/null 2>&1; then
  # Sin --all-features: esa opción activa funciones de WebAssembly que los navegadores no admiten
  wasm-opt -Oz "$PASO/designcraft-web_bg.wasm" -o "$SALIDA/designcraft-web_bg.wasm"
else
  echo "Aviso: no está wasm-opt; el motor queda sin reducir."
  cp "$PASO/designcraft-web_bg.wasm" "$SALIDA/"
fi
rm -rf "$PASO"

# motor.json: el tamaño real del motor (la página lo usa para enseñar el avance de la descarga),
# su huella SHA-256 (la página solo ejecuta el binario que da esa huella) y los sitios que pueden
# darle órdenes. El motor siempre atiende a las páginas de su mismo origen; si se aloja en otro
# dominio, hay que nombrar aquí el del sitio:
#   PACA_ANFITRIONES=https://tu-dominio sh motor/modo-avanzado/compilar.sh
# El binario solo se descarga del mismo origen que la página. Para permitir además otro host por
# https (por ejemplo un dominio público del bucket), se nombra tal cual, sin https:// ni ruta:
#   PACA_HOSTS_WASM=archivos.tu-dominio sh motor/modo-avanzado/compilar.sh
ANFITRIONES=""
for origen in $(printf '%s' "${PACA_ANFITRIONES:-}" | tr ',' ' '); do
  ANFITRIONES="$ANFITRIONES${ANFITRIONES:+, }\"$origen\""
done
HOSTS_WASM=""
for host in $(printf '%s' "${PACA_HOSTS_WASM:-}" | tr ',' ' '); do
  HOSTS_WASM="$HOSTS_WASM${HOSTS_WASM:+, }\"$host\""
done
if command -v shasum >/dev/null 2>&1; then
  HUELLA="$(shasum -a 256 "$SALIDA/designcraft-web_bg.wasm" | cut -d ' ' -f 1)"
else
  HUELLA="$(sha256sum "$SALIDA/designcraft-web_bg.wasm" | cut -d ' ' -f 1)"
fi
if [ "${#HUELLA}" -ne 64 ]; then
  echo "Error: no se pudo calcular la huella SHA-256 del motor (hace falta shasum o sha256sum)." >&2
  exit 1
fi
printf '{ "bytes": %s, "sha256": "%s", "revision": "%s", "anfitriones": [%s], "hostsWasm": [%s] }\n' "$(wc -c < "$SALIDA/designcraft-web_bg.wasm" | tr -d ' ')" "$HUELLA" "$REVISION" "$ANFITRIONES" "$HOSTS_WASM" > "$SALIDA/motor.json"

cp "$RAIZ/motor/modo-avanzado/index.html" "$SALIDA/index.html"
cp "$RAIZ/motor/modo-avanzado/AVISO.txt" LICENSE-MIT LICENSE-APACHE NOTICE "$SALIDA/"

# GitHub no admite archivos de más de 100 MiB
if [ "$(wc -c < "$SALIDA/designcraft-web_bg.wasm" | tr -d ' ')" -gt 104857600 ]; then
  echo "Aviso: el motor pesa más de 100 MiB y GitHub no lo va a aceptar. Hay que reducirlo con wasm-opt o alojarlo aparte (ver LEEME.md)."
fi
echo "Motor listo en $SALIDA"
