// Checks the built site against the brief's budgets (docs/brief.md, Performance budgets).
// Run after `npm run build`: node scripts/check-budgets.mjs
//
// - First paint: the HTML, its CSS and inline-module scripts, the poster and the page font,
//   gzipped, under 150 KB.
// - The 3D code needed to start driving: the DriveCanvas chunk and everything it imports
//   statically, gzipped, under 400 KB. React's runtime is shared by the island and counted
//   on its own line, as it has been since M4. Lazy chunks (city, traffic, cockpit, dev
//   tools) load later and aren't counted.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = 'dist/client';
// The site may be built under a base path (BASE_PATH=/hk-night-drive): find index.html.
const base = existsSync(join(root, 'index.html'))
  ? ''
  : readdirSync(root).find((d) => existsSync(join(root, d, 'index.html')));
if (base === undefined) throw new Error('No index.html in dist/client: run npm run build first');
const dir = join(root, base);
const gz = (file) => gzipSync(readFileSync(file), { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const local = (url) => join(dir, url.replace(/^\//, '').replace(base ? `${base}/` : '', ''));

let firstPaint = gz(join(dir, 'index.html'));
const rows = [['index.html', firstPaint]];
for (const [, url] of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) rows.push([url, gz(local(url))]);
for (const [, url] of html.matchAll(/<script type="module" src="([^"]+)"/g)) rows.push([url, gz(local(url))]);
rows.push(['lite-poster.svg', gz(join(dir, 'lite-poster.svg'))]);
rows.push(['fonts/inter-latin.woff2', readFileSync(join(dir, 'fonts/inter-latin.woff2')).length]);
firstPaint = rows.reduce((a, [, n]) => a + n, 0);

const astro = join(dir, '_astro');
const chunks = readdirSync(astro).filter((f) => f.endsWith('.js'));
const entry = chunks.find((f) => f.startsWith('DriveCanvas.'));
if (!entry) throw new Error('No DriveCanvas chunk');
const seen = new Set();
const walk = (f) => {
  if (seen.has(f)) return;
  seen.add(f);
  const src = readFileSync(join(astro, f), 'utf8');
  // Static imports only: `import … from "./x.js"` and bare `import "./x.js"`, not import().
  for (const [, dep] of src.matchAll(/(?:^|[;\n}])\s*import\s*(?:[^'"()]*?from\s*)?["']\.\/([^"']+\.js)["']/g)) walk(dep);
};
walk(entry);
const react = [...seen].filter((f) => /^(client|react|index)\./.test(f) && f !== entry);
const three = [...seen].filter((f) => !react.includes(f));
const sum = (list) => list.reduce((a, f) => a + gz(join(astro, f)), 0);
const start = sum(three);

console.log('First paint');
for (const [name, n] of rows) console.log(`  ${kb(n).padStart(9)}  ${name}`);
console.log(`  ${kb(firstPaint).padStart(9)}  total (budget 150 KB)`);
console.log('\nStart driving');
console.log(`  ${kb(start).padStart(9)}  ${three.join(', ')} (budget 400 KB)`);
console.log(`  ${kb(sum(react)).padStart(9)}  React runtime: ${react.join(', ') || 'none'}`);

const fails = [];
if (firstPaint > 150 * 1024) fails.push('first paint is over 150 KB');
if (start > 400 * 1024) fails.push('the start-driving code is over 400 KB');
if (fails.length) {
  console.error(`\nOver budget: ${fails.join('; ')}`);
  process.exit(1);
}
console.log('\nWithin budget.');
