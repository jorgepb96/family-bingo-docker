import * as sfx from './audio.js';
import * as voice from './voice.js';
import { T, LAND, COLORS, colorOf, ambiguous } from './timing.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`bingo.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`bingo.${k}`, JSON.stringify(v)); } catch { /* modo privado */ } },
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

let S = null, ws = null, scene = null, joined = false, wantCards = null;
let flying = null, timers = [], nextAt = null, retry = 0;
let refill = false;
const tele = Boolean(window.bingoTele); // la app de Android TV
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let boardKey = '', cardsKey = '', ballsKey = '', lastRound = null;

/* ---------- guirnalda ---------- */
function garland() {
  const box = $('garland'), w = innerWidth, spans = Math.max(2, Math.round(w / 330)), step = w / spans;
  box.replaceChildren();
  let d = '';
  const bulbs = [];
  for (let s = 0; s < spans; s++) {
    const x0 = s * step, sag = 40;
    d += `M${x0} -6 Q${x0 + step / 2} ${sag} ${x0 + step} -6 `;
    for (let i = 1; i <= 7; i++) {
      const t = i / 8;
      bulbs.push([x0 + step * t, -6 * (1 - t) ** 2 + 2 * t * (1 - t) * sag - 6 * t * t]);
    }
  }
  box.innerHTML = `<svg><path d="${d}" fill="none" stroke="#02100f" stroke-width="2"/></svg>`;
  bulbs.forEach(([x, y], i) => {
    const b = el('i');
    b.style.cssText = `left:${x}px;top:${y}px;--i:${i % 4};--c:${['#ffd98a', '#ff8d6b', '#8fe3d2', '#ffc34d'][i % 4]}`;
    box.append(b);
  });
}
garland();
addEventListener('resize', garland);

/* ---------- piezas ---------- */
function ball(n, min) {
  const b = el('span', `ball${n > 99 ? ' long' : ''}${ambiguous(n) ? ' under' : ''}`);
  b.style.setProperty('--c', colorOf(n, min));
  b.append(el('b', '', n));
  return b;
}
const cellOf = (n) => $('board').querySelector(`[data-n="${n}"]`);
const visible = (e) => e && e.offsetParent !== null;

// Dónde debe aterrizar la bola: su casilla; si no se ve, en tu cartón; si no, junto a las últimas.
function target(n) {
  let e = cellOf(n);
  if (!visible(e)) e = $('cards').querySelector(`[data-n="${n}"]`);
  if (!visible(e)) e = $('last');
  const b = e.getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: Math.min(b.width, b.height) * 0.48 };
}

