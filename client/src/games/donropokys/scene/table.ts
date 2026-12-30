import * as THREE from 'three';
import { HALF, FRAME } from './layout.ts';
import { bake, lathe, matte, metal } from './models.ts';
import { noise, ORDER, seeded, SUNSET } from './paint.ts';

// The terrace table: walnut, a brass rim, and what was left on it before the game.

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

interface Prop {
  build: () => THREE.Object3D;
  x: number;
  z: number;
  turn: number;
  /** Radius of its foot, and its height: for its shadow. */
  foot: number;
  height: number;
  /** It lights the wood around it. */
  glows?: boolean;
}

/** Two on each side, clear of the board: every player sees some across the table. */
const PROPS: readonly Prop[] = [
  { build: macarons, x: -5.2, z: -17, turn: 0.3, foot: 2, height: 1.2 },
  { build: lantern, x: 6.4, z: -17.2, turn: 0.5, foot: 1, height: 3, glows: true },
  { build: espresso, x: 17, z: -4.8, turn: 2.2, foot: 1.7, height: 1 },
  { build: lavender, x: 17.4, z: 5.4, turn: 0, foot: 1.1, height: 3 },
  { build: croissants, x: 5.6, z: 17, turn: 1.1, foot: 2.1, height: 1 },
  { build: lantern, x: -6.2, z: 17.2, turn: 0.2, foot: 1, height: 3, glows: true },
  { build: espresso, x: -17, z: 4.6, turn: -0.6, foot: 1.7, height: 1 },
  { build: roses, x: -17.4, z: -5.2, turn: 0, foot: 0.9, height: 3 },
];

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
  const spot = (x: number, z: number, radius: number, color: string, strength: number) => {
    const shade = context.createRadialGradient(x, z, 0, x, z, radius);
    shade.addColorStop(0, `rgb(${color} / ${strength}%)`);
    shade.addColorStop(0.55, `rgb(${color} / ${strength * 0.45}%)`);
    shade.addColorStop(1, `rgb(${color} / 0%)`);
    context.fillStyle = shade;
    context.fillRect(x - radius, z - radius, radius * 2, radius * 2);
  };
  // Shades that never move are part of the wood: under the board, around the rim, under the things.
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
  for (const { x, z, foot, height, glows } of PROPS) {
    if (glows) {
      context.globalCompositeOperation = 'lighter';
      spot(x, z, 6.5, '255 150 60', 34);
      context.globalCompositeOperation = 'source-over';
      spot(x, z, foot * 1.35, '20 6 10', 60);
      continue;
    }
    for (let i = 1; i <= 6; i++) {
      const away = (i / 6) * height * 0.95;
      spot(x - SUNSET.x * away, z - SUNSET.y * away, foot * 1.15, '20 6 10', 17);
    }
    spot(x, z, foot * 1.3, '20 6 10', 55);
  }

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
  // All together: one mesh for each finish, not for each thing.
  const things = new THREE.Group();
  for (const { build, x, z, turn } of PROPS) on(things, build(), x, 0, z).rotation.y = turn;
  const laid = bake(things);
  laid.position.y = TOP;
  // Their shadows are painted on the wood.
  laid.traverse((part) => (part.castShadow = false));
  for (const object of [top, edge]) object.renderOrder = ORDER.table;
  return [top, edge, laid];
}

// ------------------------------------------------------------------ what is on the table

const PORCELAIN = matte('#f6f1ea', 0.28);

