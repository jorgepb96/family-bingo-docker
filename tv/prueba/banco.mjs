// La app sin tele: el servidor Java de verdad (en Docker) y la pantalla de la tele en el navegador.
//   node tv/web.mjs && docker build -q -t bingo-apk tv && node tv/prueba/banco.mjs
// Tele: http://localhost:8485   Móviles: http://IP-DE-ESTE-EQUIPO:8484
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const TV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Lo que en la tele pone Java: window.BingoRed
const PUENTE = `(() => { const ws = new WebSocket('ws://' + location.host + '/puente'), q = []; const put = (m) => ws.readyState === 1 ? ws.send(JSON.stringify(m)) : q.push(m);
  ws.onopen = () => q.splice(0).forEach(put); ws.onmessage = (e) => { const [f, ...a] = JSON.parse(e.data); window[f]?.(...a); };
  window.BingoRed = { lista: () => put(['lista']), envia: (id, t) => put(['envia', id, t]) }; })();`;

export async function start({ phone = 8484, tv = 8485, url, www = path.join(TV, 'out/www') } = {}) {
  const lan = Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address ?? '127.0.0.1';
  url ??= `http://${lan}:${phone}`;
  const box = spawn('docker', ['run', '--rm', '-i', '-p', `${phone}:8484`, '-v', `${TV}:/a:ro`, '-v', `${www}:/www:ro`, 'bingo-apk', 'sh', '-c',
    'mkdir /tmp/c && javac -encoding UTF-8 -d /tmp/c /a/src/com/bingofamiliar/tv/Server.java /a/prueba/Banco.java && exec java -cp /tmp/c com.bingofamiliar.tv.Banco'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let page = null;
  readline.createInterface({ input: box.stdout }).on('line', (l) => { const [f, id, t] = l.split(' '); page?.send(JSON.stringify([f, Number(id), decodeURIComponent((t ?? '').replace(/\+/g, ' '))])); });
  const srv = createServer((q, r) => {
    try {
      const f = path.join(www, q.url === '/' ? 'index.html' : path.normalize(q.url.split('?')[0]));
      let d = readFileSync(f); if (q.url === '/') d = String(d).replace('<head>', `<head><script>${PUENTE}</script>`);
      r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(d);
    } catch { r.writeHead(404).end(); }
  });
  new WebSocketServer({ server: srv, path: '/puente' }).on('connection', (ws) => {
    page = ws;
    ws.on('message', (d) => { const [op, id, t] = JSON.parse(d); box.stdin.write(op === 'lista' ? 'lista\n' : `envia ${id} ${encodeURIComponent(t)}\n`); if (op === 'lista') ws.send(JSON.stringify(['redDireccion', url])); });
  });
  await new Promise((r) => srv.listen(tv, '127.0.0.1', r));
  for (let k = 0; k < 150; k++) { try { if ((await fetch(`http://127.0.0.1:${phone}/health`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 200)); }
  return { url, tv: `http://127.0.0.1:${tv}`, close() { box.stdin.end(); srv.close(); srv.closeAllConnections(); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const b = await start(); console.log(`Tele: ${b.tv}\nMóviles: ${b.url}`); process.on('SIGINT', () => { b.close(); process.exit(0); }); }
