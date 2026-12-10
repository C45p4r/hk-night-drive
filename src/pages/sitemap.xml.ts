import type { APIRoute } from 'astro';
import { HOME } from '../lib/paths';

// The drive is one page, so the sitemap lists one URL.
export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const home = new URL(HOME, site ?? 'https://hk-night-drive.c45p4r.dev').href;
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${home}</loc></url>
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
