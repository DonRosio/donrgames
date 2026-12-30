import type { PublicBoard, Space } from '@mini-jeux/shared/games/donropokys-board';
import { BAR_DEPTH, CELL_DEPTH, CELL_WIDTH, DECK_PLACE, HALF } from './layout.ts';

// The printed board: one canvas for the colours, one for the gilding (metalness and roughness).
// Everything is drawn here, in board units: no image file.

const INK = '#2a1b22';
const PAPER = '#f6ead0';
const GOLD = '#d9a441';
const NIGHT = '#1d2340';

type Context = CanvasRenderingContext2D;

/** Set in bold everywhere, to be read from afar. */
export const BOARD_FONT = "'Donropokys', system-ui, sans-serif";

interface Layers {
  color: HTMLCanvasElement;
  /** Green: roughness, blue: metalness (what three.js reads). Null: nothing shines. */
  shine: HTMLCanvasElement | null;
}

export async function drawBoard(board: PublicBoard, size: number): Promise<Layers> {
  await document.fonts.load(`bold 40px 'Donropokys'`).catch(() => {});
  const color = canvasOf(size);
  // A plain printed board has no gilding.
  const shine = board.palette ? null : canvasOf(size / 2);
  paint(color, (context) => paintBoard(context, board, 'color'));
  if (shine) paint(shine, (context) => paintBoard(context, board, 'shine'));
  return { color, shine };
}

