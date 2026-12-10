// @ts-check
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';

/**
 * public/_ref holds the Lexus press photos used by the dev `G` overlay. They are
 * editorial-only and gitignored, but Astro would still copy them into the build
 * output on a local machine, so a local `npm run deploy` could publish them.
 * Remove the folder from the output after every build.
 * @returns {import('astro').AstroIntegration}
 */
function stripEditorialRefs() {
  return {
    name: 'strip-editorial-refs',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const target = fileURLToPath(new URL('./_ref', dir));
        await rm(target, { recursive: true, force: true });
        logger.info('removed _ref (editorial-only photos) from the build output');
      },
    },
  };
}

// Everything is prerendered to static HTML: the drive is one page (plus the 404 page),
// and the Worker only serves the built assets.
export default defineConfig({
  // The drive's own subdomain: canonical URL, social card, sitemap (CLAUDE.md, Hosting).
  site: 'https://hk-night-drive.c45p4r.dev',
  // The site sits at the root of its subdomain. BASE_PATH builds it under a path instead,
  // should it ever need one; every URL goes through src/lib/paths.ts, so nothing escapes it.
  base: process.env.BASE_PATH || '/',
  // No sessions or Cloudflare Images for now, so no KV / Images bindings get provisioned.
  session: false,
  adapter: cloudflare({ imageService: 'passthrough' }),
  integrations: [react(), stripEditorialRefs()],
  vite: {
    resolve: {
      // The drive renders with WebGPURenderer, so every bare `three` import (ours and
      // @react-three/fiber's) resolves to the WebGPU build. That keeps one copy of three
      // in the bundle and leaves out the classic WebGLRenderer (WebGPURenderer brings its
      // own WebGL 2 fallback). Our own code imports from 'three/webgpu' explicitly.
      alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
    },
  },
});
