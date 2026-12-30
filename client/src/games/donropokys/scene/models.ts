import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Piece } from '@mini-jeux/shared/games/donropokys';

// The pieces, modelled here from simple shapes: tokens, houses, hotel, dice. Each one is built
// from many small parts, then baked into one mesh per finish, to draw them in a few calls.

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

const mesh = (geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial): Part =>
  new THREE.Mesh(geometry, material);

/** One material for all the parts with the same finish: their colour is in their vertices. */
const FINISHES = new Map<string, THREE.MeshStandardMaterial>();
function finishOf(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const { roughness, metalness, side } = material;
  const glows = material.emissiveIntensity > 0 && material.emissive.getHex() !== 0;
  const key = [roughness, metalness, side, glows].join();
  let finish = FINISHES.get(key);
  if (!finish) {
    finish = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, side });
    if (glows) {
      finish.emissive.copy(material.emissive);
      finish.emissiveIntensity = material.emissiveIntensity;
    }
    FINISHES.set(key, finish);
  }
  return finish;
}

/** Merges the parts of a model, whose origin is on the board. */
function bake(source: THREE.Object3D): THREE.Group {
  source.updateMatrixWorld(true);
  const parts = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>();
  source.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const { geometry, material, matrixWorld } = object as Part;
    const part = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    part.applyMatrix4(matrixWorld).deleteAttribute('uv');
    if (!material.vertexColors) {
      const colors = new Float32Array(part.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) material.color.toArray(colors, i);
      part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const finish = finishOf(material);
    parts.set(finish, [...(parts.get(finish) ?? []), part]);
    geometry.dispose();
  });
  const model = new THREE.Group();
  for (const [finish, geometries] of parts) {
    const merged = new THREE.Mesh(mergeGeometries(geometries), finish);
    merged.castShadow = merged.receiveShadow = true;
    model.add(merged);
  }
  return model;
}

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
const TOKEN_BODIES: Record<Piece, () => THREE.Object3D> = {
  tower,
  croissant,
  pigeon,
  coffee,
  balloon,
  beret,
  windmill,
  champagne,
  frog,
  rocket,
  crown,
  macaron,
};

/** A piece on an enamel base of its player's colour. */
export function createToken(piece: Piece, color: string): THREE.Group {
  const token = new THREE.Group();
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
  const body = TOKEN_BODIES[piece]();
  body.position.y = 0.16;
  token.add(base, ring, body);
  return bake(token);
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
  const crust = matte('#d58a35', 0.4);
  const dark = matte('#a55a1c', 0.4);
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
  group.position.y = -0.27;
  const holder = new THREE.Group();
  holder.add(group);
  return holder;
}

