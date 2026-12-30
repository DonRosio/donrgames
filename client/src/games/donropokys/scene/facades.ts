import * as THREE from 'three';
import { noise, seeded } from './paint.ts';

// The image of all the buildings: two kinds of facades, a roof with its dormers, zinc, bricks.
// Each band runs across the whole width and repeats sideways, window after window.

const SIZE = 1024;
/** Windows side by side in the image. */
export const BAYS = 16;
const BAY = SIZE / BAYS;
const STOREY = 58;
const SHOPS = 78;
const STOREYS = 6;
/** Bands of the image, in pixels from the top. */
const BANDS = {
  stone: 0,
  plaster: 432,
  dormers: 864,
  zinc: 948,
  bricks: 980,
  plain: 1006,
} as const;
const HEIGHTS = { dormers: 80, zinc: 26, bricks: 22, plain: 16 } as const;

type Strip = [bottom: number, top: number];
const strip = (top: number, height: number): Strip => [1 - (top + height) / SIZE, 1 - top / SIZE];
/** Bottom and top, in the image, of a facade of this many storeys above its shops. */
export function facadeStrip(kind: 'stone' | 'plaster', storeys: number): Strip {
  const bottom = BANDS[kind] + STOREYS * STOREY + SHOPS;
  const height = SHOPS + Math.min(STOREYS, storeys) * STOREY;
  return strip(bottom - height, height);
}
export const STRIPS = {
  dormers: strip(BANDS.dormers, HEIGHTS.dormers),
  zinc: strip(BANDS.zinc + 3, HEIGHTS.zinc - 6),
  bricks: strip(BANDS.bricks + 3, HEIGHTS.bricks - 6),
  plain: strip(BANDS.plain + 6, 4),
} satisfies Record<string, Strip>;

type Context = CanvasRenderingContext2D;

export function facadesTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  const random = seeded(21);
  paintFacade(context, BANDS.stone, true, random);
  paintFacade(context, BANDS.plaster, false, random);
  paintDormers(context, random);
  context.fillStyle = '#aab2c4';
  context.fillRect(0, BANDS.zinc - 4, SIZE, 32);
  // Standing seams.
  for (let x = 0; x < SIZE; x += 16) {
    context.fillStyle = 'rgb(255 255 255 / 45%)';
    context.fillRect(x, BANDS.zinc - 4, 2, 32);
    context.fillStyle = 'rgb(40 45 70 / 45%)';
    context.fillRect(x + 2, BANDS.zinc - 4, 2, 32);
  }
  context.fillStyle = '#b5745c';
  context.fillRect(0, BANDS.bricks, SIZE, HEIGHTS.bricks + 2);
  for (let row = 0; row < 4; row++) {
    for (let x = 0; x < SIZE; x += 16) {
      context.fillStyle = `rgb(60 20 20 / ${10 + random() * 28}%)`;
      context.fillRect(x + (row % 2) * 8, BANDS.bricks + row * 6, 15, 5);
    }
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, BANDS.plain, SIZE, SIZE - BANDS.plain);
  weather(context);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 6;
  return texture;
}

/** Dust and rain on the walls: nothing is quite the same colour twice. */
function weather(context: Context): void {
  const image = context.getImageData(0, 0, SIZE, BANDS.plain);
  const { data } = image;
  for (let y = 0; y < BANDS.plain; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [u, v] = [x / SIZE, y / SIZE];
      const stain =
        0.9 + noise(u * 32, v * 32, 32) * 0.12 + noise(u * 128, v * 12, 128) * 0.09 - 0.02;
      const i = (y * SIZE + x) * 4;
      data[i] = data[i]! * stain;
      data[i + 1] = data[i + 1]! * stain;
      data[i + 2] = data[i + 2]! * stain;
    }
  }
  context.putImageData(image, 0, 0);
}

/** Panes: lit from inside, or showing the evening sky. */
function paintPanes(
  context: Context,
  [x, y, width, height]: [number, number, number, number],
  lit: boolean,
  random: () => number,
): void {
  const glass = context.createLinearGradient(0, y, 0, y + height);
  if (lit) {
    glass.addColorStop(0, '#ffd684');
    glass.addColorStop(1, random() < 0.5 ? '#ffb04a' : '#ffa13c');
  } else {
    glass.addColorStop(0, '#8b86a8');
    glass.addColorStop(0.5, '#5a5674');
    glass.addColorStop(1, '#3b3850');
  }
  context.fillStyle = glass;
  context.fillRect(x, y, width, height);
  if (random() < 0.55) {
    // Curtains.
    context.fillStyle = lit ? 'rgb(255 238 200 / 55%)' : 'rgb(230 225 235 / 40%)';
    context.fillRect(x, y, width * 0.24, height);
    context.fillRect(x + width * 0.76, y, width * 0.24, height);
  }
  context.fillStyle = '#efe9df';
  context.fillRect(x + width / 2 - 1, y, 2, height);
  context.fillRect(x, y + height * 0.32, width, 1.6);
}

function railing(context: Context, x: number, y: number, width: number, height: number): void {
  context.fillStyle = '#23202b';
  context.fillRect(x, y, width, 2);
  context.fillRect(x, y + height - 2, width, 2);
  for (let bar = x; bar < x + width; bar += 4) context.fillRect(bar, y, 1.5, height);
  context.fillStyle = 'rgb(35 32 43 / 35%)';
  context.fillRect(x, y, width, height);
}

