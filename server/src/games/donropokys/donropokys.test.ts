import { describe, expect, it } from 'vitest';
import {
  BANK_HOTELS,
  BANK_HOUSES,
  HOTEL,
  groupSpaces,
} from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysContract } from '@mini-jeux/shared/games/donropokys';
import type { SettingsOf } from '@mini-jeux/shared';
import { createHarness } from '../../core/engine/harness.ts';
import { seededRandom } from '../../core/engine/random.ts';
import { ABSENT_MS, CARD_MS, donropokysGame } from './index.ts';
import * as rules from './rules.ts';

type Settings = Partial<SettingsOf<DonropokysContract>>;

const PLAYERS = ['ann', 'bob', 'cat', 'dan', 'eve', 'fay'];
const open = (settings: Settings = {}, count = 3, seed = 1) =>
  createHarness(donropokysGame, { players: PLAYERS.slice(0, count), settings, seed });
type Game = ReturnType<typeof open>;
/** A game whose playing order is already drawn. */
function start(settings: Settings = {}, count = 3, seed = 1): Game {
  const game = open(settings, count, seed);
  while (game.state.step === 'order') game.skip();
  return game;
}

const turnOf = (game: Game) => rules.currentOf(game.state).id;
const otherThan = (game: Game, id: string) => game.state.players.find((p) => p.id !== id)!.id;
/** The current player is on an unowned station, choosing whether to buy it. */
function atStation(game: Game) {
  rules.currentOf(game.state).position = 5;
  game.state.step = 'buy';
  return turnOf(game);
}

describe('playing order', () => {
  it('is drawn by everybody, each at their own time, then the best starts', () => {
    const game = open();
    expect(game.act('ann', 'endTurn')).toEqual({ ok: false, error: 'NOT_NOW' });
    let rolls = 0;
    while (game.state.step === 'order') {
      const [id] = rules.orderWaiting(game.state);
      expect(game.act(id!, 'roll')).toEqual({ ok: true });
      rolls++;
      if (game.state.step === 'order' && !rules.orderWaiting(game.state).includes(id!)) {
        expect(game.act(id!, 'roll')).toEqual({ ok: false, error: 'NOT_NOW' });
      }
    }
    expect(rolls).toBeGreaterThanOrEqual(3);
    const totals = game.state.players.map((player) => player.orderRolls[0]!);
    expect(totals).toEqual(totals.toSorted((a, b) => b - a));
  });

  it('does not wait for someone absent', () => {
    const game = open();
    for (const id of ['ann', 'bob', 'cat']) game.disconnect(id);
    game.advance(60_000);
    for (let i = 0; i < 10 && game.state.step === 'order'; i++) game.advance(ABSENT_MS);
    expect(game.state.step).not.toBe('order');
  });
});

