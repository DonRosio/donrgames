import { beforeEach, describe, expect, it } from 'vitest';
import {
  BANK_HOUSES,
  HOTEL,
  JAIL_INDEX,
  groupSpaces,
  mortgageInterest,
  mortgageValue,
  redeemCost,
  rentOf,
} from '@mini-jeux/shared/games/donropokys-board';
import type { CardEffect, DeckId, Property } from '@mini-jeux/shared/games/donropokys-board';
import { DEFAULT_BOARD, parseBoard } from './board.ts';
import * as rules from './rules.ts';
import type { Options, TableState } from './rules.ts';

const OPTIONS: Options = {
  startCash: 1250,
  end: 'last',
  auctions: true,
  doubleGo: false,
  parkingPot: false,
};

/** Values of the next dice (1 to 6); the players keep their order. */
let dice: number[] = [];
let now = 0;
const env: rules.Env = {
  now: () => now,
  random: {
    int: () => {
      const value = dice.shift();
      if (value === undefined) throw new Error('no dice left');
      return value - 1;
    },
    shuffle: (items) => [...items],
    pick: (items) => items[0]!,
  },
};

const table = (options: Partial<Options> = {}, players = ['ann', 'bob', 'cat']): TableState => {
  const state = rules.createTable(env, DEFAULT_BOARD, { ...OPTIONS, ...options }, players);
  // Past the draw for the playing order, tested apart.
  rules.beginTurn(state);
  return state;
};
const roll = (state: TableState, a: number, b: number) => {
  dice.push(a, b);
  rules.roll(state, env);
};
const cash = (state: TableState, id: string) => rules.playerOf(state, id).cash;
const own = (state: TableState, id: string, ...spaces: number[]) => {
  for (const index of spaces) state.deeds[index]!.owner = id;
};
const priceAt = (index: number) => (DEFAULT_BOARD.spaces[index] as Property).price;
const BLUE = groupSpaces(DEFAULT_BOARD, 'blue');
const BROWN = groupSpaces(DEFAULT_BOARD, 'brown');
const PINK = groupSpaces(DEFAULT_BOARD, 'pink');

/** Puts the current player on a card space with this card on the table. */
function draw(state: TableState, effect: CardEffect, from = 7, deck: DeckId = 'chance') {
  const cards = [{ text: 'test', effect }];
  state.board = { ...state.board, decks: { ...state.board.decks, [deck]: { name: 'x', cards } } };
  state.decks[deck] = [];
  rules.currentOf(state).position = from;
  state.card = { deck, index: 0 };
  state.step = 'card';
  rules.resolveCard(state, env);
}

beforeEach(() => {
  dice = [];
  now = 0;
});

describe('playing order', () => {
  const draw = (players: string[]) => rules.createTable(env, DEFAULT_BOARD, OPTIONS, players);
  const rollFor = (state: TableState, id: string, a: number, b: number) => {
    dice.push(a, b);
    rules.rollForOrder(state, env, id);
  };

  it('goes from the highest total to the lowest', () => {
    const state = draw(['ann', 'bob', 'cat']);
    expect(rules.awaitedPlayers(state)).toEqual(['ann', 'bob', 'cat']);
    rollFor(state, 'cat', 2, 2);
    rollFor(state, 'ann', 1, 2);
    expect(rules.awaitedPlayers(state)).toEqual(['bob']);
    rollFor(state, 'bob', 6, 5);
    expect(state.players.map((player) => player.id)).toEqual(['bob', 'cat', 'ann']);
    expect(rules.currentOf(state).id).toBe('bob');
    expect(state).toMatchObject({ step: 'roll', round: 1 });
    // The piece and the colour do not follow the order.
    expect(rules.playerOf(state, 'ann').seat).toBe(0);
  });

  it('makes only the tied players roll again, without losing their rank', () => {
    const state = draw(['ann', 'bob', 'cat']);
    rollFor(state, 'ann', 3, 3);
    rollFor(state, 'bob', 2, 4);
    rollFor(state, 'cat', 1, 2);
    expect(rules.awaitedPlayers(state)).toEqual(['ann', 'bob']);
    rollFor(state, 'ann', 1, 1);
    rollFor(state, 'bob', 1, 1);
    expect(rules.awaitedPlayers(state)).toEqual(['ann', 'bob']);
    rollFor(state, 'ann', 1, 1);
    rollFor(state, 'bob', 1, 2);
    // Ann rolled less than Cat on the second time, but stays before her.
    expect(state.players.map((player) => player.id)).toEqual(['bob', 'ann', 'cat']);
  });

  it('goes on without a player who leaves', () => {
    const state = draw(['ann', 'bob', 'cat']);
    rollFor(state, 'ann', 1, 2);
    rollFor(state, 'bob', 5, 5);
    rules.eliminate(state, env, 'cat', null);
    expect(state.step).toBe('roll');
    expect(rules.currentOf(state).id).toBe('bob');
  });
});