/** Six storeys above the shops: cut stone and long balconies, or plaster and shutters. */
function paintFacade(context: Context, top: number, stone: boolean, random: () => number): void {
  const height = STOREYS * STOREY + SHOPS;
  context.fillStyle = stone ? '#efe4d2' : '#eee6dc';
  context.fillRect(0, top, SIZE, height + 4);
  if (stone) {
    context.fillStyle = 'rgb(120 95 80 / 22%)';
    for (let y = top; y < top + height; y += 9.66) context.fillRect(0, y, SIZE, 1);
  }
  const shutters = ['#e9e5de', '#aebccb', '#9fb3a6', '#d7cfc4'];
  for (let storey = 0; storey < STOREYS; storey++) {
    const y = top + storey * STOREY;
    // From the street: noble floors with long balconies at the 2nd and at the 5th.
    const level = STOREYS - storey;
    const long = stone && (level === 2 || level === 5);
    context.fillStyle = 'rgb(255 255 255 / 55%)';
    context.fillRect(0, y + STOREY - 4, SIZE, 2);
    context.fillStyle = 'rgb(80 55 60 / 45%)';
    context.fillRect(0, y + STOREY - 2, SIZE, 2);
    for (let bay = 0; bay < BAYS; bay++) {
      const x = bay * BAY;
      const [wide, tall] = [22, long ? 46 : 42];
      const [left, up] = [x + (BAY - wide) / 2, y + STOREY - 4 - tall];
      // Frame in relief: light above, shade under and on one side.
      context.fillStyle = stone ? '#fbf4e6' : '#f7f2ea';
      context.fillRect(left - 4, up - 5, wide + 8, tall + 5);
      context.fillStyle = 'rgb(70 45 55 / 40%)';
      context.fillRect(left - 5, up - 1, wide + 10, 2);
      context.fillRect(left + wide, up, 3, tall);
      const lit = random() < 0.24;
      paintPanes(context, [left, up, wide, tall], lit, random);
      context.fillStyle = 'rgb(20 12 30 / 45%)';
      context.fillRect(left, up, wide, 3);
      if (!stone) {
        const color = shutters[Math.floor(random() * shutters.length)]!;
        const closed = !lit && random() < 0.16;
        for (const side of closed ? [left, left + wide / 2] : [left - 12, left + wide + 1]) {
          context.fillStyle = color;
          context.fillRect(side, up, 11, tall);
          context.fillStyle = 'rgb(50 45 70 / 38%)';
          for (let slat = up + 3; slat < up + tall - 2; slat += 4)
            context.fillRect(side + 1.5, slat, 8, 1.4);
        }
      }
      if (!long) railing(context, left - 3, y + STOREY - 18, wide + 6, 14);
      if (!stone && random() < 0.22) {
        // Flowers on the sill.
        for (let flower = 0; flower < 9; flower++) {
          context.fillStyle = flower % 3 === 0 ? '#5f7f4a' : flower % 2 ? '#c8506a' : '#d98a9c';
          context.fillRect(left - 2 + random() * wide, y + STOREY - 21 + random() * 5, 3.4, 3.4);
        }
      }
    }
    if (long) {
      railing(context, 0, y + STOREY - 19, SIZE, 15);
      context.fillStyle = 'rgb(50 30 45 / 50%)';
      context.fillRect(0, y + STOREY, SIZE, 5);
    }
  }
  // Shops and cafés, under their awnings.
  const ground = top + STOREYS * STOREY;
  context.fillStyle = '#3b2f3c';
  context.fillRect(0, ground + 8, SIZE, SHOPS - 8);
  const fronts = ['#2f4a41', '#5b2a30', '#2c3a57', '#4a3527', '#3a3346'];
  const awnings = ['#a8434a', '#3f6b57', '#46557f', '#b98a4d', '#7c4a63'];
  for (let shop = 0; shop < BAYS; shop += 2) {
    const x = shop * BAY;
    context.fillStyle = fronts[Math.floor(random() * fronts.length)]!;
    context.fillRect(x + 2, ground + 8, 2 * BAY - 4, SHOPS - 8);
    for (const at of [8, 48, 88]) {
      paintPanes(context, [x + at, ground + 28, 32, 40], random() < 0.75, random);
    }
    const awning = awnings[Math.floor(random() * awnings.length)]!;
    for (let band = 0; band < 14; band++) {
      context.fillStyle = band % 2 ? '#efe5da' : awning;
      context.fillRect(x + 8 + band * 8, ground + 12, 8, 15);
    }
  }
}

/** The steep side of the roof, a window in front of each bay. */
function paintDormers(context: Context, random: () => number): void {
  const top = BANDS.dormers;
  const slate = context.createLinearGradient(0, top, 0, top + HEIGHTS.dormers);
  slate.addColorStop(0, '#8d97b0');
  slate.addColorStop(1, '#6b748f');
  context.fillStyle = slate;
  context.fillRect(0, top - 4, SIZE, HEIGHTS.dormers + 4);
  for (let row = 0; row < 9; row++) {
    for (let x = 0; x < SIZE; x += 11) {
      context.fillStyle = `rgb(${random() < 0.5 ? '20 24 50' : '210 218 240'} / ${random() * 20}%)`;
      context.fillRect(x + (row % 2) * 5, top + row * 9, 10, 8);
    }
  }
  for (let bay = 0; bay < BAYS; bay++) {
    const x = bay * BAY + BAY / 2;
    context.fillStyle = 'rgb(25 25 50 / 50%)';
    context.fillRect(x + 15, top + 22, 8, 50);
    context.fillStyle = '#e9e2d6';
    context.beginPath();
    context.moveTo(x - 16, top + 74);
    context.lineTo(x - 16, top + 26);
    context.quadraticCurveTo(x, top + 4, x + 16, top + 26);
    context.lineTo(x + 16, top + 74);
    context.fill();
    paintPanes(context, [x - 10, top + 27, 20, 42], random() < 0.3, random);
  }
  context.fillStyle = 'rgb(255 255 255 / 50%)';
  context.fillRect(0, top, SIZE, 3);
}
