import { describe, expect, it } from 'vitest';
import { BOARD_SIZE } from '@mini-jeux/shared/games/donropokys-board';
import { HALF, neighbour, pointOn, spaceAt, tokenPoint } from './layout.ts';

const all = Array.from({ length: BOARD_SIZE }, (_, index) => index);

describe('board layout', () => {
  it('goes clockwise from the corner at the bottom right', () => {
    expect(pointOn(0).x).toBeGreaterThan(0);
    expect(pointOn(0).z).toBeGreaterThan(0);
    expect(pointOn(10).x).toBeLessThan(0);
    expect(pointOn(10).z).toBeGreaterThan(0);
    expect(pointOn(20).z).toBeLessThan(0);
    expect(pointOn(30).x).toBeGreaterThan(0);
  });

  it('finds the space under a click', () => {
    for (const index of all) expect(spaceAt(pointOn(index))).toBe(index);
    expect(spaceAt({ x: 0, z: 0 })).toBeNull();
    expect(spaceAt({ x: HALF + 1, z: 0 })).toBeNull();
  });

  it('walks along the edges with the arrows, and jumps across', () => {
    expect(neighbour(0, 'left')).toBe(1);
    expect(neighbour(0, 'up')).toBe(39);
    expect(neighbour(0, 'right')).toBe(0);
    expect(neighbour(10, 'up')).toBe(11);
    expect(neighbour(10, 'right')).toBe(9);
    expect(neighbour(20, 'right')).toBe(21);
    expect(neighbour(30, 'down')).toBe(31);
    expect(neighbour(3, 'up')).toBe(27);
    expect(neighbour(27, 'down')).toBe(3);
    expect(neighbour(13, 'right')).toBe(37);
    expect(neighbour(37, 'left')).toBe(13);
    expect(neighbour(3, 'down')).toBe(3);
    expect(neighbour(37, 'right')).toBe(37);
  });

  it('keeps every token inside its space, in jail or not', () => {
    for (const index of all) {
      for (let spot = 0; spot < 6; spot++) {
        expect(spaceAt(tokenPoint(index, spot, false))).toBe(index);
      }
    }
    for (let spot = 0; spot < 6; spot++) expect(spaceAt(tokenPoint(10, spot, true))).toBe(10);
  });
});
