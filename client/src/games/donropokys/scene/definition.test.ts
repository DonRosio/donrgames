import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { Definition } from './definition.ts';

let pixels = 0;

/** A page shown at this pace for so many seconds. */
function play(definition: Definition, framesPerSecond: number, seconds: number): void {
  for (let i = 0; i < framesPerSecond * seconds; i++) {
    definition.measure(1 / framesPerSecond, () => {});
  }
}

function start(screen: number): Definition {
  vi.stubGlobal('window', { devicePixelRatio: screen });
  const renderer = {
    getContext: () => ({ getExtension: () => null }),
    setPixelRatio: (ratio: number) => (pixels = ratio),
    shadowMap: { needsUpdate: false },
  };
  return new Definition(
    renderer as unknown as THREE.WebGLRenderer,
    new THREE.DirectionalLight(),
    false,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a slow graphics card never makes the picture blurry', () => {
  for (const pace of [40, 30, 20, 12]) {
    const definition = start(1);
    play(definition, pace, 120);
    expect(pixels, `${pace} images per second`).toBe(1);
  }
});

test('a very fine screen loses some of its finesse first, down to one pixel for one', () => {
  const definition = start(2);
  expect(pixels).toBe(2);
  play(definition, 25, 60);
  expect(pixels).toBe(1);
});

test('without a graphics card the game stays playable, and is sharp again as soon as it can', () => {
  const definition = start(1);
  play(definition, 4, 6);
  expect(pixels).toBe(0.5);
  play(definition, 60, 12);
  expect(pixels).toBe(1);
});
