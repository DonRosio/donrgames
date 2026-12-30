import * as THREE from 'three';
import { MONUMENTS } from './monuments.ts';
import { Model, ORDER, seeded, STREETS, type Finish, type Paints } from './paint.ts';
import { banks } from './river.ts';

// Squares, avenues and lawns around the monuments, trees, street lamps, and two balloons.

const LAWN: Finish = ['#8cc552', 'grass'];
const HEDGE: Finish = ['#4d6f3c', 'grain'];
const GRAVEL: Finish = ['#ecd6b4', 'grain'];
const PAVING: Finish = ['#dcc4a8', 'paving'];
const PALE: Finish = ['#f3e3cb', 'paving'];
const BEDS: readonly Finish[] = [
  ['#d8607a', 'grain'],
  ['#e8b04a', 'grain'],
  ['#b48ad0', 'grain'],
];

/** Flat shapes lie one on the other: this far apart, or they would flicker from the table. */
const LAYER = 0.16;

const disc = (radius: number, inner = 0) =>
  (inner > 0
    ? new THREE.RingGeometry(inner, radius, 40, 1)
    : new THREE.CircleGeometry(radius, 40)
  ).rotateX(-Math.PI / 2);
/** A band along z, from `from` to `to`; cut in pieces for the haze to be smooth. */
const lane = (width: number, from: number, to: number, x = 0) =>
  new THREE.PlaneGeometry(width, to - from, 1, 10)
    .rotateX(-Math.PI / 2)
    .translate(x, 0, (from + to) / 2);

type Point = [x: number, z: number];

export function createGardens({ surface, lights }: Paints): THREE.Object3D[] {
  const random = seeded(33);
  const ground = new Model();
  const trees: Point[] = banks(1, 5.4);
  const lamps: THREE.Vector3[] = banks(3, 2.4).map(([x, z]) => new THREE.Vector3(x, 5.6, z));

  for (const { x, z, clear, avenue, ground: finish, lamps: own = [] } of MONUMENTS) {
    const far = Math.hypot(x, z);
    // Seen from the monument: +z runs down the avenue, toward the table.
    const facing = Math.atan2(-x, -z);
    const put = (geometry: THREE.BufferGeometry, look: Finish, layer: number) =>
      ground.add(geometry, look, [x, layer * LAYER, z], facing);
    const world = (across: number, ahead: number): Point => [
      x + Math.cos(facing) * across + Math.sin(facing) * ahead,
      z - Math.sin(facing) * across + Math.cos(facing) * ahead,
    ];
    const garden = finish[1] === 'grass';
    const end = far - 45;

    put(disc(clear), garden ? GRAVEL : PAVING, 1);
    put(lane(avenue * 0.86, 0, end), garden ? GRAVEL : PAVING, 2);
    if (garden) {
      // Two lawns on each side of the middle path, crossed by others, edged with flowers.
      const half = avenue * 0.33;
      for (let from = clear * 0.62; from < end - 10; from += 21) {
        for (const side of [1, -1]) {
          put(lane(half * 0.88, from, from + 17, side * half * 0.6), LAWN, 3);
          const bed = BEDS[Math.floor(random() * BEDS.length)]!;
          for (const edge of [from + 0.9, from + 16.1]) {
            put(
              new THREE.PlaneGeometry(half * 0.7, 1.3)
                .rotateX(-Math.PI / 2)
                .translate(side * half * 0.6, 0, edge),
              bed,
              4,
            );
          }
        }
      }
      put(disc(clear * 0.94, clear * 0.66), LAWN, 3);
    } else {
      put(disc(clear * 0.9, clear * 0.84), PALE, 3);
      put(disc(clear * 0.62, clear * 0.58), PALE, 3);
      // Grass and hedges in the corners of the square.
      for (let corner = 0; corner < 4; corner++) {
        const from = (corner * Math.PI) / 2 + 0.42;
        const plot = new THREE.RingGeometry(clear * 0.66, clear * 0.82, 14, 1, from, 0.74);
        put(plot.rotateX(-Math.PI / 2), LAWN, 3);
      }
    }
    for (const [across, ahead] of own) lamps.push(vectorAt(world(across, ahead), 3.6));
    // A hedge along each side of the avenue, then trees and lamps.
    for (const side of [1, -1]) {
      const hedge = new THREE.BoxGeometry(0.9, 1.1, end - clear * 0.8);
      hedge.translate(side * avenue * 0.4, 0.6, (end + clear * 0.8) / 2);
      ground.add(hedge, HEDGE, [x, 0, z], facing);
      for (let ahead = clear * 0.8; ahead < end; ahead += 5) {
        trees.push(world(side * (avenue * 0.43 + 1.6), ahead));
        if (Math.round(ahead) % 2 === 0)
          lamps.push(vectorAt(world(side * avenue * 0.36, ahead), 4.6));
      }
    }
    for (let turn = 0.35; turn < Math.PI * 2 - 0.3; turn += 5.4 / clear) {
      // Not in front of the monument.
      if (Math.cos(turn) > 0.55) continue;
      trees.push(world(Math.sin(turn) * clear * 0.97, Math.cos(turn) * clear * 0.97));
    }
  }

  const floor = ground.build(surface, undefined, 6);
  return [floor, ...plant(trees, surface, random), lamp(lamps, lights)];
}