describe('actions', () => {
  it('are refused out of turn, or at the wrong step', () => {
    const game = start();
    const me = turnOf(game);
    expect(game.act(otherThan(game, me), 'roll')).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    expect(game.act(me, 'buy')).toEqual({ ok: false, error: 'NOT_NOW' });
    expect(game.act(me, 'payBail')).toEqual({ ok: false, error: 'NOT_IN_JAIL' });
    expect(game.act(me, 'endTurn')).toEqual({ ok: false, error: 'NOT_NOW' });
    expect(game.act(me, 'bankrupt')).toEqual({ ok: false, error: 'NOT_NOW' });
    expect(game.act(me, 'build', { space: 1 })).toEqual({ ok: false, error: 'NOT_YOURS' });
    expect(game.act(me, 'build', { space: 40 })).toEqual({ ok: false, error: 'INVALID_PAYLOAD' });
    expect(game.act(me, 'roll')).toEqual({ ok: true });
  });

  it('cannot spend more than the cash', () => {
    const game = start();
    const me = atStation(game);
    rules.currentOf(game.state).cash = 10;
    expect(game.act(me, 'buy')).toEqual({ ok: false, error: 'NOT_ENOUGH_CASH' });
    expect(game.act(me, 'decline')).toEqual({ ok: true });
    expect(game.act(me, 'bid', { amount: 11 })).toEqual({ ok: false, error: 'NOT_ENOUGH_CASH' });
    expect(game.act(me, 'bid', { amount: 5 })).toEqual({ ok: true });
    expect(game.act(me, 'bid', { amount: 5 })).toEqual({ ok: false, error: 'BID_TOO_LOW' });
  });

  it('close an auction at the end of its time', () => {
    const game = start();
    const me = atStation(game);
    game.act(me, 'decline');
    const rival = otherThan(game, me);
    game.act(rival, 'bid', { amount: 30 });
    game.advance(rules.AUCTION_MS);
    expect(game.state.auction).toBeNull();
    expect(game.state.deeds[5]!.owner).toBe(rival);
  });

  it('manage properties and propose trades only during one’s own turn', () => {
    const game = start();
    const me = turnOf(game);
    const other = otherThan(game, me);
    Object.assign(game.state.deeds[5]!, { owner: other });
    Object.assign(game.state.deeds[15]!, { owner: me });
    const offer = {
      give: { cash: 10, spaces: [], jailCards: 0 },
      want: { cash: 0, spaces: [], jailCards: 0 },
    };
    const refused = { ok: false, error: 'NOT_YOUR_TURN' };
    expect(game.act(other, 'mortgage', { space: 5 })).toEqual(refused);
    expect(game.act(other, 'propose', { ...offer, to: me })).toEqual(refused);
    expect(game.view(other)).toMatchObject({ canManage: false, manage: { mortgage: [] } });
    expect(game.act(me, 'mortgage', { space: 15 })).toEqual({ ok: true });
    expect(game.act(me, 'propose', { ...offer, to: other })).toEqual({ ok: true });
    // The offer does not outlive the turn.
    game.state.step = 'end';
    game.act(me, 'endTurn');
    expect(game.state.trades).toEqual([]);
  });

  it('leave properties alone during an auction', () => {
    const game = start();
    const me = atStation(game);
    const rival = otherThan(game, me);
    const [first, second] = groupSpaces(game.state.board, 'brown');
    for (const index of [first!, second!]) game.state.deeds[index]!.owner = rival;
    game.act(me, 'decline');
    for (const [id, error] of [
      [rival, 'NOT_YOUR_TURN'],
      [me, 'NOT_NOW'],
    ] as const) {
      expect(game.act(id, 'build', { space: first })).toEqual({ ok: false, error });
    }
  });

  it('skip the auction without the option', () => {
    const game = start({ auctions: false });
    game.act(atStation(game), 'decline');
    expect(game.state.auction).toBeNull();
    expect(game.state.step).toBe('end');
  });

  it('trade only with the consent of the other player', () => {
    const game = start();
    const [a, b, c] = game.state.players.map((player) => player.id) as [string, string, string];
    game.state.deeds[5]!.owner = a;
    const offer = {
      to: b,
      give: { cash: 0, spaces: [5], jailCards: 0 },
      want: { cash: 300, spaces: [], jailCards: 0 },
    };
    expect(game.act(a, 'propose', offer)).toEqual({ ok: true });
    const id = game.state.trades[0]!.id;
    expect(game.act(c, 'accept', { id })).toEqual({ ok: false, error: 'TRADE_GONE' });
    expect(game.act(a, 'accept', { id })).toEqual({ ok: false, error: 'TRADE_GONE' });
    expect(game.act(b, 'accept', { id })).toEqual({ ok: true });
    expect(game.state.deeds[5]!.owner).toBe(b);
    expect(rules.playerOf(game.state, a).cash).toBe(1550);
    expect(game.act(b, 'accept', { id })).toEqual({ ok: false, error: 'TRADE_GONE' });
  });

  it('answer an offer with another one, even out of turn, in front of everybody', () => {
    const game = start();
    const [a, b, c] = game.state.players.map((player) => player.id) as [string, string, string];
    game.state.deeds[5]!.owner = a;
    const nothing = { cash: 0, spaces: [], jailCards: 0 };
    const station = { ...nothing, spaces: [5] };
    game.act(a, 'propose', { to: b, give: station, want: { ...nothing, cash: 300 } });
    const first = game.state.trades[0]!.id;
    const answer = { id: first, give: { ...nothing, cash: 200 }, want: station };
    expect(game.act(c, 'counter', answer)).toEqual({ ok: false, error: 'TRADE_GONE' });
    expect(game.act(a, 'counter', answer)).toEqual({ ok: false, error: 'TRADE_GONE' });
    const tooMuch = { ...answer, give: { ...nothing, cash: 5000 } };
    expect(game.act(b, 'counter', tooMuch)).toEqual({ ok: false, error: 'BAD_TRADE' });
    expect(game.act(b, 'counter', answer)).toEqual({ ok: true });
    expect(game.view(c)).toMatchObject({
      trades: [{ from: b, to: a, opener: a, round: 2, previous: { from: a, give: station } }],
    });
    // The offer it answers is off the table, and nobody accepts their own.
    const { id } = game.state.trades[0]!;
    expect(game.act(b, 'accept', { id: first })).toEqual({ ok: false, error: 'TRADE_GONE' });
    expect(game.act(b, 'accept', { id })).toEqual({ ok: false, error: 'TRADE_GONE' });
    expect(game.act(a, 'accept', { id })).toEqual({ ok: true });
    expect(game.state.deeds[5]!.owner).toBe(b);
    expect(rules.playerOf(game.state, a).cash).toBe(1450);
    expect(game.state.trades).toEqual([]);
  });

  it('keep one negotiation per opener, and tell who refused', () => {
    const game = start();
    const [a, b, c] = game.state.players.map((player) => player.id) as [string, string, string];
    const nothing = { cash: 0, spaces: [], jailCards: 0 };
    const gift = { give: { ...nothing, cash: 10 }, want: nothing };
    game.act(a, 'propose', { ...gift, to: b });
    game.act(b, 'counter', { ...gift, id: game.state.trades[0]!.id });
    // Changing one's mind replaces the negotiation, whoever spoke last.
    game.act(a, 'propose', { ...gift, to: c });
    expect(game.state.trades).toMatchObject([{ from: a, to: c }]);
    expect(game.act(c, 'refuse', { id: game.state.trades[0]!.id })).toEqual({ ok: true });
    expect(game.state.trades).toEqual([]);
    expect(game.state.events.at(-1)).toMatchObject({ type: 'refusal', player: c, other: a });
  });

  it('choose a piece, unless somebody has it', () => {
    const game = open();
    const [ann, bob] = game.state.players as [rules.PlayerState, rules.PlayerState];
    expect(game.act(ann.id, 'piece', { piece: 'frog' })).toEqual({ ok: true });
    expect(game.act(bob.id, 'piece', { piece: 'frog' })).toEqual({
      ok: false,
      error: 'PIECE_TAKEN',
    });
    expect(game.act(ann.id, 'piece', { piece: 'frog' })).toEqual({ ok: true });
    expect(game.act(ann.id, 'piece', { piece: 'boot' })).toEqual({
      ok: false,
      error: 'INVALID_PAYLOAD',
    });
    const pieces = game.view(bob.id).players.map((player) => player.piece);
    expect(new Set(pieces).size).toBe(3);
    expect(pieces).toContain('frog');
  });

  it('give up at any time: everything goes back to the bank, and the others go on', () => {
    const game = start();
    const [a, b, c] = game.state.players.map((player) => player.id) as [string, string, string];
    Object.assign(game.state.deeds[5]!, { owner: b, mortgaged: true });
    expect(game.act(b, 'giveUp')).toEqual({ ok: true });
    expect(game.act(b, 'giveUp')).toEqual({ ok: false, error: 'NOT_NOW' });
    expect(game.state.deeds[5]).toEqual({ owner: null, houses: 0, mortgaged: false });
    expect(turnOf(game)).toBe(a);
    // During one's own turn, the next player begins theirs; the last one wins.
    expect(game.act(a, 'giveUp')).toEqual({ ok: true });
    expect(game.phase).toBe('over');
    expect(rules.ranking(game.state).map(({ id }) => id)).toEqual([c, a, b]);
  });

  it('do not escape a debt by giving up', () => {
    const game = start();
    const me = turnOf(game);
    const creditor = otherThan(game, me);
    game.state.deeds[38]!.owner = me;
    rules.currentOf(game.state).cash = 70;
    game.state.debts = [{ from: me, to: creditor, amount: 100, reason: 'rent' }];
    expect(game.act(me, 'giveUp')).toEqual({ ok: true });
    expect(game.state.deeds[38]!.owner).toBe(creditor);
    expect(rules.playerOf(game.state, creditor).cash).toBe(1320);
    expect(game.state.debts).toEqual([]);
  });

  it('let the host, and only the host, stop and rank', () => {
    const game = start();
    expect(game.act('bob', 'finish')).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(game.act('ann', 'finish')).toEqual({ ok: true });
    expect(game.view('bob')).toMatchObject({ phase: 'over' });
    expect(game.act('ann', 'close')).toEqual({ ok: true });
    expect(game.ranking).toHaveLength(3);
  });

  it('refuse a bankruptcy that can still be avoided', () => {
    const game = start();
    const me = turnOf(game);
    const creditor = otherThan(game, me);
    game.state.deeds[38]!.owner = me;
    rules.currentOf(game.state).cash = 0;
    game.state.debts = [{ from: me, to: creditor, amount: 100, reason: 'rent' }];
    expect(game.view(me)).toMatchObject({ ruined: false });
    expect(game.act(me, 'roll')).toEqual({ ok: false, error: 'DEBT_FIRST' });
    expect(game.act(me, 'bankrupt')).toEqual({ ok: false, error: 'CAN_STILL_PAY' });
    game.state.debts[0]!.amount = 1000;
    expect(game.view(me)).toMatchObject({ ruined: true });
    expect(game.act(me, 'bankrupt')).toEqual({ ok: true });
    expect(game.state.deeds[38]!.owner).toBe(creditor);
  });
});

