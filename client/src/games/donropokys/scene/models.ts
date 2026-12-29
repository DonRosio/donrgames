import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The pieces, modelled here from simple shapes: tokens, houses, hotel, dice.

const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = result.receiveShadow = true;
  return result;
};

const lathe = (points: readonly (readonly [number, number])[], segments = 40) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );

const matte = (color: string, roughness = 0.6) =>
  new THREE.MeshStandardMaterial({ color, roughness });

const metal = (color: string) =>
  new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.24 });

// ---------------------------------------------------------------- tokens

/** Bodies stand on y = 0 and are about 1.2 high. */
const TOKEN_BODIES: readonly (() => THREE.Object3D)[] = [
  tower,
  croissant,
  pigeon,
  coffee,
  balloon,
  beret,
];

/** A piece on an enamel base of its player's colour. */
export function createToken(index: number, color: string): THREE.Group {
  const token = new THREE.Group();
  // No clearcoat on turned shapes: seen edge-on, it draws black pixels around them.
  const enamel = new THREE.MeshStandardMaterial({ color, roughness: 0.16 });
  const base = mesh(
    lathe([
      [0, 0],
      [0.44, 0],
      [0.46, 0.04],
      [0.46, 0.1],
      [0.4, 0.16],
      [0, 0.16],
    ]),
    enamel,
  );
  const ring = mesh(new THREE.TorusGeometry(0.4, 0.025, 10, 48), metal('#ffd27a'));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;
  const body = TOKEN_BODIES[index % TOKEN_BODIES.length]!();
  body.position.y = 0.16;
  token.add(base, ring, body);
  return token;
}

function tower(): THREE.Object3D {
  const group = new THREE.Group();
  const iron = metal('#c98f56');
  const half = (t: number) => 0.36 * (1 - t) ** 2.2 + 0.018;
  const profile = Array.from({ length: 15 }, (_, i) => {
    const t = 0.24 + (i / 14) * 0.76;
    return [half(t) * Math.SQRT2, t * 1.35] as const;
  });
  const shaft = mesh(lathe(profile, 4).toNonIndexed(), iron);
  shaft.geometry.computeVertexNormals();
  shaft.rotation.y = Math.PI / 4;
  group.add(shaft);
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    const leg = mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.36, 4), iron);
    leg.position.set(sx * 0.21, 0.16, sz * 0.21);
    leg.rotation.set(-sz * 0.3, 0, sx * 0.3);
    group.add(leg);
  }
  for (const t of [0.24, 0.46]) {
    const deck = mesh(new THREE.BoxGeometry(half(t) * 2.5, 0.05, half(t) * 2.5), iron);
    deck.position.y = t * 1.35;
    group.add(deck);
  }
  const tip = mesh(new THREE.CylinderGeometry(0.008, 0.02, 0.16, 8), iron);
  tip.position.y = 1.42;
  group.add(tip);
  return group;
}

function croissant(): THREE.Object3D {
  const group = new THREE.Group();
  const crust = new THREE.MeshPhysicalMaterial({
    color: '#d58a35',
    roughness: 0.42,
    clearcoat: 0.45,
    clearcoatRoughness: 0.35,
  });
  const dark = matte('#a55a1c', 0.5);
  const count = 9;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = Math.PI * (0.02 + 0.96 * t);
    const size = 0.075 + 0.15 * Math.sin(Math.PI * t) ** 0.8;
    const roll = mesh(new THREE.SphereGeometry(size, 24, 18), i % 2 ? crust : dark);
    roll.position.set(Math.cos(angle) * 0.36, 0.52 + Math.sin(angle) * 0.3 - 0.2, 0);
    roll.scale.set(0.72, 1.05, 1.05);
    roll.rotation.z = angle;
    group.add(roll);
  }
  group.scale.setScalar(1.15);
  group.position.y = -0.1;
  const holder = new THREE.Group();
  holder.add(group);
  return holder;
}

function pigeon(): THREE.Object3D {
  const group = new THREE.Group();
  const grey = matte('#8d99ad', 0.55);
  const wing = matte('#5f6a80', 0.55);
  const neck = new THREE.MeshPhysicalMaterial({
    color: '#3f7f72',
    roughness: 0.3,
    metalness: 0.5,
    iridescence: 1,
    iridescenceIOR: 1.6,
  });
  const sphere = new THREE.SphereGeometry(1, 28, 20);
  const add = (
    material: THREE.Material,
    position: [number, number, number],
    scale: [number, number, number],
    tilt = 0,
  ) => {
    const part = mesh(sphere, material);
    part.position.set(...position);
    part.scale.set(...scale);
    part.rotation.x = tilt;
    group.add(part);
  };
  add(grey, [0, 0.42, -0.02], [0.25, 0.25, 0.38], -0.25);
  add(neck, [0, 0.62, 0.22], [0.15, 0.24, 0.15], 0.25);
  add(grey, [0, 0.86, 0.27], [0.15, 0.15, 0.16]);
  add(wing, [0.21, 0.45, -0.08], [0.07, 0.18, 0.34], -0.25);
  add(wing, [-0.21, 0.45, -0.08], [0.07, 0.18, 0.34], -0.25);
  add(wing, [0, 0.42, -0.45], [0.12, 0.05, 0.24], 0.2);
  for (const side of [-1, 1]) {
    add(matte('#ff9a3d', 0.3), [side * 0.12, 0.89, 0.33], [0.04, 0.04, 0.04]);
    add(matte('#141018', 0.2), [side * 0.145, 0.89, 0.345], [0.022, 0.022, 0.022]);
    const leg = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8), matte('#e0604f'));
    leg.position.set(side * 0.1, 0.1, 0.02);
    group.add(leg);
  }
  const beak = mesh(new THREE.ConeGeometry(0.045, 0.14, 12), matte('#e8c07a'));
  beak.position.set(0, 0.84, 0.46);
  beak.rotation.x = Math.PI / 2 + 0.2;
  group.add(beak);
  return group;
}

