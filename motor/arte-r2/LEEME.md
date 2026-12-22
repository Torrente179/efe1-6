# Entrega de las portadas desde R2

`worker.js` es el Worker de Cloudflare «efe16-arte». Entrega las imágenes de portada del bucket
`efe16` en `https://arte.jpramirez.dev/v1/<obra>/<archivo>`, guardadas en la red de Cloudflare.

- Enlace: `ARTE` → bucket de R2 `efe16`. No usa claves.
- Dominio: `arte.jpramirez.dev` (Settings → Domains & Routes → Custom domain). La dirección que usa
  la web está en `CDN_ARTE`, en `src/comun/arte.js`; vacía, todo vuelve a pedirse por `/arte`.
- Se publica pegando `worker.js` en el editor del Worker.
- Solo entrega `mini`, `media`, `pantalla` y las regiones de impresión. Los originales
  (`maestra`) y los pedidos del bucket no se pueden pedir por aquí.
- Las copias se guardan un año. Si se rehace la imagen de una obra con el mismo id, hay que cambiar
  `v1` por `v2` en `worker.js` y en `CDN_ARTE`.
- Si el Worker no contesta o no tiene la imagen, la web la pide por `/arte`, como antes.
