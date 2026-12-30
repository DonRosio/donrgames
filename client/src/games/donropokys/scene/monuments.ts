import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Monuments of Paris in the background, at the end of wide avenues. Simplified, larger than life,
// and all from before 1914. Built from simple shapes, their front toward +z, their feet on y = 0,
// each one baked into a single mesh.

const LIMESTONE = '#e6c9a2';
const SHADE = '#c39f78';
const OPENING = '#5b4048';
const WHITE_STONE = '#f3e6d6';
const SLATE = '#59627c';
const LEAD = '#8791a5';
const GOLD = '#f0b83c';
const BRONZE = '#6f9180';
const LAWN = '#55753a';

type Triple = readonly [number, number, number];

class Model {
  readonly #parts: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, color: string, at: Triple = [0, 0, 0], turn = 0): this {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (turn !== 0) part.rotateY(turn);
    part.translate(...at).deleteAttribute('uv');
    const tint = new THREE.Color(color);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.#parts.push(part);
    return this;
  }

  /** A block standing on `y`. */
  block(color: string, [w, h, d]: Triple, [x, y, z]: Triple = [0, 0, 0]): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, [x, y + h / 2, z]);
  }

  column(color: string, radius: number, height: number, [x, y, z]: Triple, sides = 12): this {
    return this.add(new THREE.CylinderGeometry(radius * 0.88, radius, height, sides), color, [
      x,
      y + height / 2,
      z,
    ]);
  }

  /** A roof with two slopes along z, or along x. */
  gable(color: string, [w, h, d]: Triple, [x, y, z]: Triple, alongX = false): this {
    const shape = new THREE.Shape();
    shape
      .moveTo(-w / 2, 0)
      .lineTo(w / 2, 0)
      .lineTo(0, h)
      .closePath();
    const roof = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    roof.translate(0, 0, -d / 2);
    return this.add(roof, color, [x, y, z], alongX ? Math.PI / 2 : 0);
  }

  /** A dome, `stretch` times higher than half a ball. */
  dome(color: string, radius: number, stretch: number, [x, y, z]: Triple): this {
    const half = new THREE.SphereGeometry(radius, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    return this.add(half.scale(1, stretch, 1), color, [x, y, z]);
  }

  /** A dark doorway or window with a round top, on a face turned toward +z. */
  arch(width: number, height: number, [x, y, z]: Triple, turn = 0): this {
    return this.add(new THREE.ShapeGeometry(archShape(width, height), 8), OPENING, [x, y, z], turn);
  }

  build(): THREE.Mesh {
    const model = new THREE.Mesh(mergeGeometries(this.#parts), PAINT);
    this.#parts.forEach((part) => part.dispose());
    return model;
  }
}

const PAINT = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

function archShape(width: number, height: number): THREE.Shape {
  const half = width / 2;
  const shape = new THREE.Shape();
  shape
    .moveTo(-half, 0)
    .lineTo(half, 0)
    .lineTo(half, height - half);
  shape.absarc(0, height - half, half, 0, Math.PI, false);
  return shape.closePath() as THREE.Shape;
}

/** Arc de Triomphe. */
function triumphalArch(): THREE.Mesh {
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
        .block('#d6b48c', [4.2, 3, 2.2], [side * 11.3, 14, face * 7.9])
        .block(SHADE, [7, 4, 0.6], [side * 11.3, 18.6, face * 7.7]);
    }
    for (let i = -7; i <= 7; i++) model.block(SHADE, [1.1, 3.6, 0.5], [i * 2.25, 27.8, face * 7.7]);
  }
  for (const side of [1, -1]) model.arch(6, 14, [side * 17.05, 0, 0], (side * Math.PI) / 2);
  return model.build();
}

/** Sacré-Cœur, on its hill. */
function whiteBasilica(): THREE.Mesh {
  const hill = 15;
  const model = new Model()
    .add(new THREE.CylinderGeometry(24, 40, hill, 24), LAWN, [0, hill / 2, 0])
    .add(new THREE.BoxGeometry(8, 0.8, 22).rotateX(0.753), '#e0cdb2', [0, 7.8, 32])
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
  return model.build();
}

/** Notre-Dame. */
function gothicCathedral(): THREE.Mesh {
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
    .add(new THREE.CircleGeometry(3.3, 24), '#4d5f94', [0, 15.8, 24.7])
    .add(new THREE.CircleGeometry(1.1, 12), '#d98a5a', [0, 15.8, 24.8]);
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
  return model.build();
}

/** The Panthéon. */
function pantheon(): THREE.Mesh {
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
    .dome(LEAD, 1.8, 1.5, [0, 46.4, -8])
    .build();
}

