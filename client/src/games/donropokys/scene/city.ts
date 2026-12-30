import * as THREE from 'three';
import { BAYS, facadeStrip, STRIPS } from './facades.ts';
import { isOpen } from './monuments.ts';
import { lightOn, Model, ORDER, seeded, STREETS, type Triple } from './paint.ts';
import { fromRiver } from './river.ts';

// The blocks of buildings around the terrace. Everything is seen from their middle: nobody ever
// sees their backs, which are not built.

/** Parts of the city, all around: those behind the camera are not drawn. */
const SECTORS = 10;
const RINGS = 12;
/** Width of a window and its share of wall, height of the shops and of a storey. */
const [BAY, SHOP, STOREY] = [2.5, 4.1, 3.05];
/** Up to here, the roofs have real dormers and chimney pots. */
const DETAILED = 135;
/** Height of the neighbours: the low sun only reaches the upper floors. */
const SHELTER = 15;

/** Plaster, limestone, a few warmer walls. */
const WALLS = ['#ffffff', '#fff1dc', '#ffe9d0', '#f6e6dd', '#fbe0c4', '#ece9f2'];
const ZINC = ['#ffffff', '#e4e8ee', '#cdd4dc', '#efece8'];

type Strip = readonly [bottom: number, top: number];

/** The vertices of all the buildings of a sector. */
class Masonry {
  readonly #positions: number[] = [];
  readonly #lights: number[] = [];
  readonly #uvs: number[] = [];
  readonly #indices: number[] = [];
  readonly #place = new THREE.Matrix4();
  readonly #corners = [0, 1, 2, 3].map(() => new THREE.Vector3());
  readonly #side = new THREE.Vector3();
  readonly #up = new THREE.Vector3();

  /** What follows stands there, its front (-z) toward the terrace. */
  moveTo(x: number, z: number, angle: number): void {
    this.#place.makeRotationY(angle).setPosition(x, 0, z);
  }