function pigeon(): THREE.Object3D {
  const group = new THREE.Group();
  const grey = matte('#8d99ad', 0.55);
  const wing = matte('#5f6a80', 0.55);
  const neck = new THREE.MeshStandardMaterial({ color: '#3f8f80', roughness: 0.3, metalness: 0.5 });
  const sphere = new THREE.SphereGeometry(1, 28, 20);
  const add = (
    material: THREE.MeshStandardMaterial,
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
  const cloth = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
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
  const felt = matte('#b3232f', 0.8);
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

/** A red mill, its sails facing the player. */
function windmill(): THREE.Object3D {
  const group = new THREE.Group();
  const red = matte('#c2272d', 0.5);
  const cream = matte('#f6e3c0', 0.6);
  const wood = matte('#5a3420', 0.8);
  const walls = mesh(new THREE.CylinderGeometry(0.21, 0.33, 0.78, 8), red);
  walls.position.y = 0.39;
  const gallery = mesh(new THREE.CylinderGeometry(0.37, 0.35, 0.05, 8), cream);
  gallery.position.y = 0.3;
  const cap = mesh(new THREE.SphereGeometry(0.235, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), wood);
  cap.position.y = 0.77;
  cap.scale.y = 1.15;
  const door = mesh(new THREE.BoxGeometry(0.13, 0.2, 0.04), wood);
  door.position.set(0, 0.1, 0.3);
  group.add(walls, gallery, cap, door);
  for (const [x, y, z] of [
    [-0.09, 0.45, 0.25],
    [0.09, 0.45, 0.25],
  ] as const) {
    const pane = mesh(new THREE.BoxGeometry(0.06, 0.09, 0.03), GLASS);
    pane.position.set(x, y, z);
    group.add(pane);
  }
  const sails = new THREE.Group();
  const hub = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 12).rotateX(Math.PI / 2), wood);
  hub.position.z = -0.06;
  sails.add(hub);
  for (let i = 0; i < 4; i++) {
    const sail = new THREE.Group();
    const arm = mesh(new THREE.BoxGeometry(0.03, 0.5, 0.025), wood);
    arm.position.y = 0.25;
    const cloth = mesh(new THREE.BoxGeometry(0.12, 0.36, 0.014), cream);
    cloth.position.set(0.07, 0.31, 0);
    sail.add(arm, cloth);
    for (let bar = 0; bar < 4; bar++) {
      const slat = mesh(new THREE.BoxGeometry(0.13, 0.018, 0.024), red);
      slat.position.set(0.07, 0.16 + bar * 0.1, 0);
      sail.add(slat);
    }
    sail.rotation.z = Math.PI / 4 + (i * Math.PI) / 2;
    sails.add(sail);
  }
  sails.position.set(0, 0.8, 0.31);
  group.add(sails);
  return group;
}

function champagne(): THREE.Object3D {
  const group = new THREE.Group();
  const glass = matte('#1f5a35', 0.18);
  const foil = metal('#ffd27a');
  const bottle = lathe([
    [0, 0],
    [0.24, 0],
    [0.26, 0.03],
    [0.26, 0.5],
    [0.23, 0.62],
    [0.13, 0.78],
    [0.095, 0.9],
    [0, 0.9],
  ]);
  const neck = lathe([
    [0.145, 0.76],
    [0.105, 0.88],
    [0.09, 1.02],
    [0.105, 1.04],
    [0.105, 1.08],
    [0, 1.08],
  ]);
  const cork = mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.1, 20), matte('#d8b07a', 0.8));
  cork.position.y = 1.13;
  const label = mesh(
    new THREE.CylinderGeometry(0.265, 0.265, 0.24, 32, 1, true, -1.1, 2.2),
    new THREE.MeshStandardMaterial({ color: '#fff3d6', roughness: 0.7, side: THREE.DoubleSide }),
  );
  label.position.y = 0.3;
  const seal = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 24).rotateX(Math.PI / 2), foil);
  seal.position.set(0, 0.32, 0.268);
  group.add(mesh(bottle, glass), mesh(neck, foil), cork, label, seal);
  return group;
}