/* ---------- versión plana, si no hay WebGL ---------- */
function flatScene() {
  const box = el('div', 'flat'); box.append(el('i')); $('stage').append(box);
  let fly = null;
  const clear = () => { fly?.remove(); fly = null; };
  return {
    setBalls() {}, pour() {}, moveTo() {}, shock() {}, whirl() {}, celebrate() {}, burst() {}, setAuto() {}, shuffle: clear, cancel: clear,
    reveal(n, to) {
      clear();
      fly = ball(n, S.min); fly.classList.add('fly'); document.body.append(fly);
      const s = $('stage').getBoundingClientRect(), big = Math.min(innerWidth, innerHeight) * 0.5 / 100;
      const at = (x, y, k) => ({ transform: `translate(${x - 50}px,${y - 50}px) scale(${k})` });
      const mid = at(innerWidth / 2, innerHeight * 0.46, big), end = to();
      const total = LAND;
      fly.animate([
        { ...at(s.left + s.width / 2, s.bottom - 20, 0.2), offset: 0 },
        { ...at(s.left + s.width / 2, s.bottom - 20, 0.4), offset: T.exit / total, easing: 'cubic-bezier(.2,1.4,.4,1)' },
        { ...mid, offset: (T.exit + T.grow) / total }, { ...mid, offset: (total - T.fly) / total, easing: 'ease-in-out' },
        { ...at(end.x, end.y, end.r / 50), offset: 1 },
      ], { duration: total, fill: 'forwards' });
    },
  };
}
const font = () => Promise.race([Promise.all([document.fonts.load('80px "Bowlby One"', '0123456789'), tele && document.fonts.load('600 20px Bricolage', 'abc')]), new Promise((r) => setTimeout(r, 2500))]);
// Espera a que la imagen vaya seguida: una docena de fotogramas sin retraso (o dos segundos y medio, si la tele no da más)
const steady = () => new Promise((done) => {
  const end = performance.now() + 2500; let last = 0, good = 0;
  requestAnimationFrame(function look(now) {
    good = last && now - last < 40 ? good + 1 : 0; last = now;
    if (good >= 12 || now > end) done(); else requestAnimationFrame(look);
  });
});
async function start3d() {
  try {
    await font();
    const { createScene } = await import('./vendor/scene.js');
    scene = createScene($('gl'), joined ? $('stage') : $('doorStage'));
    // Mientras no entras, el bombo de la portada se llena de bolas.
    if (!joined && !tele) { scene.setBalls(Array.from({ length: 91 }, (_, i) => i), 91, 0); scene.pour(2200); scene.whirl(2600); }
  } catch (e) {
    console.warn('Sin 3D:', e);
    $('gl').hidden = true;
    scene = flatScene();
  }
  if (S) { ballsKey = ''; render(); }
  if (tele) await curtain();
}
// La primera vez que se dibuja cada pieza, la gráfica se para a prepararla. Se ensayan todas detrás de la portada:
// bolas en el tablero, rótulos y premio. Así la primera bola de verdad cae tan fina como las demás.
async function rehearse() {
  const frames = (n) => new Promise((r) => { const go = () => (n-- > 0 ? requestAnimationFrame(go) : r()); go(); });
  const cells = [...$('board').children].filter((c) => !c.ball).slice(0, 30).filter((c, i) => i % 7 === 0), props = cells.map((c) => { const b = ball(Number(c.dataset.n), S.min); c.append(b); c.classList.add('now'); return b; });
  const last = ball(68, S.min); $('last').append(last);
  for (const word of ['¡Empieza la partida!', 3, 2, 1]) { splash(word, 5000, word !== '¡Empieza la partida!'); await frames(3); }
  $('splash').hidden = true;
  $('win').hidden = false;
  for (const word of ['¡Línea!', '¡Bingo!']) { $('winKind').textContent = word; await frames(3); }
  $('win').hidden = true;
  props.forEach((b) => b.remove()); last.remove(); cells.forEach((c) => c.classList.toggle('now', Boolean(c.now)));
  await frames(2);
}
// La app de la tele no descubre la pantalla hasta que todo está hecho: tablero pintado, sonidos creados,
// 3D compilado y probado. Así nada de eso se nota después, ni al empezar la partida.
async function curtain() {
  const breathe = () => new Promise((r) => setTimeout(r, 30));
  try {
    sfx.unlock(); await breathe();
    await Promise.race([scene.getReady?.(), new Promise((r) => setTimeout(r, 9000))]);
    sfx.tape().catch(() => {}); // se graban solos por detrás: si alguno no llega a tiempo, suena en directo
    await rehearse();
    await steady();
  } catch (e) { console.warn('Preparación incompleta:', e); }
  performance.mark?.('listo');
  window.BingoApp?.listo?.();
  if (!joined) { scene.pour(1700); scene.whirl(2400); sfx.pour(1.5); }
}

