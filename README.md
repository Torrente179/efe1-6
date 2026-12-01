# Paca

Sitio para diseñar agendas cristianas: el visitante escribe su nombre, elige un versículo y marca
sus fechas, y la agenda se arma delante de él. Después puede cambiarlo todo en la mesa de trabajo.

## Ejecutar

```bash
npm install
npm run dev      # desarrollo, en http://localhost:4321
npm run build    # genera el sitio estático en dist/
npm run preview  # sirve dist/ para comprobarlo
```

El sitio es estático (Astro). Vercel lo detecta y publica `dist/` sin configuración adicional.

## Estructura

| Ruta | Contenido |
|---|---|
| `src/pages/index.astro` | Página de inicio: las cinco hojas (nombre, versículo, fechas, mesa de trabajo, tu agenda). |
| `src/layouts/Base.astro` | Cabecera HTML común. |
| `src/estilos/` | Hojas de estilo: base del sitio, hojas de papel, editor y página de inicio. |
| `src/app/generativa/motivos.js` | Motor de portadas: dibujos, paletas y el lienzo que los anima. |
| `src/app/anio/motor.js` | El año 2027 que baja de año a mes, semana y día, y las páginas fijas de la agenda. |
| `src/app/tres-pasos/papel-motor.js` | Hojas que se despegan, encuadernación y agenda que se hojea. |
| `src/app/tres-pasos/editor.js` | Mesa de trabajo: plantillas, formas, textos, imágenes, capas y pliegos. |
| `src/app/tres-pasos/tres-pasos.js` | Une todo lo anterior y guarda el estado del diseño. |
| `src/pages/avanzado.astro` y `src/app/avanzado/` | Modo avanzado: lleva la portada de la mesa de trabajo a un editor de maquetación completo. |
| `src/contenido/` | Plantillas, versículos, paletas, tipografías y formas, como archivos de datos. Para añadir contenido, mira su `LEEME.md`. |
| `public/fuentes/` | Archivos de las tipografías (licencia OFL) para el modo avanzado y la imprenta. |
| `motor/modo-avanzado/` | El motor del modo avanzado: parche sobre DesignCraft, página que lo aloja y guion para compilarlo. Mira su `LEEME.md`. |
| `motor/puente-designcraft/` | Primera prueba del motor de DesignCraft sin interfaz, con las mediciones; base para el PDF de imprenta. |

## Pendiente

- Pedido y pago.
- Publicar el motor del modo avanzado (pesa unos 95 MB y no va en el repositorio; ver `motor/modo-avanzado/LEEME.md`).
- PDF de imprenta de la agenda completa. La portada del modo avanzado ya guarda el suyo; falta el de las páginas y el de la portada hecha en la mesa.
- Los textos bíblicos son de Reina-Valera 1909 y hay que cotejarlos con la fuente antes de publicar.
