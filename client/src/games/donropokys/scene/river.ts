import * as THREE from 'three';
import { Model, ORDER, STREETS, type Finish } from './paint.ts';

// The Seine, its quays, its bridges and two boats.

const WIDTH = 24;
const QUAY = 3.2;
const STONE: Finish = ['#e2cba9', 'stone'];
const PALE: Finish = ['#f0e2cc', 'stone'];

const COURSE = new THREE.CatmullRomCurve3(
  (
    [
      [-330, 140],
      [-240, 88],
      [-165, 90],
      [-98, 66],
      [-40, 26],
      [40, -28],
      [92, -68],
      [150, -84],
      [225, -72],
      [330, -120],
    ] as const
  ).map(([x, z]) => new THREE.Vector3(x, 0, z)),
);
/** Points of the middle of the river, regularly spaced, with the direction of the water. */
const STATIONS = COURSE.getSpacedPoints(130).map((point, i) => ({
  point,
  along: COURSE.getTangentAt(i / 130).normalize(),
}));

/** Distance from the edge of the quays: negative in the river. */
export function fromRiver(x: number, z: number): number {
  let near = Infinity;
  for (const { point } of STATIONS) near = Math.min(near, Math.hypot(point.x - x, point.z - z));
  return near - WIDTH / 2 - QUAY;
}

type Side = 1 | -1;
/** Point beside the river: `out` from its middle, on one bank. */
const beside = ({ point, along }: (typeof STATIONS)[number], out: number, side: Side) =>
  [point.x - along.z * out * side, point.z + along.x * out * side] as const;

/** Places all along the banks, every so many stations, for the trees and the lamps. */
export function banks(every: number, out: number): [x: number, z: number][] {
  return STATIONS.filter(({ point }, i) => i % every === 0 && point.length() > 62).flatMap(
    (station) => ([1, -1] as const).map((side) => [...beside(station, WIDTH / 2 + out, side)]),
  ) as [number, number][];
}

export interface River {
  objects: THREE.Object3D[];
  /** The boats go on. */
  sail: (seconds: number) => void;
}

export function createRiver(paint: THREE.Material, water: THREE.Material): River {
  const bed = ribbon(-WIDTH / 2, WIDTH / 2, 0.35);
  const surface = new THREE.Mesh(bed, water);
  surface.position.y = STREETS;
  surface.renderOrder = ORDER.city;

  const stones = new Model();
  for (const side of [1, -1] as const) {
    const [inner, outer] = [(WIDTH / 2) * side, (WIDTH / 2 + QUAY) * side];
    stones
      .add(ribbon(Math.min(inner, outer), Math.max(inner, outer), 2), ['#cdb499', 'paving'])
      .add(wall(inner, 0, 2.7), STONE)
      .add(wall(inner + 0.7 * side, 0, 2.7), STONE)
      .add(
        ribbon(Math.min(inner, inner + 0.7 * side), Math.max(inner, inner + 0.7 * side), 2.7),
        PALE,
      );
  }
  for (const station of STATIONS.filter(isBridge)) bridge(stones, station);

  const boats = [0.2, 0.74].map((start) => ({ start, model: boat().build(paint) }));
  return {
    objects: [surface, stones.build(paint, undefined, 6), ...boats.map(({ model }) => model)],
    sail: (seconds) => {
      for (const { start, model } of boats) {
        // From one end to the other, out of sight, and back again on the other side.
        const way = (start + seconds / 420) % 1;
        const point = COURSE.getPointAt(way);
        const along = COURSE.getTangentAt(way);
        model.position.set(point.x - along.z * 5, 0, point.z + along.x * 5);
        model.rotation.y = Math.atan2(along.x, along.z);
      }
    },
  };
}

const isBridge = (_: unknown, i: number) => [18, 33, 42, 84, 92, 104].includes(i);

/** Flat band between two distances from the middle. */
function ribbon(from: number, to: number, y: number): THREE.BufferGeometry {
  return strip((station) => [beside(station, from, 1), beside(station, to, 1)], y, y);
}

/** Upright band along the river. */
function wall(out: number, bottom: number, top: number): THREE.BufferGeometry {
  return strip((station) => [beside(station, out, 1), beside(station, out, 1)], bottom, top);
}

type Edge = readonly [x: number, z: number];

function strip(
  edges: (station: (typeof STATIONS)[number]) => [Edge, Edge],
  y1: number,
  y2: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  STATIONS.forEach((station, i) => {
    const [[ax, az], [bx, bz]] = edges(station);
    positions.push(ax, y1, az, bx, y2, bz);
    uvs.push(0, i * 0.25, 1, i * 0.25);
    if (i > 0) indices.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Three arches of stone, a parapet on each side. */
function bridge(model: Model, { point, along }: (typeof STATIONS)[number]): void {
  const half = WIDTH / 2 + QUAY + 1;
  const front = new THREE.Shape();
  front
    .moveTo(-half, 0)
    .lineTo(half, 0)
    .lineTo(half, 3)
    .lineTo(0, 5.4)
    .lineTo(-half, 3)
    .closePath();
  for (const middle of [-8.4, 0, 8.4]) {
    const arch = new THREE.Path();
    arch.moveTo(middle - 3.5, 0.02);
    arch.absellipse(middle, 0.02, 3.5, middle === 0 ? 3.9 : 3, Math.PI, 0, true);
    front.holes.push(arch);
  }
  const turn = Math.atan2(along.x, along.z);
  const [width, rim] = [7, 0.5];
  const deck = new THREE.ExtrudeGeometry(front, { depth: width, bevelEnabled: false });
  model.add(deck.translate(0, 0, -width / 2).rotateY(turn), STONE, [point.x, 0, point.z]);
  for (const side of [1, -1]) {
    for (const slope of [1, -1]) {
      const parapet = new THREE.BoxGeometry(half + 0.2, 0.9, rim)
        .rotateZ(-slope * Math.atan2(2.4, half))
        .translate((slope * half) / 2, 4.5, (side * (width - rim)) / 2)
        .rotateY(turn);
      model.add(parapet, PALE, [point.x, 0, point.z]);
    }
  }
}

/** A long glass boat for the visitors, all lit. */
function boat(): Model {
  const hull = new THREE.Shape();
  hull.moveTo(-2.1, -8).lineTo(2.1, -8).lineTo(2.1, 6).quadraticCurveTo(1.6, 9.4, 0, 10.4);
  hull.quadraticCurveTo(-1.6, 9.4, -2.1, 6).closePath();
  const body = new THREE.ExtrudeGeometry(hull, { depth: 1.2, bevelEnabled: false });
  const model = new Model()
    .add(
      body
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI)
        .scale(1, 1, -1),
      ['#f4f1ec', 'plain'],
      [0, 1.5, 0],
    )
    .block(['#ffcf86', 'plain'], [3.2, 1.3, 11], [0, 1.4, -1.6])
    .block(['#f4f1ec', 'plain'], [3.5, 0.25, 11.6], [0, 2.7, -1.6])
    .block(['#35507c', 'plain'], [4.3, 0.35, 14], [0, 0.7, -1]);
  for (let i = -3; i <= 3; i++)
    model.block(['#8c6a58', 'plain'], [3.3, 1.3, 0.18], [0, 1.4, i * 1.6 - 1.6]);
  return model;
}