/* ---------- pintar el estado ---------- */
function drawBoard() {
  const total = S.max - S.min + 1, wide = innerWidth > 860;
  const key = `${S.min}-${S.max}-${wide}`;
  if (key === boardKey) return;
  boardKey = key;
  const box = $('board');
  box.style.setProperty('--cols', wide && total > 120 ? 20 : 10);
  box.replaceChildren(...Array.from({ length: total }, (_, i) => {
    const c = el('div', 'cell'); c.dataset.n = S.min + i;
    c.style.setProperty('--d', ((i % 10) + Math.floor(i / 10)) / (9 + total / 10));
    c.append(el('span', 'hole', S.min + i));
    return c;
  }));
}
function drawCards() {
  const cards = S.me.cards, key = JSON.stringify(cards);
  if (key === cardsKey) return;
  cardsKey = key;
  $('cards').replaceChildren(...cards.map((card, i) => {
    const c = el('div', 'card'); c.style.setProperty('--c', COLORS[[0, 2, 4, 7][i]]);
    card.forEach((row, r) => row.forEach((n) => {
      const s = el('span', n === null ? 'void' : '', n ?? '');
      s.dataset.row = r;
      if (n !== null) s.dataset.n = n;
      c.append(s);
    }));
    return c;
  }));
}
const landed = () => (flying === null ? S.called : S.called.filter((n) => n !== flying));
function paintMarks() {
  const list = landed(), has = new Set(list), last = list.at(-1);
  for (const c of $('board').children) { // solo se tocan las casillas que cambian
    const n = Number(c.dataset.n), on = has.has(n), now = n === last;
    if (on && !c.ball) c.append(c.ball = ball(n, S.min));
    if (!on && c.ball) { c.ball.remove(); c.ball = null; }
    if (now !== Boolean(c.now)) c.classList.toggle('now', c.now = now);
  }
  for (const card of $('cards').children) {
    const cells = [...card.children];
    for (const s of cells) s.classList.toggle('hit', s.dataset.n !== undefined && has.has(Number(s.dataset.n)));
    for (const r of ['0', '1', '2']) {
      const row = cells.filter((s) => s.dataset.row === r && s.dataset.n !== undefined);
      const full = row.every((s) => s.classList.contains('hit'));
      row.forEach((s) => s.classList.toggle('full', full));
    }
  }
  if ($('last').dataset.n !== String(last)) {
    $('last').dataset.n = last;
    $('last').replaceChildren(last === undefined ? el('span', 'empty', '?') : ball(last, S.min));
  }
  const before = list.slice(-6, -1).reverse(), key = `${S.min}|${before}`;
  if ($('previous').dataset.key !== key) { $('previous').dataset.key = key; $('previous').replaceChildren(...before.map((n) => ball(n, S.min))); }
  $('drawn').textContent = list.length;
  $('inside').textContent = S.max - S.min + 1 - list.length;
  const best = missing(has);
  const cards = S.me.cards.length;
  $('mineText').textContent = !cards ? 'Cartón de papel: canta aquí.'
    : S.winners.bingo.length ? 'Partida terminada.'
    : !S.winners.line.length ? `Te ${best.line === 1 ? 'falta 1 número' : `faltan ${best.line} números`} para línea.`
    : `Te ${best.bingo === 1 ? 'falta 1 número' : `faltan ${best.bingo} números`} para bingo.`;
}
function missing(has) {
  let line = 5, bingo = 15;
  for (const card of S.me.cards) {
    const rows = card.map((row) => row.filter((n) => n !== null && !has.has(n)).length);
    line = Math.min(line, ...rows); bingo = Math.min(bingo, rows.reduce((a, b) => a + b));
  }
  return { line, bingo };
}
function status() {
  if (!S) return;
  let text, part = 0;
  const left = nextAt ? Math.max(0, nextAt - performance.now()) : 0;
  if (S.claim) text = 'Comprobando el cartón';
  else if (S.phase === 'shuffling') text = 'Barajando…';
  else if (S.phase === 'reveal') text = '¡Ha salido bola!';
  else if (S.winners.bingo.length) text = '¡Bingo cantado!';
  else if (S.called.length >= S.max - S.min + 1) text = 'Han salido todas las bolas';
  else if (nextAt) { text = `Siguiente bola en ${Math.ceil(left / 1000)} s`; part = Math.min(1, left / Math.max(1, nextSpan)); }
  else text = S.called.length ? 'En pausa' : 'Todo listo para empezar';
  if ($('status').textContent !== text) $('status').textContent = text;
  $('bar').style.transform = `scaleX(${part})`;
}
let nextSpan = 1;
setInterval(status, 100);

