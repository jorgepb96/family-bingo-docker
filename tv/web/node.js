// Lo poco de Node que usa la partida, para el navegador de la tele
export class EventEmitter {
  #all = {};
  on(ev, fn) { (this.#all[ev] ??= []).push(fn); return this; }
  emit(ev, d) { for (const fn of this.#all[ev] ?? []) fn(d); }
}
export function randomInt(max) {
  const top = Math.floor(2 ** 32 / max) * max; const one = new Uint32Array(1);
  do crypto.getRandomValues(one); while (one[0] >= top); // sin sesgo
  return one[0] % max;
}
export const randomBytes = (n) => ({ toString: () => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('') });