describe('absent players', () => {
  it('are played for, once no longer awaited', () => {
    const game = start();
    const me = turnOf(game);
    game.disconnect(me);
    game.advance(59_000);
    expect(turnOf(game)).toBe(me);
    game.advance(1_000);
    for (let i = 0; i < 40 && turnOf(game) === me; i++) game.advance(ABSENT_MS);
    expect(turnOf(game)).not.toBe(me);
    expect(rules.playerOf(game.state, me).bankrupt).toBe(false);
  });

  it('are out when they leave, and the last one wins', () => {
    const game = start({}, 2);
    const [a, b] = game.state.players.map((player) => player.id) as [string, string];
    game.leave(a);
    expect(game.phase).toBe('over');
    expect(game.act('ann', 'close')).toEqual(
      a === 'ann' ? { ok: false, error: 'NOT_PARTICIPANT' } : { ok: true },
    );
    expect(rules.ranking(game.state)[0]!.id).toBe(b);
  });

  it('do not block a card forever', () => {
    const game = start();
    const me = turnOf(game);
    game.state.card = { deck: 'chance', index: game.state.decks.chance.shift()! };
    game.state.step = 'card';
    // Any change at the table arms the timer of the state it finds.
    game.disconnect(otherThan(game, me));
    game.advance(CARD_MS);
    expect(game.state.card).toBeNull();
  });
});

