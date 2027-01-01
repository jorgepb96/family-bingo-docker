// El móvil: coger cartones, sellarlos y cantar. Manda la tele; aquí solo se pinta lo que dice y se le piden cosas.
import NoSleep from 'nosleep.js';
import { T, LAND, COLORS, colorOf, ambiguous } from '../../public/timing.js';
import { INTERVALS, RANGES } from './rangos.js';
import { BETS, MAX_BET, euros } from './bote.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls = '', text) => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const text = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`bingo.${k}`)) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(`bingo.${k}`, JSON.stringify(v)); } catch (e) { /* modo privado */ } },
};
const buzz = (p) => { try { navigator.vibrate?.(p); } catch (e) { /* no vibra */ } };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const KIND = { line: 'línea', bingo: 'bingo' };

let S = null, ws = null, nextAt = null, nextSpan = 1, retry = 0, alive = 0;
let hidden = null; // la bola que aún no se ha visto en la tele: aquí no se destripa
let flight = [], count = store.get('cartones', 1);
let token = store.get('ficha', '');
if (!/^[a-f0-9]{32}$/.test(token)) { token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('ficha', token); }
let inside = store.get('dentro', false);

/* ---------- red ---------- */
const tell = (t, data) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ t, ...data })); return true; } toast('Sin conexión con la tele.'); return false; };
let again = null;
function connect() {
  clearTimeout(again);
  const sock = ws = new WebSocket(`ws://${location.host}/ws`);
  const giveUp = setTimeout(() => sock.close(), 6000); // un wifi a medias puede dejarlo colgado
  sock.onopen = () => { clearTimeout(giveUp); retry = 0; alive = Date.now(); document.body.classList.remove('down'); if (inside) join(); };
  sock.onmessage = (e) => { alive = Date.now(); const m = JSON.parse(e.data); if (on[m.t]) on[m.t](m); };
  sock.onclose = () => {
    clearTimeout(giveUp);
    if (ws !== sock) return;
    document.body.classList.add('down');
    if (retry > 2) text($('boot'), 'La tele no contesta. Comprueba que el bingo está abierto y que el móvil está en el mismo wifi, sin datos ni VPN.');
    again = setTimeout(connect, Math.min(5000, 400 * 2 ** retry++));
  };
}
const join = () => tell('join', { token, name: store.get('nombre', ''), count });
// Al desbloquear el móvil se vuelve al momento, sin esperar a que el navegador note el corte
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!ws || ws.readyState > 1 || Date.now() - alive > 20000) { retry = 0; const old = ws; ws = null; if (old) old.close(); connect(); }
});

const view = (v) => { if (document.body.dataset.view !== v) { document.body.dataset.view = v; document.querySelector('main').scrollTop = 0; if (v === 'juego') tab('cartones'); } };
const land = () => { flight.forEach(clearTimeout); flight = []; hidden = null; };
const later = (ms, fn) => flight.push(setTimeout(fn, ms));

