// Bingo en la tele: la partida corre aquí mismo, en automático. Los móviles entran con el QR y cogen sus cartones;
// quien prefiera papel, también puede jugar.
import QR from 'qrcode';
import { INTERVALS, RANGES } from './rangos.js';
import { Sala } from './sala.js';
import { BETS, euros } from './bote.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
window.bingoTele = true;
document.body.classList.add('tele');
let saved; try { saved = JSON.parse(localStorage.getItem('bingo.sala')) ?? undefined; } catch { /* primera vez */ }
try { localStorage.setItem('bingo.name', '"Tele"'); } catch { /* sin memoria */ }
const red = window.BingoRed; // los móviles, a través de Java
let sala;
try { sala = new Sala({ saved, send: (id, text) => red?.envia(id, text) }); }
catch { sala = new Sala({ send: (id, text) => red?.envia(id, text) }); } // lo guardado no sirve: se empieza de cero
const game = sala.game;
let show = null;

/* ---------- la pantalla habla con la partida como si fuera el servidor ---------- */
const me = { pid: 'tele', name: 'Tele', cards: [], host: true };
const state = () => show?.({ t: 'state', ...game.view(me) });
let saving = null;
const keep = () => { saving = null; try { localStorage.setItem('bingo.sala', JSON.stringify(sala.save())); } catch { /* sin espacio */ } };
sala.on('change', () => { saving ??= setTimeout(keep, 500); state(); paint(); });
for (const ev of ['ball', 'win', 'shout', 'rejected', 'halt']) sala.on(ev, (d) => show?.({ t: ev, ...d }));
sala.on('shuffle', (d) => show?.({ t: 'shuffle', ...d, next: game.next }));
window.bingoLocal = (cb) => {
  show = cb; state();
  return { readyState: 1, send(text) {
    const m = JSON.parse(text);
    if (m.t === 'auto') sala.configure({ interval: m.interval });
    if (m.t === 'judge') game.judge(m.ok);
  } };
};

/* ---------- sala de espera ---------- */
const form = $('joinForm');
$('name').required = false; form.hidden = true;
const enter = make('button', { type: 'button', id: 'btnEnter', className: 'primary' });
const again = make('button', { type: 'button', textContent: 'Partida nueva' });
const setup = make('button', { type: 'button', textContent: 'Ajustes' });
// Terminar la tanda reparte el bote y no tiene vuelta atrás: se pide dos veces
function settler(props) {
  const b = make('button', { type: 'button', textContent: 'Terminar la tanda', hidden: true, ...props });
  const calm = () => { delete b.dataset.sure; b.textContent = 'Terminar la tanda'; };
  b.onclick = (e) => { e.stopPropagation(); if (b.dataset.sure === undefined) { b.dataset.sure = ''; b.textContent = '¿Seguro? Pulsa otra vez'; setTimeout(calm, 4000); return; } calm(); sala.settle(); };
  return b;
}
const settle = settler(), settleWin = settler({ id: 'winSettle' });
$('winNew').after(settleWin);
const lead = make('p', { className: 'lead' }), crowd = make('ul', { className: 'crowd' }), code = make('div', { className: 'qr' });
const pool = make('p', { className: 'pool', hidden: true }, make('b'), make('span'));
const place = make('p', { className: 'place' }), sum = make('p', { className: 'sum' });
const lobby = make('div', { className: 'lobby', id: 'lobby' },
  make('div', { className: 'welcome' }, form.querySelector('.marquee'), lead),
  $('doorStage'), crowd,
  make('aside', { className: 'ticket' }, code, place, sum, pool, enter, make('div', { className: 'pair' }, again, settle, setup)));
$('door').append(lobby);
enter.onclick = () => sala.begin();
again.onclick = () => sala.again();
sala.on('begin', () => { closeAll(); form.requestSubmit(); });
sala.on('espera', () => { closeAll(); if (show && $('door').hidden) window.bingoPortada(); show?.({ t: 'refill' }); setTimeout(() => enter.focus(), 50); });