function coffee(): THREE.Object3D {
  const group = new THREE.Group();
  const china = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.14 });
  const saucer = mesh(
    lathe([
      [0, 0.02],
      [0.2, 0.02],
      [0.44, 0.09],
      [0.45, 0.11],
      [0.2, 0.05],
      [0, 0.05],
    ]),
    china,
  );
  const cup = mesh(
    lathe([
      [0, 0.07],
      [0.14, 0.07],
      [0.17, 0.12],
      [0.27, 0.3],
      [0.32, 0.56],
      [0.335, 0.57],
      [0.3, 0.54],
      [0.25, 0.32],
      [0.12, 0.13],
      [0, 0.12],
    ]),
    china,
  );
  const drink = mesh(new THREE.CircleGeometry(0.295, 36), matte('#4a2412', 0.12));
  drink.rotation.x = -Math.PI / 2;
  drink.position.y = 0.51;
  const foam = mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 32), matte('#d9a76a', 0.7));
  foam.rotation.x = Math.PI / 2;
  foam.position.y = 0.505;
  foam.scale.z = 0.3;
  const handle = mesh(new THREE.TorusGeometry(0.12, 0.035, 12, 28, Math.PI * 1.2), china);
  handle.position.set(0.31, 0.36, 0);
  handle.rotation.z = -Math.PI * 0.6;
  const spoon = mesh(new THREE.CapsuleGeometry(0.022, 0.42, 6, 10), metal('#e8e8f0'));
  spoon.position.set(-0.08, 0.12, 0.36);
  spoon.rotation.z = Math.PI / 2 - 0.08;
  group.add(saucer, cup, drink, foam, handle, spoon);
  group.scale.setScalar(1.12);
  return group;
}

function balloon(): THREE.Object3D {
  const group = new THREE.Group();
  const envelope = lathe(
    Array.from({ length: 22 }, (_, i) => {
      const t = i / 21;
      const angle = t * Math.PI * 0.9;
      return [0.41 * Math.sin(angle) + 0.002, 1.32 - 0.43 * (1 - Math.cos(angle))] as const;
    }),
    48,
  );
  // Gores in two colours.
  const uv = envelope.getAttribute('uv');
  const colors = new Float32Array(uv.count * 3);
  const [a, b] = [new THREE.Color('#f4e3c1'), new THREE.Color('#d8483c')];
  for (let i = 0; i < uv.count; i++) {
    (Math.floor(uv.getX(i) * 12 + 0.001) % 2 ? a : b).toArray(colors, i * 3);
  }
  envelope.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const cloth = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.45,
    sheen: 0.6,
    side: THREE.DoubleSide,
  });
  const basket = mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.18, 16), matte('#9a6a36', 0.85));
  basket.position.y = 0.12;
  group.add(mesh(envelope, cloth), basket);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const rope = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 6), matte('#5a3c1e'));
    rope.position.set(Math.cos(angle) * 0.13, 0.36, Math.sin(angle) * 0.13);
    group.add(rope);
  }
  return group;
}

function beret(): THREE.Object3D {
  const group = new THREE.Group();
  const felt = new THREE.MeshPhysicalMaterial({
    color: '#a3202b',
    roughness: 0.95,
    sheen: 1,
    sheenColor: new THREE.Color('#ff8f8f'),
    sheenRoughness: 0.5,
  });
  const cap = mesh(
    lathe([
      [0.27, 0.02],
      [0.29, 0.02],
      [0.3, 0.13],
      [0.44, 0.2],
      [0.5, 0.29],
      [0.46, 0.38],
      [0.3, 0.45],
      [0.1, 0.48],
      [0, 0.485],
    ]),
    felt,
  );
  const stem = mesh(new THREE.CapsuleGeometry(0.022, 0.09, 6, 10), felt);
  stem.position.y = 0.53;
  const band = mesh(new THREE.TorusGeometry(0.295, 0.03, 10, 40), matte('#1c1418', 0.8));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.06;
  const tilted = new THREE.Group();
  tilted.add(cap, stem, band);
  tilted.rotation.z = 0.2;
  tilted.position.y = 0.2;
  const stand = mesh(new THREE.SphereGeometry(0.26, 28, 18), matte('#e9c9a6', 0.7));
  stand.position.y = 0.2;
  group.add(stand, tilted);
  return group;
}

