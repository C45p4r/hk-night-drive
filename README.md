# HK Night Drive

An endless night drive through a cyberpunk Hong Kong, in the browser, from the driver's seat of a white Lexus CT200h F Sport. Walk up to the car in a multi-storey car park, sit in, press START and drive out onto the Island Eastern Corridor, which never ends. The car drives itself; take over with WASD or the arrow keys.

Live at [hk-night-drive.c45p4r.dev](https://hk-night-drive.c45p4r.dev) (and at [c45p4r.dev](https://c45p4r.dev) until a portfolio takes the root). Work in progress.

## Stack

- **[Astro](https://astro.build)**: the HTML shell, with the drive as one persistent React Three Fiber island.
- **[three.js](https://threejs.org)**: WebGPURenderer with WebGL 2 fallback, TSL node materials and post-processing.
- **Blender**: the cabin and exterior models, built by the scripts in `scripts/blender/` and exported as compressed glTF.
- **Cloudflare Workers**: hosting via `@astrojs/cloudflare`, deployed by Workers Builds.

## Develop

```bash
npm install
npm run dev          # http://localhost:4321
```

`?tune` on a preview build (or any local URL) opens the Leva panel and stats; `?intro=1` replays the car park intro.

## Structure

```text
src/drive/            the 3D drive (camera, cabin, cockpit, road, signs, city, look, intro, audio)
src/components/       Astro components: visor, HUD dialog, intro layer, Lite poster
src/pages/            routes
scripts/blender/      Blender scripts that build the models
public/models/        exported glTF models
tests/golden/         Playwright golden-frame tests and baselines
wrangler.jsonc        Worker config (name c45p4r-dev, custom domains hk-night-drive.c45p4r.dev and c45p4r.dev)
```

## Deploy

Pushes to `main` build and deploy automatically with Cloudflare Workers Builds
(`npm run build` → `npx wrangler deploy`); other branches get preview URLs. Learning Hub
(https://learning-hub.c45p4r.dev) and Trip Ahead (https://trip-ahead.c45p4r.dev) are
separate Workers on their own subdomains and are not part of this repo. The old
`/learning-hub` and `/trip-ahead` paths redirect there (`public/_redirects`).

Credits for every third-party asset are in [CREDITS.md](CREDITS.md).
