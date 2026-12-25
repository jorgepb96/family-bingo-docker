// Empaqueta la escena 3D con Three.js y copia las tipografías a public/vendor.
// Así el bingo funciona sin depender de Internet.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const out = 'public/vendor';
mkdirSync(out, { recursive: true });
await build({
  entryPoints: ['client/scene.js'], outfile: `${out}/scene.js`,
  bundle: true, minify: true, format: 'esm', target: 'es2020', legalComments: 'inline',
});
writeFileSync(`${out}/scene.js.gz`, gzipSync(readFileSync(`${out}/scene.js`), { level: 9 }));
copyFileSync('node_modules/@fontsource/bowlby-one/files/bowlby-one-latin-400-normal.woff2', `${out}/bowlby.woff2`);
copyFileSync('node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', `${out}/bricolage.woff2`);
