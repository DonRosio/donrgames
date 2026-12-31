import type { BlindTestView } from '@mini-jeux/shared/games/blind-test';

/** What the television makes heard, besides the music (`podium`: by the podium itself). */
export type Cue = 'buzz' | 'right' | 'wrong' | 'over' | 'nobody' | 'podium';

/** The sound that goes with a change of view, if any. */
export function cueOf(before: BlindTestView | null, after: BlindTestView): Cue | null {
  // First view: the page was just opened or reloaded, nothing has just happened.
  if (!before) return null;
  if (after.phase === 'buzzed') return before.phase === 'buzzed' ? null : 'buzz';
  if (after.phase === 'reveal') {
    if (before.phase === 'reveal') return null;
    if (after.found) return 'right';
    return before.phase === 'buzzed' ? 'wrong' : 'nobody';
  }
  if (after.phase === 'playing') {
    // A cancelled buzz makes no sound: nobody was wrong.
    if (before.phase === 'buzzed' && after.locked.length > before.locked.length) return 'wrong';
    if (before.phase === 'playing' && before.music.status === 'running') {
      return after.music.status === 'over' ? 'over' : null;
    }
  }
  return null;
}
