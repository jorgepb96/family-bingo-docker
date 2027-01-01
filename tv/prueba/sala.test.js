import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Sala, LATE } from '../web/sala.js';

const tick = () => new Promise((r) => queueMicrotask(() => queueMicrotask(r)));
function room(saved) {
  const inbox = new Map();
  const sala = new Sala({ saved, send: (id, t) => { if (!inbox.has(id)) inbox.set(id, []); inbox.get(id).push(JSON.parse(t)); } });
  let ids = 0;
  const phone = (name, count = 1, token = String(ids + 1).repeat(32).slice(0, 32)) => {
    const id = ++ids;
    sala.open(id);
    const say = (t, d) => sala.hear(id, JSON.stringify({ t, ...d }));
    say('join', { token, name, count });
    return { id, token, say, p: sala.links.get(id), got: (t) => (inbox.get(id) ?? []).filter((m) => m.t === t), last: () => inbox.get(id).filter((m) => m.t === 'state').at(-1) };
  };
  return { sala, phone, inbox };
}
const clock = (fn) => async () => { mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 }); try { await fn(mock.timers); } finally { mock.timers.reset(); } };
// Saca bolas hasta que se cumpla la condición
function until(t, done) { for (let i = 0; i < 20000 && !done(); i++) t.tick(100); assert.ok(done(), 'no ha llegado'); }

test('los móviles cogen cartones y dirige el primero que llega', clock(async () => {
  const { sala, phone } = room();
  const ana = phone('Ana', 2), luis = phone('Luis', 4);
  await tick();
  assert.equal(ana.last().me.cards.length, 2); assert.equal(luis.last().me.cards.length, 4);
  assert.equal(ana.last().me.host, true); assert.equal(luis.last().me.host, false);
  assert.notEqual(ana.p.color, luis.p.color);
  luis.say('start'); assert.equal(sala.stage, 'espera'); assert.equal(luis.got('notice').length, 1);
  sala.shut(ana.id); await tick(); assert.equal(luis.last().me.host, true); // si se va, pasa al siguiente
  const back = phone('Ana', 1, ana.token); await tick();
  assert.equal(back.last().me.host, true); assert.deepEqual(back.last().me.cards, ana.last().me.cards); // y al volver lo recupera todo
  back.say('start'); assert.equal(sala.stage, 'juego');
}));

test('en automático se sellan solos y el premio se canta solo', clock(async (t) => {
  const { sala, phone } = room();
  const ana = phone('Ana', 1); ana.say('set', { max: 30, interval: 8 }); ana.say('start');
  until(t, () => sala.over); await tick();
  assert.equal(ana.got('win').at(-1).kind, 'bingo'); assert.equal(sala.running, false);
  ana.say('again'); await tick();
  assert.equal(sala.stage, 'espera'); assert.equal(ana.last().called.length, 0); assert.equal(ana.last().me.cards.length, 1); assert.equal(ana.last().max, 30);
}));

test('a mano solo gana quien sella sus números y canta, y la tele lo comprueba', clock(async (t) => {
  const { sala, phone } = room();
  const ana = phone('Ana', 1), luis = phone('Luis', 1);
  ana.say('set', { marks: 'manual', interval: 12 }); ana.say('start');
  const row = () => ana.p.cards[0].find((r) => r.every((n) => n === null || sala.game.called.includes(n)));
  until(t, () => row()); until(t, () => sala.game.phase === 'idle');
  assert.equal(sala.game.winners.line.length, 0); // nadie ha cantado
  ana.say('shout', { kind: 'line' }); assert.ok(sala.game.claim.check);
  t.tick(2300); assert.equal(ana.got('rejected').length, 1); assert.equal(sala.game.winners.line.length, 0); // la tenía, pero sin sellar
  for (const n of row()) if (n !== null) ana.say('mark', { n });
  const no = ana.p.cards.flat(2).find((n) => n !== null && !sala.game.called.includes(n));
  if (no !== undefined) { ana.say('mark', { n: no }); assert.ok(!ana.p.marks.includes(no)); } // no se sella lo que no ha salido
  t.tick(11000); ana.say('shout', { kind: 'line' }); t.tick(2300);
  assert.deepEqual(sala.game.winners.line.map((w) => w.name), ['Ana']);
  const n = sala.game.called.length; until(t, () => sala.game.called.length > n + 1); // la partida sigue sola
  assert.equal(luis.got('win').length, 1);
}));

test('quien llega tarde espera a la siguiente partida', clock(async (t) => {
  const { sala, phone } = room();
  const ana = phone('Ana', 1); ana.say('start');
  until(t, () => sala.game.called.length > LATE);
  const eva = phone('Eva', 3); await tick();
  assert.equal(eva.last().me.cards.length, 0); assert.equal(eva.last().me.want, 3);
  sala.again(); await tick(); assert.equal(eva.last().me.cards.length, 3);
}));

test('el papel se canta desde el móvil y decide quien dirige', clock(async (t) => {
  const { sala, phone } = room();
  const ana = phone('Ana', 1), paco = phone('Paco', 0); ana.say('set', { marks: 'manual' }); ana.say('start');
  until(t, () => sala.game.called.length === 3 && sala.game.phase === 'idle');
  paco.say('shout', { kind: 'line' }); t.tick(60000); assert.equal(sala.game.called.length, 3); // espera al juez
  paco.say('judge', { ok: true }); assert.ok(sala.game.claim);
  ana.say('judge', { ok: true }); assert.deepEqual(sala.game.winners.line.map((w) => w.name), ['Paco']);
}));

test('quitar a alguien, mensajes absurdos y partida guardada', clock(async (t) => {
  const { sala, phone } = room();
  const ana = phone('Ana', 2), luis = phone('Luis', 1);
  for (const x of ['', 'null', '[]', '{"t":"constructor"}', '{"t":"cards","count":"x"}', '{"t":"set","max":"patata"}', '{"t":"mark","n":{}}']) sala.hear(luis.id, x);
  ana.say('cards', { count: 99 }); assert.equal(ana.p.cards.length, 4);
  ana.say('start'); until(t, () => sala.game.called.length === 2); sala.pause();
  const copy = room(JSON.parse(JSON.stringify(sala.save()))).sala;
  assert.deepEqual(copy.save(), sala.save()); assert.equal(copy.stage, 'espera'); assert.ok(copy.begun);
  ana.say('kick', { pid: luis.p.pid }); assert.equal(luis.got('fuera').length, 1); assert.equal(sala.people.length, 1);
}));

test('mientras la bola vuela, lo que falta no se adelanta', clock(async (t) => {
  const { sala, phone } = room();
  const ana = phone('Ana', 4); ana.say('set', { max: 30 }); ana.say('start');
  let before = null;
  until(t, () => { if (sala.game.phase !== 'reveal') before = sala.missing(ana.p); return sala.game.phase === 'reveal' && sala.game.called.length > 3; });
  assert.equal(sala.missing(ana.p), before);
}));
