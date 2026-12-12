// Lantern Deep — all sound is synthesized with WebAudio oscillators.
// No audio assets, no network: footsteps, keys, doors, wraiths, the bell.

let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone(freq, dur, { type = 'sine', vol = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, { vol = 0.15, freq = 800, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  step(wet) { noiseBurst(0.07, { vol: 0.05, freq: wet ? 420 : 900 }); },
  gem(n) { tone(880 + (n % 8) * 90, 0.16, { type: 'triangle', vol: 0.16 }); },
  oil() { tone(300, 0.3, { type: 'sine', vol: 0.18, slideTo: 620 }); noiseBurst(0.2, { vol: 0.06, freq: 1400 }); },
  key() {
    tone(1318, 0.14, { type: 'triangle', vol: 0.2 });
    tone(1760, 0.22, { type: 'triangle', vol: 0.2, delay: 0.09 });
    tone(2637, 0.3, { type: 'sine', vol: 0.12, delay: 0.18 });
  },
  door() {
    noiseBurst(0.45, { vol: 0.16, freq: 220 });
    tone(98, 0.5, { type: 'sawtooth', vol: 0.07, slideTo: 65 });
    tone(1568, 0.18, { type: 'triangle', vol: 0.14, delay: 0.32 });
  },
  locked() { tone(196, 0.12, { type: 'square', vol: 0.08 }); tone(185, 0.16, { type: 'square', vol: 0.08, delay: 0.11 }); },
  wraithNear() { tone(740, 0.7, { type: 'sine', vol: 0.05, slideTo: 520 }); },
  bell() { tone(523, 1.4, { type: 'sine', vol: 0.16 }); tone(1046, 1.0, { type: 'sine', vol: 0.07 }); tone(1568, 0.6, { type: 'sine', vol: 0.04 }); },
  hurt() { tone(220, 0.35, { type: 'sawtooth', vol: 0.18, slideTo: 90 }); noiseBurst(0.25, { vol: 0.14, freq: 500 }); },
  heart() { tone(659, 0.2, { type: 'triangle', vol: 0.18 }); tone(988, 0.34, { type: 'triangle', vol: 0.18, delay: 0.12 }); },
  exitOpen() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.16, delay: i * 0.11 })); },
  depthClear() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.55, { type: 'triangle', vol: 0.17, delay: i * 0.13 })); },
  win() { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, 0.8, { type: 'triangle', vol: 0.18, delay: i * 0.16 })); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.7, { type: 'sine', vol: 0.18, delay: i * 0.22 })); },
  keeper() { tone(440, 0.12, { type: 'triangle', vol: 0.1 }); tone(554, 0.16, { type: 'triangle', vol: 0.1, delay: 0.1 }); },
};