describe('managing', () => {
  it('is only for the current player, or for those in debt', () => {
    const state = table();
    own(state, 'ann', 1);
    own(state, 'bob', 5);
    expect(rules.manageable(state, 'ann').mortgage).toEqual([1]);
    expect(rules.manageable(state, 'bob').mortgage).toEqual([]);
    state.debts = [{ from: 'bob', to: 'ann', amount: 5000, reason: 'card' }];
    expect(rules.canManage(state, 'ann')).toBe(false);
    expect(rules.manageable(state, 'bob').mortgage).toEqual([5]);
  });
});

describe('turns', () => {
  it('moves by the dice, offers the property, then the next player plays', () => {
    const state = table();
    roll(state, 2, 3);
    expect(state.players[0]).toMatchObject({ position: 5 });
    expect(state.step).toBe('buy');
    rules.buy(state);
    expect(cash(state, 'ann')).toBe(1250 - priceAt(5));
    expect(state.deeds[5]!.owner).toBe('ann');
    expect(state.step).toBe('end');
    rules.endTurn(state, env);
    expect(rules.currentOf(state).id).toBe('bob');
  });

  it('gives another roll after a double, and jail after three', () => {
    const state = table({ auctions: false });
    roll(state, 3, 3);
    rules.decline(state, env);
    expect(state.step).toBe('roll');
    roll(state, 2, 2);
    expect(state.players[0]!.position).toBe(JAIL_INDEX);
    expect(state.players[0]!.jail).toBeNull();
    expect(state.step).toBe('roll');
    roll(state, 1, 1);
    expect(state.players[0]).toMatchObject({ position: JAIL_INDEX, jail: 0 });
    expect(state.step).toBe('end');
  });

  it('pays the salary when passing the start, twice when landing on it with the option', () => {
    for (const [doubleGo, gain] of [
      [false, 200],
      [true, 400],
    ] as const) {
      const state = table({ doubleGo });
      state.players[0]!.position = 36;
      roll(state, 1, 3);
      expect(cash(state, 'ann')).toBe(1250 + gain);
    }
    const passing = table({ doubleGo: true });
    passing.players[0]!.position = 39;
    roll(passing, 1, 2);
    expect(cash(passing, 'ann')).toBe(1250 + 200);
  });

  it('sends to jail from the police space, without a salary', () => {
    const state = table();
    state.players[0]!.position = 25;
    roll(state, 2, 3);
    expect(state.players[0]).toMatchObject({ position: JAIL_INDEX, jail: 0, cash: 1250 });
  });
});

