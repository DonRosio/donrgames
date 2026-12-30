import * as THREE from 'three';
import { DIE_ROUND, DIE_SIZE, FACES } from './dice.ts';
import { CELL_DEPTH, HALF } from './layout.ts';
import type { Box } from './layout.ts';

// A throw of two dice: a small physical simulation, worked out in one go before it is shown. The
// dice bounce on the board, on the piles of cards and on each other. The values come from the
// server: once the dice have stopped, their faces are renumbered so that the right ones are up.

const STEP = 1 / 240;
const GRAVITY = 62;
/** Of the speed kept by a bounce. */
const BOUNCE = 0.3;
const FRICTION = 0.45;
const ROUND = DIE_ROUND;
const HALF_DIE = DIE_SIZE / 2;
/** Resistance to turning, for a mass of 1: the same around every axis. */
const INERTIA = DIE_SIZE ** 2 / 6;
/** A throw that lasts longer than this is thrown again (s). */
const LONGEST = 2.1;
/** Tries before letting the dice simply drop. */
const TRIES = 20;
/** Good enough: no need to look for a throw that stops closer to its target. */
const NEAR = 3.2;
/** Distance from the middle of the board to where the dice are thrown from. */
const HAND = 10.8;
/** The spaces, with their houses and pieces, start here: the dice fly over them, high enough. */
const INNER = HALF - CELL_DEPTH;
const OVER_PIECES = 2.4;

/** A die is made of 26 balls, all over its surface: enough to feel corners, edges and faces. */
const BALLS = [-1, 0, 1]
  .flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new THREE.Vector3(x, y, z))))
  .filter((ball) => ball.lengthSq() > 0)
  .map((ball) => ball.multiplyScalar(HALF_DIE - ROUND));

interface Body {
  position: THREE.Vector3;
  speed: THREE.Vector3;
  turn: THREE.Quaternion;
  spin: THREE.Vector3;
}

interface Pose {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
}

export interface Throw {
  /** Seconds. */
  duration: number;
  /** When a die hits something, in seconds. */
  hits: readonly number[];
  /** Puts both dice where they are at this time. */
  pose: (time: number, dice: readonly [THREE.Object3D, THREE.Object3D]) => void;
}

export interface Aim {
  /** Where the dice should stop, more or less. */
  x: number;
  z: number;
  /** Side they are thrown from: a turn around the board, 0 being the bottom. */
  angle: number;
}

/** What has a volume on the board, besides the dice. */
type Obstacles = readonly Box[];

export function throwDice(
  values: readonly [number, number],
  aim: Aim,
  obstacles: Obstacles,
  random: () => number = Math.random,
): Throw {
  let best: { run: Run; miss: number } | null = null;
  for (let i = 0; i < TRIES && (best === null || best.miss > NEAR); i++) {
    const run = simulate(launch(aim, random), obstacles);
    if (!run) continue;
    const miss = Math.max(
      ...run.bodies.map(({ position }) => Math.hypot(position.x - aim.x, position.z - aim.z)),
    );
    if (best === null || miss < best.miss) best = { run, miss };
  }
  return show(best?.run ?? simulate(drop(), obstacles)!, values);
}

// ---------------------------------------------------------------- the throw

