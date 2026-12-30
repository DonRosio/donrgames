import { z } from 'zod';
import { defineContract } from '../core/game.ts';
import { BOARD_SIZE } from './donropokys-board.ts';
import type { DeckId, Deed, PublicBoard } from './donropokys-board.ts';

const space = z
  .number()
  .int()
  .min(0)
  .max(BOARD_SIZE - 1);
const cash = z.number().int().min(0).max(1_000_000);
const none = z.strictObject({});
const onSpace = z.strictObject({ space });
const tradeSide = z.strictObject({
  cash,
  spaces: z.array(space).max(BOARD_SIZE),
  jailCards: z.number().int().min(0).max(10),
});
const tradeId = z.strictObject({ id: z.number().int().min(1) });

/** Designs of the pieces: more than there are players, so that the last one still chooses. */
export const PIECES = [
  'tower',
  'croissant',
  'pigeon',
  'coffee',
  'balloon',
  'beret',
  'windmill',
  'champagne',
  'frog',
  'rocket',
  'crown',
  'macaron',
] as const;
export type Piece = (typeof PIECES)[number];

export const donropokysContract = defineContract({
  meta: {
    id: 'donropokys',
    name: 'Donropokys',
    description:
      'Achète, construis, négocie et ruine tes amis sur un plateau en 3D. Le dernier debout, ou le plus riche, gagne.',
    minPlayers: 2,
    maxPlayers: 6,
    replayable: true,
    locked: true,
  },
  phases: ['playing', 'over'],
  settings: {
    startCash: {
      kind: 'int',
      label: 'Somme de départ',
      min: 500,
      max: 5000,
      default: 1250,
    },
    end: {
      kind: 'choice',
      label: 'Fin de la partie',
      default: 'last',
      options: [
        { value: 'last', label: 'Dernier joueur debout' },
        { value: 'time-30', label: 'Le plus riche après 30 min' },
        { value: 'time-60', label: 'Le plus riche après 1 h' },
        { value: 'time-90', label: 'Le plus riche après 1 h 30' },
        { value: 'rounds-15', label: 'Le plus riche après 15 tours' },
        { value: 'rounds-30', label: 'Le plus riche après 30 tours' },
      ],
    },
    auctions: { kind: 'boolean', label: 'Enchères si on refuse d’acheter', default: true },
    doubleGo: {
      kind: 'boolean',
      label: 'Double salaire en tombant pile sur Départ',
      default: false,
    },
    parkingPot: {
      kind: 'boolean',
      label: 'Taxes et amendes gagnées au Parc gratuit',
      default: false,
    },
  },
  actions: {
    roll: { payload: none },
    /** In jail, before rolling. */
    payBail: { payload: none },
    useJailCard: { payload: none },
    buy: { payload: none },
    decline: { payload: none },
    bid: { payload: z.strictObject({ amount: cash }) },
    /** Leaves the auction for good. */
    passBid: { payload: none },
    /** The card drawn has been read: it takes effect. */
    acknowledge: { payload: none },
    endTurn: { payload: none },
    build: { payload: onSpace },
    sell: { payload: onSpace },
    mortgage: { payload: onSpace },
    redeem: { payload: onSpace },
    /** Only when nothing left to sell can cover the debt. */
    bankrupt: { payload: none },
    propose: {
      payload: z.strictObject({ to: z.string().max(64), give: tradeSide, want: tradeSide }),
    },
    accept: { payload: tradeId },
    /** Answers an offer with another one, seen from the player who answers. */
    counter: {
      payload: z.strictObject({ id: z.number().int().min(1), give: tradeSide, want: tradeSide }),
    },
    /** Refuses an offer received, or takes back one's own. */
    refuse: { payload: tradeId },
    /** Design of one's own piece, at any time. */
    piece: { payload: z.strictObject({ piece: z.enum(PIECES) }) },
    /** Leaves the game for good, but stays in the room to watch. */
    giveUp: { payload: none },
    /** Host: stops here, the richest wins. */
    finish: { payload: none, hostOnly: true },
    close: { payload: none, hostOnly: true },
  },
  errors: [
    'NOT_YOUR_TURN',
    'NOT_NOW',
    'NOT_ENOUGH_CASH',
    'DEBT_FIRST',
    'NOT_IN_JAIL',
    'NO_JAIL_CARD',
    'BID_TOO_LOW',
    'NOT_YOURS',
    'CANNOT_BUILD',
    'CANNOT_SELL',
    'CANNOT_MORTGAGE',
    'CANNOT_REDEEM',
    'NO_BUILDING_LEFT',
    'CAN_STILL_PAY',
    'BAD_TRADE',
    'TRADE_GONE',
    'PIECE_TAKEN',
  ],
});

export type DonropokysContract = typeof donropokysContract;

