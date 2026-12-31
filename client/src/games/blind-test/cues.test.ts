import { describe, expect, it } from 'vitest';
import type { BlindTestView } from '@mini-jeux/shared/games/blind-test';
import { cueOf } from './cues.ts';

const view = (phase: string, more: object = {}) =>
  ({
    phase,
    locked: [],
    music: { status: 'running' },
    found: null,
    ...more,
  }) as unknown as BlindTestView;

describe('cueOf', () => {
  it('goes with what just happened', () => {
    const playing = view('playing');
    const buzzed = view('buzzed');
    expect(cueOf(playing, buzzed)).toBe('buzz');
    expect(cueOf(buzzed, view('playing', { locked: ['ana'] }))).toBe('wrong');
    expect(cueOf(buzzed, playing)).toBeNull();
    expect(cueOf(buzzed, view('reveal', { found: { side: 'ana' } }))).toBe('right');
    expect(cueOf(buzzed, view('reveal'))).toBe('wrong');
    expect(cueOf(playing, view('reveal'))).toBe('nobody');
    expect(cueOf(playing, view('playing', { music: { status: 'over' } }))).toBe('over');
  });

  it('stays silent when nothing happened', () => {
    for (const phase of ['ready', 'playing', 'buzzed', 'reveal']) {
      expect(cueOf(null, view(phase))).toBeNull();
      expect(cueOf(view(phase), view(phase))).toBeNull();
    }
    expect(cueOf(view('ready'), view('playing'))).toBeNull();
    expect(cueOf(view('playing'), view('playing', { music: { status: 'paused' } }))).toBeNull();
  });
});
