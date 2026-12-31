import { audioContext } from '../../core/media/audio.ts';
import type { Cue } from './cues.ts';

// The sounds of the show, made on the fly (no audio file), on the television only.

const MASTER = 0.3;

interface Tone {
  frequency: number;
  at?: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  /** Frequency reached at the end, for a slide. */
  to?: number;
}

function play(tones: readonly Tone[]): void {
  const context = audioContext();
  if (context.state !== 'running') return;
  const output = context.createGain();
  output.gain.value = MASTER;
  output.connect(context.destination);
  let end = 0;
  for (const { frequency, at = 0, duration, type = 'triangle', gain = 1, to } of tones) {
    const start = context.currentTime + 0.01 + at;
    const stop = start + duration;
    end = Math.max(end, at + duration);
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, stop);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    envelope.gain.exponentialRampToValueAtTime(0.0001, stop);
    oscillator.connect(envelope).connect(output);
    oscillator.start(start);
    oscillator.stop(stop + 0.02);
  }
  setTimeout(() => output.disconnect(), (end + 0.5) * 1000);
}

/** Notes of the buzzers, one per player or team: their ear learns to recognise it. */
const BUZZERS = [392, 523, 330, 659, 440, 587, 349, 494, 698, 294, 784, 262];

/** `color`: the side that buzzed, for its own note. */
export function playCue(cue: Cue, color = 0): void {
  switch (cue) {
    case 'buzz': {
      const note = BUZZERS[color % BUZZERS.length]!;
      return play([
        { frequency: note, duration: 0.16, type: 'square', gain: 0.5 },
        { frequency: note * 1.5, at: 0.1, duration: 0.45, type: 'square', gain: 0.45 },
        { frequency: note * 0.5, duration: 0.5, type: 'sawtooth', gain: 0.35 },
      ]);
    }
    case 'right':
      return play([
        { frequency: 659, duration: 0.18 },
        { frequency: 784, at: 0.1, duration: 0.18 },
        { frequency: 1047, at: 0.2, duration: 0.6 },
        { frequency: 1319, at: 0.2, duration: 0.6, gain: 0.5 },
      ]);
    case 'wrong':
      return play([
        { frequency: 196, to: 104, duration: 0.55, type: 'sawtooth', gain: 0.8 },
        { frequency: 147, to: 78, duration: 0.55, type: 'square', gain: 0.45 },
      ]);
    case 'over':
      return play([
        { frequency: 523, duration: 0.22 },
        { frequency: 392, at: 0.18, duration: 0.4 },
      ]);
    case 'nobody':
      return play([
        { frequency: 392, duration: 0.3 },
        { frequency: 370, at: 0.28, duration: 0.3 },
        { frequency: 349, at: 0.56, duration: 0.3 },
        { frequency: 330, at: 0.84, to: 262, duration: 0.8 },
      ]);
    case 'podium':
      return play(
        [523, 523, 523, 698, 880, 1047].map((frequency, i) => ({
          frequency,
          at: [0, 0.14, 0.28, 0.42, 0.62, 0.82][i]!,
          duration: i === 5 ? 1.1 : 0.24,
          type: 'triangle' as const,
        })),
      );
  }
}

/** The last seconds to answer, then the end. */
export function playSecond(left: number): void {
  play(
    left > 0
      ? [{ frequency: 1000, duration: 0.06, type: 'square', gain: 0.4 }]
      : [{ frequency: 330, to: 220, duration: 0.5, type: 'square', gain: 0.5 }],
  );
}
