// Reúne en tv/out/www la web del bingo preparada para la tele. Lo lanza tv/compilar.sh
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const out = 'tv/out/www';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
await import('../scripts/build.js');
cpSync('public', out, { recursive: true, filter: (f) => !f.endsWith('.gz') });
const node = path.resolve('tv/web/node.js');
await build({ entryPoints: ['tv/web/tele.js'], outfile: `${out}/tele.js`, bundle: true, minify: true, format: 'esm', target: 'es2022', alias: { 'node:events': node, 'node:crypto': node } });
cpSync('tv/web/tele.css', `${out}/tele.css`);
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`public/index.html ha cambiado: falta ${a}`); return s.replace(a, b); };
let html = readFileSync('public/index.html', 'utf8');
html = swap(html, 'width=device-width, initial-scale=1, viewport-fit=cover', 'width=1280');
html = swap(html, '<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="tele.css">');
html = swap(html, '<script type="module" src="app.js"></script>', '<script type="module" src="tele.js"></script>\n<script type="module" src="app.js"></script>');
writeFileSync(`${out}/index.html`, html);
