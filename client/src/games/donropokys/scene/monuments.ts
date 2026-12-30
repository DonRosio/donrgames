import * as THREE from 'three';
import { archShape, Model, type Finish, type Triple } from './paint.ts';

// Monuments of Paris in the background, at the end of wide avenues. Simplified, larger than life,
// and all from before 1914. Built from simple shapes, their front toward +z, their feet on y = 0,
// each one baked into a single mesh.

const LIMESTONE: Finish = ['#f0dcbd', 'stone'];
const SHADE: Finish = ['#d2b38f', 'stone'];
const OPENING: Finish = ['#4a3540', 'plain'];
const WHITE_STONE: Finish = ['#fbf3e6', 'stone'];
const SLATE: Finish = ['#7681a0', 'grain'];
const LEAD: Finish = ['#a9b4c4', 'stone'];
const GOLD: Finish = ['#ffe04a', 'plain'];
const BRONZE: Finish = ['#6fa08c', 'grain'];
const LAWN: Finish = ['#8cc552', 'grass'];
const PAVING: Finish = ['#d8bfa4', 'paving'];

/** Arc de Triomphe. */
function triumphalArch(): Model {
  const front = new THREE.Shape();
  front.moveTo(-17, 0).lineTo(17, 0).lineTo(17, 34).lineTo(-17, 34).closePath();
  front.holes.push(archShape(11, 23));
  const body = new THREE.ExtrudeGeometry(front, {
    depth: 15,
    bevelEnabled: false,
    curveSegments: 10,
  });
  const model = new Model().add(body, LIMESTONE, [0, 0, -7.5]);
  for (const [y, w] of [
    [24.5, 35.6],
    [32.8, 36.4],
  ] as const) {
    model.block(SHADE, [w, 1.3, w - 18.8], [0, y, 0]);
  }
  model.block(LIMESTONE, [34.6, 2.6, 15.6], [0, 34, 0]);
  for (const face of [1, -1]) {
    for (const side of [1, -1]) {
      // The high reliefs, and the panels above them.
      model
        .block(SHADE, [7, 9.5, 1.4], [side * 11.3, 5, face * 7.9])
        .block(['#e2c49c', 'stone'], [4.2, 3, 2.2], [side * 11.3, 14, face * 7.9])
        .block(SHADE, [7, 4, 0.6], [side * 11.3, 18.6, face * 7.7]);
    }
    for (let i = -7; i <= 7; i++) model.block(SHADE, [1.1, 3.6, 0.5], [i * 2.25, 27.8, face * 7.7]);
  }
  for (const side of [1, -1]) model.arch(6, 14, [side * 17.05, 0, 0], (side * Math.PI) / 2);
  return model;
}

/** Sacré-Cœur, on its hill. */
function whiteBasilica(): Model {
  const hill = 15;
  const model = new Model()
    .add(new THREE.CylinderGeometry(24, 40, hill, 24), LAWN, [0, hill / 2, 0])
    .add(new THREE.BoxGeometry(8, 0.8, 22).rotateX(0.753), ['#efe0c8', 'paving'], [0, 7.8, 32])
    .block(WHITE_STONE, [26, 11, 28], [0, hill, -2])
    .block(WHITE_STONE, [20, 12, 6], [0, hill, 13]);
  for (const x of [-6, 0, 6]) model.arch(4.2, 8, [x, hill + 0.5, 16.05]);
  model.gable(WHITE_STONE, [10, 4, 6], [0, hill + 12, 13]);
  const tall = (x: number, z: number, radius: number, base: number) =>
    model
      .column(WHITE_STONE, radius, 5, [x, base, z], 14)
      .dome(WHITE_STONE, radius * 1.05, 1.9, [x, base + 5, z])
      .column(WHITE_STONE, radius * 0.24, 1.6, [x, base + 5 + radius * 1.95, z], 8)
      .dome(WHITE_STONE, radius * 0.3, 2, [x, base + 6.6 + radius * 1.95, z]);
  for (const x of [-9.5, 9.5]) for (const z of [-11, 7]) tall(x, z, 3, hill + 10);
  model.column(WHITE_STONE, 7.6, 4, [0, hill + 11, -2], 20);
  tall(0, -2, 6.4, hill + 13);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const at: Triple = [Math.sin(angle) * 6.45, hill + 14, -2 + Math.cos(angle) * 6.45];
    model.arch(1.5, 3.4, at, angle);
  }
  model
    .block(WHITE_STONE, [6, 23, 6], [0, hill, -20])
    .dome(WHITE_STONE, 3.2, 2, [0, hill + 23, -20]);
  return model;
}

