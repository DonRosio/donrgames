// Where things are on the 3D board, in board units: a street is 2 wide. Pure (tested).
// x goes right, z goes toward the camera, the first space is the corner at the bottom right.

import { BOARD_SIZE } from '@mini-jeux/shared/games/donropokys-board';

export const CELL_WIDTH = 2;
export const CELL_DEPTH = 3.2;
/** Half of the printed square. */
export const HALF = CELL_DEPTH + (CELL_WIDTH * 9) / 2;
/** Depth of the colour bar of a street, on the inner edge of its space. */
export const BAR_DEPTH = 0.72;
/** Wooden frame around the printed square. */
export const FRAME = 0.95;

const SIDE = BOARD_SIZE / 4;
/** Distance from the centre to the middle of a row of spaces. */
export const ROW = HALF - CELL_DEPTH / 2;

export interface Point {
  x: number;
  z: number;
}

/** Side of the board: 0 at the bottom, then clockwise. */
export const sideOf = (index: number) => Math.floor(index / SIDE);
export const isCorner = (index: number) => index % SIDE === 0;
/** Rotation (around y) of what faces the players sitting on that side. */
export const sideAngle = (side: number) => (-side * Math.PI) / 2;

function turned({ x, z }: Point, side: number): Point {
  let point = { x, z };
  for (let i = 0; i < side; i++) point = { x: -point.z, z: point.x };
  return point;
}

/** A point of a space; `along` goes right and `out` toward the edge, seen from its side. */
export function pointOn(index: number, along = 0, out = 0): Point {
  const rank = index % SIDE;
  const x = rank === 0 ? ROW : HALF - CELL_DEPTH - (rank - 0.5) * CELL_WIDTH;
  return turned({ x: x + along, z: ROW + out }, sideOf(index));
}

/** Places of the tokens sharing a space, by order of arrival. */
const SPOTS: readonly [number, number][] = [
  [-0.45, 0.1],
  [0.45, 0.1],
  [-0.45, 0.85],
  [0.45, 0.85],
  [0, 0.48],
  [0, 1.2],
];

export function tokenPoint(index: number, spot: number, jailed: boolean): Point {
  const [along, out] = SPOTS[spot % SPOTS.length]!;
  if (jailed) return pointOn(index, 0.45 + along * 0.8, -1.05 + out * 0.8);
  if (isCorner(index)) return pointOn(index, along * 1.4, out - 0.2);
  return pointOn(index, along, out);
}

/** Space under a point of the board, or null in the middle and outside. */
export function spaceAt(point: Point): number | null {
  if (Math.max(Math.abs(point.x), Math.abs(point.z)) > HALF) return null;
  const inner = HALF - CELL_DEPTH;
  for (let side = 0; side < 4; side++) {
    const { x, z } = turned(point, (4 - side) % 4);
    if (z < inner || x < -inner) continue;
    // The corner on the left belongs to the next side.
    const rank = x > inner ? 0 : Math.min(9, Math.floor((inner - x) / CELL_WIDTH) + 1);
    return side * SIDE + rank;
  }
  return null;
}

/** Something with a volume, standing on the board. */
export interface Box extends Point {
  /** Turn around its middle. */
  angle: number;
  width: number;
  height: number;
  depth: number;
}

const DECK = { width: 3.3, height: 0.42, depth: 2.2 };
/** On a printed board, the piles of cards lie across two opposite corners, this far away. */
export const DECK_PLACE = 5.3;

/** The two piles of cards: on their printed places, or loosely laid under the title. */
export function deckBoxes(printed: boolean): Record<'chance' | 'chest', Box> {
  if (printed) {
    const angle = Math.PI / 4;
    return {
      chance: { x: DECK_PLACE, z: DECK_PLACE, angle, ...DECK },
      chest: { x: -DECK_PLACE, z: -DECK_PLACE, angle, ...DECK },
    };
  }
  return {
    chance: { x: -5.9, z: -6.3, angle: 0.35, ...DECK },
    chest: { x: 5.9, z: -6.3, angle: -0.35, ...DECK },
  };
}

export type Direction = 'up' | 'down' | 'left' | 'right';
const VECTORS: Record<Direction, Point> = {
  up: { x: 0, z: -1 },
  down: { x: 0, z: 1 },
  left: { x: -1, z: 0 },
  right: { x: 1, z: 0 },
};

/**
 * Space reached with an arrow key, the board seen from above: the next one that way along the
 * edge, or the one facing it across the board. Stays in place when there is nothing that way.
 */
export function neighbour(index: number, direction: Direction): number {
  const { x, z } = VECTORS[direction];
  const from = pointOn(index);
  const leads = (to: number) => {
    const point = pointOn(to);
    const [dx, dz] = [point.x - from.x, point.z - from.z];
    return dx * x + dz * z > 0.7 * Math.hypot(dx, dz);
  };
  const next = [index + 1, index - 1 + BOARD_SIZE].map((i) => i % BOARD_SIZE).find(leads);
  if (next !== undefined) return next;
  const horizontal = sideOf(index) % 2 === 0;
  const across = ((horizontal ? 30 : 50) - index + BOARD_SIZE) % BOARD_SIZE;
  return leads(across) ? across : index;
}
