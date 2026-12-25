import http from 'node:http';
import { createReadStream, readFileSync, mkdirSync } from 'node:fs';
import { stat, writeFile, rename } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game } from './game.js';
import { speak } from './voice.js';

const PORT = Number(process.env.PORT || 8080);
const PIN = (process.env.BINGO_PIN || '').trim();
const DATA = process.env.DATA_DIR || path.resolve('data');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const FILE = path.join(DATA, 'partida.json');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};

/* ---------- partida guardada ---------- */
let saved;
try { saved = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* primera vez */ }
const game = new Game({
  min: process.env.BINGO_MIN ?? 0, max: process.env.BINGO_MAX || 90, interval: process.env.BINGO_INTERVAL || 12, saved,
});
if (!PIN) for (const p of game.players.values()) p.host = false;

let saveTimer = null;
let canSave = true;
try { mkdirSync(DATA, { recursive: true }); } catch { canSave = false; }
async function persist() {
  saveTimer = null;
  try {
    await writeFile(`${FILE}.tmp`, JSON.stringify(game.save()));
    await rename(`${FILE}.tmp`, FILE);
  } catch (e) { canSave = false; console.error('No se puede guardar la partida:', e.message); }
}

/* ---------- web ---------- */
const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/salud') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); return; }
    const voz = url.match(/^\/voz\/([a-z0-9]{1,8})\.wav$/);
    if (voz) {
      const wav = await speak(voz[1]);
      if (!wav) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'cache-control': 'max-age=86400' }).end(wav);
      return;
    }
    const file = path.join(ROOT, url === '/' ? 'index.html' : path.normalize(url));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(404).end(); return; }
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('No encontrado'); return; }
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const headers = {
      'content-type': TYPES[path.extname(file)] || 'application/octet-stream', etag,
      'cache-control': url.endsWith('.woff2') ? 'max-age=604800' : 'no-cache',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return; }
    const zipped = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && await stat(`${file}.gz`).catch(() => null);
    if (zipped) Object.assign(headers, { 'content-encoding': 'gzip', vary: 'accept-encoding' });
    res.writeHead(200, { ...headers, 'content-length': (zipped || info).size });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(zipped ? `${file}.gz` : file).on('error', () => res.destroy()).pipe(res);
  } catch { res.writeHead(400).end(); }
});

/* ---------- tiempo real ---------- */
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const everyone = (msg) => { for (const ws of wss.clients) if (ws.player) send(ws, msg); };

let pending = false;
game.on('change', () => {
  if (canSave && !saveTimer) saveTimer = setTimeout(persist, 400);
  if (pending) return;
  pending = true;
  setImmediate(() => {
    pending = false;
    for (const ws of wss.clients) if (ws.player) sendState(ws);
  });
});
const isHost = (p) => !PIN || p.host;
function sendState(ws) {
  const v = game.view(ws.player);
  v.me = { ...v.me, host: isHost(ws.player) };
  send(ws, { t: 'state', ...v });
}
for (const ev of ['shuffle', 'ball', 'win', 'shout', 'rejected', 'new']) game.on(ev, (d) => everyone({ t: ev, ...d }));

const digest = (s) => createHash('sha256').update(String(s)).digest();
let pinFails = [];
function tryPin(pin) {
  const now = Date.now();
  pinFails = pinFails.filter((t) => now - t < 60000);
  if (pinFails.length >= 20) return 'Demasiados intentos. Espera un minuto.';
  if (timingSafeEqual(digest(pin), digest(PIN))) return null;
  pinFails.push(now);
  return 'Ese PIN no es correcto.';
}

const HOST_ONLY = {
  draw: () => game.draw(),
  auto: (m) => game.setAuto(m.on, m.interval),
  new: (m) => game.reset({ min: m.min, max: m.max }),
  judge: (m) => game.judge(m.ok === true),
};

let emptyTimer = null;
wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join' && !ws.player) {
      if (typeof m.token !== 'string' || !/^[a-f0-9]{32}$/.test(m.token)) return;
      const p = game.join(m.token, m.name);
      if (!p) { send(ws, { t: 'notice', text: 'La sala está llena.' }); return; }
      ws.player = p;
      p.sockets++;
      clearTimeout(emptyTimer);
      game.changed();
      return;
    }
    const p = ws.player;
    if (!p) return;
    if (m.t === 'pin' && PIN) {
      const error = tryPin(m.pin);
      if (!error) p.host = true;
      send(ws, { t: 'pin', ok: !error, error });
      if (!error) game.changed();
    } else if (m.t === 'cards') {
      if (!game.setCards(p, m.count)) send(ws, { t: 'notice', text: 'Con la partida empezada no se pueden cambiar los cartones.' });
    } else if (m.t === 'shout') {
      if (!game.shout(p, m.kind)) send(ws, { t: 'notice', text: 'Ahora mismo no se puede cantar.' });
    } else if (Object.hasOwn(HOST_ONLY, m.t)) {
      if (isHost(p)) HOST_ONLY[m.t](m);
      else send(ws, { t: 'notice', text: 'Solo puede hacerlo quien dirige la partida.' });
    }
  });
  ws.on('close', () => {
    if (!ws.player) return;
    ws.player.sockets--;
    game.changed();
    // Si se va todo el mundo, el automático se detiene para no gastar bolas en una sala vacía.
    if (![...game.players.values()].some((x) => x.sockets)) {
      clearTimeout(emptyTimer);
      emptyTimer = setTimeout(() => game.setAuto(false), 30000);
    }
  });
});
const beat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => console.log(`Bingo en marcha en el puerto ${PORT}. ${PIN ? 'Dirige quien tenga el PIN.' : 'Sin PIN: cualquiera puede dirigir.'}`));

async function shutdown() {
  clearInterval(beat);
  game.stop();
  clearTimeout(saveTimer);
  if (canSave) await persist();
  for (const ws of wss.clients) ws.terminate();
  server.close(() => process.exit(0));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
