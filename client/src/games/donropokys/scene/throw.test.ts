import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DIE_SIZE, FACES } from './dice.ts';
import { CELL_DEPTH, HALF, deckBoxes, pointOn, sideAngle, sideOf } from './layout.ts';
import { throwDice } from './throw.ts';

const DECKS = Object.values(deckBoxes(true));

/** Always the same draws for the same number. */
function seeded(seed: number): () => number {
  let state = seed + 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** Points all over the surface of a die, its rounded edges left out. */
const SKIN = Array.from({ length: 6 }, (_, face) =>
  [-0.7, -0.35, 0, 0.35, 0.7].flatMap((u) =>
    [-0.7, -0.35, 0, 0.35, 0.7].map((v) => {
      const point = new THREE.Vector3().setComponent(Math.floor(face / 2), face % 2 ? -1 : 1);
      point.setComponent((Math.floor(face / 2) + 1) % 3, u);
      return point
        .setComponent((Math.floor(face / 2) + 2) % 3, v)
        .multiplyScalar((DIE_SIZE / 2) * 0.99);
    }),
  ),
).flat();

function topOf(die: THREE.Object3D): { value: number; tilt: number } {
  const tops = FACES.map((value, i) => {
    const normal = new THREE.Vector3().setComponent(Math.floor(i / 2), i % 2 ? -1 : 1);
    return { value, up: normal.applyQuaternion(die.quaternion).y };
  });
  const { value, up } = tops.reduce((best, top) => (top.up > best.up ? top : best));
  return { value, tilt: 1 - up };
}

/** How deep a point is in a pile, 0 outside. */
function depthIn(point: THREE.Vector3): number {
  if (point.y > DECKS[0]!.height) return 0;
  return Math.max(
    ...DECKS.map(({ x, z, angle, width, height, depth }) => {
      const local = point
        .clone()
        .sub(new THREE.Vector3(x, height / 2, z))
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), -angle);
      return Math.max(
        0,
        Math.min(
          width / 2 - Math.abs(local.x),
          height / 2 - Math.abs(local.y),
          depth / 2 - Math.abs(local.z),
        ),
      );
    }),
  );
}

const throwFrom = (space: number, values: [number, number], seed: number) => {
  const { x, z } = pointOn(space);
  const aim = { x: x * 0.28, z: z * 0.28, angle: sideAngle(sideOf(space)) };
  return throwDice(values, aim, DECKS, seeded(seed));
};

describe('throwing the dice', () => {
  const dice: [THREE.Object3D, THREE.Object3D] = [new THREE.Object3D(), new THREE.Object3D()];
  // Every side of the board, the corners included: that is where the piles are in the way.
  const throws = Array.from({ length: 60 }, (_, i) => ({
    space: (i * 7) % 40,
    values: [(i % 6) + 1, (Math.floor(i / 6) % 6) + 1] as [number, number],
    seed: i * 977,
  }));

  it('ends flat on the values of the server, inside the board', () => {
    for (const { space, values, seed } of throws) {
      const result = throwFrom(space, values, seed);
      expect(result.hits.length).toBeGreaterThan(0);
      result.pose(result.duration, dice);
      dice.forEach((die, i) => {
        const { value, tilt } = topOf(die);
        expect(value).toBe(values[i]);
        expect(tilt).toBeLessThan(1e-6);
        expect(Math.abs(die.position.x)).toBeLessThan(HALF - CELL_DEPTH);
        expect(Math.abs(die.position.z)).toBeLessThan(HALF - CELL_DEPTH);
      });
      expect(dice[0].position.distanceTo(dice[1].position)).toBeGreaterThan(DIE_SIZE * 0.95);
    }
  });

  it('never goes through the piles of cards nor through the board', () => {
    let lowest = 0;
    let deepest = 0;
    for (const { space, values, seed } of throws) {
      const result = throwFrom(space, values, seed);
      for (let time = 0; time <= result.duration; time += 1 / 60) {
        result.pose(time, dice);
        for (const die of dice) {
          // Too high to touch anything.
          if (die.position.y > 2) continue;
          for (const skin of SKIN) {
            const point = skin.clone().applyQuaternion(die.quaternion).add(die.position);
            lowest = Math.min(lowest, point.y);
            deepest = Math.max(deepest, depthIn(point));
          }
        }
      }
    }
    // A little, at the strongest of a shock: too little to be seen.
    expect(lowest).toBeGreaterThan(-0.12);
    expect(deepest).toBeLessThan(0.12);
    // But the dice do hit the piles: otherwise this test proves nothing.
    expect(deepest).toBeGreaterThan(0);
  });
});