export type EndRule = 'last' | 'time-30' | 'time-60' | 'time-90' | 'rounds-15' | 'rounds-30';

/** 'order': everybody rolls once to know who starts. */
export type Step = 'order' | 'roll' | 'buy' | 'auction' | 'card' | 'end';

export type MoneyReason =
  | 'go'
  | 'rent'
  | 'tax'
  | 'card'
  | 'bail'
  | 'parking'
  | 'buy'
  | 'auction'
  | 'build'
  | 'sell'
  | 'mortgage'
  | 'redeem'
  | 'interest'
  | 'trade'
  | 'bankruptcy';

/** What happened, oldest first: the client plays them one after the other. */
export type GameEvent = { seq: number } & (
  | { type: 'turn'; player: string; round: number }
  /** `order`: not a move, only the draw for the playing order. */
  | { type: 'roll'; player: string; dice: [number, number]; order?: true }
  /** The playing order is known, first player first. */
  | { type: 'order'; players: string[] }
  /** `steps` spaces one by one (negative: backwards). */
  | { type: 'move'; player: string; from: number; to: number; steps: number }
  | { type: 'jail'; player: string; from: number }
  | { type: 'free'; player: string; how: 'double' | 'bail' | 'card' }
  /** null: the bank (or the free parking pot when `pot` is set). */
  | {
      type: 'money';
      from: string | null;
      to: string | null;
      amount: number;
      reason: MoneyReason;
      space?: number;
      pot?: true;
    }
  | { type: 'owner'; space: number; player: string | null }
  | { type: 'houses'; space: number; houses: number; built: boolean }
  | { type: 'mortgage'; space: number; mortgaged: boolean }
  | { type: 'card'; player: string; deck: DeckId; text: string }
  | { type: 'auction'; space: number }
  | { type: 'unsold'; space: number }
  /** `counter`: in answer to an offer of `to`. */
  | { type: 'offer'; from: string; to: string; counter: boolean }
  | { type: 'refusal'; player: string; other: string }
  | { type: 'trade'; from: string; to: string }
  | { type: 'bankrupt'; player: string; to: string | null }
  | { type: 'over' }
);

export interface PlayerInfo {
  id: string;
  /** Fixed for the whole game, unlike the playing order: gives the colour. */
  seat: number;
  piece: Piece;
  nickname: string;
  cash: number;
  position: number;
  /** Failed attempts to leave the jail, null when free. */
  jail: number | null;
  jailCards: number;
  /** Cash, properties and buildings. */
  worth: number;
  bankrupt: boolean;
}

export interface TradeSide {
  cash: number;
  spaces: number[];
  jailCards: number;
}

/** What `from` proposes to `to`, who can accept, refuse or answer with another offer. */
export interface Offer {
  from: string;
  to: string;
  give: TradeSide;
  want: TradeSide;
}

/** A negotiation: the offer on the table, `from` being the last one who spoke. */
export interface Trade extends Offer {
  /** Changes with each offer. */
  id: number;
  /** Number of the first offer: the same for the whole negotiation. */
  thread: number;
  /** Who started it. */
  opener: string;
  /** Offers made so far, this one included. */
  round: number;
  /** The offer this one answers. */
  previous: Offer | null;
}

export interface Debt {
  from: string;
  to: string | null;
  amount: number;
  reason: MoneyReason;
}

export interface TableView {
  board: PublicBoard;
  options: { auctions: boolean; doubleGo: boolean; parkingPot: boolean; end: EndRule };
  /** In playing order. */
  players: PlayerInfo[];
  deeds: (Deed | null)[];
  current: string;
  round: number;
  /** Time limit: server time after which the round in progress is the last one. */
  endsAt: number | null;
  dice: [number, number] | null;
  pot: number;
  bank: { houses: number; hotels: number };
  events: GameEvent[];
}

export type DonropokysView =
  | (TableView & {
      phase: 'playing';
      step: Step;
      /** Totals rolled for the playing order (several after a tie), and who must still roll. */
      order: { rolls: Record<string, number[]>; waiting: string[] } | null;
      /** The viewer may manage their properties and propose trades: their turn, or a debt. */
      canManage: boolean;
      /** The current player rolled a double: they will roll again. */
      again: boolean;
      card: { deck: DeckId; text: string } | null;
      auction: {
        space: number;
        bid: number;
        bidder: string | null;
        passed: string[];
        endsAt: number;
      } | null;
      debts: Debt[];
      /** Negotiations in progress: everybody follows them. */
      trades: Trade[];
      /** What the viewer can do with each of their properties. */
      manage: { build: number[]; sell: number[]; mortgage: number[]; redeem: number[] };
      /** The viewer owes more than everything they own. */
      ruined: boolean;
    })
  | (TableView & {
      phase: 'over';
      /** Best first; bankrupt players last, the latest ruined first. */
      ranking: { id: string; worth: number }[];
    });