// ---------------------------------------------------------------- buildings

const STONE = matte('#f0dfbd', 0.8);
const ZINC = new THREE.MeshStandardMaterial({ color: '#6f86a3', roughness: 0.4, metalness: 0.55 });
const BRICK = matte('#a8553c', 0.8);
const GLASS = new THREE.MeshStandardMaterial({
  color: '#ffd98a',
  emissive: '#ffae42',
  emissiveIntensity: 1.1,
  roughness: 0.3,
});

const box = (
  material: THREE.Material,
  size: [number, number, number],
  position: [number, number, number],
) => {
  const result = mesh(new THREE.BoxGeometry(...size), material);
  result.position.set(...position);
  return result;
};

/** Roof with four slopes and a flat top. */
function mansard(width: number, height: number, depth: number, y: number): THREE.Mesh {
  const roof = mesh(new THREE.CylinderGeometry(0.72, 1, height, 4), ZINC);
  roof.geometry = roof.geometry.toNonIndexed().rotateY(Math.PI / 4);
  roof.geometry.scale(width / Math.SQRT2, 1, depth / Math.SQRT2);
  roof.geometry.computeVertexNormals();
  roof.position.y = y + height / 2;
  return roof;
}

export function createHouse(): THREE.Group {
  const house = new THREE.Group();
  house.add(
    box(STONE, [0.38, 0.34, 0.46], [0, 0.17, 0]),
    mansard(0.46, 0.2, 0.54, 0.34),
    box(BRICK, [0.07, 0.2, 0.09], [0.11, 0.56, -0.1]),
    box(GLASS, [0.08, 0.11, 0.01], [-0.09, 0.2, 0.232]),
    box(GLASS, [0.08, 0.11, 0.01], [0.09, 0.2, 0.232]),
  );
  return house;
}

export function createHotel(): THREE.Group {
  const hotel = new THREE.Group();
  hotel.add(
    box(STONE, [1.5, 0.86, 0.52], [0, 0.43, 0]),
    box(BRICK, [1.56, 0.05, 0.58], [0, 0.3, 0]),
    box(STONE, [1.56, 0.05, 0.58], [0, 0.86, 0]),
    mansard(1.56, 0.3, 0.6, 0.88),
    box(BRICK, [0.1, 0.24, 0.12], [-0.55, 1.24, -0.08]),
    box(BRICK, [0.1, 0.24, 0.12], [0.55, 1.24, -0.08]),
    box(metal('#ffd27a'), [0.62, 0.13, 0.05], [0, 0.32, 0.31]),
  );
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 6; i++) {
      const x = -0.6 + i * 0.24;
      hotel.add(
        box(GLASS, [0.11, 0.17, 0.01], [x, 0.47 + row * 0.24, 0.262]),
        box(GLASS, [0.11, 0.17, 0.01], [x, 0.47 + row * 0.24, -0.262]),
      );
    }
  }
  hotel.add(box(GLASS, [0.2, 0.22, 0.01], [0, 0.13, 0.262]));
  return hotel;
}

// ---------------------------------------------------------------- dice

export const DIE_SIZE = 1.05;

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
const FACES = [2, 5, 1, 6, 3, 4] as const;
const NORMALS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;

function faceTexture(value: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff8ea';
  context.fillRect(0, 0, 256, 256);
  for (const [x, y] of PIPS[value]!) {
    const [cx, cy, r] = [128 + x * 62, 128 + y * 62, value === 1 ? 38 : 25];
    const pip = context.createRadialGradient(cx - r * 0.2, cy - r * 0.3, 1, cx, cy, r);
    pip.addColorStop(0, value === 1 ? '#8f1620' : '#120c18');
    pip.addColorStop(1, value === 1 ? '#d6333f' : '#3a2c44');
    context.fillStyle = pip;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createDie(): THREE.Mesh {
  const materials = FACES.map(
    (value) =>
      new THREE.MeshPhysicalMaterial({
        map: faceTexture(value),
        roughness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
      }),
  );
  const die = new THREE.Mesh(
    new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 5, 0.15),
    materials,
  );
  die.castShadow = die.receiveShadow = true;
  return die;
}

/** Orientation of a die that shows this value on top, turned by `yaw`. */
export function dieOrientation(value: number, yaw: number): THREE.Quaternion {
  const normal = new THREE.Vector3(...NORMALS[FACES.indexOf(value as 1)]!);
  const up = new THREE.Vector3(0, 1, 0);
  const upright = new THREE.Quaternion().setFromUnitVectors(normal, up);
  return new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(upright);
}
