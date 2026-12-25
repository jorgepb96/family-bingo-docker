// Voz de reserva para dispositivos sin voz española (algunas teles y Linux). Usa espeak-ng si está instalado.
import { spawn } from 'node:child_process';

const cache = new Map();
const PHRASES = { linea: '¡Han cantado línea!', bingo: '¡Han cantado bingo!', hola: '¡Bienvenidos al bingo!', empieza: '¡Empieza la partida! ¡Suerte a todos!' };

function textFor(key) {
  if (Object.hasOwn(PHRASES, key)) return PHRASES[key];
  if (!/^\d{1,3}$/.test(key) || Number(key) > 200) return null;
  if (key.length === 1) return `${key}.`;
  return `${key}.<break time="650ms"/>${[...key].join('.<break time="400ms"/>')}.`;
}

export function speak(key) {
  const text = textFor(key);
  if (!text) return Promise.resolve(null);
  if (!cache.has(key)) {
    const job = new Promise((resolve) => {
      const child = spawn('espeak-ng', ['-m', '-v', 'es', '-s', '135', '-p', '45', '--stdout', text], { stdio: ['ignore', 'pipe', 'ignore'] });
      const out = [];
      child.stdout.on('data', (d) => out.push(d));
      child.on('error', () => resolve(null));
      child.on('close', (code) => resolve(code === 0 && out.length ? Buffer.concat(out) : null));
    });
    cache.set(key, job);
    job.then((wav) => { if (!wav) cache.delete(key); });
  }
  return cache.get(key);
}