const vectorAt = ([x, z]: Point, y: number) => new THREE.Vector3(x, y, z);

/** Parts of the plane, all around: the trees behind the camera are not drawn. */
const SECTORS = 8;

/** One lumpy crown, drawn everywhere with its own size and shade of green. */
function plant(
  places: readonly Point[],
  paint: THREE.Material,
  random: () => number,
): THREE.InstancedMesh[] {
  const crown = crownShape(paint);
  const sectors: Point[][] = Array.from({ length: SECTORS }, () => []);
  for (const place of places) {
    const turn = Math.atan2(place[1], place[0]) / (Math.PI * 2) + 1;
    sectors[Math.floor(turn * SECTORS) % SECTORS]!.push(place);
  }
  const tree = new THREE.Object3D();
  const tint = new THREE.Color();
  return sectors.map((sector) => {
    const trees = new THREE.InstancedMesh(crown, paint, sector.length);
    sector.forEach(([x, z], i) => {
      tree.position.set(x, STREETS, z);
      const size = 0.82 + random() * 0.36;
      tree.scale.set(size, size * (0.95 + random() * 0.35), size);
      tree.updateMatrix();
      trees.setMatrixAt(i, tree.matrix);
      // Here and there, a tree already turns gold.
      if (random() < 0.07) tint.setHSL(0.105 + random() * 0.03, 0.62, 0.4);
      else tint.setHSL(0.27 + random() * 0.07, 0.5, 0.24 + random() * 0.09);
      trees.setColorAt(i, tint);
    });
    trees.computeBoundingSphere();
    // The far ones are drawn a little lower than they are.
    trees.boundingSphere!.radius += 12;
    trees.renderOrder = ORDER.city;
    return trees;
  });
}

function crownShape(paint: THREE.Material): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const position = ball.getAttribute('position');
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // The same corner always moves the same way: no holes between the faces.
    const lump = Math.sin(point.x * 5.1 + point.y * 3.7) * Math.cos(point.z * 4.3 + point.y * 2.9);
    point.multiplyScalar(1 + lump * 0.16);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  const model = new Model().add(ball.scale(3, 3, 3), ['#ffffff', 'grain'], [0, 4.6, 0]);
  const { geometry } = model.build(paint, undefined, 5);
  geometry.translate(0, -STREETS, 0);
  return geometry;
}

/** Points of light at these places above the streets. */
function lamp(places: readonly THREE.Vector3[], paint: THREE.ShaderMaterial): THREE.Points {
  return createLights(
    places.map((place) => ({ place: place.clone().setY(place.y + STREETS), size: 3, phase: 0 })),
    paint,
  );
}

export interface Light {
  place: THREE.Vector3;
  size: number;
  /** 0: steady. */
  phase: number;
}

export function createLights(lights: readonly Light[], paint: THREE.ShaderMaterial): THREE.Points {
  const geometry = new THREE.BufferGeometry().setFromPoints(lights.map(({ place }) => place));
  for (const name of ['size', 'phase'] as const) {
    const values = new Float32Array(lights.map((light) => light[name]));
    geometry.setAttribute(name, new THREE.BufferAttribute(values, 1));
  }
  const points = new THREE.Points(geometry, paint);
  points.frustumCulled = false;
  points.renderOrder = ORDER.lights;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    paint.uniforms.height!.value = renderer.getDrawingBufferSize(size).y;
  };
  return points;
}

/** Two hot-air balloons far above the roofs, rising and sinking slowly. */
export function createBalloons(paint: THREE.Material): {
  objects: THREE.Object3D[];
  drift: (seconds: number) => void;
} {
  const balloons = (
    [
      { x: 38, y: -8, z: -205, colors: ['#f4e6cf', '#c9484f'] },
      { x: -205, y: -4, z: 60, colors: ['#f0c04e', '#47609c'] },
      { x: 150, y: -10, z: 142, colors: ['#f4e6cf', '#4f8a72'] },
    ] as const
  ).map(({ x, y, z, colors }) => {
    const model = new Model();
    const outline = (
      [
        [0.9, -8.2],
        [2.6, -5.6],
        [5, -2],
        [6, 1.4],
        [5.6, 4],
        [4, 6.1],
        [1.9, 7.2],
        [0, 7.5],
      ] as const
    ).map(([radius, height]) => new THREE.Vector2(radius, height));
    for (let gore = 0; gore < 16; gore++) {
      const from = (gore * Math.PI) / 8;
      const slice = new THREE.LatheGeometry(outline, 2, from, Math.PI / 8);
      model.add(slice, [colors[gore % 2]!, 'plain'], [0, 60, 0]);
    }
    model.block(['#7a4f34', 'plain'], [1.7, 1.5, 1.7], [0, 48.6, 0]);
    const object = model.build(paint, undefined, 1);
    object.position.set(x, y - STREETS - 60, z);
    return { object, level: object.position.y };
  });
  return {
    objects: balloons.map(({ object }) => object),
    drift: (seconds) => {
      balloons.forEach(({ object, level }, i) => {
        object.position.y = level + Math.sin(seconds / 9 + i * 2) * 1.6;
      });
    },
  };
}
