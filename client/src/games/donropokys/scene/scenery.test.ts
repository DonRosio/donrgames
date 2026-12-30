import * as THREE from 'three';
import { expect, test } from 'vitest';
import { createCity } from './city.ts';
import { isOpen, MONUMENTS } from './monuments.ts';
import { STREETS } from './paint.ts';
import { fromRiver } from './river.ts';

test('no monument has its feet in the river', () => {
  for (const { x, z, clear } of MONUMENTS) {
    expect(fromRiver(x, z)).toBeGreaterThan(clear * 0.6);
  }
});

test('no building stands in the river nor in the way of a monument', () => {
  const corner = new THREE.Vector3();
  for (const { geometry } of createCity(new THREE.MeshBasicMaterial())) {
    const position = geometry.getAttribute('position');
    expect(position.count).toBeGreaterThan(0);
    for (let i = 0; i < position.count; i++) {
      corner.fromBufferAttribute(position, i);
      if (corner.y > STREETS + 0.1) continue;
      expect(fromRiver(corner.x, corner.z)).toBeGreaterThan(0);
      // A corner may come close to an avenue, never far into it.
      expect(isOpen(corner.x, corner.z, -14)).toBe(false);
    }
  }
});
