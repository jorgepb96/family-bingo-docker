// Mide los tirones del arranque en Chrome con la CPU frenada, como una tele modesta.
// node tv/prueba/medir.mjs [carpeta www] [freno]   (antes, node tv/web.mjs)
// GPU=floja dibuja por software; FOTOS=carpeta guarda capturas de cada momento.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path';
import WebSocket from 'ws';

const www = path.resolve(process.argv[2] ?? 'tv/out/www'), slow = Number(process.argv[3] ?? 6);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = createServer((q, r) => {
  try { const f = path.join(www, q.url === '/' ? 'index.html' : q.url.split('?')[0]); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); }
  catch { r.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const bin = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = spawn(bin, ['--headless=new', '--remote-debugging-port=0', ...(process.env.GPU === 'floja' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu']), '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=1280,720', '--no-first-run', `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), 'bingo-'))}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const at = await new Promise((r) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/ws:\/\/[^\s]+/); if (m) r(m[0]); }); });
const tab = (await (await fetch(`http://${new URL(at).host}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => ws.once('open', r));
let id = 0; const wait = new Map();
ws.on('message', (d) => { const m = JSON.parse(d); if (m.id) { wait.get(m.id)?.(m.result ?? m); wait.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled') console.log(' ·', m.params.args.map((a) => a.value).join(' ')); else if (m.method === 'Runtime.exceptionThrown') console.log('ERROR', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); });
const cdp = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (e) => (await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await cdp('Runtime.enable'); await cdp('Page.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await cdp('Emulation.setCPUThrottlingRate', { rate: slow });
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__f=[];window.__marks={};let l=performance.now();(function f(){requestAnimationFrame((n)=>{const t=performance.now();__f.push([t,t-l]);l=t;f()})})();
  window.BingoApp={listo(){__marks.listo??=performance.now()},salir(){}};` });
await cdp('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/` });
for (let k = 0; k < 150 && !(await js('window.__marks?.listo')); k++) await sleep(200);
const shot = async (name) => { if (!process.env.FOTOS) return; const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(process.env.FOTOS, `${name}.png`), Buffer.from(data, 'base64')); };
await sleep(4500); await shot('1-espera');
await js('__marks.go=performance.now();(document.querySelector("#btnEnter")??document.querySelector("#joinForm .primary")).click()');
await sleep(process.env.FOTOS ? 900 : 5000); await shot('2-entra'); await sleep(process.env.FOTOS ? 5500 : 1500); await shot('3-bola');
await sleep(16000); await shot('4-juego');
const { f, m } = JSON.parse(await js('JSON.stringify({f:__f,m:__marks})'));
const part = (name, a, b) => {
  const d = f.filter(([t]) => t > a && t <= b).map((x) => x[1]); if (!d.length) return;
  const s = [...d].sort((x, y) => x - y), p = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(0);
  const lost = d.filter((x) => x > 50);
  console.log(`${name.padEnd(28)} ${(d.length / ((b - a) / 1000)).toFixed(0).padStart(3)} fps  p95 ${p(0.95)} ms  peor ${p(1)} ms  tirones>50ms ${lost.length} (${lost.reduce((x, y) => x + y, 0).toFixed(0)} ms)`);
};
console.log(`Bolas sacadas: ${await js('document.getElementById("drawn").textContent')}`);
console.log(`Portada lista a los ${(m.listo / 1000).toFixed(1)} s (CPU ×${slow} más lenta)`);
part('Sala recién descubierta', m.listo, m.listo + 4000);
part('Pulsar Empezar (0-2 s)', m.go, m.go + 2000);
part('Cuenta atrás (2-5 s)', m.go + 2000, m.go + 5000);
part('Primera bola (5-10 s)', m.go + 5000, m.go + 10000);
part('Resto de la partida', m.go + 10000, m.go + 22000);
if (process.env.LISTA) for (const [t, d] of f) if (d > 60 && t > m.listo) console.log(`   ${((t - m.go) / 1000).toFixed(2)} s: ${d.toFixed(0)} ms`);
ws.close(); chrome.kill(); srv.close();