const on = {
  hola(m) { if (!inside) { view('entrada'); $('late').hidden = !m.late; $('money').hidden = !m.bet; text($('money'), m.bet ? `Se juega con dinero: ${euros(m.bet)} por cartón.` : ''); } },
  state(m) {
    S = m; inside = true; store.set('dentro', true);
    nextAt = m.nextIn === null ? null : performance.now() + m.nextIn;
    nextSpan = m.nextIn === null ? 1 : Math.max(m.nextIn, nextSpan);
    if (m.stage === 'espera') { land(); closeWin(); }
    view(m.stage);
    render();
  },
  fuera() { inside = false; store.set('dentro', false); S = null; land(); closeWin(); view('entrada'); toast('Has salido de la sala.'); },
  sala() { closeWin(); },
  shuffle() { land(); closeWin(); },
  halt() { land(); },
  ball({ n }) {
    land(); hidden = n;
    // La bola se enseña cuando ya se lee en la tele; el cartón automático se sella cuando cae en el tablero
    later(T.exit + T.grow, () => {
      if (!S) return;
      if (S.marks === 'manual') { hidden = null; render(); } else showLast(n);
    });
    if (S && S.marks !== 'manual') later(LAND, () => { hidden = null; if (!S) return; if (mine(n)) buzz(45); render(); });
  },
  shout({ name, kind, pid }) { if (!S || pid !== S.me.pid) toast(`${name} canta ${KIND[kind]}`); },
  rejected({ kind, name, pid }) {
    if (S && pid === S.me.pid) { buzz([90, 60, 90]); toast(S.me.cards.length ? `Todavía no tienes ${KIND[kind]} con los números sellados.` : `No se ha dado por buena. Sigue jugando.`); } else toast(`${name} no tenía ${KIND[kind]}. ¡Seguimos!`);
  },
  win({ kind, who }) {
    const me = S && who.some((w) => w.pid === S.me.pid), names = who.map((w) => w.name).join(' y ');
    if (!me && kind === 'line') { toast(`Línea para ${names}`); return; }
    text($('winKind'), kind === 'bingo' ? '¡Bingo!' : '¡Línea!');
    text($('winWho'), me ? (who.length > 1 ? `Compartido: ${names}` : `¡Es ${kind === 'bingo' ? 'tuyo' : 'tuya'}!`) : `Para ${names}`);
    $('win').querySelectorAll('s').forEach((x) => x.remove());
    if (me) {
      buzz([120, 70, 120, 70, 300]);
      for (let i = 0; i < 26; i++) { const s = el('s'); s.style.cssText = `left:${Math.random() * 100}%;--c:${COLORS[i % COLORS.length]};--t:${2 + Math.random() * 2}s;--w:-${Math.random() * 3}s`; $('win').append(s); }
    }
    $('win').hidden = false;
    clearTimeout(winTimer);
    if (kind === 'line') winTimer = setTimeout(closeWin, 5000);
  },
  notice(m) { toast(m.text); },
};
let winTimer = null, toastTimer = null;
function closeWin() { clearTimeout(winTimer); $('win').hidden = true; }
function toast(t) { text($('toast'), t); $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200); }
const mine = (n) => S.me.cards.some((c) => c.some((r) => r.includes(n)));

/* ---------- pintar ---------- */
function ball(n) {
  const b = el('span', `ball${n > 99 ? ' long' : ''}${ambiguous(n) ? ' under' : ''}`);
  b.style.setProperty('--c', colorOf(n, S.min)); b.append(el('b', '', n));
  return b;
}
const out = () => (hidden === null ? S.called : S.called.filter((n) => n !== hidden));
function showLast(n) { const box = $('last'); if (box.dataset.n === String(n)) return; box.dataset.n = n; box.replaceChildren(...(n === undefined ? [] : [ball(n)])); }

