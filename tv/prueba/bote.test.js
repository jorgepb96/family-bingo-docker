import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Bote, euros, share } from '../web/bote.js';
import { Sala } from '../web/sala.js';

const sum = (list, k) => list.reduce((n, p) => n + p[k], 0);
function room(saved) {
  const inbox = [];
  const sala = new Sala({ saved, send: (id, t) => inbox.push([id, JSON.parse(t)]) });
  const phone = (id, name, count) => {
    sala.open(id); const say = (t, d) => sala.hear(id, JSON.stringify({ t, ...d }));
    const join = () => say('join', { token: String(id).repeat(32).slice(0, 32), name, count }); join();
    return { id, say, join, last: () => inbox.filter(([i, m]) => i === id && m.t === 'state').at(-1)[1] };
  };
  return { sala, phone };
}
const clock = (fn) => async () => { mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 }); try { await fn(mock.timers); } finally { mock.timers.reset(); } };
const until = (t, done) => { for (let i = 0; i < 20000 && !done(); i++) t.tick(100); assert.ok(done(), 'no ha llegado'); };
const tick = () => new Promise((r) => setImmediate(r));

test('los céntimos cuadran siempre y se escriben como en España', () => {
  assert.deepEqual(share(100, [1, 1, 1]), [34, 33, 33]); assert.equal(share(7, [3, 1, 2]).reduce((a, b) => a + b), 7); assert.deepEqual(share(5, [0, 0]), [0, 0]);
  assert.deepEqual([0, 5, 50, 100, 150, 1205].map(euros), ['0 €', '5 cént.', '50 cént.', '1 €', '1,50 €', '12,05 €']);
});

test('el bote entero se reparte al final: 80 % según bingos y 20 % según líneas', () => {
  const b = new Bote(); b.bet = 50;
  const game = (line, bingo) => b.add(['ana', 'luis', 'pilar'].map((token, i) => ({ token, name: token, tickets: i + 1, line: line.includes(token), bingo: bingo.includes(token) })));
  game(['ana'], ['luis']); game(['ana'], ['ana', 'luis']); // el segundo bingo, a medias
  const r = b.settle(), of = (n) => r.people.find((p) => p.name === n);
  assert.equal(r.pot, 600); assert.equal(r.games, 2);
  assert.deepEqual(of('ana'), { name: 'ana', paid: 100, won: 120 + 120 }); assert.deepEqual(of('luis'), { name: 'luis', paid: 200, won: 360 }); assert.deepEqual(of('pilar'), { name: 'pilar', paid: 300, won: 0 });
  assert.equal(sum(r.people, 'won'), sum(r.people, 'paid'));
});

test('sin premios se devuelve lo puesto, y sin líneas va todo al bingo', () => {
  const b = new Bote(); b.bet = 10; b.add([{ token: 'a', name: 'A', tickets: 1 }, { token: 'b', name: 'B', tickets: 3 }]);
  assert.ok(b.settle().people.every((p) => p.won === p.paid));
  b.add([{ token: 'a', name: 'A', tickets: 1, bingo: true }, { token: 'b', name: 'B', tickets: 3 }]);
  assert.equal(b.settle().people.find((p) => p.name === 'A').won, 80);
});

test('apuesta apagada de serie, igual para todos y fija durante la tanda', clock(async (t) => {
  const { sala, phone } = room(); const ana = phone(1, 'Ana', 2), luis = phone(2, 'Luis', 1), pilar = phone(3, 'Pilar', 0);
  await tick(); assert.equal(ana.last().bet, 0); assert.equal(ana.last().pot, 0);
  luis.say('set', { bet: 100 }); assert.equal(sala.bote.bet, 0); // solo quien dirige
  for (const bad of [-5, 1.5, '50', 1e9, null]) { ana.say('set', { bet: bad }); assert.equal(sala.bote.bet, 0); }
  ana.say('set', { bet: 20, max: 30, interval: 8 }); await tick();
  assert.equal(luis.last().bet, 20); assert.equal(ana.last().stake, 40); assert.equal(pilar.last().stake, 20); assert.equal(sala.pot, 0);
  ana.say('settle'); assert.equal(sala.cuentas, null); // aún no hay nada que repartir
  ana.say('start'); assert.equal(sala.pot, 80);
  until(t, () => sala.game.called.length > 1); ana.say('settle'); assert.equal(sala.cuentas, null); ana.say('set', { bet: 50 }); assert.equal(sala.bote.bet, 20);
  until(t, () => sala.over); assert.equal(sala.pot, 80); assert.equal(sala.games, 1);
  ana.say('again'); assert.equal(sala.pot, 80); ana.say('set', { bet: 50 }); assert.equal(sala.bote.bet, 20); // la tanda sigue
  ana.say('start'); assert.equal(sala.pot, 160); until(t, () => sala.over);
  ana.say('settle'); await tick();
  const c = luis.last().cuentas; assert.equal(c.pot, 160); assert.equal(c.games, 2); assert.equal(sum(c.people, 'won'), 160); assert.equal(sum(c.people, 'paid'), 160);
  assert.ok(!JSON.stringify(c).includes('1'.repeat(32))); // la ficha de nadie sale de la tele
  assert.equal(sala.pot, 0); assert.equal(sala.stage, 'espera'); ana.say('set', { bet: 0 }); assert.equal(sala.bote.bet, 0);
  ana.say('start'); assert.equal(sala.cuentas, null);
}));

test('una partida cortada no cobra; quien se va o llega tarde, lo justo; y todo se guarda', clock(async (t) => {
  const { sala, phone } = room(); const ana = phone(1, 'Ana', 1), luis = phone(2, 'Luis', 2);
  ana.say('set', { bet: 100, max: 90, interval: 8 }); ana.say('start'); until(t, () => sala.game.called.length === 2); sala.again(); assert.equal(sala.pot, 0);
  ana.say('start'); until(t, () => sala.game.called.length === 2);
  luis.say('leave'); assert.equal(sala.pot, 300); luis.join(); assert.equal(sala.pot, 300); luis.say('leave'); // vuelve y no paga doble
  until(t, () => sala.game.called.length > 6); phone(3, 'Tarde', 4); phone(4, 'Papel', 0); assert.equal(sala.pot, 300);
  until(t, () => sala.over);
  const back = room(JSON.parse(JSON.stringify(sala.save()))).sala; // la tele se apaga con la partida recién ganada
  assert.equal(back.pot, 300); assert.equal(back.bote.games, 1); back.settle();
  assert.deepEqual(back.cuentas.people.map((p) => [p.name, p.paid, p.won]), [['Ana', 100, 300], ['Luis', 200, 0]]);
}));