describe('jail', () => {
  const jailed = (options: Partial<Options> = {}) => {
    const state = table(options);
    Object.assign(state.players[0]!, { position: JAIL_INDEX, jail: 0 });
    return state;
  };

  it('opens with a double, which gives no extra roll', () => {
    const state = jailed();
    roll(state, 2, 2);
    expect(state.players[0]).toMatchObject({ position: 14, jail: null, cash: 1250 });
    rules.buy(state);
    expect(state.step).toBe('end');
  });

  it('forces the bail at the third failure, then moves', () => {
    const state = jailed();
    state.players[0]!.jail = 2;
    roll(state, 1, 2);
    expect(state.players[0]).toMatchObject({ position: 13, jail: null, cash: 1200 });
    expect(state.step).toBe('buy');
  });

  it('waits for the forced bail to be paid before moving', () => {
    const state = jailed();
    Object.assign(state.players[0]!, { jail: 2, cash: 10 });
    own(state, 'ann', 38);
    roll(state, 1, 2);
    expect(state.debts).toHaveLength(1);
    expect(state.players[0]!.position).toBe(JAIL_INDEX);
    rules.mortgage(state, 38);
    rules.settleDebts(state, env);
    expect(state.players[0]).toMatchObject({ position: 13, cash: 10 + mortgageValue(at(38)) - 50 });
  });

  it('opens with a card, which goes back to its deck', () => {
    const state = jailed();
    const index = state.decks.chest.shift()!;
    state.players[0]!.jailCards = [{ deck: 'chest', index }];
    rules.useJailCard(state);
    expect(state.players[0]).toMatchObject({ jail: null, jailCards: [] });
    expect(state.decks.chest.at(-1)).toBe(index);
    expect(state.step).toBe('roll');
  });
});

const at = (index: number) => DEFAULT_BOARD.spaces[index] as Property;

describe('rents', () => {
  it('doubles on a bare complete group, and follows the houses', () => {
    const state = table();
    const rent = (index: number, total = 7) => rentOf(state.board, state.deeds, index, total);
    const street = DEFAULT_BOARD.spaces[38] as { rents: number[] };
    own(state, 'bob', 38);
    expect(rent(38)).toBe(street.rents[0]);
    own(state, 'bob', ...BLUE);
    expect(rent(38)).toBe(street.rents[0]! * 2);
    state.deeds[38]!.houses = 3;
    expect(rent(38)).toBe(street.rents[3]);
    state.deeds[38]!.houses = HOTEL;
    expect(rent(38)).toBe(street.rents[5]);
  });

  it('grows with the stations and the utilities', () => {
    const state = table();
    const rent = (index: number) => rentOf(state.board, state.deeds, index, 7);
    own(state, 'bob', 5);
    expect(rent(5)).toBe(25);
    own(state, 'bob', 15, 25, 35);
    expect(rent(5)).toBe(200);
    own(state, 'bob', 12);
    const utilities = DEFAULT_BOARD.spaces.flatMap((s, i) => (s.kind === 'utility' ? [i] : []));
    for (const index of utilities) state.deeds[index]!.owner = null;
    own(state, 'bob', utilities[0]!);
    expect(rent(utilities[0]!)).toBe(28);
    own(state, 'bob', ...utilities);
    expect(rent(utilities[0]!)).toBe(70);
  });

  it('is paid on landing, never on a mortgaged property', () => {
    const state = table();
    own(state, 'bob', 5);
    roll(state, 2, 3);
    expect(cash(state, 'ann')).toBe(1225);
    expect(cash(state, 'bob')).toBe(1275);

    const mortgaged = table();
    own(mortgaged, 'bob', 5);
    mortgaged.deeds[5]!.mortgaged = true;
    roll(mortgaged, 2, 3);
    expect(cash(mortgaged, 'ann')).toBe(1250);
  });
});

