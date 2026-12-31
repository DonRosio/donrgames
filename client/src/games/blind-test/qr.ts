// QR code of the invitation link, so that phones join by filming the television. Byte mode,
// error correction M, versions 1 to 6 (106 characters): enough for a link, without a library.

/** Per version: size of a data block, correction bytes of a block, number of blocks. */
const VERSIONS = [
  { data: 16, correction: 10, blocks: 1 },
  { data: 28, correction: 16, blocks: 1 },
  { data: 44, correction: 26, blocks: 1 },
  { data: 32, correction: 18, blocks: 2 },
  { data: 43, correction: 24, blocks: 2 },
  { data: 27, correction: 16, blocks: 4 },
] as const;

// ------------------------------------------------------------------ Reed-Solomon over GF(256)

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
const multiply = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function correctionOf(data: readonly number[], length: number): number[] {
  // Generator polynomial: (x - α^0)(x - α^1)…, highest coefficient (1) left out.
  const generator: number[] = Array.from({ length }, (_, i) => (i === length - 1 ? 1 : 0));
  for (let root = 0; root < length; root++) {
    for (let i = 0; i < length; i++) {
      generator[i] = multiply(generator[i]!, EXP[root]!) ^ (generator[i + 1] ?? 0);
    }
  }
  const rest: number[] = Array.from({ length }, () => 0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    for (let i = 0; i < length; i++) rest[i]! ^= multiply(generator[i]!, factor);
  }
  return rest;
}

// ------------------------------------------------------------------ bytes

function codewords(text: string): { version: number; bytes: number[] } {
  const content = [...new TextEncoder().encode(text)];
  const index = VERSIONS.findIndex((v) => content.length + 2 <= v.data * v.blocks);
  if (index === -1) throw new Error('Text too long for this QR code');
  const { data, correction, blocks } = VERSIONS[index]!;

  // Mode 0100, length on 8 bits, content, end 0000: everything is shifted by half a byte.
  const shifted = [4, content.length >> 4, content.length & 15];
  for (const byte of content) shifted.push(byte >> 4, byte & 15);
  shifted.push(0);
  const all: number[] = [];
  for (let i = 0; i < shifted.length; i += 2) all.push((shifted[i]! << 4) | shifted[i + 1]!);
  for (let i = 0; all.length < data * blocks; i++) all.push(i % 2 === 0 ? 0xec : 0x11);

  const parts = Array.from({ length: blocks }, (_, b) => all.slice(b * data, (b + 1) * data));
  const corrections = parts.map((part) => correctionOf(part, correction));
  const bytes: number[] = [];
  for (let i = 0; i < data; i++) for (const part of parts) bytes.push(part[i]!);
  for (let i = 0; i < correction; i++) for (const part of corrections) bytes.push(part[i]!);
  return { version: index + 1, bytes };
}

// ------------------------------------------------------------------ drawing

const MASKS: readonly ((row: number, column: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** 15 bits saying which correction level (M) and which mask are used, protected as well. */
function formatBits(mask: number): number {
  let rest = mask << 10;
  for (let bit = 14; bit >= 10; bit--) if ((rest >> bit) & 1) rest ^= 0x537 << (bit - 10);
  return ((mask << 10) | rest) ^ 0x5412;
}

type Grid = boolean[][];

function draw(version: number, bytes: readonly number[], mask: number): Grid {
  const size = 17 + 4 * version;
  const dark: Grid = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const fixed: Grid = dark.map((row) => [...row]);
  const set = (row: number, column: number, value: boolean) => {
    if (row < 0 || column < 0 || row >= size || column >= size) return;
    dark[row]![column] = value;
    fixed[row]![column] = true;
  };

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  /** Concentric squares, dark except for the rings listed. */
  const target = (row: number, column: number, radius: number, light: readonly number[]) => {
    for (let r = -radius; r <= radius; r++) {
      for (let c = -radius; c <= radius; c++) {
        set(row + r, column + c, !light.includes(Math.max(Math.abs(r), Math.abs(c))));
      }
    }
  };
  target(3, 3, 4, [2, 4]);
  target(3, size - 4, 4, [2, 4]);
  target(size - 4, 3, 4, [2, 4]);
  if (version > 1) target(size - 7, size - 7, 2, [1]);

  const format = formatBits(mask);
  for (let i = 0; i < 15; i++) {
    const value = ((format >> i) & 1) === 1;
    // Around the top left corner, then split between the two others.
    if (i < 6) set(i, 8, value);
    else if (i < 8) set(i + 1, 8, value);
    else if (i === 8) set(8, 7, value);
    else set(8, 14 - i, value);
    if (i < 8) set(8, size - 1 - i, value);
    else set(size - 15 + i, 8, value);
  }
  set(size - 8, 8, true);

  // The bits go up and down in columns two wide, from the right, skipping what is fixed.
  let bit = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const column of [right, right - 1]) {
        if (fixed[row]![column]) continue;
        const value = (((bytes[bit >> 3] ?? 0) >> (7 - (bit & 7))) & 1) === 1;
        dark[row]![column] = value !== MASKS[mask]!(row, column);
        bit++;
      }
    }
  }
  return dark;
}

/** How hard a grid is to read (rules of the standard): the mask with the lowest score wins. */
function penalty(grid: Grid): number {
  const size = grid.length;
  let score = 0;
  let count = 0;
  const lines = [...grid, ...grid.map((_, column) => grid.map((row) => row[column]!))];
  for (const line of lines) {
    let length = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) length++;
      else {
        if (length >= 5) score += length - 2;
        length = 1;
      }
    }
    const text = line.map((value) => (value ? '1' : '0')).join('');
    for (const pattern of ['10111010000', '00001011101']) {
      for (let at = text.indexOf(pattern); at !== -1; at = text.indexOf(pattern, at + 1)) {
        score += 40;
      }
    }
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const value = grid[r]![c];
      if (value) count++;
      if (r === 0 || c === 0) continue;
      if (value === grid[r - 1]![c] && value === grid[r]![c - 1] && value === grid[r - 1]![c - 1]) {
        score += 3;
      }
    }
  }
  return score + 10 * Math.floor(Math.abs((count * 20) / (size * size) - 10));
}

/** Rows of modules, true = dark, without the light margin (4 modules) every QR code needs. */
export function qrCode(text: string): Grid {
  const { version, bytes } = codewords(text);
  const grids = MASKS.map((_, mask) => draw(version, bytes, mask));
  return grids.reduce((best, grid) => (penalty(grid) < penalty(best) ? grid : best));
}