let cardsKey = '', marked = new Set(), boardKey = '', pending = new Set();
function drawCards() {
  const key = JSON.stringify(S.me.cards);
  if (key === cardsKey) return false;
  cardsKey = key; pending = new Set();
  $('cards').dataset.n = S.me.cards.length;
  $('cards').replaceChildren(...S.me.cards.map((card, i) => {
    const c = el('div', 'card'); c.style.setProperty('--c', ['#e23d2a', '#179a8e', '#2f62c9', '#8a3fa0'][i]); c.setAttribute('role', 'group'); c.setAttribute('aria-label', `Cartón ${i + 1}`);
    card.forEach((row, r) => row.forEach((n) => {
      if (n === null) { c.append(el('span', 'void')); return; }
      const b = el('button', '', n); b.type = 'button'; b.dataset.n = n; b.dataset.row = r;
      b.style.cssText = `--x:${(Math.random() * 6 - 3).toFixed(1)}%;--y:${(Math.random() * 6 - 3).toFixed(1)}%;--r:${Math.floor(Math.random() * 360)}deg`; // ningún sello cae igual
      c.append(b);
    }));
    return c;
  }));
  return true;
}
function paintMarks(quiet) {
  const manual = S.marks === 'manual', seen = new Set(out());
  for (const n of S.me.marks) pending.delete(n);
  marked = manual ? new Set([...S.me.marks, ...pending].filter((n) => S.called.includes(n))) : seen;
  for (const c of $('cards').children) {
    const cells = [...c.querySelectorAll('button')];
    for (const b of cells) {
      const hit = marked.has(Number(b.dataset.n));
      if (hit !== b.classList.contains('hit')) { b.classList.toggle('hit', hit); b.classList.toggle('new', hit && !quiet); b.setAttribute('aria-pressed', hit); }
    }
    for (const r of ['0', '1', '2']) { const row = cells.filter((b) => b.dataset.row === r), full = row.every((b) => b.classList.contains('hit')); row.forEach((b) => b.classList.toggle('full', full)); }
  }
}
function missing() {
  let line = 5, bingo = 15;
  for (const card of S.me.cards) {
    const rows = card.map((row) => row.filter((n) => n !== null && !marked.has(n)).length);
    line = Math.min(line, ...rows); bingo = Math.min(bingo, rows.reduce((a, b) => a + b));
  }
  return { line, bingo };
}
function drawBoard() {
  const list = out(), key = `${S.min}|${S.max}|${list}`;
  if (key === boardKey || document.body.dataset.tab !== 'tablero') return;
  boardKey = key;
  const has = new Set(list);
  $('board').replaceChildren(...Array.from({ length: S.max - S.min + 1 }, (_, i) => (has.has(S.min + i) ? ball(S.min + i) : el('span', 'hole', S.min + i))));
}
let crowdKey = '';
function drawCrowd() {
  const key = JSON.stringify([S.people, S.me.host, S.stage]);
  if (key === crowdKey) return;
  crowdKey = key;
  text($('crowdTitle'), plural(S.people.length, 'jugador', 'jugadores'));
  $('crowd').replaceChildren(...S.people.map((p) => {
    const hot = S.stage === 'juego' && p.left === 1, li = el('li', `${p.on ? '' : 'off'}${hot ? ' hot' : ''}`); li.style.setProperty('--c', p.color);
    const name = el('span', '', `${p.name}${p.pid === S.me.pid ? ' (tú)' : ''}`);
    name.append(el('small', '', [p.cards ? plural(p.cards, 'cartón', 'cartones') : p.want ? 'Juega la siguiente' : 'Cartón de papel', p.host ? 'dirige' : '', p.on ? '' : 'sin conexión'].filter(Boolean).join(', ')));
    li.append(el('i', '', p.cards || ''), name);
    if (S.stage === 'juego' && p.left !== null) li.append(el('b', '', p.left ? `Le ${p.left === 1 ? 'falta' : 'faltan'} ${p.left}` : 'Lo tiene'));
    if (S.me.host && p.pid !== S.me.pid && (S.stage === 'espera' || !p.on)) {
      const b = el('button', '', 'Quitar'); b.type = 'button';
      b.onclick = () => { if (b.dataset.sure) tell('kick', { pid: p.pid }); else { b.dataset.sure = 1; b.textContent = '¿Seguro?'; } };
      li.append(b);
    }
    return li;
  }));
}
/* ajustes de quien dirige */
const GROUPS = [['marks', '¿Quién sella los cartones?', [['auto', 'Se sellan solos'], ['manual', 'Cada uno los suyos']]], ['max', 'Última bola', RANGES], ['min', 'Primera bola', [0, 1]], ['interval', 'Segundos entre bolas', INTERVALS], ['bet', 'Apuesta por cartón', BETS.map((n) => [n, n ? euros(n) : 'Sin dinero'])]];
$('rules').append(...GROUPS.map(([key, title, list]) => {
  const box = el('section'), seg = el('div', 'seg'); box.dataset.key = key;
  seg.append(...list.map((x) => { const [v, label] = Array.isArray(x) ? x : [x, x], b = el('button', '', label); b.type = 'button'; b.dataset.v = v; b.onclick = () => tell('set', { [key]: v }); return b; }));
  box.append(el('h3', '', title), seg);
  return box;
}));
function drawRules() {
  $('rules').hidden = !S.me.host;
  for (const box of $('rules').children) {
    box.hidden = box.dataset.key !== 'interval' && (S.stage === 'juego' || S.begun);
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(S[box.dataset.key]) === b.dataset.v);
  }
  $('rules').lastElementChild.querySelectorAll('button').forEach((b) => { b.disabled = S.games > 0; });
  $('other').hidden = !S.me.host || S.stage === 'juego' || S.begun || S.games > 0;
  $('settle').hidden = !S.me.host || !S.canSettle;
  $('pot').hidden = !S.bet;
  if (S.bet) {
    const locked = S.me.host && S.games > 0 && S.stage === 'espera' ? ' La apuesta no cambia hasta terminar la tanda.' : '';
    $('pot').replaceChildren(el('b', '', euros(S.pot)), ` en el bote${S.games ? `, ${plural(S.games, 'partida', 'partidas')}` : ''}. Todos ponen ${euros(S.bet)} por cartón${S.stake ? `; tú, ${euros(S.stake)} por partida` : ''}. Se reparte al terminar la tanda: 80 % según bingos y 20 % según líneas.${locked}`);
  }
  text($('rulesText'), `${S.me.host ? '' : `Bolas del ${S.min} al ${S.max}, cada ${S.interval} segundos. `}${S.marks === 'manual' ? 'Toca cada número en tu cartón cuando salga y canta tú la línea o el bingo.' : 'Tus números se sellan solos y el premio se canta solo.'}`);
}
let billsKey = 'null';
function drawBills() {
  const c = S.stage === 'espera' ? S.cuentas : null, key = JSON.stringify(c);
  if (key === billsKey) return;
  billsKey = key; $('bills').hidden = !c;
  if (!c) return;
  const row = (...x) => { const r = el('tr', x[3] ? 'gana' : ''); r.append(...x.slice(0, 3).map((t) => el('td', '', t))); return r; };
  const table = el('table'); table.append(row('', 'Puso', 'Cobra'), ...c.people.map((p) => row(p.name, euros(p.paid), euros(p.won), p.won > 0)));
  $('bills').replaceChildren(el('h2', '', `${euros(c.pot)} a repartir`), el('p', '', `Cuentas de la tanda, ${plural(c.games, 'partida', 'partidas')}.`), table);
  document.querySelector('main').scrollTop = 0;
}
function status() {
  if (!S || S.stage !== 'juego') return;
  let t, part = 0; const left = nextAt ? Math.max(0, nextAt - performance.now()) : 0;
  if (S.claim) t = `${S.claim.name} canta ${KIND[S.claim.kind]}`;
  else if (S.winners.bingo.length) t = `Bingo de ${S.winners.bingo.map((w) => w.name).join(' y ')}`;
  else if (S.over) t = 'Han salido todas las bolas';
  else if (S.phase === 'shuffling') t = S.called.length ? 'Barajando…' : 'Empieza la partida';
  else if (S.phase === 'reveal') t = '¡Ha salido bola!';
  else if (nextAt) { t = `Siguiente bola en ${Math.ceil(left / 1000)} s`; part = Math.min(1, left / nextSpan); }
  else t = S.running ? 'Preparados…' : 'En pausa';
  text($('status'), t); $('bar').style.transform = `scaleX(${part.toFixed(3)})`;
}
setInterval(status, 200);