function on(parent: THREE.Object3D, part: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Object3D {
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

function plate(radius: number): THREE.Mesh {
  const outline = [
    [0, 0.02],
    [radius * 0.55, 0.02],
    [radius * 0.62, 0.1],
    [radius, 0.24],
    [radius * 0.985, 0.29],
    [radius * 0.62, 0.17],
    [0, 0.12],
  ] as const;
  return new THREE.Mesh(lathe(outline, 36), PORCELAIN);
}

function macarons(): THREE.Object3D {
  const group = new THREE.Group();
  on(group, plate(2.1));
  const colors = ['#e58ca4', '#9cc48a', '#f2cf6b', '#b99ad6', '#c98a5b', '#8fc7d6'];
  const shell = (color: string) => {
    const macaron = new THREE.Group();
    const half = [
      [0.57, 0],
      [0.55, 0.05],
      [0.5, 0.15],
      [0.3, 0.25],
      [0, 0.27],
    ] as const;
    const crust = matte(color, 0.62);
    on(macaron, new THREE.Mesh(lathe(half, 20), crust), 0, 0.3, 0);
    on(macaron, new THREE.Mesh(lathe(half, 20), crust), 0, 0.26, 0).rotation.x = Math.PI;
    on(
      macaron,
      new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 24), matte('#f7e7d3')),
      0,
      0.28,
      0,
    );
    return macaron;
  };
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    on(group, shell(colors[i]!), Math.cos(angle) * 0.98, 0.13, Math.sin(angle) * 0.98);
  }
  on(group, shell('#f2cf6b'), 0, 0.13, 0);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    on(
      group,
      shell(colors[(i * 2 + 1) % 6]!),
      Math.cos(angle) * 0.56,
      0.68,
      Math.sin(angle) * 0.56,
    );
  }
  return group;
}

function espresso(): THREE.Object3D {
  const group = new THREE.Group();
  on(group, plate(1.75));
  const cup = [
    [0, 0.05],
    [0.42, 0.05],
    [0.5, 0.12],
    [0.78, 0.5],
    [0.88, 0.98],
    [0.83, 0.98],
    [0.72, 0.5],
    [0.4, 0.16],
  ] as const;
  on(group, new THREE.Mesh(lathe(cup, 28), PORCELAIN), 0, 0.12, 0);
  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.8, 0.02, 32),
    matte('#5a3018', 0.3),
  );
  on(group, coffee, 0, 0.98, 0);
  const foam = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.07, 6, 32).rotateX(Math.PI / 2),
    matte('#b9834e'),
  );
  on(group, foam.translateY(0), 0, 0.97, 0);
  on(group, new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.075, 10, 24), PORCELAIN), 1.02, 0.66, 0);
  // Spoon and speculoos on the saucer.
  const steel = metal('#d5d8de');
  const spoon = on(
    group,
    new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.7, 8), steel),
    0,
    0.3,
    1.2,
  );
  spoon.rotation.set(0, 0, Math.PI / 2 - 0.05);
  on(
    group,
    new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 8).scale(1.3, 0.35, 0.8), steel),
    0.95,
    0.27,
    1.2,
  );
  const biscuit = on(
    group,
    new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 1.1), matte('#b8743a')),
    -1.18,
    0.32,
    -0.1,
  );
  biscuit.rotation.set(0, 0.35, -0.12);
  return group;
}

function croissants(): THREE.Object3D {
  const group = new THREE.Group();
  on(group, plate(2.2));
  const baked = [matte('#c98436', 0.45), matte('#a9621f', 0.45)];
  for (const [x, z, turn, y] of [
    [-0.5, 1, 0.25, 0.3],
    [0.45, -0.35, 0.05, 0.3],
  ] as const) {
    const croissant = new THREE.Group();
    for (let i = -4; i <= 4; i++) {
      const angle = i * 0.27;
      const thick = 0.46 * Math.cos(i * 0.3) + 0.06;
      const roll = new THREE.Mesh(
        new THREE.SphereGeometry(thick, 12, 8).scale(0.62, 1, 1),
        baked[Math.abs(i) % 2]!,
      );
      on(croissant, roll, Math.sin(angle) * 1.05, thick * 0.75, (Math.cos(angle) - 1) * 1.05);
      roll.rotation.y = angle;
    }
    on(group, croissant, x, y - 0.1, z).rotation.y = turn;
  }
  return group;
}

/** A pot of clay: what grows in it starts at 1.35. */
function pot(color: string): THREE.Group {
  const group = new THREE.Group();
  const outline = [
    [0, 0.02],
    [0.68, 0.02],
    [0.92, 1.1],
    [1.02, 1.1],
    [1.02, 1.38],
    [0.86, 1.38],
    [0.84, 1.2],
    [0, 1.2],
  ] as const;
  on(group, new THREE.Mesh(lathe(outline, 32), matte(color, 0.75)));
  return group;
}

