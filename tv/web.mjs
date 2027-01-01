// Reúne en tv/out/www la web del bingo preparada para la tele. Lo lanza tv/compilar.sh
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const out = 'tv/out/www';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
await import('../scripts/build.js');
cpSync('public', out, { recursive: true, filter: (f) => !f.endsWith('.gz') });
const node = path.resolve('tv/web/node.js');
await build({ entryPoints: ['tv/web/tele.js'], outfile: `${out}/tele.js`, bundle: true, minify: true, format: 'esm', target: 'es2022', alias: { 'node:events': node, 'node:crypto': node } });
// La página de los móviles: un solo archivo para que abra al momento
await build({ entryPoints: ['tv/web/movil.js'], outfile: `${out}/movil.js`, bundle: true, minify: true, format: 'iife', target: 'es2019' });
for (const f of ['tele.css', 'movil.css', 'movil.html']) cpSync(`tv/web/${f}`, `${out}/${f}`);
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`public/index.html ha cambiado: falta ${a}`); return s.replace(a, b); };
let html = readFileSync('public/index.html', 'utf8');
html = swap(html, 'width=device-width, initial-scale=1, viewport-fit=cover', 'width=1280');
html = swap(html, '<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="tele.css">');
html = swap(html, '<script type="module" src="app.js"></script>', '<script type="module" src="tele.js"></script>\n<script type="module" src="app.js"></script>');
writeFileSync(`${out}/index.html`, html);
const hash = createHash('sha1');
for (const f of ['movil.js', 'movil.css', 'movil.html']) hash.update(readFileSync(`${out}/${f}`));
writeFileSync(`${out}/version.txt`, hash.digest('hex').slice(0, 10)); // los móviles solo vuelven a bajar lo que cambia
