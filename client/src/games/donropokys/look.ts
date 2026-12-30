import type { DonropokysView, Piece, TableView } from '@mini-jeux/shared/games/donropokys';

/** Colours of the players, by seat. */
const COLORS = ['#e5484d', '#3e8ef7', '#f2b01e', '#3dbb6b', '#a66bf0', '#ff7fc0'] as const;
export const PIECE_NAMES: Record<Piece, string> = {
  tower: 'Tour Eiffel',
  croissant: 'Croissant',
  pigeon: 'Pigeon',
  coffee: 'Café',
  balloon: 'Montgolfière',
  beret: 'Béret',
  windmill: 'Moulin',
  champagne: 'Champagne',
  frog: 'Grenouille',
  rocket: 'Fusée',
  crown: 'Couronne',
  macaron: 'Macarons',
};

export function colorOf(view: Pick<TableView, 'players'>, id: string | null): string {
  const seat = view.players.find((player) => player.id === id)?.seat ?? 0;
  return COLORS[seat % COLORS.length]!;
}

/** Black or white, whichever is read best on this colour (#rrggbb). */
export function inkOn(color: string): string {
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  return 0.3 * red! + 0.59 * green! + 0.11 * blue! > 0.52 ? '#1b1a1f' : '#fff';
}

export const nameOf = (view: Pick<TableView, 'players'>, id: string | null) =>
  view.players.find((player) => player.id === id)?.nickname ?? 'la banque';

export const formatMoney = (amount: number, currency: string) =>
  // The narrow space of French numbers has no width in the font of the game.
  `${amount.toLocaleString('fr-FR').replace(/\s/g, '\u00a0')} ${currency}`;

export interface Turn {
  /** Null while the playing order is being drawn. */
  current: string | null;
  /** Players in playing order. */
  players: readonly string[];
  /** Totals of the draw for the playing order, null once it is over. */
  order: Record<string, number[]> | null;
}

/** Players and turn as the server says. */
export function turnOf(view: DonropokysView): Turn {
  const order = view.phase === 'playing' ? view.order : null;
  return {
    current: order ? null : view.current,
    players: view.players.map((player) => player.id),
    order: order?.rolls ?? null,
  };
}
