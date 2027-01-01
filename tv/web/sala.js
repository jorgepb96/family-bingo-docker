// La sala de la tele: quién está, qué cartones tiene y quién dirige. No sabe nada de pantallas ni de red:
// recibe textos de los móviles y devuelve textos. La partida en sí es la misma de siempre (server/game.js).
import { EventEmitter } from 'node:events';
import { Game, LIMITS } from '../../server/game.js';
import { COLORS } from '../../public/timing.js';
import { Bote, validBet } from './bote.js';

export const LATE = 5; // con más bolas fuera, quien llega espera a la siguiente partida
const KEEP_MS = 15 * 60000; // un móvil bloqueado entre partidas no pierde su sitio
const MAX_PEOPLE = 40;
const START_MS = 1500; // el bombo llega a su sitio antes de que empiece la cuenta atrás

export class Sala extends EventEmitter {
  constructor({ saved, send }) {
    super();
    this.game = new Game({ firstMs: 3600, keepMs: KEEP_MS, saved: saved?.partida });
    this.send = (id, m) => send(id, JSON.stringify(m));
    this.links = new Map(); // conexión -> jugador (o null si aún no ha entrado)
    this.stage = 'espera';
    this.starting = null;
    this.bote = new Bote(saved?.bote);
    this.cuentas = saved?.cuentas ?? null; // el reparto de la última tanda, a la vista hasta que se vuelve a jugar
    this.late = new Set(saved?.late); // llegaron con la partida avanzada: esta no la pagan
    this.gone = saved?.gone ?? {}; // se fueron a media partida: lo suyo se queda en el bote
    if (this.over) this.again();
    let pending = false;
    this.game.on('change', () => {
      if (pending) return;
      pending = true;
      queueMicrotask(() => { pending = false; this.tellAll(); this.emit('change'); });
    });
    for (const ev of ['shuffle', 'ball', 'win', 'shout', 'rejected', 'new']) this.game.on(ev, (d) => { this.everyone({ t: ev, ...d }); this.emit(ev, d); });
  }

  save() { return { partida: this.game.save(), bote: this.bote.save(), cuentas: this.cuentas, late: [...this.late], gone: this.gone }; }

  /* ---------- la partida ---------- */
  get over() { return (this.game.finished && this.game.phase === 'idle') || this.game.winners.bingo.length > 0; } // la última bola también tiene que caer
  get begun() { return this.game.called.length > 0 || this.game.phase !== 'idle'; }
  get running() { return Boolean(this.game.auto || this.starting); }

  begin() {
    if (this.stage === 'juego') return;
    this.stage = 'juego'; this.cuentas = null;
    this.emit('begin');
    this.resume(START_MS);
  }
  resume(ms = 0) {
    if (this.over) return;
    clearTimeout(this.starting);
    this.starting = setTimeout(() => { this.starting = null; this.game.setAuto(true); }, ms);
    this.game.changed();
  }
  // Parar es inmediato: si estaba barajando, esa bola no sale
  pause() {
    clearTimeout(this.starting); this.starting = null;
    const cut = this.game.halt();
    this.game.setAuto(false);
    if (cut) { this.everyone({ t: 'halt' }); this.emit('halt'); }
  }
  // Vuelve a la sala de espera con la misma gente y cartones nuevos
  again(range = {}) {
    clearTimeout(this.starting); this.starting = null;
    this.stage = 'espera';
    if (this.over) this.bote.add(this.stakes()); // una partida cortada no cuenta: nadie paga
    this.late.clear(); this.gone = {};
    this.game.reset({ ...range, quiet: true });
    for (const p of this.game.players.values()) if (p.cards.length !== (p.want ?? 0)) this.game.setCards(p, p.want);
    this.everyone({ t: 'sala' });
    this.emit('espera');
  }
  /* ---------- el bote ---------- */
  // El papel cuenta como un cartón: la tele no sabe cuántos hay en la mesa
  tickets(p) { return this.late.has(p.pid) ? 0 : p.cards.length || (p.want ? 0 : 1); }
  stakes() {
    const won = (kind, pid) => this.game.winners[kind].some((w) => w.pid === pid);
    const here = [...this.game.players].map(([token, p]) => ({ token, pid: p.pid, name: p.name, tickets: this.tickets(p) }));
    return [...here, ...Object.values(this.gone)].map((p) => ({ ...p, line: won('line', p.pid), bingo: won('bingo', p.pid) }));
  }
  get pot() {
    const now = this.stage === 'juego' || this.begun ? this.stakes().reduce((n, p) => n + p.tickets, 0) * this.bote.bet : 0;
    return this.bote.pot + now;
  }
  get games() { return this.bote.games + (this.bote.bet && this.over ? 1 : 0); }
  // Se reparte entre partida y partida, nunca con una a medias
  get canSettle() { return this.bote.bet > 0 && this.games > 0 && (this.over || !this.begun) && (this.over || this.stage === 'espera'); }
  settle() {
    if (!this.canSettle) return false;
    if (this.over) this.again();
    if (!this.bote.games) return false;
    this.cuentas = this.bote.settle(); this.bote.clear();
    this.game.changed(); this.emit('cuentas', this.cuentas);
    return true;
  }

