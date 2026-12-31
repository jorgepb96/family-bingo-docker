// Lee los números en español con la voz del dispositivo. Si no hay ninguna, usa la del servidor.
import { context, lag } from './audio.js';

const synth = window.speechSynthesis;
const app = window.BingoVoz; // voz de Android, en la app de la tele
let ended = null; window.bingoVozFin = (id) => { if (ended?.id === id) ended.go(); };
const NICK = { 13: 'la mala suerte', 15: 'la niña bonita', 22: 'los dos patitos', 33: 'la edad de Cristo', 90: 'el abuelo' };
export const opts = { on: true, volume: 1, nick: true, voice: '' };
let list = [], keep = null, source = null, turn = 0, gap = null;

export function voices() { return list; }
// Android tarda en preparar cada frase; se mide y se pide con ese adelanto
let prep = 350, asked = 0;
window.bingoVozEmpieza = () => { if (asked) prep = prep * 0.6 + Math.min(900, performance.now() - asked) * 0.4; asked = 0; };
export const delay = () => (app && opts.on ? prep + lag() * 1000 : 0);
function load() {
  if (app) { try { list = JSON.parse(app.voices()); } catch { list = []; } onchange?.(); return; }
  const good = /natural|neural|premium|enhanced|mejorada|google|siri|m[oó]nica|marisol|jorge|elvira|[aá]lvaro/i;
  const score = (v) => (/^es[-_]ES/i.test(v.lang) ? 4 : 0) + (good.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  list = (synth?.getVoices() || []).filter((v) => /^es([-_]|$)/i.test(v.lang)).sort((a, b) => score(b) - score(a));
  onchange?.();
}
let onchange = null;
window.bingoVozLista = load;
export function init(cb) {
  onchange = cb;
  load();
  synth?.addEventListener?.('voiceschanged', load);
}

export function stop() { turn++; clearTimeout(gap); ended = null; app?.stop(); synth?.cancel(); try { source?.stop(); } catch { /* ya parada */ } source = null; }

// Dice las partes una a una, con un silencio real entre ellas: [texto, pausa previa en ms, velocidad].
function say(parts, fallback) {
  if (!opts.on) return;
  stop();
  if ((!synth && !app) || !list.length) { server(fallback); return; }
  const mine = turn;
  const next = (i) => {
    if (mine !== turn || i >= parts.length) return;
    const [text, , rate] = parts[i];
    const voice = list.find((v) => v.voiceURI === opts.voice) || list[0];
    let done = false;
    const go = () => {
      if (done || mine !== turn) return;
      done = true; keep = null;
      if (parts[i + 1]) gap = setTimeout(() => next(i + 1), parts[i + 1][1]);
    };
    setTimeout(go, 1500 + text.length * 130); // por si el navegador no avisa de que ha terminado
    if (app) { ended = { id: `${mine}${i}`, go }; asked = i ? 0 : performance.now(); app.speak(text, ended.id, voice.voiceURI, rate, opts.volume); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.volume = opts.volume; u.rate = rate; u.pitch = 1.05;
    u.onend = u.onerror = go;
    keep = u; // Chrome corta la frase si nadie guarda la referencia
    synth.speak(u);
  };
  next(0);
}
async function server(key) {
  const ctx = context();
  if (!ctx || !key) return;
  try {
    const res = await fetch(`voz/${key}.wav`);
    if (!res.ok) return;
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    const g = ctx.createGain(); g.gain.value = opts.volume * 1.4;
    source = ctx.createBufferSource(); source.buffer = buf;
    source.connect(g).connect(ctx.destination); source.start();
  } catch { /* sin voz: el número se sigue viendo en pantalla */ }
}

const DIGIT = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];
export function number(n) {
  const parts = [[`¡El ${n}!`, 0, 0.88]];
  if (n > 9) [...String(n)].forEach((d, i) => parts.push([`${DIGIT[d]}.`, i ? 380 : 620, 0.85]));
  if (opts.nick && NICK[n]) parts.push([`¡${NICK[n]}!`, 450, 0.95]);
  say(parts, String(n));
}
export const phrase = (text, key) => say([[text, 0, 0.95]], key);
