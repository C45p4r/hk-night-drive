import type { APIRoute } from 'astro';
import { HOME } from '../lib/paths';

// Built from the base path, so it follows the move to /hk-night-drive.
export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL(`${HOME}sitemap.xml`, site ?? 'https://c45p4r.dev').href;
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