/** Thrown from over the spaces, tumbling forward. */
function launch({ x, z, angle }: Aim, random: () => number): [Body, Body] {
  const up = THREE.Object3D.DEFAULT_UP;
  const between = (low: number, high: number) => low + random() * (high - low);
  const across = new THREE.Vector3(1, 0, 0).applyAxisAngle(up, angle);
  const outward = new THREE.Vector3(0, 0, 1).applyAxisAngle(up, angle);
  // The faster, the further: measured on many throws.
  const travel = HAND - (outward.x * x + outward.z * z);
  const force = THREE.MathUtils.clamp(travel + 1 + between(-1.5, 1.5), 9, 16);
  const body = (side: -1 | 1): Body => {
    // From in front of the target, whatever its place along that side.
    const beside = across.x * x + across.z * z + side * between(0.8, 1.3);
    const position = outward.clone().multiplyScalar(HAND).addScaledVector(across, beside);
    position.y = between(5, 6.6);
    const ahead = new THREE.Vector3(between(-0.12, 0.12), 0, -1).applyAxisAngle(up, angle);
    const speed = ahead.clone().multiplyScalar(force * between(0.92, 1.08));
    speed.y = between(-1, 3);
    const spin = new THREE.Vector3().crossVectors(up, ahead).multiplyScalar(between(8, 20));
    spin.add(new THREE.Vector3(between(-6, 6), between(-6, 6), between(-6, 6)));
    const turn = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(between(0, 6.3), between(0, 6.3), between(0, 6.3)),
    );
    return { position, speed, turn, spin };
  };
  return [body(-1), body(1)];
}

/** Last resort: straight down in the middle, already flat. */
function drop(): [Body, Body] {
  const body = (x: number): Body => ({
    position: new THREE.Vector3(x, 3.5, 0),
    speed: new THREE.Vector3(),
    turn: new THREE.Quaternion(),
    spin: new THREE.Vector3(),
  });
  return [body(-1), body(1)];
}

// ---------------------------------------------------------------- the simulation

interface Run {
  bodies: [Body, Body];
  /** One pose per step, for each die. */
  path: [Pose[], Pose[]];
  hits: number[];
}

/** The whole throw, or null when it is not a good one: too long, off the board, on an edge… */
function simulate(bodies: [Body, Body], obstacles: Obstacles): Run | null {
  const run: Run = { bodies, path: [[], []], hits: [] };
  let still = 0;
  for (let time = 0; time < LONGEST; time += STEP) {
    let shock = 0;
    for (const body of bodies) {
      body.speed.y -= GRAVITY * STEP;
      body.position.addScaledVector(body.speed, STEP);
      rotate(body);
    }
    // Several passes: a die lying flat touches the board with many balls at once.
    for (let pass = 0; pass < 3; pass++) {
      for (const body of bodies) shock = Math.max(shock, collide(body, obstacles));
      shock = Math.max(shock, knock(bodies[0], bodies[1]), knock(bodies[1], bodies[0]));
    }
    if (shock > 3.2 && time - (run.hits.at(-1) ?? -1) > 0.08) run.hits.push(time);
    bodies.forEach((body, i) => {
      run.path[i]!.push({ position: body.position.clone(), turn: body.turn.clone() });
    });
    for (const { position } of bodies) {
      const out = Math.max(Math.abs(position.x), Math.abs(position.z));
      if (out > INNER - DIE_SIZE && position.y < OVER_PIECES) return null;
    }
    const quiet = bodies.every(
      ({ speed, spin }) => speed.lengthSq() < 0.09 && spin.lengthSq() < 0.16,
    );
    still = quiet ? still + 1 : 0;
    if (still > 12) return bodies.every(isFlat) ? run : null;
  }
  return null;
}

const turning = new THREE.Quaternion();
function rotate(body: Body): void {
  const { spin, turn } = body;
  turning.set(spin.x, spin.y, spin.z, 0).multiply(turn);
  turn.x += turning.x * 0.5 * STEP;
  turn.y += turning.y * 0.5 * STEP;
  turn.z += turning.z * 0.5 * STEP;
  turn.w += turning.w * 0.5 * STEP;
  turn.normalize();
  // The air, and the felt under the board.
  spin.multiplyScalar(1 - 0.9 * STEP);
}

const axis = new THREE.Vector3();
/** One of the faces is up. */
function isFlat({ turn }: Body): boolean {
  return [0, 1, 2].some((i) => {
    axis.set(0, 0, 0).setComponent(i, 1).applyQuaternion(turn);
    return Math.abs(axis.y) > 0.9995;
  });
}

