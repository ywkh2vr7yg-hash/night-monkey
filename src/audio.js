// Every sound in the game is synthesised: no audio files ship with the project,
// so the ambience, the heartbeat and the screeches are built from oscillators
// and noise buffers at runtime.
//
// Nothing here throws if audio is unavailable or still locked: a browser only
// lets an AudioContext start from a user gesture, so startAudio() is called
// from the first tap or key press.

let ctx = null;
let master = null;
let started = false;
let muted = false;

export function startAudio() {
  if (started) {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  try {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    startAmbience();
    started = true;
  } catch {
    ctx = null;
    master = null;
  }
}

export function isMuted() {
  return muted;
}

export function toggleMuted() {
  muted = !muted;
  if (ctx && master) {
    try {
      master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.05);
    } catch {}
  }
  return muted;
}

function noiseBuffer(seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function startAmbience() {
  // A low detuned drone under a slow wind of filtered noise. The whole mood of
  // the game is this two-layer bed and then silence you can hear things in.
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0.07;
  droneGain.connect(master);

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 190;
  lowpass.connect(droneGain);

  for (const frequency of [41.2, 55, 55.7, 82.4]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = 0.22;
    osc.connect(gain).connect(lowpass);
    osc.start();
  }

  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuffer(3);
  wind.loop = true;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.value = 380;
  bandpass.Q.value = 1.1;

  const windGain = ctx.createGain();
  windGain.gain.value = 0.05;

  wind.connect(bandpass).connect(windGain).connect(master);
  wind.start();

  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.03;
  lfo.connect(lfoGain).connect(windGain.gain);
  lfo.start();
}

function tone({ type = 'sine', from, to = from, duration = 0.2, gain = 0.3, delay = 0, attack = 0.01 }) {
  if (!ctx || !master) return;
  try {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + duration);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  } catch {}
}

function burst({ duration = 0.25, gain = 0.3, freq = 900, to = freq, q = 1, delay = 0 } = {}) {
  if (!ctx || !master) return;
  try {
    const t0 = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(duration + 0.05);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t0);
    if (to !== freq) filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + duration);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    source.connect(filter).connect(amp).connect(master);
    source.start(t0);
    source.stop(t0 + duration + 0.05);
  } catch {}
}

export const sfx = {
  /// A glowing banana, picked up.
  pickup() {
    tone({ from: 784, duration: 0.14, gain: 0.22 });
    tone({ from: 1175, duration: 0.26, gain: 0.16, delay: 0.07 });
  },

  /// A monkey driven off by the beam.
  screech() {
    tone({ type: 'sawtooth', from: 1500, to: 380, duration: 0.55, gain: 0.16 });
    tone({ type: 'square', from: 2100, to: 700, duration: 0.3, gain: 0.05, delay: 0.02 });
    burst({ freq: 2600, to: 900, duration: 0.4, gain: 0.12, q: 3 });
  },

  /// Teeth. The hit landing.
  hit() {
    tone({ from: 130, to: 36, duration: 0.5, gain: 0.6 });
    burst({ freq: 700, to: 160, duration: 0.28, gain: 0.35, q: 0.8 });
  },

  /// The flash burst: a hard, bright whoosh.
  burst() {
    burst({ freq: 420, to: 3200, duration: 0.32, gain: 0.28, q: 0.7 });
    tone({ type: 'triangle', from: 220, to: 880, duration: 0.28, gain: 0.12 });
  },

  /// One beat of the heart, louder the closer they are.
  heartbeat(strength) {
    const gain = 0.12 + strength * 0.4;
    tone({ from: 62, to: 44, duration: 0.14, gain, attack: 0.005 });
    tone({ from: 54, to: 36, duration: 0.16, gain: gain * 0.7, delay: 0.17, attack: 0.005 });
  },

  win() {
    [523, 659, 784, 1046].forEach((f, i) => {
      tone({ from: f, duration: 0.5, gain: 0.16, delay: i * 0.11 });
    });
  },

  lose() {
    tone({ type: 'sawtooth', from: 240, to: 44, duration: 1.4, gain: 0.24 });
    burst({ freq: 300, to: 90, duration: 1.2, gain: 0.16, q: 0.6 });
  }
};