describe('auctions', () => {
  const opened = () => {
    const state = table();
    roll(state, 2, 3);
    rules.decline(state, env);
    return state;
  };

  it('sells to the best bidder, extending a late bid', () => {
    const state = opened();
    expect(state.auction).toMatchObject({ space: 5, bid: 0, endsAt: rules.AUCTION_MS });
    now = rules.AUCTION_MS - 100;
    rules.bid(state, env, 'cat', 40);
    expect(state.auction!.endsAt).toBe(now + rules.AUCTION_EXTENSION_MS);
    rules.closeAuction(state, env);
    expect(state.deeds[5]!.owner).toBe('cat');
    expect(cash(state, 'cat')).toBe(1210);
    expect(state.step).toBe('end');
  });

  it('is decided once everybody else passed, and leaves the property unsold without a bid', () => {
    const state = opened();
    rules.bid(state, env, 'bob', 10);
    state.auction!.passed.add('ann');
    expect(rules.auctionDecided(state)).toBe(false);
    state.auction!.passed.add('cat');
    expect(rules.auctionDecided(state)).toBe(true);

    const unsold = opened();
    rules.closeAuction(unsold, env);
    expect(unsold.deeds[5]!.owner).toBeNull();
  });

  it('starts again when the best bidder leaves, and survives the current player leaving', () => {
    const state = opened();
    rules.bid(state, env, 'bob', 10);
    rules.eliminate(state, env, 'bob', null);
    expect(state.auction).toMatchObject({ bid: 0, bidder: null });
    const other = opened();
    rules.eliminate(other, env, 'ann', null);
    expect(other.auction).not.toBeNull();
    rules.bid(other, env, 'cat', 5);
    rules.closeAuction(other, env);
    expect(other.deeds[5]!.owner).toBe('cat');
    expect(rules.currentOf(other).id).toBe('bob');
    expect(other.step).toBe('roll');
  });
});

describe('buildings and mortgages', () => {
  it('needs the whole group, and builds evenly', () => {
    const state = table();
    own(state, 'ann', PINK[0]!, PINK[1]!);
    expect(rules.canBuild(state, 'ann', PINK[0]!)).toBe(false);
    own(state, 'ann', PINK[2]!);
    expect(rules.canBuild(state, 'ann', PINK[0]!)).toBe(true);
    rules.build(state, PINK[0]!);
    expect(cash(state, 'ann')).toBe(1150);
    expect(rules.canBuild(state, 'ann', PINK[0]!)).toBe(false);
    expect(rules.canBuild(state, 'ann', PINK[1]!)).toBe(true);
    state.deeds[PINK[1]!]!.mortgaged = true;
    expect(rules.canBuild(state, 'ann', PINK[2]!)).toBe(false);
  });

  it('sells evenly at half price, and mortgages only a bare group', () => {
    const state = table();
    own(state, 'ann', ...PINK);
    rules.build(state, PINK[0]!);
    expect(rules.canMortgage(state, 'ann', PINK[1]!)).toBe(false);
    expect(rules.canSell(state, 'ann', PINK[1]!)).toBe(false);
    rules.sell(state, PINK[0]!);
    expect(cash(state, 'ann')).toBe(1200);
    rules.mortgage(state, PINK[1]!);
    expect(cash(state, 'ann')).toBe(1200 + mortgageValue(at(PINK[1]!)));
    rules.redeem(state, PINK[1]!);
    expect(cash(state, 'ann')).toBe(1200 + mortgageValue(at(PINK[1]!)) - redeemCost(at(PINK[1]!)));
  });

  it('asks exactly ten percent more to lift a mortgage, rounded up', () => {
    const priced = (price: number) => ({ kind: 'station', name: 'x', price }) as const;
    expect(redeemCost(priced(400))).toBe(220);
    expect(redeemCost(priced(150))).toBe(83);
  });

  it('breaks a hotel down to the houses the bank has left', () => {
    const state = table();
    own(state, 'ann', ...BROWN);
    for (const index of BROWN) state.deeds[index]!.houses = HOTEL;
    expect(rules.bankStock(state)).toEqual({ houses: BANK_HOUSES, hotels: 10 });
    rules.sell(state, BROWN[0]!);
    expect(state.deeds[BROWN[0]!]!.houses).toBe(4);
    expect(cash(state, 'ann')).toBe(1275);

    // 29 houses elsewhere on the board: 3 left.
    const short = table();
    own(short, 'ann', ...BROWN);
    for (const index of BROWN) short.deeds[index]!.houses = HOTEL;
    const streets = DEFAULT_BOARD.spaces.flatMap((s, i) =>
      s.kind === 'street' && !BROWN.includes(i) ? [i] : [],
    );
    for (const index of streets.slice(0, 7)) short.deeds[index]!.houses = 4;
    short.deeds[streets[7]!]!.houses = 1;
    expect(rules.bankStock(short).houses).toBe(3);
    rules.sell(short, BROWN[0]!);
    expect(short.deeds[BROWN[0]!]!.houses).toBe(3);
    expect(cash(short, 'ann')).toBe(1300);
  });
});