const ball = new THREE.Vector3();
const local = new THREE.Vector3();
const normal = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Against the board and the piles; returns the strongest shock. */
function collide(body: Body, obstacles: Obstacles): number {
  let shock = 0;
  const close = obstacles.filter(
    ({ x, z, height, width, depth }) =>
      body.position.y < height + DIE_SIZE &&
      Math.hypot(body.position.x - x, body.position.z - z) <
        Math.hypot(width, depth) / 2 + DIE_SIZE,
  );
  for (const offset of BALLS) {
    ball.copy(offset).applyQuaternion(body.turn).add(body.position);
    if (ball.y < ROUND) {
      shock = Math.max(shock, push(body, null, UP, ROUND - ball.y));
    }
    for (const { x, z, angle, width, height, depth } of close) {
      ball.copy(offset).applyQuaternion(body.turn).add(body.position);
      local.set(ball.x - x, ball.y - height / 2, ball.z - z).applyAxisAngle(UP, -angle);
      const inside = touch(local, width / 2, height / 2, depth / 2);
      if (inside <= 0) continue;
      shock = Math.max(shock, push(body, null, normal.applyAxisAngle(UP, angle), inside));
    }
  }
  return shock;
}

const back = new THREE.Quaternion();
/** The balls of a die against the other die. */
function knock(body: Body, other: Body): number {
  if (body.position.distanceTo(other.position) > DIE_SIZE * 1.75) return 0;
  let shock = 0;
  for (const offset of BALLS) {
    ball.copy(offset).applyQuaternion(body.turn).add(body.position);
    back.copy(other.turn).invert();
    local.copy(ball).sub(other.position).applyQuaternion(back);
    const inside = touch(local, HALF_DIE, HALF_DIE, HALF_DIE);
    if (inside > 0) {
      shock = Math.max(shock, push(body, other, normal.applyQuaternion(other.turn), inside));
    }
  }
  return shock;
}

/**
 * How deep a ball is in a box centred on the origin (0 or less: they do not touch). Leaves in
 * `normal` the way out.
 */
function touch(centre: THREE.Vector3, w: number, h: number, d: number): number {
  normal.set(
    centre.x - THREE.MathUtils.clamp(centre.x, -w, w),
    centre.y - THREE.MathUtils.clamp(centre.y, -h, h),
    centre.z - THREE.MathUtils.clamp(centre.z, -d, d),
  );
  const distance = normal.length();
  if (distance > 0) {
    normal.divideScalar(distance);
    return ROUND - distance;
  }
  // Its centre is inside: out by the nearest face.
  const faces = [w - Math.abs(centre.x), h - Math.abs(centre.y), d - Math.abs(centre.z)];
  const nearest = Math.min(...faces);
  const face = faces.indexOf(nearest);
  normal.set(0, 0, 0).setComponent(face, Math.sign(centre.getComponent(face)) || 1);
  return nearest + ROUND;
}

const arm = new THREE.Vector3();
const otherArm = new THREE.Vector3();
const way = new THREE.Vector3();
const slide = new THREE.Vector3();
const lever = new THREE.Vector3();

/** The bounce and the friction of a contact, where `ball` is; returns how strong it was. */
function push(body: Body, other: Body | null, out: THREE.Vector3, inside: number): number {
  way.copy(out);
  arm.copy(ball).addScaledVector(way, -ROUND).sub(body.position);
  if (other) otherArm.copy(ball).addScaledVector(way, -ROUND).sub(other.position);
  // Out of each other, little by little: at once, it would shake.
  const share = Math.max(0, inside - 0.004) * (other ? 0.2 : 0.4);
  body.position.addScaledVector(way, share);
  other?.position.addScaledVector(way, -share);

  const relative = slide.crossVectors(body.spin, arm).add(body.speed);
  if (other) relative.sub(lever.crossVectors(other.spin, otherArm)).sub(other.speed);
  const towards = relative.dot(way);
  if (towards >= 0) return 0;
  const strength =
    (-towards * (1 + (towards < -1.6 ? BOUNCE : 0))) / resistance(way, other !== null);
  shove(body, other, way, strength);
  relative.addScaledVector(way, -towards);
  const sliding = relative.length();
  if (sliding > 1e-4) {
    const against = relative.divideScalar(-sliding);
    const grip = Math.min(FRICTION * strength, sliding / resistance(against, other !== null));
    shove(body, other, against, grip);
  }
  return strength;
}