describe('view', () => {
  it('never holds the cards of the decks', () => {
    const game = start();
    const sent = JSON.stringify(game.view('ann'));
    for (const deck of Object.values(game.state.board.decks)) {
      for (const card of deck.cards) expect(sent).not.toContain(card.text);
    }
  });

  it('uses the board file when there is one', () => {
    const data = { ...start().state.board, title: 'Privé' };
    const game = createHarness(donropokysGame, { players: ['ann', 'bob'], data });
    expect(game.view('ann').board.title).toBe('Privé');
  });
});

// ---------------------------------------------------------------- simulated games

/** What must hold after every action, whatever the players do. */
function checkInvariants(game: Game): void {
  const { state } = game;
  const problems: string[] = [];
  const stock = rules.bankStock(state);
  if (stock.houses < 0 || stock.houses > BANK_HOUSES) problems.push('houses of the bank');
  if (stock.hotels < 0 || stock.hotels > BANK_HOTELS) problems.push('hotels of the bank');
  for (const player of state.players) {
    if (!Number.isInteger(player.cash) || player.cash < 0) problems.push(`cash of ${player.id}`);
    if (player.bankrupt && state.deeds.some((deed) => deed?.owner === player.id)) {
      problems.push('a bankrupt player owns something');
    }
  }
  state.board.spaces.forEach((space, index) => {
    const deed = state.deeds[index];
    if (!deed) return;
    if (deed.houses > 0 && (deed.mortgaged || deed.owner === null)) problems.push('stray houses');
    if (space.kind !== 'street') return;
    const group = groupSpaces(state.board, space.group).map((i) => state.deeds[i]!);
    const houses = group.map((other) => other.houses);
    // A hotel broken down for lack of houses may leave a gap: only the top is guaranteed.
    if (Math.max(...houses) > 0 && new Set(group.map((other) => other.owner)).size > 1) {
      problems.push('buildings on a shared group');
    }
    if (deed.houses > HOTEL) problems.push('more than a hotel');
  });
  for (const deck of ['chance', 'chest'] as const) {
    const held = state.players.flatMap((p) => p.jailCards.filter((card) => card.deck === deck));
    const onTable = state.card?.deck === deck ? 1 : 0;
    // The end of the game clears the table, card included.
    if (state.over) continue;
    const total = state.decks[deck].length + held.length + onTable;
    if (total !== state.board.decks[deck].cards.length) problems.push(`cards of ${deck}`);
  }
  // Nobody's turn yet while the playing order is being drawn.
  const drawn = state.step !== 'order';
  if (!state.over && drawn && rules.currentOf(state).bankrupt && !state.auction) {
    problems.push('the turn of a bankrupt player');
  }
  if (state.over !== (game.phase === 'over')) problems.push('phase');
  if (problems.length > 0) throw new Error(problems.join(', '));
}

