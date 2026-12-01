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
| `motor/puente-designcraft/` | Puente en Rust con el motor de DesignCraft, para el modo avanzado y el PDF de imprenta. |

## Pendiente

- Pedido y pago.
- Modo avanzado y PDF de imprenta sobre el motor de DesignCraft.
- Plantillas, formas y versículos como archivos de contenido independientes (hoy están dentro de `editor.js`).
- Los textos bíblicos son de Reina-Valera 1909 y hay que cotejarlos con la fuente antes de publicar.
