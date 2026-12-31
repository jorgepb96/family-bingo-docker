// Motor de la partida. El servidor manda: todos los navegadores ven lo mismo a la vez.
import { EventEmitter } from 'node:events';
import { randomInt, randomBytes } from 'node:crypto';
import { makeCard, cardStatus } from './cards.js';

export const LIMITS = { maxLow: 15, maxHigh: 200, intervalLow: 7, intervalHigh: 60, cards: 4 };
// Lo que dura la animación de la bola en pantalla (debe coincidir con public/timing.js).
export const REVEAL_MS = 5000;
// La primera bola se hace esperar: presentación y cuenta atrás.
export const FIRST_MS = 5400;
const WIN_PAUSE_MS = 8000;

const clamp = (v, lo, hi, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

export class Game extends EventEmitter {
  constructor({ min = 0, max = 90, interval = 12, saved, firstMs = FIRST_MS } = {}) {
    super();
    this.firstMs = firstMs;
    this.min = Number(min) === 1 ? 1 : 0;
    this.max = clamp(max, LIMITS.maxLow, LIMITS.maxHigh, 90);
    this.interval = clamp(interval, LIMITS.intervalLow, LIMITS.intervalHigh, 12);
    this.round = 1;
    this.called = [];
    this.winners = { line: [], bingo: [] };
    this.wonAt = { line: 0, bingo: 0 }; // con cuántas bolas fuera se dio cada premio
    this.players = new Map(); // token -> jugador
    this.auto = false;
    this.phase = 'idle';
    this.claim = null;
    this.nextAt = 0;
    if (saved) this.restore(saved);
  }

  get total() { return this.max - this.min + 1; }
  get finished() { return this.called.length >= this.total; }

  /* ---------- jugadores ---------- */
  join(token, name) {
    let p = this.players.get(token);
    if (!p) {
      if (this.players.size >= 500) this.prune();
      if (this.players.size >= 500) return null;
      p = { pid: randomBytes(5).toString('hex'), cards: [], host: false, sockets: 0, shoutAt: -Infinity };
      this.players.set(token, p);
    }
    p.name = String(name ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 20) || 'Jugador';
    return p;
  }

  prune() {
    for (const [t, p] of this.players) if (!p.sockets) this.players.delete(t);
  }

  setCards(p, count) {
    const n = clamp(count, 0, LIMITS.cards, 0);
    const started = this.called.length > 0 || this.phase !== 'idle';
    // Con la partida empezada se puede entrar, pero no cambiar cartones.
    if (started && p.cards.length) return false;
    p.cards = Array.from({ length: n }, () => makeCard(this.min, this.max));
    this.changed();
    return true;
  }

  /* ---------- bolas ---------- */
  get shuffleMs() {
    if (!this.called.length) return this.firstMs;
    return this.auto ? Math.min(4000, this.interval * 1000 - REVEAL_MS) : 3000;
  }

  draw() {
    if (this.phase !== 'idle' || this.claim || this.finished) return false;
    this.clearNext();
    this.phase = 'shuffling';
    const ms = this.shuffleMs;
    this.emit('shuffle', { ms, first: !this.called.length });
    this.changed();
    this.timer = setTimeout(() => this.reveal(), ms);
    return true;
  }

  // Deja de barajar: esa bola no llega a salir
  halt() {
    if (this.phase !== 'shuffling') return false;
    clearTimeout(this.timer); this.phase = 'idle';
    return true;
  }

  reveal() {
    const used = new Set(this.called);
    const left = [];
    for (let n = this.min; n <= this.max; n++) if (!used.has(n)) left.push(n);
    const n = left[randomInt(left.length)];
    this.called.push(n);
    this.phase = 'reveal';
    this.emit('ball', { n, order: this.called.length });
    this.changed();
    this.timer = setTimeout(() => this.settle(), REVEAL_MS);
  }

  settle() {
    this.timer = null;
    this.phase = 'idle';
    const won = this.checkCards();
    if (this.finished) this.auto = false;
    this.schedule(won ? WIN_PAUSE_MS : 0);
    this.changed();
  }

  // Premia los cartones digitales. Si varios completan con la misma bola, comparten premio.
  checkCards() {
    const called = new Set(this.called);
    const line = [], bingo = [];
    for (const p of this.players.values()) {
      const st = p.cards.map((c) => cardStatus(c, called));
      if (st.some((s) => s.bingo)) bingo.push({ pid: p.pid, name: p.name });
      if (st.some((s) => s.line)) line.push({ pid: p.pid, name: p.name });
    }
    if (!this.winners.bingo.length && bingo.length) return this.award('bingo', bingo);
    if (!this.winners.bingo.length && !this.winners.line.length && line.length) return this.award('line', line);
    return false;
  }

  award(kind, who) {
    this.winners[kind] = [...this.winners[kind], ...who.filter((w) => !this.winners[kind].some((x) => x.pid === w.pid))];
    this.wonAt[kind] = this.called.length;
    if (kind === 'bingo') this.auto = false;
    this.emit('win', { kind, who });
    return true;
  }

  /* ---------- modo automático ---------- */
  clearNext() { clearTimeout(this.nextTimer); this.nextTimer = null; this.nextAt = 0; }

  schedule(extra = 0) {
    this.clearNext();
    if (!this.auto || this.phase !== 'idle' || this.claim || this.finished) return;
    const wait = Math.max(0, this.interval * 1000 - this.shuffleMs - REVEAL_MS) + extra;
    this.nextAt = Date.now() + wait;
    this.nextTimer = setTimeout(() => this.draw(), wait);
  }

  setAuto(on, interval) {
    const was = this.auto;
    if (interval !== undefined) this.interval = clamp(interval, LIMITS.intervalLow, LIMITS.intervalHigh, this.interval);
    this.auto = Boolean(on) && !this.finished;
    if (this.auto && !was && this.phase === 'idle' && !this.claim) this.draw();
    else if (this.phase === 'idle') this.schedule();
    this.changed();
  }

  /* ---------- cantar línea o bingo con cartón de papel ---------- */
  // Si el premio ya está dado, aún se puede compartir mientras no salga otra bola.
  canShout(kind) {
    if (this.claim || !this.called.length) return false;
    if (this.winners[kind].length) return this.wonAt[kind] === this.called.length;
    return !this.winners.bingo.length;
  }

  shout(p, kind) {
    if (!['line', 'bingo'].includes(kind) || !this.canShout(kind)) return false;
    if (this.winners[kind].some((w) => w.pid === p.pid)) return false;
    if (Date.now() - p.shoutAt < 10000) return false;
    p.shoutAt = Date.now();
    this.claim = { kind, pid: p.pid, name: p.name };
    this.clearNext();
    // Si se estaba barajando, esa bola ya no sale: se vuelve a barajar al seguir.
    this.halt();
    this.emit('shout', this.claim);
    this.changed();
    return true;
  }

  judge(ok) {
    if (!this.claim) return false;
    const { kind, pid, name } = this.claim;
    this.claim = null;
    if (ok) this.award(kind, [{ pid, name }]);
    else this.emit('rejected', { kind, name });
    this.schedule(ok ? WIN_PAUSE_MS : 3000);
    this.changed();
    return true;
  }

  /* ---------- partida nueva ---------- */
  reset({ min = this.min, max = this.max } = {}) {
    clearTimeout(this.timer);
    this.clearNext();
    this.min = Number(min) === 1 ? 1 : 0;
    this.max = clamp(max, LIMITS.maxLow, LIMITS.maxHigh, this.max);
    this.called = [];
    this.winners = { line: [], bingo: [] };
    this.wonAt = { line: 0, bingo: 0 }; // con cuántas bolas fuera se dio cada premio
    this.phase = 'idle';
    this.claim = null;
    this.auto = false;
    this.round++;
    this.prune();
    for (const p of this.players.values()) p.cards = p.cards.map(() => makeCard(this.min, this.max));
    this.emit('new');
    this.changed();
  }

  changed() { this.emit('change'); }

  stop() { clearTimeout(this.timer); this.clearNext(); }

  /* ---------- vistas ---------- */
  view(p) {
    return {
      min: this.min, max: this.max, round: this.round, called: this.called, phase: this.phase,
      auto: this.auto, interval: this.interval, nextIn: this.nextAt ? Math.max(0, this.nextAt - Date.now()) : null,
      winners: this.winners, claim: this.claim,
      canShout: { line: this.canShout('line'), bingo: this.canShout('bingo') },
      players: [...this.players.values()].filter((x) => x.sockets).length,
      limits: LIMITS,
      me: { pid: p.pid, name: p.name, cards: p.cards, host: p.host },
    };
  }

  save() {
    return {
      min: this.min, max: this.max, interval: this.interval, round: this.round, called: this.called, winners: this.winners, wonAt: this.wonAt,
      players: [...this.players].map(([token, { pid, name, cards, host }]) => ({ token, pid, name, cards, host })),
    };
  }

  restore(s) {
    this.min = s.min; this.max = s.max; this.interval = clamp(s.interval, LIMITS.intervalLow, LIMITS.intervalHigh, 12); this.round = s.round;
    this.called = s.called; this.winners = s.winners; this.wonAt = s.wonAt ?? this.wonAt;
    for (const { token, ...p } of s.players) this.players.set(token, { ...p, sockets: 0, shoutAt: -Infinity });
  }
}