function render() {
  const fresh = lastRound !== S.round;
  document.body.classList.toggle('quietload', fresh);
  if (fresh) { lastRound = S.round; setTimeout(() => document.body.classList.remove('quietload'), 600); }
  drawBoard(); drawCards(); paintMarks();
  document.body.classList.toggle('busy', S.phase === 'shuffling');
  $('people').textContent = S.players;
  const host = S.me.host, over = S.called.length >= S.max - S.min + 1;
  $('host').hidden = !host; $('btnHost').hidden = host;
  $('btnDraw').disabled = S.phase !== 'idle' || Boolean(S.claim) || over;
  $('btnAuto').setAttribute('aria-pressed', S.auto); $('btnAuto').disabled = over;
  $('interval').textContent = `${S.interval} s`;
  $('slower').disabled = S.interval <= S.limits.intervalLow; $('faster').disabled = S.interval >= S.limits.intervalHigh;
  document.querySelectorAll('[data-shout]').forEach((b) => { b.disabled = !S.canShout[b.dataset.shout]; });
  const started = S.called.length > 0 || S.phase !== 'idle';
  $('btnCards').hidden = started && S.me.cards.length > 0;
  $('btnCards').textContent = S.me.cards.length ? 'Cambiar cartones' : 'Pedir cartones';
  $('claim').hidden = !S.claim;
  if (S.claim) $('claimText').textContent = `${S.claim.name} canta ${S.claim.kind === 'line' ? 'línea' : 'bingo'}`;
  $('claimButtons').hidden = !host;
  $('winNew').hidden = !host || !S.winners.bingo.length;
  if (scene) {
    const key = `${S.round}|${S.min}|${S.max}|${S.called.length}`;
    if (key !== ballsKey) {
      ballsKey = key;
      const used = new Set(S.called), rest = [];
      for (let n = S.min; n <= S.max; n++) if (!used.has(n)) rest.push(n);
      scene.setBalls(rest, S.max - S.min + 1, S.min);
      if (refill) { scene.pour(1700); scene.whirl(2200); refill = false; }
    }
    scene.setAuto(S.auto);
  }
  status();
}

/* ---------- lo que pasa en directo ---------- */
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
function clearShow() { timers.forEach(clearTimeout); timers = []; flying = null; $('splash').hidden = true; }
const names = (who) => who.map((w) => w.name).join(' y ');