function lavender(): THREE.Object3D {
  const group = pot('#c06a44');
  const random = seeded(4);
  const [leaf, flowers] = [matte('#7d9468', 0.8), [matte('#8f6cc4', 0.8), matte('#a98add', 0.8)]];
  on(
    group,
    new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 8).scale(1, 0.6, 1), leaf),
    0,
    1.35,
    0,
  );
  for (let i = 0; i < 34; i++) {
    const stem = new THREE.Group();
    const long = 1 + random() * 0.6;
    on(
      stem,
      new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, long, 4), leaf),
      0,
      long / 2,
      0,
    );
    const ear = new THREE.ConeGeometry(0.085, 0.55, 6);
    on(stem, new THREE.Mesh(ear, flowers[i % 2]!), 0, long + 0.2, 0);
    const [turn, lean] = [random() * Math.PI * 2, 0.08 + random() * 0.5];
    on(group, stem, Math.cos(turn) * lean * 0.9, 1.3, Math.sin(turn) * lean * 0.9);
    stem.rotation.set(Math.sin(turn) * lean, 0, -Math.cos(turn) * lean);
  }
  return group;
}

function roses(): THREE.Object3D {
  const group = new THREE.Group();
  const vase = [
    [0, 0.02],
    [0.6, 0.02],
    [0.85, 0.45],
    [0.8, 0.95],
    [0.42, 1.4],
    [0.5, 1.62],
    [0.42, 1.62],
    [0.34, 1.4],
  ] as const;
  on(group, new THREE.Mesh(lathe(vase, 32), matte('#3f5f8f', 0.25)));
  const random = seeded(9);
  const leaf = matte('#4f7a45', 0.8);
  const petals = ['#d9455f', '#ef8fa3', '#f5d9d2'].map((color) => matte(color, 0.7));
  for (let i = 0; i < 9; i++) {
    const [turn, out] = [i * 2.4, 0.2 + Math.sqrt(i / 9) * 0.8];
    const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
    const y = 2.55 - out * 0.5 + random() * 0.2;
    const petal = petals[i % 3]!;
    on(group, new THREE.Mesh(new THREE.SphereGeometry(0.33, 12, 8), petal), x, y, z);
    const crown = new THREE.TorusGeometry(0.22, 0.13, 6, 12).rotateX(Math.PI / 2);
    on(group, new THREE.Mesh(crown, petal), x, y + 0.14, z);
    on(
      group,
      new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6).scale(1, 0.35, 0.6), leaf),
      x * 1.2,
      y - 0.3,
      z * 1.2,
    ).rotation.y = -turn;
  }
  on(group, new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), leaf), 0, 2, 0);
  return group;
}

function lantern(): THREE.Object3D {
  const group = new THREE.Group();
  const brass = metal('#c59a55');
  on(group, new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.5), brass), 0, 0.08, 0);
  on(group, new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.5), brass), 0, 2.2, 0);
  for (const x of [-0.66, 0.66]) {
    for (const z of [-0.66, 0.66]) {
      on(group, new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.05, 0.1), brass), x, 1.15, z);
    }
  }
  const roof = new THREE.ConeGeometry(1, 0.6, 4).rotateY(Math.PI / 4);
  on(group, new THREE.Mesh(roof, brass), 0, 2.55, 0);
  const ring = new THREE.TorusGeometry(0.24, 0.045, 8, 20);
  on(group, new THREE.Mesh(ring, brass), 0, 3.02, 0);
  on(
    group,
    new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 20), matte('#f8ecd6', 0.5)),
    0,
    0.62,
    0,
  );
  const fire = new THREE.MeshStandardMaterial({
    color: '#ffb84d',
    emissive: '#ff9a2e',
    emissiveIntensity: 2.4,
  });
  on(
    group,
    new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10).scale(1, 2, 1), fire),
    0,
    1.42,
    0,
  );
  return group;
}

/** Where the flames are, for their glow. */
export const FLAMES = PROPS.filter(({ glows }) => glows).map(
  ({ x, z }) => new THREE.Vector3(x, TOP + 1.42, z),
);
