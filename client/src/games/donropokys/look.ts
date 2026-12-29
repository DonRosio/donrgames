import type { TableView } from '@mini-jeux/shared/games/donropokys';

/** Colours and pieces of the players, by playing order. */
const COLORS = ['#e5484d', '#3e8ef7', '#f2b01e', '#3dbb6b', '#a66bf0', '#ff7fc0'] as const;
const PIECES = ['Tour Eiffel', 'Croissant', 'Pigeon', 'Café', 'Montgolfière', 'Béret'] as const;

export interface Look {
  color: string;
  piece: string;
}

export function lookOf(view: Pick<TableView, 'players'>, id: string | null): Look {
  const index = Math.max(
    0,
    view.players.findIndex((player) => player.id === id),
  );
  return { color: COLORS[index % COLORS.length]!, piece: PIECES[index % PIECES.length]! };
}

export const nameOf = (view: Pick<TableView, 'players'>, id: string | null) =>
  view.players.find((player) => player.id === id)?.nickname ?? 'la banque';

export const formatMoney = (amount: number, currency: string) =>
  `${amount.toLocaleString('fr-FR')} ${currency}`;
