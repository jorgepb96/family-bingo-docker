// El dinero de una tanda: todos ponen lo mismo por cartón, todo va a un solo bote y se reparte al terminar.
// Siempre en céntimos enteros: con decimales se pierden céntimos por el camino.
export const BETS = [0, 5, 10, 20, 50, 100, 200, 500];
export const MAX_BET = 10000;
const LINE = 0.2; // del bote, para las líneas; el resto, para los bingos

export const euros = (c) => (c > 0 && c < 100 ? `${c} cént.` : `${(c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',')} €`);
export const validBet = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_BET;

// Reparte un total entero según unos pesos, sin que sobre ni falte un céntimo
export function share(total, weights) {
  const all = weights.reduce((a, b) => a + b, 0);
  if (!all) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / all), out = exact.map((x) => Math.floor(x + 1e-9));
  const order = exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, left = total - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k % order.length][1]]++;
  return out;
}

export class Bote {
  constructor(saved) { this.bet = 0; this.clear(); if (saved && validBet(saved.bet)) Object.assign(this, saved); }
  clear() { this.games = 0; this.pot = 0; this.who = {}; }
  save() { return { bet: this.bet, games: this.games, pot: this.pot, who: this.who }; }
  // Una partida acabada. players: [{ token, name, tickets, line, bingo }]; quien empata se lleva su parte del premio
  add(players) {
    if (!this.bet || !players.some((p) => p.tickets)) return;
    this.games++;
    const ties = { line: 0, bingo: 0 };
    for (const p of players) if (p.tickets) for (const k of ['line', 'bingo']) if (p[k]) ties[k]++;
    for (const p of players) {
      if (!p.tickets) continue;
      const w = this.who[p.token] ??= { name: p.name, paid: 0, line: 0, bingo: 0 };
      w.name = p.name; w.paid += p.tickets * this.bet; this.pot += p.tickets * this.bet;
      for (const k of ['line', 'bingo']) if (p[k]) w[k] += 1 / ties[k];
    }
  }
  settle() {
    const list = Object.values(this.who), sum = (k) => list.reduce((n, w) => n + w[k], 0);
    const lines = sum('line'), bingos = sum('bingo');
    // Si en toda la tanda no hubo línea (o bingo), su parte va al otro premio. Si no hubo nada, cada uno recupera lo suyo
    const forLines = !lines ? 0 : !bingos ? this.pot : Math.round(this.pot * LINE);
    const a = share(forLines, list.map((w) => w.line)), b = share(this.pot - forLines, list.map((w) => (lines || bingos ? w.bingo : w.paid)));
    return { pot: this.pot, games: this.games, people: list.map((w, i) => ({ name: w.name, paid: w.paid, won: a[i] + b[i] })).sort((x, y) => y.won - y.paid - (x.won - x.paid)) };
  }
}
