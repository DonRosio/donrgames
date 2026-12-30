import * as THREE from 'three';
import { billow, HAZE, ORDER, seeded, SUNSET } from './paint.ts';

// The sunset, painted once on the inside of a dome: gradient, clouds lit by the low sun, hills.

/** The painted horizon is under the real one: the usual views look down, and must see the sky. */
const HORIZON = -72;
const RADIUS = 400;
const [WIDTH, HEIGHT] = [2048, 512];
/** Part of the image for what is below the horizon. */
const BELOW = 0.04;

/** Height in the image (0 to 1) of an angle above the horizon: finer near the horizon. */
const rowOf = (degrees: number) =>
  degrees < 0 ? BELOW * (1 + degrees / 12) : BELOW + (1 - BELOW) * Math.sqrt(degrees / 90);

/** Colours from the horizon to the top, toward the sun and on the other side. */
const GRADIENT = (
  [
    [0, HAZE.sun, HAZE.far],
    [2.5, '#ffb877', '#d3a6b0'],
    [6, '#fb9a69', '#c79db8'],
    [13, '#e07b7c', '#9a8fc2'],
    [26, '#a5689a', '#6c7cbb'],
    [48, '#5f5fa6', '#4763a9'],
    [90, '#2f4386', '#2b4385'],
  ] as const
).map(([angle, sun, far]) => ({ angle, sun: new THREE.Color(sun), far: new THREE.Color(far) }));

/** Angle of the sun above the painted horizon, and in the turn of the image. */
const SUN_HEIGHT = 4.6;
const SUN_TURN = Math.atan2(SUNSET.x, SUNSET.y);

export function createSky(): THREE.Mesh {
  const rings = [-12, -4, 0, 0.7, 1.5, 2.5, 4, 6, 8.5, 12, 17, 24, 33, 45, 60, 76, 90];
  const profile = rings.map((degrees) => {
    const angle = THREE.MathUtils.degToRad(degrees);
    return new THREE.Vector2(Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS);
  });
  const dome = new THREE.LatheGeometry(profile, 64);
  const uv = dome.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, rowOf(rings[i % rings.length]!));
  const sky = new THREE.Mesh(
    dome,
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.DoubleSide, fog: false }),
  );
  sky.position.y = HORIZON;
  sky.renderOrder = ORDER.sky;
  return sky;
}

const { smoothstep, clamp, lerp } = THREE.MathUtils;

function skyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [WIDTH, HEIGHT];
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(WIDTH, HEIGHT);
  const random = seeded(5);
  // Colours are mixed as light, then written as pixels.
  const curve = Float32Array.from({ length: 4098 }, (_, i) => {
    const c = Math.min(1, i / 4096);
    return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  });
  const written = (value: number) => {
    const place = clamp(value, 0, 1) * 4096;
    const step = Math.floor(place);
    return curve[step]! + (curve[step + 1]! - curve[step]!) * (place - step);
  };
  const turns = Array.from({ length: WIDTH }, (_, x) => {
    const angle = (x / WIDTH) * Math.PI * 2;
    const [side, front] = [Math.sin(angle), Math.cos(angle)];
    let away = Math.abs(angle - ((SUN_TURN + Math.PI * 2) % (Math.PI * 2)));
    away = Math.min(away, Math.PI * 2 - away);
    const toward = (side * SUNSET.x + front * SUNSET.y) * 0.5 + 0.5;
    // Two lines of hills, one behind the other.
    const near = 0.35 + billow(side * 5 + 40, front * 5 + 40) * 1.5;
    const far = 0.9 + billow(side * 3 + 90, front * 3 + 90) * 1.9;
    return { side, front, away: (away * 180) / Math.PI, toward: toward * toward, near, far };
  });

  let [r, g, b] = [0, 0, 0];
  const blend = (red: number, green: number, blue: number, amount: number) => {
    r += (red - r) * amount;
    g += (green - g) * amount;
    b += (blue - b) * amount;
  };
  for (let y = 0; y < HEIGHT; y++) {
    const row = 1 - (y + 0.5) / HEIGHT;
    const height = row < BELOW ? -1 : 90 * ((row - BELOW) / (1 - BELOW)) ** 2;
    const next = Math.max(
      1,
      GRADIENT.findIndex(({ angle }) => angle >= height),
    );
    const [low, high] = [GRADIENT[next - 1]!, GRADIENT[next]!];
    const t = clamp((height - low.angle) / (high.angle - low.angle), 0, 1);
    const sun = low.sun.clone().lerp(high.sun, t);
    const other = low.far.clone().lerp(high.far, t);
    // The clouds are a ceiling: closer to each other near the horizon.
    const depth = 1 / (Math.sin((Math.max(0, height) * Math.PI) / 180) + 0.1);
    const presence = smoothstep(height, 1.6, 6) * (1 - 0.55 * smoothstep(height, 40, 80));
    const hill = (line: number, amount: number, tone: number, toward: number) => {
      const inside = smoothstep(line - height, -0.03, 0.05) * amount;
      blend(sun.r * tone, sun.g * tone * 0.86, sun.b * tone * 1.05, inside * toward);
      blend(other.r * tone, other.g * tone * 0.9, other.b * tone * 1.05, inside * (1 - toward));
    };
    // Toward the top, the same turn is shorter: fewer points say as much.
    const step = height > 55 ? 4 : height > 28 ? 2 : 1;
    for (let x = 0; x < WIDTH; x += step) {
      const { side, front, away, toward, near, far } = turns[x]!;
      r = lerp(other.r, sun.r, toward);
      g = lerp(other.g, sun.g, toward);
      b = lerp(other.b, sun.b, toward);
      if (height > 0) {
        const rise = (height - SUN_HEIGHT) * 1.05;
        const distance = Math.sqrt(away * away + rise * rise);
        if (distance < 120) {
          const glow = Math.exp(-distance / 9) * 0.75 + Math.exp(-distance / 30) * 0.3;
          r += glow * 0.75;
          g += glow * 0.42;
          b += glow * 0.12;
        }
        const [px, pz] = [side * depth, front * depth];
        // Long thin bands low in the sky.
        if (height > 1.2 && height < 20) {
          const band = billow(side * 3 + 60, front * 3 + height * 1.5 + 60);
          const thin = smoothstep(band, 0.5, 0.68) * smoothstep(height, 1.2, 3) * 0.6;
          const fade = 1 - smoothstep(height, 9, 20);
          blend(lerp(0.62, 1.05, toward), lerp(0.3, 0.52, toward), 0.36, thin * fade);
        }
        if (presence > 0) {
          const [cx, cz] = [px * 0.95 + 50, pz * 0.95 + 50];
          const dense = billow(cx, cz);
          const cloud = smoothstep(dense, 0.47, 0.66) * presence;
          if (cloud > 0) {
            // Lit on the side of the sun, violet on the other.
            const ahead = billow(cx + SUNSET.x * 0.22, cz + SUNSET.y * 0.22);
            const lit = clamp(0.5 + (dense - ahead) * 4.5 + (0.6 - dense) * 1.4, 0, 1);
            blend(
              lerp(0.24, lerp(0.86, 1.15, toward), lit),
              lerp(0.12, lerp(0.42, 0.62, toward), lit),
              lerp(0.27, lerp(0.42, 0.36, toward), lit),
              cloud * 0.88,
            );
          }
        }
        const disc = 1 - smoothstep(distance, 1.15, 1.5);
        blend(1.5, 1.2, 0.72, disc);
        if (height < far + 0.05) hill(far, 0.55, 0.72, toward);
        if (height < near + 0.05) hill(near, 0.75, 0.6, toward);
      }
      [r, g, b] = [written(r), written(g), written(b)];
      for (let i = (y * WIDTH + x) * 4, end = i + step * 4; i < end; i += 4) {
        // A little noise: no visible steps in the gradient.
        const dust = random() - 0.5;
        image.data[i] = r + dust;
        image.data[i + 1] = g + dust;
        image.data[i + 2] = b + dust;
        image.data[i + 3] = 255;
      }
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}
