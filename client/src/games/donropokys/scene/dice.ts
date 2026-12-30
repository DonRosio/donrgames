import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The two dice. How they are thrown is in `throw.ts`.

export const DIE_SIZE = 1.05;
/** Radius of their rounded edges. */
export const DIE_ROUND = 0.15;

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

/** Values of the faces +x, -x, +y, -y, +z, -z: opposite faces add up to 7. */
export const FACES = [2, 5, 1, 6, 3, 4] as const;
/** The six faces on one image, three by two, in the order of the geometry. */
function facesTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [768, 512];
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f7eedd';
  context.fillRect(0, 0, 768, 512);
  FACES.forEach((value, face) => {
    const [left, top] = [(face % 3) * 256, Math.floor(face / 3) * 256];
    for (const [x, y] of PIPS[value]!) {
      const [cx, cy, r] = [left + 128 + x * 62, top + 128 + y * 62, value === 1 ? 38 : 25];
      const pip = context.createRadialGradient(cx - r * 0.2, cy - r * 0.3, 1, cx, cy, r);
      pip.addColorStop(0, value === 1 ? '#8f1620' : '#120c18');
      pip.addColorStop(1, value === 1 ? '#c42b37' : '#2c2034');
      context.fillStyle = pip;
      context.beginPath();
      context.arc(cx, cy, r, 0, Math.PI * 2);
      context.fill();
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Matt ivory: a shiny die reflects the lights, and its pips are harder to read. */
export function createDice(): [THREE.Mesh, THREE.Mesh] {
  const geometry = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 5, DIE_ROUND);
  // Each face finds its own part of the image.
  const uv = geometry.getAttribute('uv');
  const perFace = uv.count / FACES.length;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / perFace);
    const column = face % 3;
    const row = Math.floor(face / 3);
    uv.setXY(i, (column + uv.getX(i)) / 3, (1 - row + uv.getY(i)) / 2);
  }
  geometry.clearGroups();
  const ivory = new THREE.MeshStandardMaterial({
    map: facesTexture(),
    roughness: 0.75,
    envMapIntensity: 0.5,
  });
  const die = new THREE.Mesh(geometry, ivory);
  die.castShadow = die.receiveShadow = true;
  return [die, die.clone()];
}