let address = null;
function drawCode(box, size) {
  if (!address) { box.replaceChildren(make('p', { textContent: address === null ? 'Preparando la sala…' : 'La tele no está conectada al wifi. Sin él no pueden entrar móviles, pero sí jugar con cartones de papel.' })); return; }
  const { modules } = QR.create(address, { errorCorrectionLevel: 'M' }), n = modules.size;
  const c = make('canvas', { width: (n + 4) * size, height: (n + 4) * size }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#1b1410';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) g.fillRect((x + 2) * size, (y + 2) * size, size, size);
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Código QR de ${address}`);
  box.replaceChildren(c);
}
window.redDireccion = (url) => { if (url === address) return; address = url; drawCode(code, 12); paint(); };
window.redAbre = (id) => sala.open(id);
window.redOye = (id, text) => sala.hear(id, text);
window.redCierra = (id) => sala.shut(id);

const SEATS = 8;
let crowdKey = '', seatsKey = '', known = new Set();
function person(p) {
  const li = make('li', { className: `${p.on ? '' : 'off'}${known.has(p.pid) ? '' : ' fresh'}` },
    make('i', { textContent: p.cards || '' }), make('span', { textContent: p.name }));
  li.style.setProperty('--c', p.color);
  return li;
}
function paintLobby(people) {
  const key = JSON.stringify([people.map((p) => [p.pid, p.name, p.cards, p.on, p.host]), sala.begun]);
  if (key !== crowdKey) {
    crowdKey = key;
    const more = people.length - SEATS;
    crowd.replaceChildren(...people.slice(0, more > 0 ? SEATS - 1 : SEATS).map(person), ...(more > 0 ? [make('li', { className: 'more', textContent: `y ${more + 1} más` })] : []));
    known = new Set(people.map((p) => p.pid));
  }
  const host = people.find((p) => p.host), cards = people.reduce((n, p) => n + p.cards, 0);
  text(lead, sala.begun ? `Hay una partida a medias, con ${plural(game.called.length, 'bola', 'bolas')} fuera.`
    : host ? `Cuando estéis todos, ${host.name} empieza desde su móvil. También vale el mando.`
    : address ? 'Escanea el código con el móvil y coge tus cartones.' : 'Preparad los cartones de papel.');
  text(place, address ? address.replace('http://', '') : '');
  text(sum, [people.length ? `${plural(people.length, 'jugador', 'jugadores')}, ${plural(cards, 'cartón', 'cartones')}` : '', `Bolas del ${game.min} al ${game.max}, cada ${game.interval} s`, sala.bote.bet ? `${euros(sala.bote.bet)} por cartón` : '', people.length ? (game.marks === 'manual' ? 'Cada uno sella sus cartones' : 'Los cartones se sellan solos') : ''].filter(Boolean).join('\n'));
  text(enter, sala.begun ? 'Seguir la partida' : people.length ? 'Empezar' : 'Jugar con cartones de papel');
  again.hidden = !sala.begun; setup.hidden = sala.begun; settle.hidden = sala.begun || !sala.canSettle;
  lobby.classList.toggle('dinero', sala.bote.bet > 0);
  pool.hidden = !sala.bote.bet; text(pool.firstChild, euros(sala.pot)); text(pool.lastChild, sala.games ? `en el bote, ${plural(sala.games, 'partida', 'partidas')}` : 'en el bote');
}
const text = (e, t) => { if (e.textContent !== t) e.textContent = t; };

/* ---------- durante la partida ---------- */
const main = make('button', { id: 'btnMain', className: 'primary' });
$('host').prepend(main);
const pot = make('p', { className: 'count pot', hidden: true }, make('b'), ' en el bote');
document.querySelector('header .count.out').after(pot);
main.onclick = () => (sala.over ? sala.again() : sala.running ? sala.pause() : sala.resume());
const seats = make('ul', { className: 'seats', id: 'seats', hidden: true });
$('right').append(seats);
// Quién está más cerca del premio. Cambia una vez por bola, cuando ya ha caído en el tablero
function paintSeats(people) {
  const list = people.filter((p) => p.left !== null).sort((a, b) => a.left - b.left);
  const key = JSON.stringify(list.map((p) => [p.pid, p.left, p.on]));
  if (key === seatsKey) return;
  seatsKey = key;
  seats.hidden = !list.length;
  const top = list.length > 5 ? 4 : 5;
  seats.replaceChildren(...list.slice(0, top).map((p) => {
    const li = make('li', { className: `${p.on ? '' : 'off'}${p.left === 1 ? ' hot' : ''}` }, make('span', { textContent: p.name }), make('b', { textContent: p.left }));
    li.style.setProperty('--c', p.color); return li;
  }), ...(list.length > top ? [make('li', { className: 'more', textContent: `y ${list.length - top} más` })] : []));
  seats.prepend(make('li', { className: 'what', textContent: game.winners.bingo.length ? 'Les faltaban' : game.winners.line.length ? 'Faltan para bingo' : 'Faltan para línea' }));
}
function paint() {
  const people = sala.roster();
  paintLobby(people);
  if (game.phase !== 'reveal') paintSeats(people);
  pot.hidden = !sala.bote.bet; text(pot.firstChild, euros(sala.pot)); settleWin.hidden = !(sala.over && sala.canSettle);
  text(main, sala.over ? 'Otra partida' : sala.running ? 'Pausar' : begunOr('Seguir', 'Empezar'));
  $('win').classList.toggle('brief', !sala.over); // la línea se celebra y se quita sola
  $('claimButtons').hidden = Boolean(game.claim?.check);
  $('claim').classList.toggle('check', Boolean(game.claim?.check));
}
const begunOr = (a, b) => (game.called.length ? a : b);
// Tras el bingo, el botón vuelve a la sala de espera con la misma gente
$('win').addEventListener('click', (e) => { if (e.target.id === 'winNew') { e.stopPropagation(); sala.again(); } }, true);
$('winNew').textContent = 'Otra partida'; $('winClose').textContent = 'Ver el tablero';

/* ---------- ajustes de la partida ---------- */
const rules = make('dialog', { id: 'dlgRules' });
const GROUPS = [
  ['marks', '¿Quién sella los cartones?', [['auto', 'Se sellan solos'], ['manual', 'Cada uno los suyos']]],
  ['max', 'Última bola', RANGES.map((n) => [n, n])],
  ['min', 'Primera bola', [[0, 0], [1, 1]]],
  ['interval', 'Segundos entre bolas', INTERVALS.map((n) => [n, n])],
  ['bet', 'Apuesta por cartón', BETS.map((n) => [n, n ? euros(n).replace(' cént.', ' c') : 'Sin dinero'])],
];
rules.append(make('h2', { textContent: 'Ajustes de la partida' }), ...GROUPS.map(([key, title, list]) => {
  const row = make('div', { className: 'seg2' }, ...list.map(([value, label]) => {
    const b = make('button', { type: 'button', textContent: label });
    b.dataset.key = key; b.dataset.value = value;
    b.onclick = () => { sala.configure({ [key]: value }); marked(); };
    return b;
  }));
  return make('section', {}, make('h3', { textContent: title }), row);
}), make('p', { className: 'note' }), make('menu', {}, make('button', { type: 'button', className: 'primary', textContent: 'Hecho', onclick: () => rules.close() })));
function marked() {
  for (const b of rules.querySelectorAll('[data-key=bet]')) b.disabled = sala.bote.games > 0;
  for (const b of rules.querySelectorAll('[data-key]')) b.classList.toggle('on', String({ bet: sala.bote.bet, marks: game.marks, max: game.max, min: game.min, interval: game.interval }[b.dataset.key]) === b.dataset.value);
  rules.querySelector('.note').textContent = sala.bote.games ? 'La apuesta no cambia hasta terminar la tanda.' : sala.bote.bet ? `Todos ponen ${euros(sala.bote.bet)} por cartón. El bote se acumula y se reparte al terminar la tanda: 80 % según bingos y 20 % según líneas.` : game.marks === 'manual' ? 'Cada jugador toca sus números en el móvil y canta línea o bingo. La tele comprueba si es verdad.' : 'El móvil sella los números según salen y el premio se canta solo.';
}
document.body.append(rules);
setup.onclick = () => { marked(); rules.showModal(); rules.querySelector('.on')?.focus(); };
/* ---------- cuentas de la tanda ---------- */
const bills = make('dialog', { id: 'dlgCuentas' });
document.body.append(bills);
function openBills({ pot: total, games, people }) {
  const shown = people.slice(0, people.length > 8 ? 7 : 8), rest = people.length - shown.length;
  bills.replaceChildren(make('h2', { textContent: `${euros(total)} a repartir` }), make('p', { textContent: `${plural(games, 'partida', 'partidas')}. 80 % según bingos y 20 % según líneas.` }),
    make('table', {}, make('thead', {}, make('tr', {}, ...['', 'Puso', 'Cobra'].map((t) => make('th', { textContent: t })))),
      make('tbody', {}, ...shown.map((p) => make('tr', { className: p.won ? 'gana' : '' }, make('td', { textContent: p.name }), make('td', { textContent: euros(p.paid) }), make('td', { textContent: euros(p.won) }))))),
    ...(rest ? [make('p', { textContent: `Y ${rest} más: cada uno lo ve en su móvil.` })] : []),
    make('menu', {}, make('button', { type: 'button', className: 'primary', textContent: 'Hecho', onclick: () => bills.close() })));
  bills.showModal(); bills.querySelector('.primary').focus();
}
// Después de que la sala de espera haya vuelto a su sitio
sala.on('cuentas', (c) => setTimeout(() => openBills(c), 120));
const closeAll = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());

/* ---------- mando ---------- */
const KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const box = (e) => { const r = (e.type === 'radio' ? e.closest('label') : e).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
const layer = () => document.querySelector('dialog[open]') ?? (!$('win').hidden && sala.over ? $('win') : !$('claim').hidden && !$('claimButtons').hidden ? $('claim') : $('door').hidden || $('door').classList.contains('bye') ? $('app') : $('door'));
const choices = () => [...layer().querySelectorAll('button, input, select')].filter((e) => !e.disabled && !e.closest('[hidden], .last') && box(e).w > 0);
// Solo entre lo que se ve: la portada lleva escondido el formulario de la versión web, con su propio botón principal
const first = () => { const all = choices(); (layer() === $('app') ? main : all.find((e) => e.classList.contains('primary')) ?? all[0])?.focus(); };
function move(dir) {
  const all = choices(); const from = document.activeElement;
  if (!all.includes(from)) return first();
  const a = box(from); const flat = dir === 'left' || dir === 'right'; const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = null; let least = Infinity;
  for (const e of all) {
    if (e === from) continue;
    const b = box(e); const ahead = (flat ? b.x - a.x : b.y - a.y) * sign; const aside = Math.abs(flat ? b.y - a.y : b.x - a.x);
    if (ahead < 4 || (flat && aside > (a.h + b.h) / 3)) continue;
    const far = ahead * 3 + aside; if (far < least - 1) { least = far; best = e; }
  }
  return best?.focus();
}
addEventListener('keydown', (e) => {
  const dir = KEYS[e.keyCode]; const on = document.activeElement;
  if (dir) {
    const side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    if (side && on.type === 'range') return; // las barras se mueven con izquierda y derecha
    e.preventDefault(); e.stopPropagation();
    if (side && on.tagName === 'SELECT') {
      on.selectedIndex = (on.selectedIndex + side + on.length) % on.length; on.dispatchEvent(new Event('change')); $('voiceTest').click(); return;
    }
    move(dir);
  } else if (e.keyCode === 13 || e.keyCode === 23) {
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    if (!choices().includes(on)) first(); else if (on.tagName !== 'SELECT' && on.type !== 'range') on.click();
  } else if (e.code === 'Space') e.stopPropagation();
}, true);
// Al cerrarse una ventana o la portada, el mando vuelve al botón principal
setInterval(() => {
  const on = document.activeElement;
  if (on !== document.body && !on.disabled && layer().contains(on) && !on.closest('[hidden]')) return;
  if (!choices().includes(document.activeElement)) first(); }, 400);
/* ---------- menú ---------- */
const menu = make('dialog', { id: 'dlgMenu' });
menu.append(make('h2', { textContent: 'Menú' }));
let resume = false;
const option = (label, run, cls = '') => { const b = make('button', { type: 'button', textContent: label, className: cls }); b.onclick = run; menu.append(b); return b; };
const close = () => { menu.close(); if (resume) sala.resume(300); };
option('Seguir jugando', close, 'primary');
const invite = make('dialog', { id: 'dlgInvite' });
const inviteCode = make('div', { className: 'qr' }), inviteText = make('p');
invite.append(make('h2', { textContent: 'Entrar con el móvil' }), inviteCode, inviteText, make('menu', {}, make('button', { type: 'button', className: 'primary', textContent: 'Volver', onclick: () => { invite.close(); openMenu(true); } })));
document.body.append(invite);
option('QR para entrar o volver', () => {
  menu.close(); drawCode(inviteCode, 10);
  inviteText.textContent = address ? `${address.replace('http://', '')}. Con el mismo móvil se recuperan los cartones.` : '';
  invite.showModal(); invite.querySelector('.primary').focus();
});
option('Sonido y voz', () => { menu.close(); $('btnSound').click(); });
const end = option('Terminar la partida', () => {
  if (end.dataset.sure === undefined && game.called.length) { end.dataset.sure = ''; end.textContent = '¿Seguro? Pulsa otra vez'; return; }
  sala.again();
});
option('Salir del bingo', () => window.BingoApp?.salir());
document.body.append(menu);
function openMenu(back) {
  if (back !== true) { resume = sala.running; sala.pause(); }
  delete end.dataset.sure; end.textContent = 'Terminar la partida';
  menu.showModal(); menu.querySelector('.primary').focus();
}
const btnMenu = make('button', { id: 'btnMenu', className: 'quiet', textContent: 'Menú' });
btnMenu.onclick = openMenu; $('host').append(btnMenu);
// Atrás: en la sala de espera sale; jugando abre el menú; en una ventana, la cierra
window.bingoAtras = () => {
  const d = document.querySelector('dialog[open]');
  if (d === menu) { close(); return true; }
  if (d === invite) { invite.close(); openMenu(true); return true; }
  if (d) { d.close(); return true; }
  if (layer() === $('door')) return false;
  openMenu(); return true;
};
window.bingoFuera = () => { sala.pause(); clearTimeout(saving); keep(); };

/* ---------- ajuste fino del sonido ---------- */
const late = make('input', { type: 'range', min: -300, max: 500, step: 25, id: 'retardo' });
const lateText = make('label', { htmlFor: 'retardo' });
const lateShow = () => { lateText.textContent = `Adelantar el sonido: ${late.value > 0 ? '+' : ''}${late.value} ms`; };
late.oninput = () => { lateShow(); window.bingoRetardo(Number(late.value)); };
$('voiceSel').after(lateText, late);
$('btnSound').addEventListener('click', () => { late.value = window.bingoAudio().extra; lateShow(); });

// Tamaño de las casillas en píxeles, calculado una vez: medirlas con CSS a cada cambio costaba 200 ms en la tele
const sizes = () => { const c = $('board').firstElementChild; if (c?.clientWidth) document.documentElement.style.setProperty('--casilla', `${Math.min(c.clientWidth, c.clientHeight)}px`); };
new ResizeObserver(sizes).observe($('board'));
new MutationObserver(sizes).observe($('board'), { childList: true });

paint(); drawCode(code, 12);
red?.lista();
