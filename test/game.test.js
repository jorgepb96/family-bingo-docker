import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { makeCard, cardStatus } from '../server/cards.js';
import { Game, REVEAL_MS, FIRST_MS } from '../server/game.js';

test('los cartones siempre tienen 15 números, 5 por fila y columnas ordenadas', () => {
  for (const [min, max] of [[0, 90], [1, 90], [1, 15], [0, 15], [1, 30], [0, 200], [1, 75]]) {
    for (let i = 0; i < 300; i++) {
      const c = makeCard(min, max);
      const nums = c.flat().filter((n) => n !== null);
      assert.equal(new Set(nums).size, 15);
      assert.ok(nums.every((n) => n >= min && n <= max));
      for (const row of c) assert.equal(row.filter((n) => n !== null).length, 5);
      for (let k = 0; k < 9; k++) {
        const col = c.map((r) => r[k]).filter((n) => n !== null);
        assert.ok(col.length >= 1);
        assert.deepEqual(col, [...col].sort((a, b) => a - b));
      }
    }
  }
});

test('detecta línea y bingo', () => {
  const c = makeCard(1, 90);
  const row = c[1].filter((n) => n !== null);
  assert.deepEqual(cardStatus(c, row.slice(1)), { line: false, bingo: false });
  assert.deepEqual(cardStatus(c, row), { line: true, bingo: false });
  assert.deepEqual(cardStatus(c, c.flat()), { line: true, bingo: true });
});

const withClock = (fn) => () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try { fn(mock.timers); } finally { mock.timers.reset(); }
};

test('en automático salen todas las bolas sin repetir y luego para', withClock((clock) => {
  const g = new Game({ min: 0, max: 90, interval: 7 });
  g.setAuto(true);
  for (let i = 0; i < 95; i++) { clock.tick(g.shuffleMs); clock.tick(REVEAL_MS); clock.tick(7000); }
  assert.equal(g.called.length, 91);
  assert.equal(new Set(g.called).size, 91);
  assert.equal(g.auto, false);
  assert.equal(g.draw(), false);
}));

test('respeta el intervalo entre bolas', withClock((clock) => {
  const g = new Game({ interval: 20 });
  const at = [];
  g.on('ball', () => at.push(Date.now()));
  g.setAuto(true);
  for (let i = 0; i < 700; i++) clock.tick(100);
  assert.ok(at.length >= 3);
  assert.equal(at[1] - at[0], 20000);
  assert.equal(at[2] - at[1], 20000);
}));

test('no se puede sacar dos bolas a la vez', withClock((clock) => {
  const g = new Game();
  assert.equal(g.draw(), true);
  assert.equal(g.draw(), false);
  clock.tick(FIRST_MS);
  assert.equal(g.draw(), false);
  clock.tick(REVEAL_MS);
  assert.equal(g.called.length, 1);
  assert.equal(g.draw(), true);
}));

test('premia una línea y un bingo, y el bingo detiene el automático', withClock((clock) => {
  const g = new Game({ min: 1, max: 15, interval: 7 });
  const wins = [];
  g.on('win', (w) => wins.push(w.kind));
  g.setCards(g.join('a', 'Pepa'), 1);
  g.setAuto(true);
  for (let i = 0; i < 40; i++) { clock.tick(g.shuffleMs); clock.tick(REVEAL_MS); clock.tick(15000); }
  assert.deepEqual(wins, ['line', 'bingo']);
  assert.equal(g.winners.bingo[0].name, 'Pepa');
}));

test('cantar en papel detiene la partida hasta que se decide', withClock((clock) => {
  const g = new Game({ interval: 7 });
  const p = g.join('a', 'Luis');
  g.setAuto(true);
  clock.tick(g.shuffleMs);
  assert.equal(g.shout(p, 'line'), true);
  clock.tick(REVEAL_MS); clock.tick(60000);
  assert.equal(g.called.length, 1);
  g.judge(false);
  clock.tick(7000); clock.tick(7000);
  assert.equal(g.called.length, 2);
  assert.equal(g.winners.line.length, 0);
}));

test('con la partida empezada no se cambian cartones, y al reiniciar se reparten nuevos', withClock((clock) => {
  const g = new Game();
  const p = g.join('a', 'Ana'); p.sockets = 1;
  g.setCards(p, 2);
  const before = JSON.stringify(p.cards);
  g.draw(); clock.tick(FIRST_MS); clock.tick(REVEAL_MS);
  assert.equal(g.setCards(p, 3), false);
  g.reset({ min: 1, max: 40 });
  assert.equal(p.cards.length, 2);
  assert.notEqual(JSON.stringify(p.cards), before);
  assert.ok(p.cards.flat(2).every((n) => n === null || (n >= 1 && n <= 40)));
}));

test('la partida guardada se recupera igual', () => {
  const g = new Game({ max: 50 });
  g.setCards(g.join('a', 'Ana'), 1);
  g.called = [3, 7];
  const back = new Game({ saved: JSON.parse(JSON.stringify(g.save())) });
  assert.deepEqual(back.save(), g.save());
});

test('papel y digital comparten premio con la misma bola, pero no con la siguiente', withClock((clock) => {
  clock.tick(1);
  const g = new Game({ min: 1, max: 15 });
  g.setCards(g.join('a', 'Digital'), 1);
  const paper = g.join('b', 'Papel'), late = g.join('c', 'Tarde');
  while (!g.winners.line.length) { const ms = g.shuffleMs; g.draw(); clock.tick(ms); clock.tick(REVEAL_MS); }
  assert.equal(g.shout(paper, 'line'), true);
  g.judge(true);
  assert.deepEqual(g.winners.line.map((w) => w.name), ['Digital', 'Papel']);
  g.draw(); clock.tick(3000); clock.tick(REVEAL_MS);
  assert.equal(g.shout(late, 'line'), false);
}));

test('cantar mientras se baraja anula esa bola, y al seguir se vuelve a barajar', withClock((clock) => {
  const g = new Game({ interval: 7 });
  const p = g.join('a', 'Luis');
  g.setAuto(true);
  clock.tick(FIRST_MS); clock.tick(REVEAL_MS); clock.tick(100);
  assert.equal(g.phase, 'shuffling');
  assert.equal(g.shout(p, 'line'), true);
  clock.tick(60000);
  assert.equal(g.called.length, 1);
  g.judge(false);
  clock.tick(3000); clock.tick(g.shuffleMs);
  assert.equal(g.called.length, 2);
}));
