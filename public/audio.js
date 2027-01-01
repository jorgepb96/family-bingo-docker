// Todos los sonidos se generan al vuelo con Web Audio: no hay ficheros que descargar.
// Se programan en el reloj de audio, así suenan bien aunque la pestaña esté en segundo plano.
let ctx, master, dry, hall, clacks = [], noise;
let volume = 0.8;
const light = Boolean(window.bingoTele); // en la tele, eco más corto y menos golpes a la vez: el sonido compite con la imagen

const rnd = (a, b) => a + Math.random() * (b - a);

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = volume;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    master.connect(comp).connect(ctx.destination);
    dry = ctx.createGain(); dry.connect(master);
    hall = ctx.createConvolver(); hall.buffer = impulse(light ? 0.7 : 1.7);
    const wet = ctx.createGain(); wet.gain.value = 0.28;
    dry.connect(hall).connect(wet).connect(master);
    clacks = Array.from({ length: 8 }, clack);
    noise = buffer(2, () => Math.random() * 2 - 1);
  }
  if (ctx.state !== 'running') ctx.resume();
}
export const context = () => ctx;
// Lo que tarda el sonido en oírse desde que se pide. Lo programado se adelanta ese tiempo para que coincida con la imagen.
let extra = 0;
export function setExtraLag(s) { extra = s; }
export const lag = () => (ctx ? Math.min(1, Math.max(0, (ctx.outputLatency || ctx.baseLatency || 0) + extra)) : 0);
const ahead = () => ctx.currentTime - lag();
// Programa muchos golpes poco a poco: crearlos todos de golpe congelaba la imagen
let pumping = [];
function pump(hits, bus) {
  hits.sort((a, b) => a[0] - b[0]);
  const job = { timer: null }; let k = 0;
  const go = () => {
    const main = dry; dry = bus;
    for (; k < hits.length && hits[k][0] < ctx.currentTime + 0.45; k++) if (hits[k][0] > ctx.currentTime - 0.02) hits[k][1](hits[k][0]);
    dry = main;
    job.timer = k < hits.length ? setTimeout(go, 140) : null;
  };
  go(); return job;
}
export function setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.03); }