function canvasOf(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

function paint(canvas: HTMLCanvasElement, draw: (context: Context) => void): void {
  // Painted by the processor: on the graphics card, such a large canvas takes hundreds of MB.
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const scale = canvas.width / (2 * HALF);
  context.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.textAlign = 'center';
  draw(context);
}

type Layer = 'color' | 'shine';
/** Paper is rough, gold leaf shines: in the "shine" layer only gold differs. */
const PAPER_SHINE = 'rgb(0 150 0)';
const GOLD_SHINE = 'rgb(0 70 235)';

function paintBoard(context: Context, board: PublicBoard, layer: Layer): void {
  const color = layer === 'color';
  const { palette } = board;
  context.fillStyle = color ? (palette?.paper ?? PAPER) : PAPER_SHINE;
  context.fillRect(-HALF, -HALF, 2 * HALF, 2 * HALF);
  if (color) speckle(context);
  paintCentre(context, board, layer);
  for (let side = 0; side < 4; side++) {
    context.save();
    context.rotate((side * Math.PI) / 2);
    for (let rank = 0; rank < 10; rank++) {
      const index = side * 10 + rank;
      const width = rank === 0 ? CELL_DEPTH : CELL_WIDTH;
      const left = rank === 0 ? HALF - CELL_DEPTH : HALF - CELL_DEPTH - rank * CELL_WIDTH;
      context.save();
      context.translate(left + width / 2, HALF - CELL_DEPTH / 2);
      if (color) paintSpace(context, board, board.spaces[index]!, width);
      if (palette) context.strokeStyle = color ? palette.ink : PAPER_SHINE;
      else context.strokeStyle = color ? GOLD : GOLD_SHINE;
      context.lineWidth = 0.055;
      context.strokeRect(-width / 2, -CELL_DEPTH / 2, width, CELL_DEPTH);
      context.restore();
    }
    context.restore();
  }
}

/** Faint fibres, so that the paper does not look like plastic. */
function speckle(context: Context): void {
  for (let i = 0; i < 5000; i++) {
    context.fillStyle = Math.random() < 0.5 ? 'rgb(120 80 30 / 7%)' : 'rgb(255 255 255 / 22%)';
    const x = (Math.random() * 2 - 1) * HALF;
    const y = (Math.random() * 2 - 1) * HALF;
    context.fillRect(x, y, 0.02 + Math.random() * 0.12, 0.018);
  }
}

// ---------------------------------------------------------------- the middle

function paintCentre(context: Context, board: PublicBoard, layer: Layer): void {
  const color = layer === 'color';
  const inner = HALF - CELL_DEPTH;
  context.save();
  context.beginPath();
  context.rect(-inner, -inner, 2 * inner, 2 * inner);
  context.clip();
  if (board.palette) {
    if (color) paintPlainCentre(context, board, board.palette);
    context.restore();
    return;
  }
  if (color) {
    const sky = context.createRadialGradient(0, inner * 0.55, 1, 0, inner * 0.4, inner * 1.9);
    sky.addColorStop(0, '#f3a552');
    sky.addColorStop(0.28, '#c4576a');
    sky.addColorStop(0.6, '#4b3069');
    sky.addColorStop(1, NIGHT);
    context.fillStyle = sky;
    context.fillRect(-inner, -inner, 2 * inner, 2 * inner);
  }
  // Rays of the setting sun.
  context.fillStyle = color ? 'rgb(255 214 130 / 9%)' : PAPER_SHINE;
  for (let i = 0; i < 28; i += 2) {
    const a = Math.PI + (i * Math.PI) / 27;
    const b = Math.PI + ((i + 1) * Math.PI) / 27;
    context.beginPath();
    context.moveTo(0, 5.2);
    context.lineTo(Math.cos(a) * 30, 5.2 + Math.sin(a) * 30);
    context.lineTo(Math.cos(b) * 30, 5.2 + Math.sin(b) * 30);
    context.fill();
  }
  paintSun(context, color);
  paintRooftops(context, color, inner);
  paintTitle(context, board.title.toUpperCase(), color);
  context.strokeStyle = color ? GOLD : GOLD_SHINE;
  for (const [inset, width] of [
    [0.32, 0.07],
    [0.5, 0.03],
  ] as const) {
    context.lineWidth = width;
    context.strokeRect(-inner + inset, -inner + inset, 2 * (inner - inset), 2 * (inner - inset));
  }
  context.restore();
}

/** Printed board: the title on a flat colour, and the places of the two decks. */
function paintPlainCentre(
  context: Context,
  board: PublicBoard,
  palette: NonNullable<PublicBoard['palette']>,
): void {
  for (const [deck, side] of [
    ['chest', -1],
    ['chance', 1],
  ] as const) {
    context.save();
    context.translate(side * DECK_PLACE, side * DECK_PLACE);
    context.rotate(-Math.PI / 4);
    context.strokeStyle = palette.ink;
    context.lineWidth = 0.06;
    context.setLineDash([0.28, 0.24]);
    context.strokeRect(-2.1, -1.35, 4.2, 2.7);
    context.setLineDash([]);
    context.fillStyle = palette.ink;
    label(context, board.decks[deck].name, 1.85, 6, 0.42);
    context.restore();
  }
  context.save();
  context.rotate(-Math.PI / 4);
  context.textBaseline = 'middle';
  context.font = `bold 2.4px ${BOARD_FONT}`;
  const size = 2.4 * Math.min(1, 13.5 / context.measureText(board.title.toUpperCase()).width);
  context.font = `bold ${size}px ${BOARD_FONT}`;
  context.fillStyle = palette.title;
  context.fillText(board.title.toUpperCase(), 0, 0);
  const width = context.measureText(board.title.toUpperCase()).width;
  for (const y of [-1, 1]) context.fillRect(-width / 2, y * size * 0.72 - 0.05, width, 0.1);
  context.restore();
}

function paintSun(context: Context, color: boolean): void {
  context.beginPath();
  context.arc(0, 5.2, 2.5, 0, Math.PI * 2);
  context.fillStyle = color ? '#ffe3a0' : PAPER_SHINE;
  context.fill();
}

/** Paris rooftops in the lower part, with the tower in front of the sun. */
function paintRooftops(context: Context, color: boolean, inner: number): void {
  const layers = [
    { base: 6.3, fill: '#6b3a5e', seed: 3, height: 1.1 },
    { base: 7.2, fill: '#43264a', seed: 11, height: 1.3 },
    { base: 8.1, fill: '#241732', seed: 29, height: 1.4 },
  ];
  layers.forEach((layer, depth) => {
    context.fillStyle = color ? layer.fill : PAPER_SHINE;
    if (depth === 1) paintTower(context, 0, 7.4, 6.4);
    let x = -inner;
    let n = layer.seed;
    while (x < inner) {
      n = (n * 73 + 41) % 997;
      const width = 0.9 + (n % 7) * 0.16;
      const top = layer.base - 0.35 - ((n % 11) / 11) * layer.height;
      context.beginPath();
      context.moveTo(x, inner);
      context.lineTo(x, top);
      context.lineTo(x + width * 0.14, top - 0.38);
      context.lineTo(x + width * 0.86, top - 0.38);
      context.lineTo(x + width, top);
      context.lineTo(x + width, inner);
      context.fill();
      context.fillRect(x + width * 0.25, top - 0.72, 0.16, 0.4);
      if (color && depth > 0) {
        context.fillStyle = 'rgb(255 214 130 / 75%)';
        for (let w = 0; w < 3; w++) {
          if ((n + w) % 3 !== 0) context.fillRect(x + 0.2 + w * 0.28, top + 0.2, 0.1, 0.17);
        }
        context.fillStyle = layer.fill;
      }
      x += width;
    }
  });
}

function paintTower(context: Context, x: number, base: number, height: number): void {
  context.beginPath();
  const half = (t: number) => 1.35 * (1 - t) ** 2.4 + 0.05;
  for (let i = 0; i <= 20; i++) context.lineTo(x - half(i / 20), base - (i / 20) * height);
  for (let i = 20; i >= 0; i--) context.lineTo(x + half(i / 20), base - (i / 20) * height);
  context.fill();
  for (const t of [0.2, 0.42]) {
    const w = half(t) + 0.14;
    context.fillRect(x - w, base - t * height, 2 * w, 0.13);
  }
}

function paintTitle(context: Context, title: string, color: boolean): void {
  context.save();
  context.textBaseline = 'middle';
  let size = 2.7;
  context.font = `bold ${size}px ${BOARD_FONT}`;
  size *= Math.min(1, 15.2 / context.measureText(title).width);
  context.font = `bold ${size}px ${BOARD_FONT}`;
  if (color) {
    context.lineWidth = 0.5;
    context.strokeStyle = '#1a1030';
    context.strokeText(title, 0, -3.6);
    const gold = context.createLinearGradient(0, -3.6 - size / 2, 0, -3.6 + size / 2);
    gold.addColorStop(0, '#fff0b8');
    gold.addColorStop(0.5, '#eeb04a');
    gold.addColorStop(1, '#b9751f');
    context.fillStyle = gold;
  } else {
    context.fillStyle = GOLD_SHINE;
  }
  context.fillText(title, 0, -3.6);
  context.restore();
}

// ---------------------------------------------------------------- spaces

function paintSpace(context: Context, board: PublicBoard, space: Space, width: number): void {
  const top = -CELL_DEPTH / 2;
  if (space.kind === 'street') {
    const { color } = board.groups[space.group]!;
    context.fillStyle = color;
    context.fillRect(-width / 2, top, width, BAR_DEPTH);
    const gloss = context.createLinearGradient(0, top, 0, top + BAR_DEPTH);
    gloss.addColorStop(0, 'rgb(255 255 255 / 12%)');
    gloss.addColorStop(1, 'rgb(0 0 0 / 14%)');
    context.fillStyle = gloss;
    context.fillRect(-width / 2, top, width, BAR_DEPTH);
    context.fillStyle = INK;
    label(context, space.name, top + BAR_DEPTH + 0.42, width - 0.2, 0.3);
    price(context, `${space.price} ${board.currency}`);
    return;
  }
  if (space.kind in CORNERS) {
    CORNERS[space.kind as keyof typeof CORNERS](context, space.name, board);
    return;
  }
  context.fillStyle = INK;
  label(context, space.name, top + 0.42, width - 0.2, 0.3);
  context.save();
  context.translate(0, 0.22);
  if (space.kind === 'station') drawTrain(context);
  if (space.kind === 'utility') drawBolt(context);
  if (space.kind === 'tax') drawCoins(context);
  if (space.kind === 'card') (space.deck === 'chance' ? drawQuestion : drawPiggy)(context);
  context.restore();
  if (space.kind === 'station' || space.kind === 'utility') {
    price(context, `${space.price} ${board.currency}`);
  }
  if (space.kind === 'tax') price(context, `− ${space.amount} ${board.currency}`);
}

function price(context: Context, text: string): void {
  context.fillStyle = '#7a4a1c';
  context.font = `bold 0.31px ${BOARD_FONT}`;
  context.fillText(text, 0, CELL_DEPTH / 2 - 0.16);
}

/** Text on up to three lines, smaller when a word is too long. */
function label(context: Context, text: string, y: number, width: number, size: number): void {
  let lines: string[];
  let fitted = size;
  for (;;) {
    context.font = `bold ${fitted}px ${BOARD_FONT}`;
    lines = [];
    // Long names also break after a hyphen.
    for (const word of text.split(/ |(?<=-)/)) {
      const last = lines.at(-1) ?? '';
      const joined = last === '' || last.endsWith('-') ? last + word : `${last} ${word}`;
      if (lines.length > 0 && context.measureText(joined).width <= width) {
        lines[lines.length - 1] = joined;
      } else {
        lines.push(word);
      }
    }
    const widest = Math.max(...lines.map((line) => context.measureText(line).width));
    if ((widest <= width && lines.length <= 3) || fitted < 0.15) break;
    fitted -= 0.015;
  }
  lines.forEach((line, i) => context.fillText(line, 0, y + i * fitted * 1.08));
}

function drawTrain(context: Context): void {
  context.fillStyle = '#23507a';
  round(context, -0.52, -0.5, 1.04, 1.05, 0.24);
  context.fillStyle = '#bfe3f5';
  round(context, -0.38, -0.34, 0.76, 0.42, 0.08);
  context.fillStyle = '#ffd98a';
  dot(context, -0.3, 0.32, 0.09);
  dot(context, 0.3, 0.32, 0.09);
  context.strokeStyle = INK;
  context.lineWidth = 0.08;
  line(context, -0.34, 0.6, -0.52, 0.84);
  line(context, 0.34, 0.6, 0.52, 0.84);
  line(context, -0.44, 0.74, 0.44, 0.74);
}

function drawBolt(context: Context): void {
  context.fillStyle = '#23325c';
  dot(context, 0, 0.1, 0.66);
  context.fillStyle = '#ffc94d';
  context.beginPath();
  for (const [x, y] of [
    [0.14, -0.42],
    [-0.32, 0.2],
    [-0.03, 0.2],
    [-0.16, 0.62],
    [0.32, -0.04],
    [0.03, -0.04],
  ] as const) {
    context.lineTo(x, y);
  }
  context.closePath();
  context.fill();
}

function drawCoins(context: Context): void {
  for (const [x, y] of [
    [-0.26, 0.38],
    [0.3, 0.42],
    [0, -0.02],
  ] as const) {
    context.fillStyle = '#b9751f';
    dot(context, x, y + 0.05, 0.36);
    context.fillStyle = '#f3bd52';
    dot(context, x, y, 0.36);
    context.fillStyle = '#b9751f';
    context.font = `bold 0.44px ${BOARD_FONT}`;
    context.fillText('€', x, y + 0.16);
  }
}

function drawQuestion(context: Context): void {
  context.fillStyle = '#e2603c';
  context.font = `bold 1.75px ${BOARD_FONT}`;
  context.fillText('?', 0, 0.72);
}

function drawPiggy(context: Context): void {
  context.fillStyle = '#e58aa0';
  context.beginPath();
  context.ellipse(0, 0.16, 0.62, 0.46, 0, 0, Math.PI * 2);
  context.fill();
  for (const x of [-0.36, 0.2]) round(context, x, 0.42, 0.18, 0.34, 0.05);
  context.beginPath();
  context.moveTo(-0.5, -0.02);
  context.lineTo(-0.42, -0.42);
  context.lineTo(-0.14, -0.2);
  context.fill();
  context.fillStyle = '#c8627b';
  round(context, -0.74, 0.04, 0.22, 0.3, 0.09);
  round(context, -0.12, -0.27, 0.34, 0.06, 0.03);
  context.fillStyle = INK;
  dot(context, -0.34, 0.02, 0.05);
  context.fillStyle = '#f3bd52';
  dot(context, 0.05, -0.52, 0.17);
}

const CORNERS = {
  go(context: Context, name: string, board: PublicBoard) {
    backdrop(context, board.palette?.paper ?? '#cfe8c8');
    diagonal(context, () => {
      context.fillStyle = '#2f7d46';
      label(context, name.toUpperCase(), -0.35, 3, 0.68);
      context.font = `bold 0.27px ${BOARD_FONT}`;
      context.fillStyle = INK;
      context.fillText(`+ ${board.salary} ${board.currency}`, 0, 0.02);
      context.fillStyle = '#e2603c';
      context.beginPath();
      for (const [x, y] of [
        [-1.1, 0.7],
        [-0.45, 0.25],
        [-0.45, 0.52],
        [0.95, 0.52],
        [0.95, 0.88],
        [-0.45, 0.88],
        [-0.45, 1.15],
      ] as const) {
        context.lineTo(x, y);
      }
      context.closePath();
      context.fill();
    });
  },
  jail(context: Context, name: string, board: PublicBoard) {
    backdrop(context, board.palette?.paper ?? '#dfe3ea');
    // The cell, on the inner corner; the rest is for the visitors.
    context.fillStyle = '#7d8798';
    context.fillRect(-0.6, -1.6, 2.2, 2.2);
    context.fillStyle = '#e9b44c';
    context.fillRect(-0.42, -1.42, 1.84, 1.84);
    context.strokeStyle = '#2b3140';
    context.lineWidth = 0.09;
    for (let i = 0; i < 6; i++) line(context, -0.3 + i * 0.32, -1.42, -0.3 + i * 0.32, 0.42);
    context.fillStyle = INK;
    label(context, name, 1.02, 2.9, 0.38);
    context.save();
    context.rotate(Math.PI / 2);
    context.font = `bold 0.27px ${BOARD_FONT}`;
    context.fillText('Simple visite', -0.4, 1.1);
    context.restore();
  },
  parking(context: Context, name: string, board: PublicBoard) {
    backdrop(context, board.palette?.paper ?? '#cde7d3');
    context.fillStyle = '#4b8f58';
    dot(context, 0, -0.45, 0.62);
    dot(context, -0.42, -0.1, 0.46);
    dot(context, 0.42, -0.1, 0.46);
    context.fillStyle = '#7a4a1c';
    round(context, -0.1, 0.1, 0.2, 0.62, 0.04);
    context.fillStyle = '#a8713a';
    round(context, -1.1, 0.52, 0.75, 0.1, 0.03);
    round(context, 0.35, 0.52, 0.75, 0.1, 0.03);
    context.fillStyle = INK;
    label(context, name, 1.15, 2.9, 0.4);
  },
  police(context: Context, name: string, board: PublicBoard) {
    backdrop(context, board.palette?.paper ?? '#cdd8f2');
    context.fillStyle = '#28407e';
    context.beginPath();
    context.ellipse(0, -0.45, 0.95, 0.5, 0, Math.PI, 0);
    context.fill();
    round(context, -0.72, -0.48, 1.44, 0.36, 0.06);
    context.fillStyle = '#141f42';
    context.beginPath();
    context.ellipse(0, -0.12, 0.86, 0.26, 0, 0, Math.PI);
    context.fill();
    context.fillStyle = '#f3bd52';
    dot(context, 0, -0.42, 0.2);
    context.fillStyle = INK;
    label(context, name, 0.85, 2.9, 0.5);
  },
};

function backdrop(context: Context, fill: string): void {
  context.fillStyle = fill;
  context.fillRect(-CELL_DEPTH / 2, -CELL_DEPTH / 2, CELL_DEPTH, CELL_DEPTH);
}

function diagonal(context: Context, draw: () => void): void {
  context.save();
  context.rotate(-Math.PI / 4);
  draw();
  context.restore();
}

function round(context: Context, x: number, y: number, w: number, h: number, r: number): void {
  context.beginPath();
  context.roundRect(x, y, w, h, r);
  context.fill();
}

function dot(context: Context, x: number, y: number, r: number): void {
  context.beginPath();
  context.arc(x, y, r, 0, Math.PI * 2);
  context.fill();
}

function line(context: Context, x1: number, y1: number, x2: number, y2: number): void {
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}