/** Plays one random but sensible action. */
function botMove(game: Game, random: ReturnType<typeof seededRandom>): void {
  const { state } = game;
  const chance = (percent: number) => random.int(100) < percent;
  const accepted = (id: string, type: string, payload: object = {}) => {
    const result = game.act(id, type, payload);
    if (!result.ok) throw new Error(`${type} refused: ${result.error}`);
  };

  if (state.step === 'order') {
    return accepted(random.pick(rules.orderWaiting(state)), 'roll');
  }
  if (chance(12) && rules.canManage(state, rules.currentOf(state).id)) {
    const from = rules.currentOf(state);
    const to = random.pick(rules.alive(state).filter((player) => player !== from));
    const pick = (id: string) =>
      state.deeds.flatMap((d, i) => (d?.owner === id && chance(25) ? [i] : [])).slice(0, 3);
    game.act(from.id, 'propose', {
      to: to.id,
      give: { cash: random.int(200), spaces: pick(from.id), jailCards: from.jailCards.length },
      want: { cash: random.int(200), spaces: pick(to.id), jailCards: 0 },
    });
    for (let [trade] = state.trades; trade && chance(60); [trade] = state.trades) {
      const { id, to: answers, give, want } = trade;
      if (chance(50)) game.act(answers, 'accept', { id });
      else if (chance(50)) game.act(answers, 'refuse', { id });
      else game.act(answers, 'counter', { id, give: want, want: { ...give, cash: 0 } });
    }
    if (state.over) return;
  }

  const [debt] = state.debts;
  if (debt) {
    const view = game.view(debt.from);
    if (view.phase !== 'playing') return;
    if (view.ruined) return accepted(debt.from, 'bankrupt');
    const { sell, mortgage } = view.manage;
    if (sell.length > 0 && (mortgage.length === 0 || chance(50))) {
      return accepted(debt.from, 'sell', { space: random.pick(sell) });
    }
    return accepted(debt.from, 'mortgage', { space: random.pick(mortgage) });
  }
  if (state.auction) {
    const player = random.pick(rules.alive(state));
    const next = state.auction.bid + 1 + random.int(40);
    if (chance(20)) return game.advance(1000);
    if (state.auction.bidder === player.id || state.auction.passed.has(player.id)) return;
    if (player.cash >= next && chance(60)) return accepted(player.id, 'bid', { amount: next });
    return accepted(player.id, 'passBid');
  }
  const player = rules.currentOf(state);
  const { build, redeem } = rules.manageable(state, player.id);
  if (build.length > 0 && chance(60)) game.act(player.id, 'build', { space: random.pick(build) });
  if (redeem.length > 0 && chance(10)) game.act(player.id, 'redeem', { space: redeem[0] });
  switch (state.step) {
    case 'roll':
      if (player.jail !== null && player.jailCards.length > 0) accepted(player.id, 'useJailCard');
      else if (player.jail !== null && player.cash >= 50 && chance(30)) {
        accepted(player.id, 'payBail');
      }
      return accepted(player.id, 'roll');
    case 'buy':
      if (chance(85) && game.act(player.id, 'buy').ok) return;
      return accepted(player.id, 'decline');
    case 'card':
      return accepted(player.id, 'acknowledge');
    default:
      return accepted(player.id, 'endTurn');
  }
}

