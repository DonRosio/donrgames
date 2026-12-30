import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// How the whole background is painted. It never moves and is only seen from the table, so its
// light, its shades and its haze are worked out once: the graphics card has almost nothing left
// to do, whatever the detail of the surfaces.

/** How far below the table the streets are. */
export const STREETS = -46;
/** From the nearest to the farthest: what the board hides is not painted for nothing. */
export const ORDER = { table: 1, city: 2, ground: 3, sky: 4, lights: 5 };

/** Where the sun sets, behind the Arc de Triomphe (x, z). */
export const SUNSET = new THREE.Vector2(-0.72, -0.694);
const SUN = new THREE.Vector3(SUNSET.x, 0.36, SUNSET.y).normalize();
/** Colour of the horizon toward the sun, and on the other side. */
export const HAZE = { sun: new THREE.Color('#ffc88c'), far: new THREE.Color('#b9a2b8') };

const strong = (color: string, strength: number) => new THREE.Color(color).multiplyScalar(strength);
const LIGHT = {
  sun: strong('#ffbd74', 2.5),
  /** The bright part of the sky, around the sun. */
  glow: strong('#ffa27c', 0.7),
  sky: strong('#a9b2e0', 0.98),
  bounce: strong('#a8604e', 0.5),
};

/**
 * Light received by a surface, at this height above the streets. `shelter`: height of what stands
 * around, which keeps the low sun away.
 */
export function lightOn(normal: THREE.Vector3, height: number, shelter: number): THREE.Color {
  const low = THREE.MathUtils.smoothstep(height, shelter * 0.3, shelter);
  const facing = Math.max(0, normal.dot(SUN)) * low;
  const toward = (normal.x * SUNSET.x + normal.z * SUNSET.y) * 0.5 + 0.5;
  const above = normal.y * 0.5 + 0.5;
  // Streets and feet of the walls see little of the sky.
  const open = 0.45 + 0.55 * THREE.MathUtils.smoothstep(height, 0, Math.max(6, shelter * 0.8));
  const light = new THREE.Color(0, 0, 0);
  for (const [color, amount] of [
    [LIGHT.sun, facing],
    [LIGHT.glow, toward * (1 - above * 0.4) * open],
    [LIGHT.sky, above * open],
    [LIGHT.bounce, 1 - above],
  ] as const) {
    light.r += color.r * amount;
    light.g += color.g * amount;
    light.b += color.b * amount;
  }
  return light;
}

// ------------------------------------------------------------------ noise

/** Always the same city: the same numbers in the same order. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LATTICE = (() => {
  const random = seeded(11);
  return Float32Array.from({ length: 65536 }, random);
})();

/** Smooth noise, 0 to 1. It repeats every `period` (a power of two, 256 at most). */
export function noise(x: number, y: number, period = 256): number {
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - x0, y - y0];
  const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
  const mask = period - 1;
  const [left, right] = [x0 & mask, (x0 + 1) & mask];
  const [top, bottom] = [(y0 & mask) << 8, ((y0 + 1) & mask) << 8];
  const a = LATTICE[top + left]!;
  const b = LATTICE[top + right]!;
  const c = LATTICE[bottom + left]!;
  const d = LATTICE[bottom + right]!;
  const upper = a + (b - a) * sx;
  return upper + (c + (d - c) * sx - upper) * sy;
}

const BILLOW = 512;
const BILLOW_PERIOD = 8;
let billows: Float32Array | null = null;