  configure({ interval, marks, min, max, bet }) {
    if (interval !== undefined) this.game.setAuto(this.game.auto, interval);
    if (this.begun || this.stage !== 'espera') return;
    // Todos ponen lo mismo de principio a fin: la apuesta no cambia hasta terminar la tanda
    if (bet !== undefined && validBet(bet) && !this.bote.games && bet !== this.bote.bet) { this.bote.bet = bet; this.game.changed(); }
    if (marks !== undefined) this.game.setMarks(marks);
    const to = { min: min ?? this.game.min, max: max ?? this.game.max };
    if (Number(to.min) !== this.game.min || Number(to.max) !== this.game.max) this.again(to);
  }

  /* ---------- la gente ---------- */
  get people() { return [...this.game.players.values()]; }
  // Dirige quien llegó primero de los que están; si se va, pasa al siguiente hasta que vuelva
  get host() { return this.people.find((p) => p.sockets > 0) ?? null; }
  // Lo que le falta a cada uno. Mientras la bola vuela no se cuenta: nadie debe enterarse antes de verla
  missing(p) {
    const has = this.game.sealed(p), kind = this.game.winners.line.length ? 'bingo' : 'line';
    if (this.game.phase === 'reveal') has.delete(this.game.called.at(-1));
    let best = Infinity;
    for (const card of p.cards) {
      const rows = card.map((row) => row.filter((n) => n !== null && !has.has(n)).length);
      best = Math.min(best, kind === 'line' ? Math.min(...rows) : rows.reduce((a, b) => a + b));
    }
    return best === Infinity ? null : best;
  }
  roster() {
    const host = this.host;
    return this.people.map((p) => ({ pid: p.pid, name: p.name, color: p.color ?? COLORS[0], cards: p.cards.length, want: p.want ?? 0, on: p.sockets > 0, host: p === host, left: this.missing(p) }));
  }
  kick(pid) {
    for (const [token, p] of this.game.players) {
      if (p.pid !== pid) continue;
      for (const [id, q] of this.links) if (q === p) { this.links.set(id, null); this.send(id, { t: 'fuera' }); }
      if (this.begun && this.tickets(p)) this.gone[token] = { token, pid, name: p.name, tickets: this.tickets(p) };
      this.game.players.delete(token);
      // Si estaba cantando en papel, nadie queda esperando a que se decida
      if (this.game.claim?.pid === pid) this.game.judge(false);
      this.game.changed();
      return true;
    }
    return false;
  }