describe('cards', () => {
  it('walks forward, passing the start', () => {
    const state = table();
    draw(state, { type: 'goto', space: 5 }, 36);
    expect(state.players[0]).toMatchObject({ position: 5, cash: 1450 });
    expect(state.step).toBe('buy');
  });

  it('steps back without a salary', () => {
    const state = table();
    draw(state, { type: 'steps', steps: -3 }, 7);
    expect(state.players[0]!.position).toBe(4);
    expect(state.debts).toEqual([]);
    const wrapped = table();
    draw(wrapped, { type: 'steps', steps: -3 }, 2);
    expect(wrapped.players[0]).toMatchObject({ position: 39, cash: 1250 });
  });

  it('makes the next station cost double, and the next utility the highest factor', () => {
    const state = table();
    own(state, 'bob', 15);
    draw(state, { type: 'nearest', kind: 'station' }, 7);
    expect(state.players[0]).toMatchObject({ position: 15, cash: 1200 });

    const utility = table();
    utility.dice = [3, 4];
    own(utility, 'bob', 13);
    draw(utility, { type: 'nearest', kind: 'utility' }, 9);
    expect(utility.players[0]).toMatchObject({ position: 13, cash: 1250 - 70 });
  });

  it('makes everybody pay or be paid', () => {
    const state = table();
    draw(state, { type: 'each', amount: 10 });
    expect(state.players.map((p) => p.cash)).toEqual([1270, 1240, 1240]);
    const party = table();
    draw(party, { type: 'each', amount: -50 });
    expect(party.players.map((p) => p.cash)).toEqual([1150, 1300, 1300]);
  });

  it('charges the repairs by building', () => {
    const state = table();
    own(state, 'ann', ...BROWN);
    state.deeds[BROWN[0]!]!.houses = HOTEL;
    state.deeds[BROWN[1]!]!.houses = 4;
    draw(state, { type: 'repairs', house: 25, hotel: 100 });
    expect(cash(state, 'ann')).toBe(1050);
  });

  it('keeps the jail card out of the deck until it is used', () => {
    const state = table();
    draw(state, { type: 'jailFree' });
    expect(state.players[0]!.jailCards).toHaveLength(1);
    expect(state.decks.chance).toEqual([]);
  });
});

describe('free parking', () => {
  it('collects taxes and fines, for whoever lands on it', () => {
    const state = table({ parkingPot: true });
    draw(state, { type: 'money', amount: -50 });
    expect(state.pot).toBe(50);
    state.players[0]!.position = 15;
    state.step = 'roll';
    roll(state, 2, 3);
    expect(state.pot).toBe(0);
    expect(cash(state, 'ann')).toBe(1250);
  });

  it('gives nothing without the option', () => {
    const state = table();
    draw(state, { type: 'money', amount: -50 });
    expect(state.pot).toBe(0);
  });
});

describe('trades', () => {
  const side = (over: Partial<{ cash: number; spaces: number[]; jailCards: number }> = {}) => ({
    cash: 0,
    spaces: [],
    jailCards: 0,
    ...over,
  });

  it('swaps cash, properties and cards, with the interest of the mortgages', () => {
    const state = table();
    own(state, 'ann', 38);
    own(state, 'bob', 5);
    state.deeds[38]!.mortgaged = true;
    const trade = {
      id: 1,
      from: 'ann',
      to: 'bob',
      give: side({ spaces: [38] }),
      want: side({ cash: 100, spaces: [5] }),
    };
    expect(rules.isValidTrade(state, trade)).toBe(true);
    rules.carryOutTrade(state, trade);
    expect(state.deeds[38]!.owner).toBe('bob');
    expect(state.deeds[5]!.owner).toBe('ann');
    expect(cash(state, 'ann')).toBe(1350);
    expect(cash(state, 'bob')).toBe(1150 - mortgageInterest(at(38)));
  });

  it('refuses what a side does not have, buildings, and gifts of nothing', () => {
    const state = table();
    own(state, 'ann', ...BROWN);
    const valid = (give: object, want: object = {}) =>
      rules.isValidTrade(state, { from: 'ann', to: 'bob', give: side(give), want: side(want) });
    expect(valid({})).toBe(false);
    expect(valid({ cash: 1251 })).toBe(false);
    expect(valid({ spaces: [38] })).toBe(false);
    expect(valid({ spaces: [BROWN[0]!, BROWN[0]!] })).toBe(false);
    expect(valid({ jailCards: 1 })).toBe(false);
    expect(valid({ spaces: [BROWN[0]!] })).toBe(true);
    state.deeds[BROWN[1]!]!.houses = 1;
    expect(valid({ spaces: [BROWN[0]!] })).toBe(false);
  });
});