const on = {
  state(m) {
    S = m;
    nextAt = m.nextIn === null ? null : performance.now() + m.nextIn;
    nextSpan = m.nextIn === null ? 1 : Math.max(m.nextIn, nextSpan);
    // Al volver a entrar a mitad de partida se conservan los cartones que ya tenías.
    const begun = m.called.length > 0 || m.phase !== 'idle';
    if (wantCards !== null && wantCards !== m.me.cards.length && (!begun || !m.me.cards.length)) tell('cards', { count: wantCards });
    wantCards = null;
    render();
  },
  shuffle({ ms, first, next }) {
    hideWin(); clearShow();
    if (first) {
      splash('¡Empieza la partida!', 1900);
      sfx.start();
      voice.phrase('¡Empieza la partida! ¡Suerte a todos!', 'empieza');
      for (const n of [3, 2, 1]) {
        later(ms - n * 1000, () => splash(n, 950, true));
        later(Math.max(0, ms - n * 1000 - sfx.lag() * 1000), () => sfx.count(n === 1)); // el sonido se pide antes: tarda en oírse
      }
    }
    sfx.shuffle(ms); scene?.shuffle(ms);
    // La tele ya sabe qué bola va a salir: la pinta a mitad del barajado
    if (next !== undefined) later(Math.min(900, ms * 0.3), () => scene?.prepare?.(next));
  },
  ball({ n }) {
    clearShow();
    flying = n;
    if (!tele) cellOf(n)?.scrollIntoView({ block: 'nearest' });
    sfx.reveal(T.exit / 1000);
    sfx.whoosh((T.exit + T.grow + T.hold) / 1000);
    sfx.land(LAND / 1000);
    scene?.reveal(n, () => target(n));
    later(Math.max(0, T.exit + T.grow * 0.75 - voice.delay()), () => voice.number(n));
    later(LAND, () => {
      flying = null;
      if (!S) return;
      paintMarks();
      if (S.me.cards.flat(2).includes(n)) sfx.hit();
      const c = cellOf(n);
      if (visible(c)) { const p = target(n); scene?.burst(p.x, p.y, 14, [colorOf(n, S.min), '#fff3da']); scene?.shock(p.x, p.y, p.r, p.r * 3.2, 550); }
    });
  },
  win({ kind, who }) {
    const mine = who.some((w) => w.pid === S?.me.pid), bingo = kind === 'bingo';
    $('winKind').textContent = bingo ? '¡Bingo!' : '¡Línea!';
    $('winWho').textContent = mine && who.length === 1 ? `¡Es ${bingo ? 'tuyo' : 'tuya'}!` : names(who);
    $('winNew').hidden = !bingo || !S?.me.host;
    $('win').hidden = false;
    bingo ? sfx.bingo() : sfx.line();
    scene?.celebrate(bingo ? 9000 : 2500);
    setTimeout(() => voice.phrase(`¡${bingo ? 'Bingo' : 'Línea'} para ${names(who)}!`, bingo ? 'bingo' : 'linea'), bingo ? 2900 : 1200);
    clearTimeout(winTimer);
    if (!bingo) winTimer = setTimeout(hideWin, 5500);
  },
  shout({ kind, name }) {
    if (S?.phase === 'shuffling') { sfx.stopShuffle(); scene?.cancel(); }
    sfx.alert();
    setTimeout(() => voice.phrase(`¡${name} canta ${kind === 'line' ? 'línea' : 'bingo'}!`, kind === 'line' ? 'linea' : 'bingo'), 500);
  },
  rejected({ kind, name }) { sfx.nope(); notice(kind === 'line' ? `La línea de ${name} no era correcta. ¡Seguimos!` : `El bingo de ${name} no era correcto. ¡Seguimos!`); },
  new() {
    clearShow(); hideWin(); sfx.stopShuffle(); voice.stop(); scene?.cancel();
    emptyBoard();
    splash('Partida nueva', 1700);
    sfx.pour(1.8);
    refill = true;
  },
  refill() { refill = true; },
  halt() { clearShow(); sfx.stopShuffle(); voice.stop(); scene?.cancel(); },
  notice({ text }) { notice(text); },
  pin({ ok, error }) {
    if (ok) { $('dlgPin').close(); $('pinForm').reset(); notice('Ahora diriges la partida.'); }
    $('pinError').textContent = error || '';
  },
};
// Las bolas del tablero se caen al recoger la partida.
function emptyBoard() {
  if (calm) return;
  for (const b of $('board').querySelectorAll('.ball')) {
    const r = b.getBoundingClientRect();
    if (!r.width) continue;
    const c = b.cloneNode(true);
    c.classList.add('falling');
    c.style.cssText += `;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    document.body.append(c);
    const x = (Math.random() - 0.5) * 160;
    c.animate([
      { transform: 'none', easing: 'ease-out' },
      { transform: `translate(${x * 0.3}px,-${20 + Math.random() * 40}px) rotate(${x}deg)`, offset: 0.25, easing: 'cubic-bezier(.5,0,1,.6)' },
      { transform: `translate(${x}px,${innerHeight - r.top + 60}px) rotate(${x * 5}deg)` },
    ], { duration: 900 + Math.random() * 500, delay: Math.random() * 250, fill: 'both' }).onfinish = () => c.remove();
  }
}
let splashTimer = null;
function splash(text, ms, big) {
  const s = el('span', big ? 'num' : '', text);
  s.style.setProperty('--t', `${ms}ms`);
  $('splash').replaceChildren(s); $('splash').hidden = false;
  clearTimeout(splashTimer); splashTimer = setTimeout(() => { $('splash').hidden = true; }, ms);
}
let winTimer = null, noticeTimer = null;
function hideWin() { clearTimeout(winTimer); $('win').hidden = true; }
function notice(text) {
  $('notice').textContent = text; $('notice').hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 3500);
}

/* ---------- conexión ---------- */
const tell = (t, data = {}) => { if (ws?.readyState === 1) ws.send(JSON.stringify({ t, ...data })); };
let token = store.get('token', '');
if (!/^[a-f0-9]{32}$/.test(token)) {
  token = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  store.set('token', token);
}
function connect() {
  // La app de la tele lleva la partida dentro
  if (window.bingoLocal) { ws ??= window.bingoLocal(({ t, ...m }) => on[t]?.(m)); return; }
  const url = new URL('ws', location.href.replace(/[^/]*([?#].*)?$/, ''));
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const sock = ws = new WebSocket(url);
  sock.onopen = () => { retry = 0; document.body.classList.remove('offline'); tell('join', { token, name: $('name').value }); };
  sock.onmessage = (e) => { const { t, ...m } = JSON.parse(e.data); on[t]?.(m); };
  sock.onclose = () => {
    document.body.classList.add('offline');
    $('people').textContent = 'Sin conexión, reconectando…';
    setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
  };
}

/* ---------- entrada ---------- */
$('name').value = store.get('name', '');
$('joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (joined) return;
  joined = true;
  store.set('name', $('name').value);
  wantCards = Number(new FormData(e.target).get('n'));
  sfx.unlock(); // el navegador solo permite sonido tras un toque
  sfx.tap();
  if (!tele) voice.phrase('¡Bienvenidos al bingo!', 'hola');
  $('door').classList.add('bye');
  $('app').inert = false; $('app').removeAttribute('data-wait');
  document.body.classList.add('intro');
  scene?.moveTo($('stage'), calm ? 0 : 1300); scene?.whirl(2200);
  if (!tele) sfx.pour(1.4);
  setTimeout(() => { $('door').hidden = true; }, 450);
  setTimeout(() => document.body.classList.remove('intro'), 2600);
  connect();
  keepAwake();
});
// En la app de la tele se puede terminar y volver a la portada
window.bingoPortada = () => {
  joined = false; clearShow(); hideWin(); sfx.stopShuffle(); voice.stop(); scene?.cancel();
  $('door').hidden = false; $('door').classList.remove('bye'); $('app').inert = true; $('app').dataset.wait = '';
  scene?.moveTo($('doorStage'), calm ? 0 : 900); scene?.whirl(1500);
};
// Mantiene la pantalla encendida durante la partida (el navegador lo exige por HTTPS).
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* no disponible */ } }
document.addEventListener('visibilitychange', () => { if (joined && !document.hidden) { sfx.unlock(); keepAwake(); } });
addEventListener('pointerdown', () => { if (joined) sfx.unlock(); });

/* ---------- controles ---------- */
$('btnDraw').onclick = () => tell('draw');
$('btnAuto').onclick = () => tell('auto', { on: !S.auto });
const bump = (d) => () => tell('auto', { on: S.auto, interval: S.interval + d });
$('slower').onclick = bump(-1); $('faster').onclick = bump(1);
$('last').onclick = () => { const n = landed().at(-1); if (n !== undefined) voice.number(n); };
$('claimOk').onclick = () => tell('judge', { ok: true });
$('claimNo').onclick = () => tell('judge', { ok: false });
$('winClose').onclick = hideWin;
document.querySelectorAll('[data-shout]').forEach((b) => { b.onclick = () => tell('shout', { kind: b.dataset.shout }); });
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('[data-to]').forEach((b) => {
  b.onclick = () => {
    $('main').dataset.tab = b.dataset.to;
    document.querySelectorAll('[data-to]').forEach((x) => x.setAttribute('aria-selected', x === b));
  };
});
$('btnFull').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
if (!document.documentElement.requestFullscreen) $('btnFull').hidden = true;
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && joined && !e.repeat && S?.me.host && !document.querySelector('dialog[open]') && !e.target.closest('button,input,select')) { e.preventDefault(); tell('draw'); }
});

function openNew() {
  hideWin();
  $('max').value = S.max;
  $('newForm').elements.min.value = String(S.min);
  $('newWarn').textContent = S.called.length ? 'La partida actual se cierra y todos reciben cartones nuevos.' : 'Todos los que tengan cartón reciben uno nuevo.';
  $('dlgNew').returnValue = ''; $('dlgNew').showModal();
}
$('btnNew').onclick = openNew; $('winNew').onclick = openNew;
$('maxChips').onclick = (e) => { if (e.target.matches('button')) $('max').value = e.target.textContent; };
$('newForm').onsubmit = () => tell('new', { max: Number($('max').value), min: Number($('newForm').elements.min.value) });

$('btnHost').onclick = () => { $('pinError').textContent = ''; $('dlgPin').showModal(); };
$('pinForm').onsubmit = (e) => { e.preventDefault(); tell('pin', { pin: $('pin').value }); };

$('pick2').innerHTML = $('pick').innerHTML.replaceAll('name="n"', 'name="k"');
$('btnCards').onclick = () => {
  $('cardsForm').elements.k.value = String(S.me.cards.length || 1);
  $('dlgCards').showModal();
};
$('cardsForm').onsubmit = () => tell('cards', { count: Number($('cardsForm').elements.k.value) });

/* ---------- sonido y voz ---------- */
Object.assign(voice.opts, store.get('voice', {}));
$('volFx').value = store.get('fx', 0.8); sfx.setVolume(Number($('volFx').value));
$('voiceOn').checked = voice.opts.on; $('volVoice').value = voice.opts.volume; $('nick').checked = voice.opts.nick;
$('volFx').oninput = () => { sfx.setVolume(Number($('volFx').value)); store.set('fx', Number($('volFx').value)); };
$('volFx').onchange = () => sfx.tap();
const saveVoice = () => {
  Object.assign(voice.opts, { on: $('voiceOn').checked, volume: Number($('volVoice').value), nick: $('nick').checked, voice: $('voiceSel').value });
  store.set('voice', voice.opts);
  if (!voice.opts.on) voice.stop();
};
for (const id of ['voiceOn', 'volVoice', 'nick', 'voiceSel']) $(id).onchange = saveVoice;
$('voiceTest').onclick = () => { saveVoice(); voice.number(22); };
$('btnSound').onclick = () => $('dlgSound').showModal();
voice.init(() => {
  const list = voice.voices();
  $('voiceSel').replaceChildren(...(list.length ? list.map((v) => new Option(`${v.name} (${v.lang})`, v.voiceURI)) : [new Option('Voz del servidor', '')]));
  $('voiceSel').disabled = !list.length;
  if (list.some((v) => v.voiceURI === voice.opts.voice)) $('voiceSel').value = voice.opts.voice;
});

if (tele) connect(); // la partida va dentro: el tablero se monta ya, detrás de la portada
start3d();
if (tele) sfx.setExtraLag(store.get('retardo', 0));
window.bingoRetardo = (ms) => { store.set('retardo', ms / 1000); sfx.setExtraLag(ms / 1000); };
window.bingoAudio = () => ({ lag: sfx.lag(), extra: store.get('retardo', 0) * 1000, base: sfx.context()?.baseLatency, out: sfx.context()?.outputLatency, rate: sfx.context()?.sampleRate });
