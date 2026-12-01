# Puente con el motor de DesignCraft

Módulo en Rust que expone a JavaScript el motor de [DesignCraft](https://github.com/storytold/designcraft)
(licencia MIT o Apache-2.0) sin su interfaz: abre una sesión, ejecuta órdenes en JSON, dibuja una
página y exporta PDF. Es la base del modo avanzado y del PDF de imprenta.

No forma parte de la compilación del sitio. El binario pesa mucho (unos 21 MB comprimido) y solo
debe cargarse bajo demanda.

## Compilar

Probado contra la revisión `a6b58c8` de DesignCraft (30 de noviembre de 2026, versión 0.22.0), con
Rust estable y `wasm-bindgen-cli` 0.2.129. El espacio de trabajo de DesignCraft trae parches propios
de varias dependencias, así que el puente se compila dentro de él:

```bash
git clone https://github.com/storytold/designcraft && cd designcraft && git checkout a6b58c8
cp -R /ruta/a/este/repositorio/motor/puente-designcraft apps/paca-puente
cargo build -p paca-puente --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir salida target/wasm32-unknown-unknown/release/paca_puente.wasm
```

## Funciones

| Función | Qué hace |
|---|---|
| `iniciar(muestra)` | Crea la sesión con un documento vacío o con el de muestra. Devuelve el número de páginas. |
| `ejecutar(orden, parametros)` | Ejecuta una orden del motor (por ejemplo `frame.create`) con parámetros en JSON. |
| `cargar(n)` | Añade `n` marcos de texto de prueba a la primera página. |
| `pintar(pagina, escala)` | Dibuja una página. Devuelve ancho y alto (4 bytes cada uno) y los píxeles RGBA. |
| `pdf()` | Exporta el documento a PDF. |

## Medidas del 30 de noviembre de 2026

Chrome sin ventana en un Mac con M1 Pro. La columna «CPU ×4» usa la ralentización de Chrome y es
solo una aproximación a un teléfono de gama media.

| Operación | CPU normal | CPU ×4 |
|---|---|---|
| Abrir el documento de muestra (4 páginas) | 345 ms | 1235 ms |
| Dibujar una página a 1224×1584 | 24 a 42 ms | 98 a 173 ms |
| Dibujar una página con 300 marcos de texto | 83 ms | 341 ms |
| Añadir 300 marcos | 10 ms | 33 ms |
| Exportar el PDF de muestra | 310 ms | 1134 ms |