  /* ---------- lo que llega de los móviles ---------- */
  open(id) { this.links.set(id, null); this.send(id, this.hello()); }
  shut(id) {
    const p = this.links.get(id);
    this.links.delete(id);
    if (!p) return;
    p.sockets = Math.max(0, p.sockets - 1); p.leftAt = Date.now();
    this.game.changed();
  }
  hear(id, text) {
    if (!this.links.has(id)) return;
    let m;
    try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const p = this.links.get(id);
    if (m.t === 'join') { if (!p) this.join(id, m); return; }
    if (!p) return;
    const note = (t) => this.send(id, { t: 'notice', text: t });
    const g = this.game;
    if (m.t === 'cards') {
      if (this.begun && p.cards.length) return note('Con la partida empezada no se pueden cambiar los cartones.');
      this.deal(p, m.count);
    } else if (m.t === 'mark') {
      if (!g.mark(p, m.n)) this.tell(id, p); // el móvil se corrige con lo que diga la tele
    } else if (m.t === 'shout') {
      if (this.stage !== 'juego' || !g.shout(p, m.kind)) note(Date.now() - p.shoutAt < 10000 ? 'Espera unos segundos antes de volver a cantar.' : 'Ahora mismo no se puede cantar.');
    } else if (m.t === 'leave') this.kick(p.pid);
    else if (Object.hasOwn(HOST_ONLY, m.t)) {
      if (p !== this.host) return note('Solo puede hacerlo quien dirige la partida.');
      HOST_ONLY[m.t](this, m);
    }
    return undefined;
  }
  join(id, m) {
    if (typeof m.token !== 'string' || !/^[a-f0-9]{32}$/.test(m.token)) return;
    const known = this.game.players.get(m.token);
    if (!known && this.people.length >= MAX_PEOPLE) { this.send(id, { t: 'notice', text: 'La sala está llena.' }); return; }
    const p = this.game.join(m.token, m.name);
    if (!p) return;
    p.sockets++;
    this.links.set(id, p);
    if (!known) {
      const used = this.people.map((x) => x.color);
      p.color = COLORS.find((c) => !used.includes(c)) ?? COLORS[this.people.length % COLORS.length];
      if (this.gone[m.token]) delete this.gone[m.token]; // se arrepintió y vuelve: no paga dos veces
      if (this.begun && (this.game.called.length > LATE || this.over || this.game.winners.line.length)) this.late.add(p.pid);
      this.deal(p, m.count);
      this.emit('joined', { name: p.name });
    }
    this.game.changed();
  }
  deal(p, count) {
    p.want = Math.min(LIMITS.cards, Math.max(0, Math.round(Number(count)) || 0));
    if (!this.begun || (this.game.called.length <= LATE && !this.over && !this.game.winners.line.length)) this.game.setCards(p, p.want);
    else this.game.changed();
  }

  /* ---------- lo que se les cuenta ---------- */
  everyone(m) { for (const [id, p] of this.links) if (p) this.send(id, m); }
  hello() { return { t: 'hola', playing: this.stage === 'juego', late: this.begun && this.game.called.length > LATE, people: this.people.length, bet: this.bote.bet }; }
  tell(id, p, people = this.roster()) {
    const v = this.game.view(p);
    this.send(id, {
      t: 'state', ...v, stage: this.stage, marks: this.game.marks, running: this.running, over: this.over, begun: this.begun, people,
      bet: this.bote.bet, pot: this.pot, games: this.games, canSettle: this.canSettle, cuentas: this.cuentas, stake: this.tickets(p) * this.bote.bet,
      me: { pid: p.pid, name: p.name, color: p.color, cards: p.cards, marks: p.marks, want: p.want ?? 0, host: p === this.host },
    });
  }
  tellAll() {
    const people = this.roster();
    for (const [id, p] of this.links) if (p) this.tell(id, p, people); else this.send(id, this.hello());
  }
}

const HOST_ONLY = {
  start: (s) => s.begin(),
  pause: (s) => s.pause(),
  resume: (s) => s.resume(),
  again: (s) => { if (s.over || s.stage === 'espera') s.again(); },
  set: (s, m) => s.configure(m),
  settle: (s) => s.settle(),
  judge: (s, m) => { if (!s.game.claim?.check) s.game.judge(m.ok === true); },
  kick: (s, m) => s.kick(m.pid),
};