/** Les Invalides, under their golden dome. */
function goldenDome(): THREE.Mesh {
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
    model.add(rib, '#c98a1e', [0, 36, -12], angle);
  }
  return model
    .column(GOLD, 1.9, 4.4, [0, 45.8, -12], 10)
    .dome(GOLD, 1.9, 1.4, [0, 50.2, -12])
    .add(new THREE.ConeGeometry(0.7, 7, 8), GOLD, [0, 55.6, -12])
    .build();
}

/** The July Column of the Bastille, and its golden genius. */
function julyColumn(): THREE.Mesh {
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
    .add(wing(-1), GOLD, [2, 53.6, -0.5])
    .build();
}

/** The obelisk of the Concorde, between its two fountains. */
function obelisk(): THREE.Mesh {
  const model = new Model()
    .block(WHITE_STONE, [13, 2, 13], [0, 0, 0])
    .block('#c98f78', [6, 7, 6], [0, 2, 0])
    .add(new THREE.CylinderGeometry(1.75, 2.9, 33, 4), '#d9a184', [0, 25.5, 0], Math.PI / 4)
    .add(new THREE.ConeGeometry(1.75, 4, 4), GOLD, [0, 44, 0], Math.PI / 4);
  for (const x of [-22, 22]) {
    model
      .add(new THREE.CylinderGeometry(9, 9.6, 1.8, 24), SHADE, [x, 0.9, 0])
      .add(new THREE.CylinderGeometry(8.2, 8.2, 0.3, 24), '#9fc4d8', [x, 1.8, 0])
      .column(BRONZE, 1, 7, [x, 1.8, 0], 10)
      .add(new THREE.CylinderGeometry(4.6, 1.6, 1.2, 18), BRONZE, [x, 6, 0])
      .add(new THREE.CylinderGeometry(2.6, 0.9, 1, 14), BRONZE, [x, 9.4, 0]);
  }
  return model.build();
}

export interface Monument {
  /** Null: the Eiffel Tower, made on its own. */
  build: (() => THREE.Mesh) | null;
  x: number;
  z: number;
  /** Radius of its square, without buildings. */
  clear: number;
  /** Smaller than modelled, for its top to stay in the picture. */
  scale?: number;
  /** Half the width of its avenue, near it: it narrows toward the table. */
  avenue: number;
  ground: string;
}

const PAVING = '#a5806c';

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
    if (Math.hypot(x - monument.x, z - monument.z) < monument.clear) return true;
    const along = (x * monument.x + z * monument.z) / far;
    if (along < 0 || along > far) return false;
    const aside = Math.abs(x * monument.z - z * monument.x) / far;
    return aside < (monument.avenue * along) / far + width / 2;
  });
}

/** The monuments, their avenues and their trees, on the ground at y = 0. */
export function createMonuments(): THREE.Group {
  const group = new THREE.Group();
  const paths = new Model();
  const trees: THREE.Vector3[] = [];
  for (const { build, x, z, scale = 1, clear, avenue, ground } of MONUMENTS) {
    const far = Math.hypot(x, z);
    const facing = Math.atan2(-x, -z);
    if (build) {
      const model = build();
      model.position.set(x, 0, z);
      model.rotation.y = facing;
      model.scale.setScalar(scale);
      group.add(model);
    }
    paths.add(new THREE.CircleGeometry(clear, 32).rotateX(-Math.PI / 2), ground, [x, 0.2, z]);
    const lane = new THREE.PlaneGeometry(avenue * 0.8, far - 40).rotateX(-Math.PI / 2);
    paths.add(lane.translate(0, 0, (far - 40) / 2), ground, [x, 0.1, z], facing);
    // Two rows of trees along the avenue, seen past the edge of the table.
    const [aheadX, aheadZ] = [x / far, z / far];
    for (let along = 82; along < far - clear * 0.75; along += 4.6) {
      const aside = Math.min((avenue * along) / far, avenue * 0.8) * 0.82 + 1;
      for (const side of [1, -1]) {
        trees.push(
          new THREE.Vector3(
            aheadX * along - aheadZ * aside * side,
            0,
            aheadZ * along + aheadX * aside * side,
          ),
        );
      }
    }
  }
  group.add(paths.build(), plant(trees));
  return group;
}

function plant(places: readonly THREE.Vector3[]): THREE.InstancedMesh {
  const crown = new THREE.IcosahedronGeometry(1, 1).translate(0, 1.5, 0);
  const leaves = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const trees = new THREE.InstancedMesh(crown, leaves, places.length);
  const tree = new THREE.Object3D();
  const tint = new THREE.Color();
  places.forEach((place, i) => {
    tree.position.copy(place);
    tree.rotation.y = i;
    tree.scale.set(2.1, 2.7 + Math.random(), 2.1);
    tree.updateMatrix();
    trees.setMatrixAt(i, tree.matrix);
    trees.setColorAt(
      i,
      tint.setHSL(0.26 + Math.random() * 0.05, 0.45, 0.13 + Math.random() * 0.06),
    );
  });
  trees.computeBoundingSphere();
  return trees;
}