/** Notre-Dame. */
function gothicCathedral(): Model {
  const model = new Model()
    .block(LIMESTONE, [28, 23, 9], [0, 0, 20])
    .block(LIMESTONE, [15, 19, 46], [0, 0, -7])
    .block(SHADE, [25, 9, 42], [0, 0, -7])
    .gable(SLATE, [15.4, 8, 46], [0, 19, -7])
    .block(LIMESTONE, [31, 18, 9], [0, 0, -5])
    .gable(SLATE, [9.4, 7, 31.4], [0, 18, -5], true);
  for (const x of [-9.4, 9.4]) {
    model.block(LIMESTONE, [9, 13, 9], [x, 23, 20]).block(SHADE, [9.8, 1, 9.8], [x, 36, 20]);
    for (const dx of [-1.9, 1.9]) model.arch(2.1, 10, [x + dx, 24.5, 24.55]);
    for (const dz of [-1.9, 1.9]) {
      model.arch(2.1, 10, [x + Math.sign(x) * 4.55, 24.5, 20 + dz], (Math.sign(x) * Math.PI) / 2);
    }
  }
  for (const y of [9, 21.6]) model.block(SHADE, [28.8, 1.2, 9.8], [0, y, 20]);
  for (const x of [-9, 0, 9]) model.arch(5, 8, [x, 0, 24.6]);
  for (const x of [-9, 9]) model.arch(4, 7, [x, 12, 24.6]);
  model
    .add(new THREE.CircleGeometry(4.1, 24), SHADE, [0, 15.8, 24.6])
    .add(new THREE.CircleGeometry(3.3, 24), ['#4d5f94', 'plain'], [0, 15.8, 24.7])
    .add(new THREE.CircleGeometry(1.1, 12), ['#d98a5a', 'plain'], [0, 15.8, 24.8]);
  // The spire, and the flying buttresses.
  model.add(new THREE.ConeGeometry(1.7, 19, 8), SLATE, [0, 33.5, -5]);
  for (const side of [1, -1]) {
    for (const z of [-26, -20, -14, 4, 10]) {
      const strut = new THREE.BoxGeometry(8, 1, 1).rotateZ(-side * 0.75);
      model
        .add(strut, SHADE, [side * 10.4, 13, z])
        .block(LIMESTONE, [1.4, 13, 1.6], [side * 13.4, 0, z]);
    }
  }
  return model;
}

/** The Panthéon. */
function pantheon(): Model {
  const model = new Model()
    .block(LIMESTONE, [36, 17, 22], [0, 0, -8])
    .block(LIMESTONE, [22, 17, 38], [0, 0, -8])
    .block(SHADE, [37, 1.4, 23], [0, 17, -8])
    .block(SHADE, [24, 1.4, 11], [0, 0, 16])
    .block(LIMESTONE, [23, 2.6, 10], [0, 15.6, 15.5])
    .gable(LIMESTONE, [23, 5.6, 10], [0, 18.2, 15.5])
    .gable(SHADE, [18, 4, 0.3], [0, 18.8, 20.6])
    .block(OPENING, [5, 11, 0.3], [0, 1.4, 11.1]);
  for (let i = 0; i < 6; i++) model.column(WHITE_STONE, 1.15, 14.2, [-9.5 + i * 3.8, 1.4, 19]);
  model.column(SHADE, 10.5, 3, [0, 18, -8], 24).column(LIMESTONE, 7.4, 10, [0, 21, -8], 24);
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    model.column(
      WHITE_STONE,
      0.75,
      8.6,
      [Math.sin(angle) * 9.4, 21, -8 + Math.cos(angle) * 9.4],
      8,
    );
  }
  return model
    .column(SHADE, 10.6, 1.2, [0, 29.6, -8], 24)
    .column(LIMESTONE, 7.6, 3, [0, 30.8, -8], 24)
    .dome(LEAD, 7.8, 1.15, [0, 33.6, -8])
    .column(LIMESTONE, 1.7, 4.4, [0, 42, -8], 10)
    .dome(LEAD, 1.8, 1.5, [0, 46.4, -8]);
}

