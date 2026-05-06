# Deploy en Render

Configuracion recomendada:

- Service type: Static Site
- Build Command: `npm ci && npm run build`
- Publish Directory: `dist`
- Node: 20 o superior
- Rewrite: `/*` -> `/index.html`

El archivo `render.yaml` incluye esta configuracion base si decides usar Blueprint.

## Variables de entorno

Define en Render solo las variables `VITE_*` que necesites. Ten en cuenta que las variables `VITE_*` quedan expuestas en el JavaScript del navegador, asi que las claves sensibles deberian moverse a un backend antes de produccion publica.

## PWA

La app ya genera `manifest.webmanifest` y `sw.js` durante `npm run build`. Render sirve HTTPS automaticamente, que es obligatorio para instalar la PWA en Android/iOS.
