// Bingo en la tele: la partida corre aquí mismo, siempre en automático y sin jugadores conectados.
import { Game } from '../../server/game.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props) => Object.assign(document.createElement(tag), props);
window.bingoTele = true;
document.body.classList.add('tele');
let saved; try { saved = JSON.parse(localStorage.getItem('bingo.partida')) ?? undefined; } catch { /* primera vez */ }
const game = new Game({ saved: saved && { ...saved, players: [] } });
const tv = game.join('tele', 'Tele');
let show = null; let starting = null;
try { localStorage.setItem('bingo.name', '"Tele"'); } catch { /* sin memoria */ }

/* ---------- la pantalla habla con la partida como si fuera el servidor ---------- */
const state = () => show?.({ t: 'state', ...game.view(tv), me: { pid: tv.pid, name: tv.name, cards: [], host: true } });
let pending = false;
game.on('change', () => {
  try { localStorage.setItem('bingo.partida', JSON.stringify(game.save())); } catch { /* sin espacio */ }
  if (pending) return;
  pending = true; queueMicrotask(() => { pending = false; state(); paint(); });
});
for (const ev of ['shuffle', 'ball', 'new']) game.on(ev, (d) => show?.({ t: ev, ...d }));
window.bingoLocal = (cb) => {
  show = cb; state();
  return { readyState: 1, send(text) {
    const m = JSON.parse(text);
    if (m.t === 'auto') game.setAuto(m.on, m.interval);
    if (m.t === 'new') { game.reset({ min: m.min, max: m.max }); go(2600); }
  } };
};
function go(ms) { clearTimeout(starting); starting = setTimeout(() => { starting = null; game.setAuto(true); }, ms); paint(); }

/* ---------- portada y botones ---------- */
const form = $('joinForm');
form.querySelectorAll('label, fieldset, #name').forEach((e) => { e.hidden = true; });
$('name').required = false;
const playing = game.called.length > 0 && !game.finished;
const enter = form.querySelector('.primary'); enter.textContent = playing ? 'Seguir la partida' : 'Empezar';
const again = make('button', { type: 'button', textContent: 'Partida nueva', hidden: !playing });
again.onclick = () => { game.reset(); form.requestSubmit(); };
form.append(again, make('p', { className: 'hint', textContent: playing ? `Han salido ${game.called.length} bolas.` : 'Las bolas salen solas. Jugad con cartones de papel.' }),
  make('p', { className: 'hint', textContent: 'Con OK paras y sigues, por ejemplo para comprobar una línea.' }));
if (game.finished) game.reset();
form.addEventListener('submit', () => go(2900));

const main = make('button', { id: 'btnMain', className: 'primary' });
$('host').prepend(main);
main.onclick = () => {
  if (game.finished) return $('btnNew').click();
  if (starting) { clearTimeout(starting); starting = null; return paint(); }
  return game.setAuto(!game.auto);
};
function paint() { main.textContent = game.finished ? 'Otra partida' : game.auto || starting ? 'Pausar' : game.called.length ? 'Seguir' : 'Empezar'; }
paint();

const mark = () => { for (const b of $('maxChips').children) b.classList.toggle('on', b.textContent === $('max').value); };
$('maxChips').addEventListener('click', () => setTimeout(mark));
$('btnNew').addEventListener('click', () => window.bingoFuera());
new MutationObserver(() => {
  if (!$('dlgNew').open) return;
  $('newWarn').textContent = game.called.length ? 'La partida actual se termina.' : 'Elige con cuántas bolas jugáis.';
  mark(); ($('maxChips').querySelector('.on') ?? $('newForm').querySelector('.primary')).focus();
}).observe($('dlgNew'), { attributes: true, attributeFilter: ['open'] });

/* ---------- mando ---------- */
const KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const box = (e) => { const r = (e.type === 'radio' ? e.closest('label') : e).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
const layer = () => document.querySelector('dialog[open]') ?? ($('door').hidden || $('door').classList.contains('bye') ? $('app') : $('door'));
const choices = () => [...layer().querySelectorAll('button, input, select')].filter((e) => !e.disabled && !e.closest('[hidden], .last') && box(e).w > 0);
const first = () => (layer() === $('app') ? main : layer().querySelector('.primary'))?.focus();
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
// Atrás: cierra la ventana abierta; si no hay, para la partida; y con la partida parada, sale
window.bingoAtras = () => {
  const d = document.querySelector('dialog[open]');
  if (d) { d.close(); return true; }
  if (!game.auto && !starting) return false;
  clearTimeout(starting); starting = null; game.setAuto(false); paint(); return true;
};
window.bingoFuera = () => { clearTimeout(starting); starting = null; game.setAuto(false); paint(); };

// Tamaño de las casillas en píxeles, calculado una vez: medirlas con CSS a cada cambio costaba 200 ms en la tele
const sizes = () => { const c = $('board').firstElementChild; if (c?.clientWidth) document.documentElement.style.setProperty('--casilla', `${Math.min(c.clientWidth, c.clientHeight)}px`); };
new ResizeObserver(sizes).observe($('board'));
new MutationObserver(sizes).observe($('board'), { childList: true });
