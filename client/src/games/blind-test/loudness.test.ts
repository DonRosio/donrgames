import { describe, expect, it } from 'vitest';
import { levelGain } from './loudness.ts';

const RATE = 8000;
const tone = (seconds: number, amplitude: number) =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => amplitude * Math.sin(i / 3));

describe('levelGain', () => {
  it('brings loud and quiet tracks to the same level', () => {
    const level = (amplitude: number) =>
      amplitude * levelGain([tone(10, amplitude), tone(10, amplitude)], RATE, 0, 10);
    expect(level(0.8)).toBeCloseTo(level(0.1), 2);
  });

  it('only listens to the extract, and ignores its silences', () => {
    const track = new Float32Array(30 * RATE);
    track.set(tone(10, 0.9), 0);
    track.set(tone(5, 0.2), 20 * RATE);
    const expected = levelGain([tone(5, 0.2)], RATE, 0, 5);
    expect(levelGain([track], RATE, 20, 30)).toBeCloseTo(expected, 1);
  });

  it('stays within reason', () => {
    expect(levelGain([tone(5, 0.005)], RATE, 0, 5)).toBe(3);
    expect(levelGain([new Float32Array(RATE)], RATE, 0, 1)).toBe(1);
    expect(levelGain([], RATE, 0, 1)).toBe(1);
  });
});