function frog(): THREE.Object3D {
  const group = new THREE.Group();
  const skin = matte('#5fae3c', 0.4);
  const belly = matte('#d9e9a0', 0.5);
  const dark = matte('#141018', 0.2);
  const sphere = new THREE.SphereGeometry(1, 28, 20);
  const add = (
    material: THREE.MeshStandardMaterial,
    position: [number, number, number],
    scale: [number, number, number],
    turn = 0,
  ) => {
    const part = mesh(sphere.clone(), material);
    part.position.set(...position);
    part.scale.set(...scale);
    part.rotation.y = turn;
    group.add(part);
  };
  add(skin, [0, 0.32, -0.04], [0.3, 0.3, 0.32]);
  add(belly, [0, 0.27, 0.07], [0.23, 0.23, 0.25]);
  add(skin, [0, 0.62, 0.08], [0.31, 0.2, 0.26]);
  for (const side of [-1, 1]) {
    add(skin, [side * 0.17, 0.78, 0.12], [0.11, 0.12, 0.11]);
    add(matte('#fdf6d8', 0.3), [side * 0.185, 0.8, 0.17], [0.075, 0.08, 0.075]);
    add(dark, [side * 0.19, 0.8, 0.225], [0.035, 0.045, 0.035]);
    // Folded back legs, and front ones.
    add(skin, [side * 0.31, 0.16, -0.02], [0.12, 0.16, 0.26], side * 0.35);
    add(skin, [side * 0.34, 0.04, 0.2], [0.09, 0.04, 0.16], side * 0.5);
    add(skin, [side * 0.16, 0.14, 0.27], [0.055, 0.16, 0.06]);
    add(skin, [side * 0.17, 0.03, 0.33], [0.08, 0.03, 0.09]);
  }
  const mouth = mesh(new THREE.TorusGeometry(0.2, 0.012, 8, 32, Math.PI), dark);
  mouth.rotation.set(Math.PI * 0.62, 0, Math.PI);
  mouth.position.set(0, 0.62, 0.15);
  mouth.scale.set(1.15, 1, 1);
  group.add(mouth);
  group.scale.setScalar(1.15);
  return group;
}

function rocket(): THREE.Object3D {
  const group = new THREE.Group();
  const white = matte('#f4f1ea', 0.3);
  const red = matte('#d8352f', 0.35);
  const body = lathe([
    [0, 0.16],
    [0.14, 0.16],
    [0.2, 0.3],
    [0.235, 0.52],
    [0.22, 0.76],
    [0.17, 0.95],
  ]);
  const nose = lathe([
    [0.17, 0.95],
    [0.1, 1.1],
    [0.03, 1.21],
    [0, 1.24],
  ]);
  const nozzle = mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.12, 24), matte('#4a4f5c', 0.4));
  nozzle.position.y = 0.12;
  const rim = mesh(new THREE.TorusGeometry(0.095, 0.025, 12, 32), metal('#ffd27a'));
  rim.position.set(0, 0.68, 0.222);
  const pane = mesh(new THREE.SphereGeometry(0.085, 20, 14), matte('#5cc4f2', 0.12));
  pane.position.set(0, 0.68, 0.205);
  pane.scale.z = 0.45;
  group.add(mesh(body, white), mesh(nose, red), nozzle, rim, pane);
  const outline = new THREE.Shape();
  outline.moveTo(0, 0.5);
  outline.quadraticCurveTo(0.24, 0.4, 0.26, 0);
  outline.quadraticCurveTo(0.14, 0.14, 0, 0.16);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Group();
    const blade = mesh(
      new THREE.ExtrudeGeometry(outline, { depth: 0.035, bevelEnabled: false }),
      red,
    );
    blade.position.set(0.17, 0, -0.018);
    fin.add(blade);
    fin.rotation.y = Math.PI / 4 + (i * Math.PI) / 2;
    group.add(fin);
  }
  return group;
}

function crown(): THREE.Object3D {
  const group = new THREE.Group();
  const gold = metal('#ffc95a');
  const velvet = mesh(new THREE.SphereGeometry(0.33, 28, 16), matte('#8f1d3f', 0.85));
  velvet.scale.set(1, 0.85, 1);
  velvet.position.y = 0.3;
  const band = lathe([
    [0.35, 0.02],
    [0.4, 0.02],
    [0.41, 0.08],
    [0.385, 0.12],
    [0.385, 0.2],
    [0.4, 0.24],
    [0.36, 0.25],
  ]);
  group.add(velvet, mesh(band, gold));
  const jewels = ['#e5484d', '#3e8ef7', '#3dbb6b'];
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    const high = i % 2 === 0;
    const point = mesh(new THREE.ConeGeometry(0.1, high ? 0.42 : 0.28, 4), gold);
    point.position.set(x * 0.4, high ? 0.43 : 0.36, z * 0.4);
    point.rotation.y = angle + Math.PI / 4;
    const pearl = mesh(
      new THREE.SphereGeometry(high ? 0.055 : 0.04, 16, 12),
      matte('#fff6e6', 0.2),
    );
    pearl.position.set(x * 0.4, high ? 0.66 : 0.51, z * 0.4);
    const jewel = mesh(new THREE.SphereGeometry(0.045, 14, 10), matte(jewels[i % 3]!, 0.12));
    jewel.position.set(x * 0.395, 0.16, z * 0.395);
    group.add(point, pearl, jewel);
  }
  const top = mesh(new THREE.SphereGeometry(0.06, 16, 12), gold);
  top.position.y = 0.6;
  group.add(top);
  return group;
}

