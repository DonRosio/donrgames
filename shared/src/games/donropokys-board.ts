// Board of Donropokys: types and small pure helpers, shared by the server (rules, checks of the
// board file) and the client (3D board, title deeds). No zod here.

export const BOARD_SIZE = 40;
export const JAIL_INDEX = 10;
/** Houses on a street before the hotel, which counts as 5. */
export const HOTEL = 5;
export const BANK_HOUSES = 32;
export const BANK_HOTELS = 12;

export type DeckId = 'chance' | 'chest';

export interface StreetSpace {
  kind: 'street';
  name: string;
  /** Id of its colour group. */
  group: string;
  price: number;
  /** Bare land, 1 to 4 houses, hotel. */
  rents: number[];
  /** Price of one house (and of the hotel, on top of 4 houses). */
  house: number;
}

export type Space =
  | StreetSpace
  | { kind: 'station'; name: string; price: number }
  | { kind: 'utility'; name: string; price: number }
  | { kind: 'tax'; name: string; amount: number }
  | { kind: 'card'; name: string; deck: DeckId }
  | { kind: 'go' | 'jail' | 'parking' | 'police'; name: string };

export type Property = Extract<Space, { price: number }>;

/** What a card does. Amounts are gains when positive, losses when negative. */
export type CardEffect =
  | { type: 'money'; amount: number }
  /** Every other player gives (positive) or receives (negative) this amount. */
  | { type: 'each'; amount: number }
  | { type: 'goto'; space: number }
  | { type: 'steps'; steps: number }
  /** Next station (double rent) or next utility (rent at the highest factor). */
  | { type: 'nearest'; kind: 'station' | 'utility' }
  | { type: 'jail' }
  | { type: 'jailFree' }
  | { type: 'repairs'; house: number; hotel: number };

export interface Card {
  text: string;
  effect: CardEffect;
}

export interface Board {
  /** Written in the middle of the board. */
  title: string;
  currency: string;
  /** Received when passing the first space. */
  salary: number;
  bail: number;
  groups: Record<string, { name: string; color: string }>;
  /** Plain printed board in these colours; without it, the sunset over Paris. */
  palette?: { paper: string; ink: string; title: string } | undefined;
  spaces: Space[];
  /** Rent of a station, by number of stations its owner has. */
  stationRents: number[];
  /** Rent of a utility: the dice times this factor, by number of utilities its owner has. */
  utilityFactors: number[];
  decks: Record<DeckId, { name: string; cards: Card[] }>;
}

/** The board without its cards: players must not read the decks in advance. */
export type PublicBoard = Omit<Board, 'decks'> & { decks: Record<DeckId, { name: string }> };

export interface Deed {
  owner: string | null;
  /** 0 to 4 houses, 5 for a hotel. */
  houses: number;
  mortgaged: boolean;
}

export function isProperty(space: Space | undefined): space is Property {
  return space !== undefined && 'price' in space;
}

export const mortgageValue = (space: Property) => Math.floor(space.price / 2);
/** Ten percent on top of the mortgage, rounded up. */
export const redeemCost = (space: Property) => mortgageValue(space) + mortgageInterest(space);
export const mortgageInterest = (space: Property) => Math.ceil(mortgageValue(space) / 10);

export function groupSpaces(board: Pick<Board, 'spaces'>, group: string): number[] {
  return board.spaces.flatMap((space, index) =>
    space.kind === 'street' && space.group === group ? [index] : [],
  );
}

/** Whether one player owns the whole colour group of this street. */
export function ownsGroup(
  board: Pick<Board, 'spaces'>,
  deeds: readonly (Deed | null)[],
  index: number,
): boolean {
  const space = board.spaces[index];
  const owner = deeds[index]?.owner;
  if (space?.kind !== 'street' || !owner) return false;
  return groupSpaces(board, space.group).every((other) => deeds[other]?.owner === owner);
}

/** Rent due on a property right now; `dice` is their sum (utilities). */
export function rentOf(
  board: Pick<Board, 'spaces' | 'stationRents' | 'utilityFactors'>,
  deeds: readonly (Deed | null)[],
  index: number,
  dice: number,
): number {
  const space = board.spaces[index];
  const deed = deeds[index];
  if (!isProperty(space) || !deed?.owner || deed.mortgaged) return 0;
  if (space.kind === 'street') {
    const rent = space.rents[deed.houses]!;
    return deed.houses === 0 && ownsGroup(board, deeds, index) ? rent * 2 : rent;
  }
  const owned = board.spaces.filter(
    (other, i) => other.kind === space.kind && deeds[i]?.owner === deed.owner,
  ).length;
  if (space.kind === 'station') return board.stationRents[owned - 1] ?? 0;
  return dice * (board.utilityFactors[owned - 1] ?? 0);
}
