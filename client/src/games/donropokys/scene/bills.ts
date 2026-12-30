import * as THREE from 'three';
import { paintIcon } from '../icons.ts';
import { BOARD_FONT } from './board-texture.ts';

// Banknotes: one colour per value, all drawn on one image.

/** Value and paper of each note, from the largest. */
const NOTES = [
  [1000, '#f5d54a'],
  [500, '#f2a25a'],
  [100, '#f7e3bd'],
  [50, '#cdaeea'],
  [20, '#d3edb2'],
  [10, '#aee0f1'],
  [5, '#f9c6d6'],
  [1, '#f7f5ee'],
] as const;
export type NoteValue = (typeof NOTES)[number][0];

const INK = '#2f3036';
export const MAX_BILLS = 12;
/** A payment is worth showing with several notes, even a round one. */
const MIN_BILLS = 4;
const WIDTH = 1.9;
const HEIGHT = 0.95;

/** The notes that make this amount, the largest first; only the largest when there are too many. */
export function billsFor(amount: number): NoteValue[] {
  const values = NOTES.map(([value]) => value);
  const change = (sum: number, largest: number) => {
    const notes: NoteValue[] = [];
    let left = sum;
    for (const value of values) {
      while (value <= largest && left >= value) {
        notes.push(value);
        left -= value;
      }
    }
    return notes;
  };
  let notes = change(Math.max(0, Math.floor(amount)), 1000);
  // Breaks the largest note into smaller ones.
  while (notes.length > 0 && notes.length < MIN_BILLS && notes[0]! > 1) {
    const [largest, ...others] = notes as [NoteValue, ...NoteValue[]];
    notes = [...change(largest, largest - 1), ...others].sort((a, b) => b - a);
  }
  return notes.slice(0, MAX_BILLS);
}

export type Bills = ReadonlyMap<NoteValue, THREE.InstancedMesh>;

/** One mesh per value, holding as many notes as a payment can show. */
export function createBills(title: string): Bills {
  const material = new THREE.MeshLambertMaterial({
    map: notesTexture(title),
    side: THREE.DoubleSide,
  });
  return new Map(
    NOTES.map(([value], i) => {
      const geometry = new THREE.PlaneGeometry(WIDTH, HEIGHT, 8, 1);
      const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')];
      for (let j = 0; j < uv.count; j++) {
        // Slightly curved, like paper held in a hand.
        position.setZ(j, 0.09 * Math.cos((position.getX(j) / WIDTH) * Math.PI));
        uv.setXY(j, ((i % 2) + uv.getX(j)) / 2, (3 - Math.floor(i / 2) + uv.getY(j)) / 4);
      }
      geometry.computeVertexNormals();
      const notes = new THREE.InstancedMesh(geometry, material, MAX_BILLS);
      notes.castShadow = true;
      // They fly everywhere: their first place says nothing about where they are.
      notes.frustumCulled = false;
      notes.visible = false;
      return [value, notes] as const;
    }),
  );
}

function notesTexture(title: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1024, 1024];
  const context = canvas.getContext('2d')!;
  NOTES.forEach(([value, paper], i) => {
    context.save();
    context.translate((i % 2) * 512, Math.floor(i / 2) * 256);
    context.beginPath();
    context.rect(0, 0, 512, 256);
    context.clip();
    paintNote(context, String(value), paper, title);
    context.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function paintNote(
  context: CanvasRenderingContext2D,
  value: string,
  paper: string,
  title: string,
): void {
  context.fillStyle = paper;
  context.fillRect(0, 0, 512, 256);
  context.strokeStyle = INK;
  context.lineWidth = 4;
  context.strokeRect(16, 16, 480, 224);
  context.lineWidth = 1.5;
  context.strokeRect(25, 25, 462, 206);

  // Fine waves, as on real money.
  context.save();
  context.beginPath();
  context.rect(25, 25, 462, 206);
  context.clip();
  context.lineWidth = 0.8;
  context.globalAlpha = 0.6;
  for (let ring = 0; ring < 34; ring++) {
    context.beginPath();
    for (let step = 0; step <= 120; step++) {
      const angle = (step / 120) * Math.PI * 2;
      const radius = 92 + ring * 6.5 + 5 * Math.sin(angle * 12 + ring * 0.7);
      context.lineTo(256 + Math.cos(angle) * radius * 1.25, 128 + Math.sin(angle) * radius);
    }
    context.stroke();
  }
  context.restore();

  const box = (x: number, y: number, draw: () => void) => {
    context.save();
    context.translate(x, y);
    context.fillStyle = paper;
    context.fillRect(-27, -24, 54, 48);
    context.lineWidth = 2;
    context.strokeRect(-27, -24, 54, 48);
    context.fillStyle = INK;
    draw();
    context.restore();
  };
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const small = () => {
    context.font = `bold ${value.length > 3 ? 20 : 25}px ${BOARD_FONT}`;
    context.fillText(value, 0, 2);
  };
  box(68, 66, () => paintIcon(context, 'house', 32, INK));
  box(444, 66, small);
  box(68, 190, small);
  box(444, 190, () => paintIcon(context, 'house', 32, INK));

  context.fillStyle = paper;
  context.beginPath();
  context.ellipse(256, 138, 118, 88, 0, 0, Math.PI * 2);
  context.fill();
  context.lineWidth = 3;
  context.stroke();
  context.fillStyle = INK;
  context.font = `bold ${value.length > 3 ? 82 : 106}px ${BOARD_FONT}`;
  context.fillText(value, 256, 146);

  context.fillRect(136, 14, 240, 36);
  context.fillStyle = paper;
  let size = 26;
  context.font = `bold ${size}px ${BOARD_FONT}`;
  size *= Math.min(1, 220 / context.measureText(title).width);
  context.font = `bold ${size}px ${BOARD_FONT}`;
  context.fillText(title, 256, 34);
}
