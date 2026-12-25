// Cartones al estilo español: 3 filas x 9 columnas, 15 números, 5 por fila.
import { randomInt } from 'node:crypto';

const ROWS = 3, COLS = 9, PER_ROW = 5;

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Reparte los números en 9 columnas. Con 90 bolas usa las decenas de siempre.
export function bands(min, max) {
  const out = Array.from({ length: COLS }, () => []);
  const total = max - min + 1;
  for (let n = min; n <= max; n++) {
    const col = max === 90 ? Math.min(COLS - 1, Math.floor(n / 10)) : Math.floor(((n - min) * COLS) / total);
    out[col].push(n);
  }
  return out;
}

export function makeCard(min, max) {
  const cols = bands(min, max);
  const counts = cols.map(() => 1);
  let left = ROWS * PER_ROW - COLS;
  while (left > 0) {
    const open = counts.map((c, i) => i).filter((i) => counts[i] < Math.min(ROWS, cols[i].length));
    counts[open[randomInt(open.length)]]++;
    left--;
  }
  const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const room = Array(ROWS).fill(PER_ROW);
  // Primero las columnas más llenas y siempre en las filas con más hueco: así salen 5 exactos por fila.
  const order = shuffled(counts.map((_, i) => i)).sort((a, b) => counts[b] - counts[a]);
  for (const c of order) {
    const rows = shuffled([0, 1, 2]).sort((a, b) => room[b] - room[a]).slice(0, counts[c]).sort();
    const nums = shuffled(cols[c]).slice(0, counts[c]).sort((a, b) => a - b);
    rows.forEach((r, i) => { grid[r][c] = nums[i]; room[r]--; });
  }
  return grid;
}

export function cardStatus(card, called) {
  const has = called instanceof Set ? called : new Set(called);
  const full = card.map((row) => row.every((n) => n === null || has.has(n)));
  return { line: full.some(Boolean), bingo: full.every(Boolean) };
}