  /** Four corners, counterclockwise from the bottom left. */
  quad(
    corners: readonly [Triple, Triple, Triple, Triple],
    [left, right]: readonly [number, number],
    [bottom, top]: Strip,
    color: THREE.Color,
  ): void {
    corners.forEach((corner, i) => this.#corners[i]!.set(...corner).applyMatrix4(this.#place));
    const [a, b, , d] = this.#corners as [THREE.Vector3, THREE.Vector3, never, THREE.Vector3];
    const normal = this.#side.subVectors(b, a).cross(this.#up.subVectors(d, a)).normalize();
    const first = this.#positions.length / 3;
    for (const corner of this.#corners) {
      const light = lightOn(normal, corner.y, SHELTER);
      this.#positions.push(corner.x, corner.y + STREETS, corner.z);
      this.#lights.push(color.r * light.r, color.g * light.g, color.b * light.b);
    }
    this.#uvs.push(left, bottom, right, bottom, right, top, left, top);
    this.#indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** A box without back nor bottom, `x` and `z` in its middle. */
  box([w, h, d]: Triple, [x, y, z]: Triple, strip: Strip, color: THREE.Color): void {
    const [l, r, n, f, t] = [x + w / 2, x - w / 2, z - d / 2, z + d / 2, y + h];
    const across = [0, w / 4] as const;
    this.quad(
      [
        [l, y, n],
        [r, y, n],
        [r, t, n],
        [l, t, n],
      ],
      across,
      strip,
      color,
    );
    this.quad(
      [
        [r, y, n],
        [r, y, f],
        [r, t, f],
        [r, t, n],
      ],
      [0, d / 4],
      strip,
      color,
    );
    this.quad(
      [
        [l, y, f],
        [l, y, n],
        [l, t, n],
        [l, t, f],
      ],
      [0, d / 4],
      strip,
      color,
    );
    this.quad(
      [
        [l, t, n],
        [r, t, n],
        [r, t, f],
        [l, t, f],
      ],
      across,
      STRIPS.plain,
      color,
    );
  }

  build(paint: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.#positions, 3));
    geometry.setAttribute('light', new THREE.Float32BufferAttribute(this.#lights, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.#uvs, 2));
    geometry.setIndex(this.#indices);
    geometry.computeBoundingSphere();
    // The far ones are drawn a little lower than they are.
    geometry.boundingSphere!.radius += 12;
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.renderOrder = ORDER.city;
    return mesh;
  }
}

export function createCity(paint: THREE.Material): THREE.Mesh[] {
  const random = seeded(7);
  const sectors = Array.from({ length: SECTORS }, () => new Masonry());
  for (let ring = 0; ring < RINGS; ring++) {
    const distance = 60 + ring * 16;
    const start = ring * 0.7;
    const end = start + Math.PI * 2;
    for (let angle = start; angle < end;) {
      // A block: neighbours side by side, about the same height, then a street.
      const widths = Array.from({ length: 2 + Math.floor(random() * 4) }, () => {
        return Math.round(3 + random() * 3.4) * BAY;
      });
      const length = widths.reduce((sum, width) => sum + width, 0);
      const half = length / 2 / distance;
      if (angle + half * 2 > end) break;
      angle += half;
      const away = distance + (random() - 0.5) * 3;
      const [x, z] = [Math.sin(angle) * away, Math.cos(angle) * away];
      const turn = angle + (random() - 0.5) * 0.1;
      const sector = sectors[Math.floor((angle / (Math.PI * 2)) * SECTORS) % SECTORS]!;
      const storeys = 4 + Math.floor(random() * 2.4);
      let along = length / 2;
      widths.forEach((width, i) => {
        const middle = along - width / 2;
        along -= width;
        const [px, pz] = [x + Math.cos(turn) * middle, z - Math.sin(turn) * middle];
        if (isOpen(px, pz, width) || fromRiver(px, pz) < width / 2 + 3) return;
        sector.moveTo(px, pz, turn);
        building(sector, random, {
          width,
          depth: 9.5 + random() * 2,
          storeys: Math.max(3, storeys - (random() < 0.25 ? 1 : 0)),
          first: i === 0,
          last: i === widths.length - 1,
          detailed: away < DETAILED,
        });
      });
      angle += half + (4 + random() * 2.5) / distance;
    }
  }
  return sectors.map((sector) => sector.build(paint));
}

interface Building {
  width: number;
  depth: number;
  storeys: number;
  /** At an end of the block: its side has windows too. */
  first: boolean;
  last: boolean;
  detailed: boolean;
}

function building(to: Masonry, random: () => number, about: Building): void {
  const { width, depth, storeys, detailed } = about;
  const pick = (colors: readonly string[]) =>
    new THREE.Color(colors[Math.floor(random() * colors.length)]).multiplyScalar(
      0.86 + random() * 0.16,
    );
  const [wall, zinc, brick] = [pick(WALLS), pick(ZINC), pick(['#ffffff', '#ffe2d0'])];
  const height = SHOP + storeys * STOREY;
  const [l, r, n, f] = [width / 2, -width / 2, -depth / 2, depth / 2];
  const strip = facadeStrip(random() < 0.62 ? 'stone' : 'plaster', storeys);
  const windows = (length: number) => {
    const from = Math.floor(random() * BAYS) / BAYS;
    return [from, from + Math.max(1, Math.round(length / BAY)) / BAYS] as const;
  };
  to.quad(
    [
      [l, 0, n],
      [r, 0, n],
      [r, height, n],
      [l, height, n],
    ],
    windows(width),
    strip,
    wall,
  );
  const side = (end: boolean): [readonly [number, number], Strip] =>
    end ? [windows(depth), strip] : [[0, 1], STRIPS.plain];
  const [left, right] = [side(about.first), side(about.last)];
  to.quad(
    [
      [l, 0, f],
      [l, 0, n],
      [l, height, n],
      [l, height, f],
    ],
    ...left,
    wall,
  );
  to.quad(
    [
      [r, 0, n],
      [r, 0, f],
      [r, height, f],
      [r, height, n],
    ],
    ...right,
    wall,
  );

  // Cornice, steep slope with its dormers, then almost flat zinc on both sides of the ridge.
  const [edge, base] = [n - 0.45, height + 0.5];
  const [steep, back] = [3 + random() * 0.4, 1.15];
  const top = base + steep;
  const ridge = top + 0.9 + random() * 0.4;
  to.quad(
    [
      [l, height, edge],
      [r, height, edge],
      [r, base, edge],
      [l, base, edge],
    ],
    [0, 1],
    STRIPS.plain,
    wall,
  );
  to.quad(
    [
      [l, base, edge],
      [r, base, edge],
      [r, base, n],
      [l, base, n],
    ],
    [0, 1],
    STRIPS.plain,
    zinc,
  );
  to.quad(
    [
      [l, base, n],
      [r, base, n],
      [r, top, n + back],
      [l, top, n + back],
    ],
    windows(width),
    STRIPS.dormers,
    zinc,
  );
  const seams = [0, width / 6] as const;
  to.quad(
    [
      [l, top, n + back],
      [r, top, n + back],
      [r, ridge, 0],
      [l, ridge, 0],
    ],
    seams,
    STRIPS.zinc,
    zinc,
  );
  to.quad(
    [
      [l, ridge, 0],
      [r, ridge, 0],
      [r, top, f],
      [l, top, f],
    ],
    seams,
    STRIPS.zinc,
    zinc,
  );
  // The gables, between two roofs of uneven heights.
  to.quad(
    [
      [l, base, f],
      [l, base, n],
      [l, top, n + back],
      [l, top, f],
    ],
    [0, depth / 8],
    STRIPS.bricks,
    brick,
  );
  to.quad(
    [
      [r, base, n],
      [r, base, f],
      [r, top, f],
      [r, top, n + back],
    ],
    [0, depth / 8],
    STRIPS.bricks,
    brick,
  );

  // Chimney stacks along the walls shared with the neighbours.
  const clay = new THREE.Color('#d9825c');
  for (const side of random() < 0.5 ? [l - 0.4] : [l - 0.4, r + 0.4]) {
    const deep = depth * (0.28 + random() * 0.25);
    const z = (random() - 0.5) * depth * 0.3;
    const stack = steep * 0.5 + 2.4 + random();
    to.box([0.8, stack, deep], [side, top - steep * 0.5, z], STRIPS.bricks, brick);
    if (!detailed) continue;
    const pots = Math.max(2, Math.round(deep / 0.95));
    for (let i = 0; i < pots; i++) {
      const at = z + ((i + 0.5) / pots - 0.5) * deep;
      to.box([0.36, 0.8, 0.36], [side, top - steep * 0.5 + stack, at], STRIPS.plain, clay);
    }
  }
  if (detailed && random() < 0.35) {
    // A glass roof, or a small terrace shed.
    to.box(
      [2 + random() * 1.5, 1, 1.6],
      [(random() - 0.5) * width * 0.4, top + 0.3, 0.6],
      STRIPS.plain,
      zinc,
    );
  }
}

/** Streets: worn paving, seen between the blocks. Fine enough for the haze to be smooth. */
export function createStreets(paint: THREE.Material): THREE.Mesh {
  const rings = new THREE.RingGeometry(24, 310, 72, 16).rotateX(-Math.PI / 2);
  const streets = new Model().add(rings, ['#8d7a80', 'paving']).build(paint, undefined, 60);
  streets.renderOrder = ORDER.ground;
  return streets;
}