function simulate(seed: number, absences: boolean) {
  const random = seededRandom(seed * 7919);
  const game = open(
    {
      end: random.pick(['last', 'rounds-15', 'rounds-30', 'time-30'] as const),
      auctions: random.int(2) === 0,
      doubleGo: random.int(2) === 0,
      parkingPot: random.int(2) === 0,
      startCash: random.pick([500, 1250, 5000]),
    },
    2 + random.int(5),
    seed,
  );
  const gone = new Set<string>();
  let moves = 0;
  while (game.phase === 'playing' && moves++ < 6000) {
    const candidate = random.pick(game.state.players).id;
    if (absences && random.int(400) === 0) {
      game.act(candidate, 'giveUp');
    } else if (absences && random.int(150) === 0 && !gone.has(candidate)) {
      gone.add(candidate);
      game.leave(candidate);
    } else if (absences && random.int(60) === 0) {
      expect(game.skip().ok).toBe(true);
    } else {
      botMove(game, random);
    }
    checkInvariants(game);
  }
  return { game, moves };
}

/** More games to look for rare cases: DONROPOKYS_GAMES=1000 npx vitest run donropokys. */
const GAMES = Number(process.env.DONROPOKYS_GAMES ?? 60);
const FIRST_SEED = Number(process.env.DONROPOKYS_SEED ?? 1);
const TIMEOUT = 5_000 + GAMES * 200;

describe('simulated games', () => {
  it('keep the table consistent, and rank everybody when they end', { timeout: TIMEOUT }, () => {
    let finished = 0;
    for (let seed = FIRST_SEED; seed < FIRST_SEED + GAMES; seed++) {
      const { game } = simulate(seed, false);
      if (game.phase !== 'over') continue;
      finished++;
      expect(rules.ranking(game.state)).toHaveLength(game.state.players.length);
      expect(game.act('ann', 'close')).toEqual({ ok: true });
      expect(game.ranking).toHaveLength(game.state.players.length);
    }
    // Games to the last player may outlive the limit of moves, not many.
    expect(finished).toBeGreaterThan(GAMES * 0.8);
  });

  it('survive players leaving and hosts skipping at any time', { timeout: TIMEOUT }, () => {
    for (let seed = FIRST_SEED; seed < FIRST_SEED + GAMES; seed++) simulate(seed, true);
  });
});