/** What a contact has to push in this direction: the masses, and how they turn. */
function resistance(direction: THREE.Vector3, both: boolean): number {
  const one = 1 + lever.crossVectors(arm, direction).lengthSq() / INERTIA;
  return both ? one + 1 + lever.crossVectors(otherArm, direction).lengthSq() / INERTIA : one;
}

function shove(body: Body, other: Body | null, direction: THREE.Vector3, strength: number): void {
  body.speed.addScaledVector(direction, strength);
  body.spin.addScaledVector(lever.crossVectors(arm, direction), strength / INERTIA);
  if (!other) return;
  other.speed.addScaledVector(direction, -strength);
  other.spin.addScaledVector(lever.crossVectors(otherArm, direction), -strength / INERTIA);
}

// ---------------------------------------------------------------- the result

/** The 24 ways to put a cube back on itself. */
const CUBE_TURNS = (() => {
  const quarter = (x: number, y: number, z: number, times: number) =>
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z), (times * Math.PI) / 2);
  const tops = [
    quarter(1, 0, 0, 0),
    quarter(1, 0, 0, 1),
    quarter(1, 0, 0, 2),
    quarter(1, 0, 0, 3),
    quarter(0, 0, 1, 1),
    quarter(0, 0, 1, 3),
  ];
  return tops.flatMap((top) => [0, 1, 2, 3].map((n) => quarter(0, 1, 0, n).multiply(top)));
})();

/** Turns the faces of each die so that it ends on its value, then lays it perfectly flat. */
function show(run: Run, values: readonly [number, number]): Throw {
  const duration = (run.path[0].length - 1) * STEP;
  const up = (turn: THREE.Quaternion, value: number) =>
    axis.copy(faceNormal(value)).applyQuaternion(turn).y;
  const dice = run.bodies.map(({ turn }, i) => {
    const value = values[i]!;
    const faces = CUBE_TURNS.reduce((best, candidate) =>
      up(turning.copy(turn).multiply(candidate), value) >
      up(turning.copy(turn).multiply(best), value) + 1e-6
        ? candidate
        : best,
    );
    const end = turn.clone().multiply(faces);
    const level = new THREE.Quaternion().setFromUnitVectors(
      faceNormal(value).clone().applyQuaternion(end),
      UP,
    );
    return { faces, end: level.multiply(end) };
  });
  return {
    duration,
    hits: run.hits,
    pose(time, objects) {
      const at = THREE.MathUtils.clamp(time / STEP, 0, run.path[0].length - 1);
      const before = Math.floor(at);
      const settled = THREE.MathUtils.smoothstep(time, duration - 0.12, duration);
      objects.forEach((object, i) => {
        const path = run.path[i as 0 | 1];
        const [from, to] = [path[before]!, path[Math.min(before + 1, path.length - 1)]!];
        object.position.lerpVectors(from.position, to.position, at - before);
        object.quaternion.slerpQuaternions(from.turn, to.turn, at - before);
        object.quaternion.multiply(dice[i]!.faces).slerp(dice[i]!.end, settled);
      });
    },
  };
}

const NORMALS = new Map<number, THREE.Vector3>(
  FACES.map((value, i) => [
    value,
    new THREE.Vector3().setComponent(Math.floor(i / 2), i % 2 === 0 ? 1 : -1),
  ]),
);
/** Way out of the face with this value, on a die that has not turned. */
const faceNormal = (value: number) => NORMALS.get(value)!;
