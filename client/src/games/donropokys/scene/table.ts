import * as THREE from 'three';
import { HALF, FRAME } from './layout.ts';
import { lathe } from './models.ts';
import { noise, ORDER, seeded } from './paint.ts';

// The terrace table: walnut and a brass rim, nothing on it but the board.

/** Radius of the table: just enough for the board, so that the city shows behind it. */
const TABLE = 21;
const TOP = -0.82;

/** Straight planks along y: grain, knots, joints. */
function paintWood(
  size: number,
  planks: number,
  colors: readonly [dark: string, middle: string, light: string],
): HTMLCanvasElement {
  // The grain changes slowly along the planks: half as many points are enough that way.
  const [across, along] = [size, size / 2];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [across, along];
  const context = canvas.getContext('2d')!;
  const random = seeded(planks);
  const image = context.createImageData(across, along);
  const [dark, middle, light] = colors.map((color): Tone => {
    const value = parseInt(color.slice(1), 16);
    return [value >> 16, (value >> 8) & 255, value & 255];
  }) as [Tone, Tone, Tone];
  const width = across / planks;
  for (let plank = 0; plank < planks; plank++) {
    const [shift, tone] = [random() * 200, (random() - 0.5) * 0.28];
    const [knotX, knotY, knot] = [random() * width, random() * size, 12 + random() * 14];
    for (let y = 0; y < along; y++) {
      const v = y * 2;
      const stretch = noise(shift, v * 0.006) * 3;
      for (let x = Math.ceil(plank * width); x < (plank + 1) * width; x++) {
        const u = x - plank * width;
        // The rings of the tree, cut lengthwise, bend around the knots.
        const [dx, dy] = [u - knotX, (v - knotY) * 0.3];
        const around = Math.exp(-(dx * dx + dy * dy) / (knot * knot));
        const ring = noise(u * 0.05 + shift + around * 2.2, v * 0.0035 + shift);
        const line = Math.sin((ring * 9 + stretch + around * 3) * 6.28);
        const fibre = noise(u * 0.8 + shift, v * 0.022);
        let value = 0.46 + tone + line * 0.12 + (fibre - 0.5) * 0.4 - around * 0.35;
        if (fibre < 0.16) value -= 0.12;
        const edge = Math.min(u, width - u);
        if (edge < 1.6) value -= 0.42;
        else if (edge < 3.4) value += 0.07;
        const t = THREE.MathUtils.clamp(value, 0, 1) * 2;
        const [from, to] = t < 1 ? [dark, middle] : [middle, light];
        const mix = t < 1 ? t : t - 1;
        const i = (y * across + x) * 4;
        image.data[i] = from[0] + (to[0] - from[0]) * mix;
        image.data[i + 1] = from[1] + (to[1] - from[1]) * mix;
        image.data[i + 2] = from[2] + (to[2] - from[2]) * mix;
        image.data[i + 3] = 255;
      }
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
type Tone = readonly [number, number, number];

function textureOf(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 6;
  return texture;
}

/** Varnished wood of the frame of the board. */
export function frameMaterial(): THREE.Material {
  const map = textureOf(paintWood(512, 2, ['#2c120a', '#54281a', '#7d4528']));
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.15, 0.15);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.3 });
}

export function createTable(): THREE.Object3D[] {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  // A quarter of the table, turned over for the others: the board hides where they meet.
  const wood = paintWood(size / 2, 5, ['#3a2016', '#75492d', '#ab7747']);
  for (const [x, y] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    context.setTransform(x, 0, 0, y, size / 2, size / 2);
    context.drawImage(wood, 0, 0, size / 2, size / 2);
  }
  context.resetTransform();
  // From the middle of the table, in its own units.
  context.scale(size / (2 * TABLE), size / (2 * TABLE));
  context.translate(TABLE, TABLE);
  // Shades that never move are part of the wood: under the board, around the rim.
  const outer = HALF + FRAME;
  context.fillStyle = 'rgb(20 6 10 / 9%)';
  for (let out = 1.9; out > 0; out -= 0.17) {
    context.beginPath();
    context.roundRect(-outer - out, -outer - out, 2 * (outer + out), 2 * (outer + out), 0.7 + out);
    context.fill();
  }
  const rim = context.createRadialGradient(0, 0, TABLE * 0.86, 0, 0, TABLE);
  rim.addColorStop(0, 'rgb(20 6 10 / 0%)');
  rim.addColorStop(1, 'rgb(20 6 10 / 42%)');
  context.fillStyle = rim;
  context.fillRect(-TABLE, -TABLE, 2 * TABLE, 2 * TABLE);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(TABLE, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: textureOf(canvas), roughness: 0.46 }),
  );
  top.position.y = TOP;
  top.receiveShadow = true;
  const edge = new THREE.Mesh(
    lathe(
      [
        [TABLE - 0.02, 0.0],
        [TABLE + 0.06, 0.09],
        [TABLE + 0.2, 0.08],
        [TABLE + 0.27, -0.05],
        [TABLE + 0.27, -0.8],
        [TABLE + 0.18, -0.95],
        [TABLE - 0.6, -1],
      ],
      96,
    ),
    new THREE.MeshStandardMaterial({
      color: '#c98f45',
      metalness: 0.9,
      roughness: 0.34,
      side: THREE.DoubleSide,
    }),
  );
  edge.position.y = TOP;
  for (const object of [top, edge]) object.renderOrder = ORDER.table;
  return [top, edge];
}