/** Les Invalides, under their golden dome. */
function goldenDome(): Model {
  const model = new Model()
    .block(LIMESTONE, [74, 12, 11], [0, 0, 10])
    .gable(SLATE, [12, 5.5, 74], [0, 12, 10], true)
    .block(LIMESTONE, [13, 17, 13], [0, 0, 10.6])
    .add(
      new THREE.CylinderGeometry(6.5, 6.5, 13.2, 20, 1, false, 0, Math.PI)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.PI / 2),
      SLATE,
      [0, 17, 10.6],
    )
    .arch(6.5, 13, [0, 0, 17.2]);
  for (let i = -8; i <= 8; i++) {
    if (Math.abs(i) < 2) continue;
    for (const y of [1.6, 7]) model.block(OPENING, [1.7, 3.4, 0.2], [i * 4.2, y, 15.55]);
  }
  model
    .block(LIMESTONE, [27, 20, 25], [0, 0, -12])
    .block(SHADE, [28, 1.3, 26], [0, 20, -12])
    .column(LIMESTONE, 8.6, 10, [0, 21, -12], 24)
    .column(SHADE, 9.8, 1.2, [0, 31, -12], 24)
    .column(LIMESTONE, 8, 4, [0, 32, -12], 24)
    .dome(GOLD, 8.3, 1.25, [0, 36, -12]);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    model.column(WHITE_STONE, 0.8, 9.4, [x * 9.2, 21, -12 + z * 9.2], 8);
    // The ribs of the dome.
    const rib = new THREE.TorusGeometry(8.3, 0.28, 4, 10, Math.PI / 2).scale(1, 1.25, 1);
    model.add(rib, ['#d08a1e', 'plain'], [0, 36, -12], angle);
  }
  return model
    .column(GOLD, 1.9, 4.4, [0, 45.8, -12], 10)
    .dome(GOLD, 1.9, 1.4, [0, 50.2, -12])
    .add(new THREE.ConeGeometry(0.7, 7, 8), GOLD, [0, 55.6, -12]);
}

/** The July Column of the Bastille, and its golden genius. */
function julyColumn(): Model {
  const wing = (side: number) =>
    new THREE.ConeGeometry(0.8, 5, 4).scale(1, 1, 0.35).rotateZ(side * 0.95);
  return new Model()
    .add(new THREE.CylinderGeometry(11, 12, 2.4, 28), SHADE, [0, 1.2, 0])
    .block(WHITE_STONE, [11, 6, 11], [0, 2.4, 0])
    .block(LIMESTONE, [8.4, 5, 8.4], [0, 8.4, 0])
    .column(BRONZE, 2.7, 30, [0, 13.4, 0], 20)
    .column(BRONZE, 3, 0.9, [0, 22, 0], 20)
    .column(BRONZE, 2.9, 0.9, [0, 32, 0], 20)
    .block(BRONZE, [6.6, 1.8, 6.6], [0, 43.4, 0])
    .column(BRONZE, 1.7, 2.6, [0, 45.2, 0], 12)
    .add(new THREE.SphereGeometry(1.4, 12, 8), GOLD, [0, 48.8, 0])
    .column(GOLD, 0.7, 4.4, [0, 50, 0], 8)
    .add(new THREE.SphereGeometry(0.75, 8, 6), GOLD, [0, 55, 0])
    .add(wing(1), GOLD, [-2, 53.6, -0.5])
    .add(wing(-1), GOLD, [2, 53.6, -0.5]);
}