/** Five layers of noise, from the largest shapes to the finest, 0 to 1. Repeats every 8. */
export function billow(x: number, y: number): number {
  // Worked out once: the sky asks for millions of points.
  billows ??= Float32Array.from({ length: BILLOW * BILLOW }, (_, i) => {
    const [u, v] = [(i % BILLOW) / BILLOW, Math.floor(i / BILLOW) / BILLOW];
    let sum = 0;
    for (let layer = 0, cells = BILLOW_PERIOD; layer < 5; layer++, cells *= 2) {
      sum +=
        noise(u * cells + layer * 0.37, v * cells + layer * 0.71, cells) * 0.516 * 0.5 ** layer;
    }
    return sum;
  });
  const scale = BILLOW / BILLOW_PERIOD;
  const [px, py] = [x * scale, y * scale];
  const [x0, y0] = [Math.floor(px), Math.floor(py)];
  const [fx, fy] = [px - x0, py - y0];
  const mask = BILLOW - 1;
  const [left, right] = [x0 & mask, (x0 + 1) & mask];
  const [top, bottom] = [(y0 & mask) * BILLOW, ((y0 + 1) & mask) * BILLOW];
  const upper = billows[top + left]! * (1 - fx) + billows[top + right]! * fx;
  const lower = billows[bottom + left]! * (1 - fx) + billows[bottom + right]! * fx;
  return upper + (lower - upper) * fy;
}

// ------------------------------------------------------------------ surfaces

export type Surface = 'grass' | 'paving' | 'stone' | 'grain' | 'plain';
/** Rank in the image (red, green, blue, alpha), and width of the image on the ground. */
const SURFACES: Record<Surface, { channel: number; size: number }> = {
  grass: { channel: 0, size: 34 },
  paving: { channel: 1, size: 22 },
  stone: { channel: 2, size: 11 },
  grain: { channel: 3, size: 13 },
  plain: { channel: -1, size: 1 },
};

/** Four patterns that repeat, one per channel: grass, paving, masonry, and a coarse grain. */
function surfaceTexture(): THREE.DataTexture {
  const size = 512;
  const data = new Uint8Array(size * size * 4);
  const random = seeded(3);
  const tones = Float32Array.from({ length: 1024 }, random);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size];
      const wide = noise(u * 8, v * 8, 8);
      const fine = noise(u * 64, v * 64, 64);
      const finest = noise(u * 256, v * 128, 128);
      const middle = noise(u * 24 + 5, v * 24 + 9, 256) * 0.5 + noise(u * 32, v * 32, 32) * 0.5;

      // Mown in stripes, with tufts and worn patches.
      const stripe = Math.floor(v * 8) % 2 === 0 ? 0.1 : -0.1;
      const grass = 0.5 + stripe + (wide - 0.5) * 0.5 + (middle - 0.5) * 0.5 + (fine - 0.5) * 0.5;

      // Stones laid in staggered rows.
      const row = Math.floor(y / 32);
      const shifted = (x + (row % 2) * 16) % size;
      const stone = tones[(row * 37 + Math.floor(shifted / 32) * 11) % 1024]!;
      const gap = y % 32 < 3 || shifted % 32 < 3;
      const paving = (gap ? 0.2 : 0.52) + (stone - 0.5) * 0.28 + (fine - 0.5) * 0.2;

      // Courses of cut stone, a light edge under each joint, streaks left by the rain.
      const course = Math.floor(y / 64);
      const along = (x + (course % 2) * 64) % size;
      const block = tones[(course * 53 + Math.floor(along / 128) * 17 + 400) % 1024]!;
      const [dy, dx] = [y % 64, along % 128];
      const joint = dy < 4 || dx < 4 ? -0.3 : dy < 8 ? 0.1 : 0;
      const rain = noise(u * 64, v * 4, 64);
      const masonry =
        0.52 + joint + (block - 0.5) * 0.2 + (rain - 0.5) * 0.22 + (fine - 0.5) * 0.16;

      const grain = 0.5 + (middle - 0.5) * 0.95 + (fine - 0.5) * 0.45 + (finest - 0.5) * 0.25;
      const i = (y * size + x) * 4;
      data[i] = 255 * THREE.MathUtils.clamp(grass, 0, 1);
      data[i + 1] = 255 * THREE.MathUtils.clamp(paving, 0, 1);
      data[i + 2] = 255 * THREE.MathUtils.clamp(masonry, 0, 1);
      data[i + 3] = 255 * THREE.MathUtils.clamp(grain, 0, 1);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 6;
  texture.needsUpdate = true;
  return texture;
}

