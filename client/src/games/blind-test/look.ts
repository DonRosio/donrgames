import type { CSSProperties } from 'react';
import type { BlindTestView, Side } from '@mini-jeux/shared/games/blind-test';

/** One colour per player, light enough for dark text; the first four are those of the teams. */
const COLORS = [
  '#ff7a6b',
  '#63b0ff',
  '#5fd68b',
  '#ffd24d',
  '#c794ff',
  '#ff9f45',
  '#45d3d8',
  '#ff8fc6',
  '#b9e34f',
  '#a3b4ff',
  '#e6b98a',
  '#d6dbe6',
] as const;

export const colorOf = (side: Pick<Side, 'color'>): string =>
  COLORS[side.color % COLORS.length] ?? COLORS[0];

/** `--side`: colour of a player or team, for the style sheet. */
export const sideStyle = (side: Pick<Side, 'color'>): CSSProperties =>
  ({ '--side': colorOf(side) }) as CSSProperties;

export const sideOf = (view: Pick<BlindTestView, 'sides'>, playerId: string): Side | undefined =>
  view.sides.find((side) => side.members.some((member) => member.id === playerId));

export const points = (count: number): string => `${count} point${Math.abs(count) > 1 ? 's' : ''}`;
export const songs = (count: number): string => `${count} morceau${count > 1 ? 'x' : ''}`;
