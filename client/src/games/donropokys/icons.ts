// Drawings used both on the 3D board (canvas) and on the cards of the page (SVG): paths in a
// square of 100. All of them are ours.

interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
}

const INK = '#1b1a1f';
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;

export const ICONS = {
  /** An open chest, full of gold. */
  chest: [
    { d: 'M13 48 L21 17 Q50 4 79 17 L87 48 Z', fill: '#4f9cc9', stroke: INK, width: 3 },
    { d: 'M22 46 L28 23 Q50 13 72 23 L78 46 Z', fill: '#1d4f73' },
    {
      d: 'M18 50 Q27 33 40 38 Q50 24 62 36 Q75 32 82 50 Z',
      fill: '#f0b429',
      stroke: INK,
      width: 2,
    },
    { d: circle(37, 43, 5), fill: '#ffd97a', stroke: '#a86f10', width: 1.5 },
    { d: circle(53, 37, 5), fill: '#ffd97a', stroke: '#a86f10', width: 1.5 },
    { d: circle(66, 43, 5), fill: '#ffd97a', stroke: '#a86f10', width: 1.5 },
    { d: 'M9 48 H91 L86 88 Q50 95 14 88 Z', fill: '#63b3dd', stroke: INK, width: 3 },
    { d: 'M12 60 H88 L87 67 H13 Z', fill: '#3f87b3' },
    { d: 'M24 49 H34 L36 90 H27 Z M66 49 H76 L73 90 H64 Z', fill: '#1d4f73' },
    { d: 'M42 49 H58 V64 Q58 72 50 72 Q42 72 42 64 Z', fill: '#f0b429', stroke: INK, width: 2 },
    { d: `${circle(50, 58, 2.6)} M49 59 H51 L52 67 H48 Z`, fill: INK },
  ],
  /** A steam engine, seen from the side. */
  train: [
    { d: 'M8 17 H43 V25 H8 Z M12 25 H39 V62 H12 Z', fill: INK },
    { d: 'M18 31 H32 V44 H18 Z', fill: '#f4f1e8' },
    { d: 'M39 39 H80 Q89 39 89 50 V62 H39 Z', fill: INK },
    { d: 'M69 40 V25 L65 15 H85 L81 25 V40 Z', fill: INK },
    { d: 'M48 40 V34 Q48 27 55 27 Q62 27 62 34 V40 Z', fill: INK },
    { d: 'M9 61 H93 L100 81 H84 L82 70 H9 Z', fill: INK },
    { d: `${circle(24, 76, 12)} ${circle(50, 79, 9)} ${circle(71, 79, 9)}`, fill: INK },
    { d: `${circle(24, 76, 5)} ${circle(50, 79, 3.5)} ${circle(71, 79, 3.5)}`, fill: '#f4f1e8' },
    { d: 'M24 76 H71', stroke: '#f4f1e8', width: 2.5 },
  ],
  bulb: [
    {
      d: 'M50 10 C27 10 18 26 18 40 C18 55 33 60 36 74 H64 C67 60 82 55 82 40 C82 26 73 10 50 10 Z',
      fill: '#ffd65c',
      stroke: INK,
      width: 4,
    },
    { d: 'M39 72 L42 46 L50 55 L58 46 L61 72', stroke: INK, width: 3 },
    { d: 'M37 77 H63 V83 H37 Z M39 85 H61 V90 H39 Z M44 92 H56 V96 H44 Z', fill: INK },
  ],
  tap: [
    { d: 'M6 36 H16 V67 H6 Z', fill: INK },
    {
      d: 'M16 42 H58 Q83 42 83 66 V74 H64 V68 Q64 61 57 61 H16 Z',
      fill: '#c9d3da',
      stroke: INK,
      width: 4,
    },
    { d: 'M36 42 V29 H46 V42 Z', fill: INK },
    { d: 'M20 19 Q41 12 62 19 V28 Q41 23 20 28 Z', fill: INK },
    { d: 'M73.5 78 Q83 90 73.5 96 Q64 90 73.5 78 Z', fill: '#3f9ad6', stroke: INK, width: 2 },
  ],
  house: [{ d: 'M50 10 L94 48 H81 V90 H19 V48 H6 Z', fill: INK }],
} satisfies Record<string, readonly Shape[]>;

export type IconName = keyof typeof ICONS;

/** Water or electricity. */
export const utilityIcon = (name: string): IconName => (/\beaux?\b/i.test(name) ? 'tap' : 'bulb');

/** Draws an icon in the square of this size centred on the origin; in one colour if given. */
export function paintIcon(
  context: CanvasRenderingContext2D,
  name: IconName,
  size: number,
  color?: string,
): void {
  context.save();
  context.scale(size / 100, size / 100);
  context.translate(-50, -50);
  for (const { d, fill, stroke, width } of ICONS[name] as readonly Shape[]) {
    const path = new Path2D(d);
    if (fill) {
      context.fillStyle = color ?? fill;
      context.fill(path);
    }
    if (stroke) {
      context.strokeStyle = color ?? stroke;
      context.lineWidth = width ?? 1;
      context.stroke(path);
    }
  }
  context.restore();
}