// ------------------------------------------------------------------ materials

/** Haze by distance and direction; far away, the city goes down a little to let the sky in. */
const PLACE = /* glsl */ `
  uniform vec3 hazeSun;
  uniform vec3 hazeFar;
  uniform vec2 sunset;
  varying vec4 vHaze;
  vec4 place(vec4 world) {
    float far = length(world.xz);
    float toward = dot(world.xz / max(far, 1.0), sunset) * 0.5 + 0.5;
    float height = world.y - (${STREETS.toFixed(1)});
    float haze = 1.0 - exp(-pow(max(far - 60.0, 0.0) / 205.0, 1.5));
    // The edge of the ground melts into the sky.
    haze = max(haze, smoothstep(225.0, 300.0, far));
    float mist = 0.2 * exp(-max(height, 0.0) / 8.0) * smoothstep(60.0, 190.0, far);
    vHaze = vec4(mix(hazeFar, hazeSun, toward * toward), 1.0 - (1.0 - haze) * (1.0 - mist));
    world.y -= 11.0 * pow(max(far - 110.0, 0.0) / 130.0, 2.0);
    return projectionMatrix * viewMatrix * world;
  }
`;
const FINISH = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const haze = () => ({
  hazeSun: { value: HAZE.sun },
  hazeFar: { value: HAZE.far },
  sunset: { value: SUNSET },
});

export interface Paints {
  /** Monuments, ground, trees: a colour and one of the surfaces. */
  surface: THREE.ShaderMaterial;
  /** Buildings: an image of facades and roofs, whose lit windows shine by themselves. */
  facade: THREE.ShaderMaterial;
  water: THREE.ShaderMaterial;
  /** Points of light: street lamps, and the sparkles of the tower. */
  lights: THREE.ShaderMaterial;
  /** Seconds, for the water and the sparkles. */
  time: { value: number };
}