const waiting = () => S.stage === 'juego' && !S.me.cards.length && S.me.want > 0;
function render() {
  const playing = S.stage === 'juego', cards = S.me.cards.length, manual = S.marks === 'manual', host = S.people.find((p) => p.host);
  paintMarks(drawCards()); drawBoard(); drawCrowd(); drawRules(); drawBills(); status();
  const list = out();
  if (!(S.phase === 'reveal' && hidden !== null)) showLast(list[list.length - 1]);
  const prev = list.slice(-6, -1).reverse();
  if ($('previous').dataset.k !== String(prev)) { $('previous').dataset.k = prev; $('previous').replaceChildren(...prev.map(ball)); }
  text($('hello'), playing ? '' : `${S.me.name}, ${cards ? (cards === 1 ? 'este es tu cartón' : 'estos son tus cartones') : 'ya estás en la sala'}`);
  text($('helloText'), playing ? '' : S.me.host ? 'Diriges tú: cuando estéis todos, empieza la partida.' : host ? `${host.name} empieza la partida cuando estéis todos.` : '');
  $('paper').hidden = cards > 0;
  text($('paper'), waiting() ? 'La partida ya iba avanzada. Tus cartones te esperan para la siguiente.' : 'Juegas con cartón de papel. Cuando tengas línea o bingo, cántalo aquí y la partida se detiene para comprobarlo.');
  $('swap').hidden = S.begun && cards > 0; $('reroll').hidden = !cards;
  for (const b of $('pick2').children) b.setAttribute('aria-pressed', Number(b.dataset.v) === S.me.want);

  const need = missing(), goal = S.winners.line.length ? 'bingo' : 'line', k = need[goal];
  let msg = '';
  if (playing && cards && !S.over) msg = k === 0 ? (manual ? `¡Tienes ${KIND[goal]}! Cántala`.replace('bingo! Cántala', 'bingo! Cántalo') : '') : `Te ${k === 1 ? 'falta 1 número' : `faltan ${k} números`} para ${KIND[goal]}`;
  if (playing && S.over && !S.me.host && host) msg = `${host.name} puede empezar otra partida.`;
  text($('need'), msg); $('need').classList.toggle('hot', playing && cards > 0 && !S.over && k < 2);
  // Con cartones automáticos no hay nada que cantar: el premio sale solo
  $('shouts').hidden = !playing || S.over || waiting() || (cards > 0 && !manual) || Boolean(S.claim);
  for (const b of $('shouts').children) b.disabled = !S.canShout[b.dataset.shout];
  const judge = S.claim && !S.claim.check && S.me.host;
  $('judge').hidden = !judge; if (judge) text($('judgeText'), `${S.claim.name} canta ${KIND[S.claim.kind]} con cartón de papel. ¿Es correcto?`);
  const go = $('go'); go.hidden = !S.me.host || Boolean(S.claim);
  go.dataset.do = !playing ? 'start' : S.over ? 'again' : S.running ? 'pause' : 'resume';
  text(go, { start: S.begun ? 'Seguir la partida' : 'Empezar la partida', again: 'Otra partida', pause: 'Pausar', resume: 'Seguir' }[go.dataset.do]);
  go.classList.toggle('primary', go.dataset.do !== 'pause');
  $('foot').hidden = ![...$('foot').children].some((e) => !e.hidden && (e.tagName !== 'P' || e.textContent));
}

