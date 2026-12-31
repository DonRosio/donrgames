import type { GameRandom } from '../../core/engine/random.ts';
import type { TrackInfo } from './tracks.ts';

export interface Track extends TrackInfo {
  id: string;
  /** Already played in this room, in an earlier game of the evening. */
  heard: boolean;
}

/** One track of each category in turn (in a new order each time), as long as there are some. */
function balanced(tracks: readonly Track[], random: GameRandom): Track[] {
  const piles = new Map<string, Track[]>();
  for (const track of random.shuffle(tracks)) {
    const pile = piles.get(track.category);
    if (pile) pile.push(track);
    else piles.set(track.category, [track]);
  }
  const deck: Track[] = [];
  while (piles.size > 0) {
    for (const category of random.shuffle([...piles.keys()])) {
      const pile = piles.get(category)!;
      deck.push(pile.pop()!);
      if (pile.length === 0) piles.delete(category);
    }
  }
  return deck;
}

/**
 * Order in which the tracks are played: the categories are mixed evenly, however many tracks
 * each one has, and what was already heard comes last.
 */
export function drawDeck(tracks: readonly Track[], random: GameRandom): Track[] {
  return [
    ...balanced(
      tracks.filter((track) => !track.heard),
      random,
    ),
    ...balanced(
      tracks.filter((track) => track.heard),
      random,
    ),
  ];
}