export function createPaints(facades: THREE.Texture): Paints {
  const time = { value: 0 };
  const surfaces = { value: surfaceTexture() };
  const surface = new THREE.ShaderMaterial({
    uniforms: { ...haze(), surfaces },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${PLACE}
      attribute vec3 light;
      attribute vec4 pattern;
      varying vec3 vLight;
      varying vec4 vPattern;
      varying vec2 vUv;
      void main() {
        vLight = light;
        vPattern = pattern;
        vUv = uv;
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vLight *= instanceColor;
        #endif
        gl_Position = place(modelMatrix * local);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D surfaces;
      varying vec4 vHaze;
      varying vec3 vLight;
      varying vec4 vPattern;
      varying vec2 vUv;
      void main() {
        float detail = dot(texture2D(surfaces, vUv), vPattern);
        float plain = 0.5 * (1.0 - dot(vPattern, vec4(1.0)));
        vec3 color = vLight * (0.4 + 1.2 * (detail + plain));
        gl_FragColor = vec4(mix(color, vHaze.rgb, vHaze.a), 1.0);
        ${FINISH}
      }`,
  });
  const facade = new THREE.ShaderMaterial({
    uniforms: { ...haze(), facades: { value: facades } },
    vertexShader: /* glsl */ `
      ${PLACE}
      attribute vec3 light;
      varying vec3 vLight;
      varying vec2 vUv;
      void main() {
        vLight = light;
        vUv = uv;
        gl_Position = place(modelMatrix * vec4(position, 1.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D facades;
      varying vec4 vHaze;
      varying vec3 vLight;
      varying vec2 vUv;
      void main() {
        vec3 paint = texture2D(facades, vUv).rgb;
        // Only the lit windows are that orange.
        float lit = smoothstep(0.42, 0.7, paint.r - paint.b);
        vec3 color = mix(paint * vLight, paint * 1.25, lit);
        gl_FragColor = vec4(mix(color, vHaze.rgb, vHaze.a * (1.0 - 0.35 * lit)), 1.0);
        ${FINISH}
      }`,
  });
  const water = new THREE.ShaderMaterial({
    uniforms: { ...haze(), surfaces, time },
    vertexShader: /* glsl */ `
      ${PLACE}
      varying vec2 vUv;
      varying float vToward;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vToward = dot(normalize(world.xz), sunset) * 0.5 + 0.5;
        gl_Position = place(world);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D surfaces;
      uniform float time;
      varying vec4 vHaze;
      varying vec2 vUv;
      varying float vToward;
      void main() {
        // Blurred on purpose (last parameter): waves, not grains.
        float a = texture2D(surfaces, vUv * vec2(0.5, 1.1) + vec2(time * 0.006, time * 0.013), 2.6).a;
        float b = texture2D(surfaces, vUv * vec2(0.8, 1.9) - vec2(time * 0.009, 0.0), 1.6).a;
        float wave = a * 0.55 + b * 0.45;
        // The sky in the water, darker along the quays, with glints on the crests.
        vec3 deep = mix(vec3(0.05, 0.10, 0.20), vec3(0.16, 0.11, 0.17), vToward);
        vec3 sky = mix(vec3(0.42, 0.42, 0.66), vec3(1.10, 0.62, 0.34), vToward);
        float bank = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        vec3 color = mix(deep, sky, (0.18 + 0.5 * bank) + (wave - 0.5) * 1.3);
        color += vec3(1.0, 0.8, 0.52) * smoothstep(0.58, 0.72, wave) * (0.2 + 0.8 * vToward);
        gl_FragColor = vec4(mix(color, vHaze.rgb, vHaze.a * 0.7), 1.0);
        ${FINISH}
      }`,
  });
  const lights = new THREE.ShaderMaterial({
    uniforms: { ...haze(), time, height: { value: 1000 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      ${PLACE}
      uniform float height;
      uniform float time;
      attribute float size;
      /** 0: steady. Otherwise the moment when it sparkles. */
      attribute float phase;
      varying float vStrength;
      void main() {
        gl_Position = place(modelMatrix * vec4(position, 1.0));
        float beat = fract(time * 0.45 + phase);
        vStrength = phase == 0.0 ? 1.0 : smoothstep(0.0, 0.05, beat) * smoothstep(0.22, 0.05, beat);
        vStrength *= 1.0 - 0.75 * vHaze.a;
        gl_PointSize = max(2.0, size * height * projectionMatrix[1][1] * 0.5 / gl_Position.w);
      }`,
    fragmentShader: /* glsl */ `
      varying float vStrength;
      void main() {
        float far = length(gl_PointCoord - 0.5) * 2.0;
        float glow = pow(max(0.0, 1.0 - far), 2.2) * 0.75 + smoothstep(0.28, 0.12, far);
        gl_FragColor = vec4(vec3(1.0, 0.74, 0.38) * glow * vStrength, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return { surface, facade, water, lights, time };
}

// ------------------------------------------------------------------ models

export type Triple = readonly [number, number, number];

const OPENING = '#4a3540';

/** Something made of simple shapes, each with its colour and its surface, painted as one mesh. */
export class Model {
  readonly #parts: THREE.BufferGeometry[] = [];

  add(
    geometry: THREE.BufferGeometry,
    [color, surface]: Finish,
    at: Triple = [0, 0, 0],
    turn = 0,
  ): this {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (turn !== 0) part.rotateY(turn);
    part.translate(...at);
    const { count } = part.getAttribute('position');
    const tint = new THREE.Color(color);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    const { channel, size } = SURFACES[surface];
    const pattern = new Uint8Array(count * 4);
    if (channel >= 0) for (let i = channel; i < pattern.length; i += 4) pattern[i] = 255;
    part.setAttribute('light', new THREE.BufferAttribute(colors, 3));
    part.setAttribute('pattern', new THREE.BufferAttribute(pattern, 4, true));
    part.setAttribute('uv', new THREE.BufferAttribute(wrap(part, size), 2));
    this.#parts.push(part);
    return this;
  }

  /** A block standing on `y`. */
  block(finish: Finish, [w, h, d]: Triple, [x, y, z]: Triple = [0, 0, 0]): this {
    return this.add(new THREE.BoxGeometry(w, h, d), finish, [x, y + h / 2, z]);
  }

  column(finish: Finish, radius: number, height: number, [x, y, z]: Triple, sides = 12): this {
    const shaft = new THREE.CylinderGeometry(radius * 0.88, radius, height, sides);
    return this.add(shaft, finish, [x, y + height / 2, z]);
  }

  /** A roof with two slopes along z, or along x. */
  gable(finish: Finish, [w, h, d]: Triple, [x, y, z]: Triple, alongX = false): this {
    const shape = new THREE.Shape();
    shape
      .moveTo(-w / 2, 0)
      .lineTo(w / 2, 0)
      .lineTo(0, h)
      .closePath();
    const roof = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    roof.translate(0, 0, -d / 2);
    return this.add(roof, finish, [x, y, z], alongX ? Math.PI / 2 : 0);
  }

  /** A dome, `stretch` times higher than half a ball. */
  dome(finish: Finish, radius: number, stretch: number, at: Triple): this {
    const half = new THREE.SphereGeometry(radius, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    return this.add(half.scale(1, stretch, 1), finish, at);
  }

  /** A dark doorway or window with a round top, on a face turned toward +z. */
  arch(width: number, height: number, at: Triple, turn = 0): this {
    const door = new THREE.ShapeGeometry(archShape(width, height), 8);
    return this.add(door, [OPENING, 'plain'], at, turn);
  }

  /** Put in its place (y = 0 on the streets), then lit once and for all. */
  build(paint: THREE.Material, place = new THREE.Matrix4(), shelter = 7): THREE.Mesh {
    const geometry = mergeGeometries(this.#parts);
    this.#parts.forEach((part) => part.dispose());
    geometry.applyMatrix4(place);
    const [position, normal, light] = ['position', 'normal', 'light'].map((name) =>
      geometry.getAttribute(name),
    ) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
    const facing = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const received = lightOn(facing.fromBufferAttribute(normal, i), position.getY(i), shelter);
      light.setXYZ(
        i,
        light.getX(i) * received.r,
        light.getY(i) * received.g,
        light.getZ(i) * received.b,
      );
    }
    geometry.deleteAttribute('normal');
    geometry.translate(0, STREETS, 0);
    const model = new THREE.Mesh(mergeVertices(geometry), paint);
    model.renderOrder = ORDER.city;
    return model;
  }
}

/** Colour, and what it is made of. */
export type Finish = readonly [color: string, surface: Surface];

export function archShape(width: number, height: number): THREE.Shape {
  const half = width / 2;
  const shape = new THREE.Shape();
  shape
    .moveTo(-half, 0)
    .lineTo(half, 0)
    .lineTo(half, height - half);
  shape.absarc(0, height - half, half, 0, Math.PI, false);
  return shape.closePath() as THREE.Shape;
}

/** Lays an image of this width on each triangle, seen from the side it faces most. */
function wrap(part: THREE.BufferGeometry, size: number): Float32Array {
  const position = part.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1).sub(a);
    c.fromBufferAttribute(position, i + 2).sub(a);
    const { x, y, z } = b.cross(c);
    const flat = Math.abs(y) > Math.max(Math.abs(x), Math.abs(z)) * 1.2;
    const sideways = Math.abs(x) > Math.abs(z);
    for (let j = i; j < i + 3; j++) {
      uv[j * 2] = (sideways && !flat ? position.getZ(j) : position.getX(j)) / size;
      uv[j * 2 + 1] = (flat ? position.getZ(j) : position.getY(j)) / size;
    }
  }
  return uv;
}