/** Three of them, stacked. */
function macaron(): THREE.Object3D {
  const group = new THREE.Group();
  const shell = [
    [0, 0],
    [0.37, 0],
    [0.39, 0.02],
    [0.36, 0.035],
    [0.375, 0.06],
    [0.32, 0.12],
    [0.2, 0.155],
    [0, 0.16],
  ] as const;
  (
    [
      ['#f29bb2', '#fff0e0', 0, 0.03],
      ['#a9d98b', '#7a4a2a', 0.37, -0.04],
      ['#f6cf6b', '#c8415b', 0.74, 0.02],
    ] as const
  ).forEach(([color, cream, y, shift], i) => {
    const one = new THREE.Group();
    const top = mesh(lathe(shell), matte(color, 0.6));
    top.position.y = 0.21;
    const bottom = mesh(lathe(shell), matte(color, 0.6));
    bottom.position.y = 0.14;
    bottom.rotation.x = Math.PI;
    const filling = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.09, 32), matte(cream, 0.6));
    filling.position.y = 0.175;
    one.add(top, bottom, filling);
    one.position.set(shift, y, -shift);
    one.rotation.set(0.05 * (i - 1), i, 0.04 * (1 - i));
    group.add(one);
  });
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
  material: THREE.MeshStandardMaterial,
  size: [number, number, number],
  position: [number, number, number],
) => {
  const result = mesh(new THREE.BoxGeometry(...size), material);
  result.position.set(...position);
  return result;
};

/** Roof with four slopes and a flat top. */
function mansard(width: number, height: number, depth: number, y: number): Part {
  const roof = mesh(new THREE.CylinderGeometry(0.72, 1, height, 4), ZINC);
  roof.geometry = roof.geometry.toNonIndexed().rotateY(Math.PI / 4);
  roof.geometry.scale(width / Math.SQRT2, 1, depth / Math.SQRT2);
  roof.geometry.computeVertexNormals();
  roof.position.y = y + height / 2;
  return roof;
}

/** Models used many times share their geometry. */
const once = (build: () => THREE.Group) => {
  let model: THREE.Group | null = null;
  return () => (model ??= bake(build())).clone();
};

export const createHouse = once(() => {
  const house = new THREE.Group();
  house.add(
    box(STONE, [0.38, 0.34, 0.46], [0, 0.17, 0]),
    mansard(0.46, 0.2, 0.54, 0.34),
    box(BRICK, [0.07, 0.2, 0.09], [0.11, 0.56, -0.1]),
    box(GLASS, [0.08, 0.11, 0.01], [-0.09, 0.2, 0.232]),
    box(GLASS, [0.08, 0.11, 0.01], [0.09, 0.2, 0.232]),
  );
  return house;
});

export const createHotel = once(() => {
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
});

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
  const geometry = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 5, 0.15);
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

/** Orientation of a die that shows this value on top, turned by `yaw`. */
export function dieOrientation(value: number, yaw: number): THREE.Quaternion {
  const normal = new THREE.Vector3(...NORMALS[FACES.indexOf(value as 1)]!);
  const up = new THREE.Vector3(0, 1, 0);
  const upright = new THREE.Quaternion().setFromUnitVectors(normal, up);
  return new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(upright);
}