/* ---------- tocar ---------- */
$('cards').onclick = (e) => {
  const b = e.target.closest('button[data-n]');
  if (!b || !S || S.stage !== 'juego' || S.marks !== 'manual') return;
  const n = Number(b.dataset.n);
  if (b.classList.contains('hit')) return;
  if (!out().includes(n)) { b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope'); toast(`El ${n} no ha salido todavía.`); return; }
  if (!tell('mark', { n })) return;
  pending.add(n); buzz(25); render(); // se sella al instante; la tele lo confirma después
};
document.querySelectorAll('[data-shout]').forEach((b) => { b.onclick = () => tell('shout', { kind: b.dataset.shout }); });
document.querySelectorAll('[data-ok]').forEach((b) => { b.onclick = () => tell('judge', { ok: Boolean(b.dataset.ok) }); });
$('go').onclick = () => tell($('go').dataset.do);
$('winClose').onclick = closeWin;
$('other').onsubmit = (e) => {
  e.preventDefault();
  const typed = $('amount').value.trim().replace(',', '.'), bet = Math.round(Number(typed) * 100);
  if (!/^\d+(\.\d{1,2})?$/.test(typed) || bet > MAX_BET) { toast(`Escribe una cantidad hasta ${euros(MAX_BET)}, por ejemplo 0,25.`); return; }
  document.activeElement.blur(); if (tell('set', { bet })) $('amount').value = '';
};
$('settle').onclick = () => { const b = $('settle'), calm = () => { delete b.dataset.sure; b.textContent = 'Terminar la tanda'; }; if (b.dataset.sure) { calm(); tell('settle'); } else { b.dataset.sure = 1; b.textContent = '¿Seguro? Se reparte el bote'; setTimeout(calm, 4000); } };
$('reroll').onclick = () => tell('cards', { count: S.me.want });
$('leave').onclick = () => { const b = $('leave'); if (b.dataset.sure) { delete b.dataset.sure; b.textContent = 'Salir de la sala'; tell('leave'); } else { b.dataset.sure = 1; b.textContent = '¿Seguro? Pierdes tus cartones'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Salir de la sala'; }, 4000); } };
function tab(name) { document.body.dataset.tab = name; document.querySelectorAll('[data-tab][role]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === name)); document.querySelector('main').scrollTop = 0; if (S) drawBoard(); }
document.querySelectorAll('[data-tab][role]').forEach((b) => { b.onclick = () => tab(b.dataset.tab); });
const picks = (box, act) => box.append(...[1, 2, 3, 4, 0].map((n) => { const b = el('button', '', n || 'Papel'); b.type = 'button'; b.dataset.v = n; b.onclick = () => act(n); return b; }));
const choose = (n) => { count = n; store.set('cartones', n); for (const b of $('pick').children) b.setAttribute('aria-pressed', Number(b.dataset.v) === n); };
picks($('pick'), choose); choose(count);
picks($('pick2'), (n) => { choose(n); tell('cards', { count: n }); });
$('name').value = store.get('nombre', '');
$('entrada').onsubmit = (e) => { e.preventDefault(); store.set('nombre', $('name').value.trim()); document.activeElement.blur(); join(); };

// La pantalla no se apaga a media partida. Necesita un toque previo; si el móvil no lo permite, se juega igual
let awake = null;
document.addEventListener('click', () => { if (awake) return; try { awake = new NoSleep(); Promise.resolve(awake.enable()).catch(() => { awake = null; }); } catch (e) { awake = {}; } });
connect();
