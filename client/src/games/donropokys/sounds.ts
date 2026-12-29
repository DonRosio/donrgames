import { useSyncExternalStore } from 'react';
import { audioContext } from '../../core/media/audio.ts';

// Every sound is made here on the fly: no audio file, no third party. Nothing plays until the
// page had a click (browsers keep the audio context suspended).

const STORAGE_KEY = 'mini-jeux:donropokys-sound';
const listeners = new Set<() => void>();
let enabled = (() => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
})();

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  try {
    window.localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Blocked storage: the choice only lasts for this page.
  }
  for (const listener of listeners) listener();
}

export const useSoundEnabled = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => enabled,
  );

export type SoundName =
  | 'die'
  | 'step'
  | 'throw'
  | 'turn'
  | 'cash'
  | 'pay'
  | 'stamp'
  | 'build'
  | 'card'
  | 'auction'
  | 'bid'
  | 'jail'
  | 'free'
  | 'bankrupt'
  | 'win';

/** Frequency, start and length (s), waveform, volume, and frequency reached at the end. */
type Note = [number, number, number, OscillatorType, number, number?];
/** Filtered noise: frequency of the filter, start, length, volume. */
type Noise = [number, number, number, number];

const SOUNDS: Record<SoundName, { notes?: Note[]; noises?: Noise[] }> = {
  die: { notes: [[210, 0, 0.05, 'triangle', 0.5, 120]], noises: [[2600, 0, 0.045, 0.9]] },
  step: { notes: [[520, 0, 0.05, 'triangle', 0.35, 330]] },
  throw: {
    noises: [
      [1800, 0, 0.05, 0.4],
      [2300, 0.09, 0.05, 0.5],
      [2000, 0.17, 0.05, 0.5],
    ],
  },
  turn: {
    notes: [
      [587, 0, 0.12, 'sine', 0.35],
      [784, 0.09, 0.2, 'sine', 0.35],
    ],
  },
  cash: {
    notes: [
      [1568, 0, 0.09, 'square', 0.13],
      [2093, 0.08, 0.28, 'square', 0.13],
    ],
    noises: [[6000, 0, 0.05, 0.25]],
  },
  pay: {
    notes: [
      [660, 0, 0.1, 'triangle', 0.4],
      [440, 0.09, 0.18, 'triangle', 0.4],
    ],
  },
  stamp: { notes: [[130, 0, 0.12, 'sine', 0.9, 60]], noises: [[900, 0, 0.06, 0.6]] },
  build: {
    noises: [
      [1400, 0, 0.05, 0.8],
      [1500, 0.15, 0.05, 0.8],
      [1600, 0.3, 0.06, 0.9],
    ],
    notes: [[330, 0.3, 0.14, 'triangle', 0.5, 220]],
  },
  card: { noises: [[4200, 0, 0.14, 0.5]], notes: [[880, 0.12, 0.16, 'sine', 0.25]] },
  auction: {
    notes: [
      [220, 0, 0.09, 'square', 0.3],
      [220, 0.2, 0.12, 'square', 0.34],
    ],
  },
  bid: { notes: [[988, 0, 0.09, 'triangle', 0.45]] },
  jail: {
    notes: [
      [720, 0, 0.28, 'sawtooth', 0.16, 960],
      [960, 0.28, 0.28, 'sawtooth', 0.16, 720],
      [720, 0.56, 0.28, 'sawtooth', 0.16, 960],
    ],
  },
  free: {
    notes: [
      [523, 0, 0.12, 'triangle', 0.4],
      [659, 0.1, 0.12, 'triangle', 0.4],
      [784, 0.2, 0.24, 'triangle', 0.4],
    ],
  },
  bankrupt: {
    notes: [
      [392, 0, 0.24, 'triangle', 0.5],
      [370, 0.24, 0.24, 'triangle', 0.5],
      [349, 0.48, 0.24, 'triangle', 0.5],
      [330, 0.72, 0.6, 'triangle', 0.5, 280],
    ],
  },
  win: {
    notes: [
      [523, 0, 0.16, 'triangle', 0.5],
      [659, 0.15, 0.16, 'triangle', 0.5],
      [784, 0.3, 0.16, 'triangle', 0.5],
      [1047, 0.45, 0.6, 'triangle', 0.5],
      [659, 0.45, 0.6, 'sine', 0.35],
    ],
  },
};

export function playSound(name: SoundName): void {
  if (!enabled) return;
  let context: AudioContext;
  try {
    context = audioContext();
  } catch {
    return;
  }
  if (context.state !== 'running') return;
  const { notes = [], noises = [] } = SOUNDS[name];
  const envelope = (start: number, length: number, volume: number) => {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume * 0.3, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(context.destination);
    return gain;
  };
  const now = context.currentTime + 0.01;
  for (const [frequency, at, length, type, volume, slide] of notes) {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now + at);
    if (slide) oscillator.frequency.exponentialRampToValueAtTime(slide, now + at + length);
    oscillator.connect(envelope(now + at, length, volume));
    oscillator.start(now + at);
    oscillator.stop(now + at + length + 0.02);
  }
  for (const [cutoff, at, length, volume] of noises) {
    const samples = Math.ceil(context.sampleRate * length);
    const buffer = context.createBuffer(1, samples, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < samples; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    source.connect(filter).connect(envelope(now + at, length, volume));
    source.start(now + at);
  }
}
