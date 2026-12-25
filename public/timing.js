// Momentos de la animación de cada bola, en milisegundos. La suma coincide con REVEAL_MS del servidor.
export const T = { exit: 700, grow: 900, hold: 2500, fly: 800 };
export const LAND = T.exit + T.grow + T.hold + T.fly; // 4900

// Colores de las bolas: uno por cada fila del tablero.
export const COLORS = ['#e23d2a', '#f2a71b', '#179a8e', '#e8628f', '#2f62c9', '#ee6c1f', '#4c9a3a', '#8a3fa0', '#2a9fd0', '#b5432f'];
export const colorOf = (n, min) => COLORS[Math.floor((n - min) / 10) % COLORS.length];
// Subraya los números que se confunden al girar la bola (6 y 9, 68 y 89...).
export const ambiguous = (n) => /^[0689]*[69][0689]*$/.test(String(n));
