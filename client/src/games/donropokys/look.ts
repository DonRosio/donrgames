import type { DonropokysView, TableView } from '@mini-jeux/shared/games/donropokys';

/** Colours and pieces of the players, by seat. */
const COLORS = ['#e5484d', '#3e8ef7', '#f2b01e', '#3dbb6b', '#a66bf0', '#ff7fc0'] as const;
const PIECES = ['Tour Eiffel', 'Croissant', 'Pigeon', 'Café', 'Montgolfière', 'Béret'] as const;

export interface Look {
  color: string;
  piece: string;
}

export function lookOf(view: Pick<TableView, 'players'>, id: string | null): Look {
  const index = view.players.find((player) => player.id === id)?.seat ?? 0;
  return { color: COLORS[index % COLORS.length]!, piece: PIECES[index % PIECES.length]! };
}

export const nameOf = (view: Pick<TableView, 'players'>, id: string | null) =>
  view.players.find((player) => player.id === id)?.nickname ?? 'la banque';

export const formatMoney = (amount: number, currency: string) =>
  `${amount.toLocaleString('fr-FR')} ${currency}`;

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
