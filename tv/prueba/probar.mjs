// Juega una partida entera por la red, como en casa: servidor Java, pantalla de la tele y cuatro móviles en Chrome.
//   node tv/web.mjs && docker build -q -t bingo-apk tv && node tv/prueba/probar.mjs     (FOTOS=carpeta guarda capturas)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
import WebSocket from 'ws';
import { start } from './banco.mjs';

const b = await start({ phone: 8494, tv: 8495, url: 'http://127.0.0.1:8494' });
const bin = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const chrome = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--no-first-run', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), 'bingo-'))}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const quit = (code) => { chrome.kill(); b.close(); process.exit(code); };
process.on('uncaughtException', (e) => { console.error(e); quit(1); });
const at = await new Promise((r) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/ws:\/\/[^\s]+/); if (m) r(m[0]); }); });
const ws = new WebSocket(at); await new Promise((r) => ws.once('open', r));
let id = 0; const wait = new Map(), errors = [];
ws.on('message', (d) => { const m = JSON.parse(d); if (m.id) { wait.get(m.id)?.(m.result ?? m); wait.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') { errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); console.log('ERROR', errors.at(-1)); } });
const cdp = (method, params = {}, sessionId) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(url, width, height, mobile, scale = 2) {
  const { browserContextId } = await cdp('Target.createBrowserContext');
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const go = (m, p) => cdp(m, p, sessionId);
  await go('Runtime.enable'); await go('Page.enable'); await go('Network.enable');
  await go('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  await go('Page.navigate', { url });
  const js = async (e) => { const r = await go('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(`${e}: ${r.exceptionDetails.exception?.description}`); return r.result.value; };
  return {
    js, go,
    until: async (e, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(60)) if (await js(e).catch(() => false)) return; throw new Error(`No llegó: ${e}`); },
    click: (q) => js(`document.querySelector(${JSON.stringify(q)}).click()`),
    photo: async (name) => { if (!process.env.FOTOS) return; const { data } = await go('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(process.env.FOTOS, `${name}.png`), Buffer.from(data, 'base64')); },
    fits: async (what) => assert.ok(await js('document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("main,footer,.boleto")].every((e) => e.scrollWidth <= e.clientWidth + 1)'), `${what}: se sale por los lados`),
  };
}
const ok = (t) => console.log(`✓ ${t}`);

/* el servidor de la tele, por la red */
const get = (p, o) => fetch(b.url + p, o);
const tv = await open(b.tv, 1280, 720, false, 1); await tv.until('document.querySelector(".ticket canvas")');
for (const p of ['/', '/movil.js', '/movil.css', '/vendor/bowlby.woff2', '/icon.svg']) assert.equal((await get(p)).status, 200, p);
assert.equal((await get('/movil.js', { headers: { 'if-none-match': '"prueba"' } })).status, 304);
for (const p of ['/index.html', '/tele.js', '/version.txt', '/%2e%2e/etc/passwd', '/nada']) assert.equal((await get(p)).status, 404, p);
assert.equal((await get('/', { method: 'POST' })).status, 405);
const raw = (d) => new Promise((r) => { const s = net.connect(8494, '127.0.0.1', () => s.write(d)); s.on('error', r); s.on('close', r); s.resume(); setTimeout(() => { s.destroy(); r(); }, 1000); });
await Promise.all([raw('basura\r\n\r\n'), raw(`GET / HTTP/1.1\r\nX: ${'a'.repeat(20000)}\r\n\r\n`)]); assert.equal((await get('/health')).status, 200);
ok('la tele sirve la página del móvil y nada más');

/* mando: pulsaciones de verdad, sin tocar nada con el ratón */
const press = async (code) => { for (const type of ['rawKeyDown', 'keyUp']) await tv.go('Input.dispatchKeyEvent', { type, windowsVirtualKeyCode: code, key: { 13: 'Enter', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' }[code] }); await sleep(80); };
const on = (t, where) => tv.until(`document.activeElement.matches(':focus') && document.activeElement.textContent===${JSON.stringify(t)}`, 3000).catch(async () => assert.fail(`${where}: el mando debía estar en «${t}» y está en «${await tv.js('document.activeElement.tagName+" "+document.activeElement.textContent.slice(0,40)')}»`));
await sleep(3500);
await on('Jugar con cartones de papel', 'inicio'); await press(40); await on('Ajustes', 'inicio, abajo'); await press(38); await on('Jugar con cartones de papel', 'inicio, arriba');
await press(40); await press(13); await on('Se sellan solos', 'ajustes'); await press(39); await on('Cada uno los suyos', 'ajustes, derecha');
for (let k = 0; k < 8; k++) await press(40); await on('Hecho', 'ajustes, abajo del todo'); await press(13); await tv.until('!document.querySelector("dialog[open]")'); await on('Ajustes', 'al cerrar ajustes'); await press(38);
ok('el mando recorre el inicio y los ajustes');

/* sala de espera */
await tv.photo('tv-1-vacia');
const sizes = [[390, 844], [360, 640], [430, 932], [320, 568]], names = ['Ana', 'Luis', 'Abuela Pilar', 'Íñigo'], counts = [1, 4, 2, 0];
const phones = [];
for (const [k, name] of names.entries()) {
  const p = await open(b.url, ...sizes[k], true); phones.push(p);
  await p.until('document.body.dataset.view==="entrada"'); if (k < 2) { await p.fits('entrada'); await p.photo(`movil-1-entrada-${k}`); }
  await p.js(`document.getElementById('name').value=${JSON.stringify(name)}`); await p.click(`#pick [data-v="${counts[k]}"]`); await p.click('#entrada .primary');
  await p.until('document.body.dataset.view==="espera"'); await sleep(200); await p.fits('espera'); await p.photo(`movil-2-espera-${k}`);
  assert.equal(await p.js('document.querySelectorAll(".card").length'), counts[k]);
}
const [ana, luis] = phones;
await tv.until('document.querySelectorAll(".crowd li").length===4'); await sleep(600); await tv.photo('tv-2-llena');
ok('cuatro móviles entran y cogen sus cartones');
await ana.click('[data-key=marks] [data-v=manual]'); await ana.click('[data-key=interval] [data-v="8"]'); await ana.until('document.querySelector("[data-key=marks] [data-v=manual]").getAttribute("aria-pressed")==="true"');
await ana.js('document.querySelector("main").scrollTop=9999'); await ana.photo('movil-3-ajustes');
await ana.click('#go'); await ana.until('document.body.dataset.view==="juego"');
await sleep(900); await tv.photo('tv-3-empieza'); await tv.until('document.getElementById("door").hidden'); await sleep(2600); await tv.photo('tv-4-cuenta');
ok('quien dirige ajusta y empieza desde su móvil');

/* partida a mano: Ana y Luis sellan en cuanto sale; la abuela se despista */
const seal = (p) => p.js('(() => { const out = new Set([...document.querySelectorAll("#last .ball b, #previous .ball b")].map((b) => b.textContent)); let k = 0; for (const b of document.querySelectorAll("#cards button:not(.hit)")) if (out.has(b.textContent)) { b.click(); k++; } return k; })()');
let sealed = 0, photo = false, lineAt = 0;
for (const t = Date.now(); Date.now() - t < 15 * 60000;) {
  sealed += await seal(ana) + await seal(luis);
  for (const p of [ana, luis]) {
    const state = await p.js('({hot: document.getElementById("need").textContent, off: document.getElementById("shouts").hidden})');
    if (!state.off && /Tienes línea/.test(state.hot)) { await p.photo('movil-5-canta'); await p.click('[data-shout=line]'); await tv.until('!document.getElementById("claim").hidden'); await sleep(300); await tv.photo('tv-6-comprueba'); await p.until('!document.getElementById("win").hidden'); await sleep(700); await p.photo('movil-6-linea'); await tv.photo('tv-7-linea'); lineAt = 1; }
  }
  if (!photo && sealed > 6) { photo = true; for (const [k, p] of phones.entries()) { await p.fits('juego'); await p.photo(`movil-4-juego-${k}`); } await tv.photo('tv-5-juego'); await luis.click('[data-tab=tablero]'); await sleep(200); await luis.photo('movil-4-tablero'); await luis.click('[data-tab=sala][role]'); await sleep(200); await luis.photo('movil-4-sala'); await luis.click('[data-tab=cartones][role]'); }
  if (lineAt && !process.env.ENTERA) break;
  if (lineAt) {
    const hot = await Promise.all([ana, luis].map((p) => p.js('document.getElementById("need").textContent')));
    const k = hot.findIndex((x) => /Tienes bingo/.test(x));
    if (k >= 0) { const p = [ana, luis][k]; await p.click('[data-shout=bingo]'); await p.until('/Bingo/.test(document.getElementById("winKind").textContent) && !document.getElementById("win").hidden'); await sleep(900); await p.photo('movil-7-bingo'); await tv.photo('tv-8-bingo'); break; }
  }
  await sleep(150);
}
assert.ok(sealed > 5 && lineAt); ok(`línea cantada desde el móvil y comprobada por la tele (${sealed} sellos)`);

/* cortes: el móvil se queda sin red y vuelve con sus cartones */
const before = await ana.js('document.getElementById("cards").textContent');
await ana.go('Page.reload'); await ana.until('document.body.dataset.view==="juego" && document.querySelectorAll(".card").length===1'); assert.equal(await ana.js('document.getElementById("cards").textContent'), before);
assert.ok(await ana.js('document.querySelectorAll("#cards .hit").length>0')); ok('al recargar se recuperan cartones y sellos');
/* se cierra la app a media partida y se vuelve a abrir: se sigue con el mando */
if (!process.env.ENTERA) {
  await sleep(700); await tv.go('Page.reload'); await sleep(1000); await tv.until('document.querySelector(".ticket canvas")'); await sleep(3500);
  for (const p of phones) await p.go('Page.reload'); // en la tele, cerrar la app corta a los móviles y vuelven solos
  await on('Seguir la partida', 'partida a medias'); await press(40); await on('Partida nueva', 'partida a medias, abajo'); await press(38); await on('Seguir la partida', 'partida a medias, arriba');
  await press(13); await tv.until('document.getElementById("door").hidden'); await on('Pausar', 'jugando'); await ana.until('document.body.dataset.view==="juego"'); await sleep(1500); ok('el mando sigue una partida a medias');
}
await tv.js('bingoAtras()'); await sleep(400); await tv.photo('tv-9-menu'); await ana.until('document.getElementById("status").textContent==="En pausa" || document.getElementById("go").textContent==="Seguir" || document.getElementById("go").textContent==="Otra partida"'); ok('el menú de la tele pausa la partida en todos');
await tv.js('[...document.querySelectorAll("#dlgMenu button")].find((x)=>/QR/.test(x.textContent)).click()'); await sleep(300); await tv.photo('tv-10-qr'); await tv.js('bingoAtras()');
await tv.js('(()=>{const e=[...document.querySelectorAll("#dlgMenu button")].find((x)=>/Terminar/.test(x.textContent));e.click();e.click()})()');
await ana.until('document.body.dataset.view==="espera"'); await sleep(2500); await tv.photo('tv-11-otra');
await tv.js('[...document.querySelectorAll(".ticket button")].find((x)=>x.textContent==="Ajustes").click()'); await sleep(300); await tv.photo('tv-12-ajustes'); assert.ok(await tv.js('(()=>{const d=document.getElementById("dlgRules");return d.scrollHeight<=d.clientHeight+1})()'), 'los ajustes no caben'); await tv.js('bingoAtras()');
ok('se vuelve a la sala de espera con la misma gente');
/* dinero: apuesta rara desde el móvil, una partida entera, y reparto desde la tele con el mando */
if (process.env.DINERO) {
  await ana.js("document.getElementById('amount').value='0,25'"); await ana.click('#other button'); await luis.until('/25 cént/.test(document.getElementById("pot").textContent)');
  await ana.click('[data-key=marks] [data-v=auto]'); await ana.click('[data-key=max] [data-v="30"]'); await sleep(600);
  await ana.fits('apuesta'); await ana.js('document.getElementById("pot").scrollIntoView()'); await ana.photo('movil-8-apuesta'); await tv.photo('tv-13-apuesta');
  const nobody = await open(b.url, 390, 844, true); await nobody.until('!document.getElementById("money").hidden'); await nobody.photo('movil-9-aviso');
  await ana.click('#go'); await tv.until('document.getElementById("door").hidden'); await sleep(6000); assert.equal(await tv.js('document.querySelector(".pot").textContent'), '2 € en el bote'); await tv.photo('tv-14-bote');
  await tv.until('!document.getElementById("winSettle").hidden && !document.getElementById("win").hidden', 8 * 60000); await sleep(1500); await tv.photo('tv-15-gana');
  await on('Otra partida', 'al ganar'); await press(39); await on('Terminar la tanda', 'al ganar, derecha'); await press(13); await press(13);
  await tv.until('document.getElementById("dlgCuentas").open'); await sleep(900); await tv.photo('tv-16-cuentas'); await on('Hecho', 'cuentas');
  await ana.until('!document.getElementById("bills").hidden'); await ana.fits('cuentas'); await ana.photo('movil-10-cuentas'); await press(13); await tv.until('!document.querySelector("dialog[open]")');
  ok('se apuesta, se acumula el bote y se reparte al terminar la tanda');
}
assert.deepEqual(errors, []); ok('sin errores en ninguna página');
quit(0);