/** The obelisk of the Concorde, between its two fountains. */
function obelisk(): Model {
  const model = new Model()
    .block(WHITE_STONE, [13, 2, 13], [0, 0, 0])
    .block(['#d9a58c', 'stone'], [6, 7, 6], [0, 2, 0])
    .add(
      new THREE.CylinderGeometry(1.75, 2.9, 33, 4),
      ['#e6b597', 'stone'],
      [0, 25.5, 0],
      Math.PI / 4,
    )
    .add(new THREE.ConeGeometry(1.75, 4, 4), GOLD, [0, 44, 0], Math.PI / 4);
  for (const x of [-22, 22]) {
    model
      .add(new THREE.CylinderGeometry(9, 9.6, 1.8, 24), SHADE, [x, 0.9, 0])
      .add(new THREE.CylinderGeometry(8.2, 8.2, 0.3, 24), ['#a9cfe2', 'plain'], [x, 1.8, 0])
      .column(BRONZE, 1, 7, [x, 1.8, 0], 10)
      .add(new THREE.CylinderGeometry(4.6, 1.6, 1.2, 18), BRONZE, [x, 6, 0])
      .add(new THREE.CylinderGeometry(2.6, 0.9, 1, 14), BRONZE, [x, 9.4, 0]);
  }
  return model;
}

export interface Monument {
  /** Null: the Eiffel Tower, made on its own. */
  build: (() => Model) | null;
  x: number;
  z: number;
  /** Radius of its square, without buildings. */
  clear: number;
  /** Smaller than modelled, for its top to stay in the picture. */
  scale?: number;
  /** Half the width of its avenue, near it: it narrows toward the table. */
  avenue: number;
  ground: Finish;
}

/** Two or three on each side of the board: whatever the seat, there is something to look at. */
export const MONUMENTS: readonly Monument[] = [
  { build: null, x: -26, z: -150, clear: 24, avenue: 17, ground: LAWN },
  { build: triumphalArch, x: -108, z: -104, clear: 30, avenue: 19, ground: PAVING },
  { build: whiteBasilica, x: 66, z: -132, clear: 40, avenue: 21, ground: LAWN },
  { build: gothicCathedral, x: 142, z: -34, clear: 34, avenue: 19, ground: PAVING },
  { build: pantheon, x: 132, z: 56, scale: 0.92, clear: 32, avenue: 21, ground: PAVING },
  { build: goldenDome, x: 30, z: 146, scale: 0.82, clear: 40, avenue: 29, ground: LAWN },
  { build: julyColumn, x: -72, z: 122, scale: 0.84, clear: 24, avenue: 13, ground: PAVING },
  { build: obelisk, x: -146, z: 22, clear: 34, avenue: 26, ground: PAVING },
];

/** Nothing is built here: a square, or an avenue leading to it. */
export function isOpen(x: number, z: number, width: number): boolean {
  return MONUMENTS.some((monument) => {
    const far = Math.hypot(monument.x, monument.z);
    const near = Math.hypot(x - monument.x, z - monument.z);
    if (near < monument.clear + width / 2) return true;
    const along = (x * monument.x + z * monument.z) / far;
    if (along < 0 || along > far) return false;
    const aside = Math.abs(x * monument.z - z * monument.x) / far;
    return aside < (monument.avenue * along) / far + width / 2;
  });
}

/** The monuments, on the streets. */
export function createMonuments(paint: THREE.Material): THREE.Mesh[] {
  return MONUMENTS.flatMap(({ build, x, z, scale = 1 }) => {
    if (!build) return [];
    const place = new THREE.Matrix4()
      .makeRotationY(Math.atan2(-x, -z))
      .scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(x, 0, z);
    return [build().build(paint, place)];
  });
}