describe('debts and bankruptcy', () => {
  it('waits for the debtor, and pays as soon as the cash is there', () => {
    const state = table();
    own(state, 'bob', 5);
    own(state, 'ann', 38);
    state.players[0]!.cash = 10;
    roll(state, 2, 3);
    expect(state.debts).toEqual([{ from: 'ann', to: 'bob', amount: 25, reason: 'rent' }]);
    expect(rules.awaitedPlayers(state)).toEqual(['ann']);
    rules.mortgage(state, 38);
    rules.settleDebts(state, env);
    expect(state.debts).toEqual([]);
    expect(cash(state, 'bob')).toBe(1275);
  });

  it('gives everything to the creditor', () => {
    const state = table();
    own(state, 'ann', 1, 38);
    state.deeds[38]!.mortgaged = true;
    state.players[0]!.cash = 30;
    rules.eliminate(state, env, 'ann', 'bob');
    expect(state.deeds[1]!.owner).toBe('bob');
    expect(state.deeds[38]).toMatchObject({ owner: 'bob', mortgaged: true });
    expect(cash(state, 'bob')).toBe(1280 - mortgageInterest(at(38)));
    expect(rules.currentOf(state).id).toBe('bob');
    expect(state.over).toBe(false);
  });

  it('gives back to the bank what a leaving player had, and ends with one player', () => {
    const state = table();
    own(state, 'ann', 38);
    state.deeds[38]!.mortgaged = true;
    rules.eliminate(state, env, 'ann', null);
    expect(state.deeds[38]).toEqual({ owner: null, houses: 0, mortgaged: false });
    rules.eliminate(state, env, 'cat', null);
    expect(state.over).toBe(true);
    expect(rules.ranking(state).map((entry) => entry.id)).toEqual(['bob', 'cat', 'ann']);
  });
});

describe('end limits', () => {
  it('stops after the last round, or once the time is up at the end of a round', () => {
    const rounds = table({ end: 'rounds-15' });
    rounds.round = 15;
    rules.endTurn(rounds, env);
    rules.endTurn(rounds, env);
    expect(rounds.over).toBe(false);
    rules.endTurn(rounds, env);
    expect(rounds.over).toBe(true);

    const time = table({ end: 'time-30' });
    now = 30 * 60_000;
    rules.endTurn(time, env);
    rules.endTurn(time, env);
    expect(time.over).toBe(false);
    rules.endTurn(time, env);
    expect(time.over).toBe(true);
  });
});

describe('board file', () => {
  it('accepts the default board', () => {
    expect(parseBoard(structuredClone(DEFAULT_BOARD))).toEqual(DEFAULT_BOARD);
  });

  it('explains what is wrong', () => {
    const broken = structuredClone(DEFAULT_BOARD) as unknown as { spaces: unknown[] };
    broken.spaces[1] = { ...(broken.spaces[1] as object), group: 'nope' };
    expect(() => parseBoard(broken)).toThrow(/spaces\.1 : groupe inconnu « nope »/);
    broken.spaces[0] = broken.spaces[2];
    expect(() => parseBoard(broken)).toThrow(/spaces\.0 : les coins/);
    expect(() => parseBoard({})).toThrow();
  });
});
