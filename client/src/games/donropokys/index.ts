import type { DonropokysContract, DonropokysView } from '@mini-jeux/shared/games/donropokys';
import { defineClientGame } from '../../core/game-host/client-game.ts';
import { TableScreen } from './TableScreen.tsx';

export const donropokysClient = defineClientGame<DonropokysContract, DonropokysView>({
  id: 'donropokys',
  immersive: true,
  font: "'Donropokys', system-ui, sans-serif",
  // The same component for both phases: the 3D scene stays mounted from one to the other.
  screens: { playing: TableScreen, over: TableScreen },
  errorMessages: {
    NOT_YOUR_TURN: 'Ce n’est pas ton tour.',
    NOT_NOW: 'Pas maintenant.',
    NOT_ENOUGH_CASH: 'Tu n’as pas assez d’argent.',
    DEBT_FIRST: 'Il faut d’abord régler la dette en cours.',
    NOT_IN_JAIL: 'Tu n’es pas en prison.',
    NO_JAIL_CARD: 'Tu n’as pas de carte de sortie.',
    BID_TOO_LOW: 'Quelqu’un a déjà proposé autant ou plus.',
    NOT_YOURS: 'Cette propriété n’est pas à toi.',
    CANNOT_BUILD:
      'Pour construire, il faut tout le groupe de couleur, sans hypothèque, et construire de façon égale.',
    CANNOT_SELL: 'Revends d’abord sur la rue la plus construite du groupe.',
    CANNOT_MORTGAGE: 'Revends d’abord les constructions de ce groupe.',
    CANNOT_REDEEM: 'Cette propriété n’est pas hypothéquée.',
    NO_BUILDING_LEFT: 'La banque n’a plus de construction de ce type.',
    CAN_STILL_PAY: 'Tu peux encore payer en vendant ou en hypothéquant.',
    BAD_TRADE: 'Cet échange n’est pas possible (argent, constructions ou biens manquants).',
    TRADE_GONE: 'Cette proposition n’est plus valable.',
    PIECE_TAKEN: 'Quelqu’un joue déjà avec ce pion.',
  },
});