function buffer(sec, fn) {
  const b = ctx.createBuffer(1, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = fn(i / ctx.sampleRate, i);
  return b;
}
function impulse(sec) {
  const n = light ? 1 : 2, b = ctx.createBuffer(n, sec * ctx.sampleRate, ctx.sampleRate);
  for (let c = 0; c < n; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
  return b;
}
// Golpe seco entre dos bolas de plástico duro.
function clack() {
  const f = [rnd(1500, 2100), rnd(2600, 3400), rnd(4200, 5600)], k = rnd(130, 220);
  return buffer(0.06, (t) => Math.exp(-t * k) * (Math.sin(6.283 * f[0] * t) * 0.6 + Math.sin(6.283 * f[1] * t) * 0.35 + Math.sin(6.283 * f[2] * t) * 0.18 + (Math.random() - 0.5) * 0.25 * Math.exp(-t * 700)));
}
function play(buf, t, gain, { rate = 1, pan = 0, dur, filter } = {}) {
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain;
  let tail = s;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = filter[0]; f.frequency.value = filter[1]; f.Q.value = filter[2] || 1; tail = tail.connect(f); }
  tail = tail.connect(g);
  if (pan && !light && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; tail = tail.connect(p); }
  tail.connect(dry);
  s.start(t, dur ? Math.random() * Math.max(0, buf.duration - dur) : 0, dur);
  return g;
}
function tone(freq, t, dur, gain, type = 'sine', to) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dry); o.start(t); o.stop(t + dur + 0.02);
}
const bell = (f, t, gain = 0.16, dur = 1.1) => { tone(f, t, dur, gain); tone(f * 2.76, t, dur * 0.45, gain * 0.35); tone(f * 5.4, t, dur * 0.2, gain * 0.18); };
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
function brass(m, t, dur, gain = 0.09) {
  const f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(3400, t + 0.06); f.frequency.linearRampToValueAtTime(1500, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  for (const d of [-7, 6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(m); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  f.connect(g).connect(dry);
}

// Las fanfarrias son decenas de osciladores y filtros a la vez: una tele no llega a calcularlos en directo y el sonido
// se corta. Allí se graban durante la portada y luego solo se reproduce una pista.
const taped = {};
export async function tape() {
  if (!ctx || !light || !window.OfflineAudioContext) return;
  const cost = {};
  for (const [name, sec, make] of [['start', 1.3, start], ['line', 2.8, line], ['bingo', 7.6, bingo]]) {
    if (taped[name]) continue;
    const off = new OfflineAudioContext(1, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate), real = ctx, out = dry, t = performance.now();
    ctx = off; dry = off.destination;
    try { make(); } finally { ctx = real; dry = out; }
    taped[name] = await off.startRendering();
    cost[name] = `${Math.round(performance.now() - t)} de ${sec * 1000}`;
  }
  console.info(`BINGO sonidos grabados, ms ${JSON.stringify(cost)}`);
}
function replay(name) {
  if (!taped[name]) return false;
  const s = ctx.createBufferSource(); s.buffer = taped[name]; s.connect(dry); s.start();
  return true;
}

let live = [];
export function stopShuffle() {
  if (!ctx) return;
  for (const g of live) { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); }
  live = [];
  pumping.forEach((j) => clearTimeout(j.timer)); pumping = [];
}
// Bolas chocando dentro del bombo, el giro del metal y un redoble que anuncia la bola.
export function shuffle(ms) {
  if (!ctx) return;
  stopShuffle();
  const t0 = ahead() + 0.02, D = ms / 1000, hits = [];
  const bus = ctx.createGain(); bus.connect(dry); live.push(bus);
  for (let t = 0; t < D;) {
    const ramp = Math.min(1, t / 0.5, 0.35 + (D - t) / 0.5);
    hits.push([t0 + t, (at) => play(clacks[Math.floor(Math.random() * clacks.length)], at, rnd(0.06, 0.34) * ramp, { rate: rnd(0.72, 1.3), pan: rnd(-0.7, 0.7) })]);
    t += -Math.log(1 - Math.random()) / (14 + (light ? 14 : 34) * ramp);
  }
  for (let t = 0; t < D; t += 0.16) hits.push([t0 + t, (at) => play(noise, at, 0.05, { dur: 0.12, filter: ['bandpass', 420 + (Math.round(t / 0.16) % 2) * 160, 3] })]);
  const roll = Math.min(1.5, D * 0.6);
  for (let t = D - roll; t < D; t += 0.043) hits.push([t0 + t, (at) => play(noise, at, 0.02 + 0.12 * ((t - D + roll) / roll) ** 2, { dur: 0.035, filter: ['bandpass', 1900, 0.8] })]);
  pumping.push(pump(hits, bus));
}
// Sale la bola: soplido, «pop» y campanas que suben.
export function reveal(delay) {
  if (!ctx) return;
  stopShuffle();
  const t = Math.max(ahead(), ctx.currentTime - 0.18);
  delay = Math.max(0, delay + ahead() - t);
  play(clacks[1], t + 0.18, 0.5, { rate: 0.6 }); play(clacks[2], t + 0.36, 0.45, { rate: 0.75 }); play(clacks[4], t + 0.54, 0.5, { rate: 0.65 });
  tone(260, t + delay, 0.3, 0.32, 'triangle', 1050);
  play(noise, t + delay, 0.09, { dur: 0.5, filter: ['bandpass', 1300, 0.6] });
  [72, 76, 79, 84].forEach((m, i) => bell(midi(m), t + delay + 0.34 + i * 0.075, 0.15));
}
export function whoosh(delay = 0) {
  if (!ctx) return;
  const t = Math.max(ctx.currentTime, ahead() + delay), f = ctx.createBiquadFilter(), g = ctx.createGain(), s = ctx.createBufferSource();
  s.buffer = noise; f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.6);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.14, t + 0.45); g.gain.linearRampToValueAtTime(0.0001, t + 0.8);
  s.connect(f).connect(g).connect(dry); s.start(t, 0, 0.85);
}
export function land(delay = 0) {
  if (!ctx) return;
  const t = Math.max(ctx.currentTime, ahead() + delay);
  play(clacks[0], t, 0.7, { rate: 0.5 }); tone(170, t, 0.16, 0.3, 'sine', 70); bell(midi(88), t + 0.03, 0.07, 0.5);
}
export function hit() { // el número está en tu cartón
  if (!ctx) return;
  const t = ctx.currentTime + 0.12;
  bell(midi(83), t, 0.12, 0.5); bell(midi(88), t + 0.1, 0.14, 0.8);
}
export function line() {
  if (!ctx || replay('line')) return;
  const t = ctx.currentTime;
  [[67, 0, 0.14], [72, 0.16, 0.14], [76, 0.32, 0.14], [79, 0.48, 0.6]].forEach(([m, d, l]) => { brass(m, t + d, l + 0.05); brass(m - 12, t + d, l + 0.05, 0.06); });
  applause(1.6, 0.5);
}
export function bingo() {
  if (!ctx || replay('bingo')) return;
  const t = ctx.currentTime;
  const seq = [[67, 0, 0.14], [67, 0.16, 0.14], [67, 0.32, 0.14], [72, 0.48, 0.42], [67, 0.94, 0.2], [72, 1.18, 0.2], [76, 1.42, 0.2], [79, 1.66, 1.3]];
  for (const [m, d, l] of seq) { brass(m, t + d, l); brass(m - 5, t + d, l, 0.06); brass(m - 12, t + d, l, 0.07); }
  for (let i = 0; i < 14; i++) bell(midi(84 + [0, 4, 7, 12][i % 4]), t + 1.7 + i * 0.09, 0.07, 0.7);
  applause(6, 1.2);
}
export function alert() { if (ctx) { const t = ctx.currentTime; [0, 0.18, 0.36].forEach((d) => bell(midi(81), t + d, 0.2, 0.5)); } }
export function nope() { if (ctx) { const t = ctx.currentTime; brass(58, t, 0.25, 0.1); brass(52, t + 0.28, 0.6, 0.1); } }
export function tap() { if (ctx) play(clacks[3], ctx.currentTime, 0.25, { rate: 0.9 }); }
// Las mismas palmadas (ruido por un filtro de banda) sumadas a mano en una sola pista: cientos de nodos se reducen a uno
function claps(sec) {
  const rate = ctx.sampleRate, n = noise.getChannelData(0), size = Math.floor(rate * 0.022), b = ctx.createBuffer(1, Math.ceil(sec * rate) + size, rate), d = b.getChannelData(0);
  for (let i = 0; i < sec * 28; i++) {
    const t = Math.random() * sec, gain = rnd(0.02, 0.09) * Math.min(1, t * 3, (sec - t) * 1.2), at = Math.floor(t * rate), from = Math.floor(Math.random() * (n.length - size));
    const w = (6.283185 * rnd(900, 2300)) / rate, a = Math.sin(w) / 3.2, a0 = 1 + a, c1 = (-2 * Math.cos(w)) / a0, c2 = (1 - a) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let k = 0; k < size; k++) { const x = n[from + k], y = (a / a0) * (x - x2) - c1 * y1 - c2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[at + k] += y * gain; }
  }
  return b;
}
function applause(sec, delay) {
  const t0 = ctx.currentTime + delay;
  if (light) { const s = ctx.createBufferSource(); s.buffer = claps(sec); s.connect(dry); s.start(t0); return; }
  for (let i = 0; i < sec * 60; i++) {
    const t = Math.random() * sec;
    play(noise, t0 + t, rnd(0.02, 0.09) * Math.min(1, t * 3, (sec - t) * 1.2), { dur: 0.022, filter: ['bandpass', rnd(900, 2300), 1.6], pan: rnd(-0.9, 0.9) });
  }
}

export function pour(sec = 1.9) { // las bolas caen dentro del bombo
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.05, all = light ? 44 : 80;
  pump(Array.from({ length: all }, (_, i) => [t0 + (i / all) * sec + rnd(0, 0.05), (at) => play(clacks[i % clacks.length], at, rnd(0.08, 0.34), { rate: rnd(0.7, 1.25), pan: rnd(-0.6, 0.6) })]), dry);
  [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => bell(midi(m), t0 + sec * 0.35 + i * 0.13, 0.07, 1.2));
}
export function count(last) { // cuenta atrás: 3, 2, 1
  if (!ctx) return;
  const t = ctx.currentTime;
  bell(midi(last ? 79 : 72), t, 0.24, 0.6); tone(110, t, 0.22, 0.4, 'sine', 55);
}
export function start() {
  if (!ctx || replay('start')) return;
  const t = ctx.currentTime;
  [[60, 0], [64, 0.12], [67, 0.24], [72, 0.36]].forEach(([m, d], i) => { brass(m, t + d, i === 3 ? 0.7 : 0.14); brass(m - 12, t + d, i === 3 ? 0.7 : 0.14, 0.05); });
}
