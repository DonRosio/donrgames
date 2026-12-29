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
const start = (settings: Settings = {}, count = 3, seed = 1) =>
  createHarness(donropokysGame, { players: PLAYERS.slice(0, count), settings, seed });
type Game = ReturnType<typeof start>;

const turnOf = (game: Game) => rules.currentOf(game.state).id;
const otherThan = (game: Game, id: string) => game.state.players.find((p) => p.id !== id)!.id;
/** The current player is on an unowned station, choosing whether to buy it. */
function atStation(game: Game) {
  rules.currentOf(game.state).position = 5;
  game.state.step = 'buy';
  return turnOf(game);
}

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

  it('refuse to spend during an auction, which would leave the bid uncovered', () => {
    const game = start();
    const me = atStation(game);
    const rival = otherThan(game, me);
    const [first, second] = groupSpaces(game.state.board, 'brown');
    for (const index of [first!, second!]) game.state.deeds[index]!.owner = rival;
    game.act(me, 'decline');
    expect(game.act(rival, 'build', { space: first })).toEqual({ ok: false, error: 'NOT_NOW' });
    expect(game.act(rival, 'mortgage', { space: first })).toEqual({ ok: true });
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
    // Any action of the table arms the timer of the state it finds.
    game.act(otherThan(game, me), 'mortgage', { space: 1 });
    game.state.deeds[1]!.owner = otherThan(game, me);
    game.act(otherThan(game, me), 'mortgage', { space: 1 });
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
  if (!state.over && rules.currentOf(state).bankrupt && !state.auction) {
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

  if (chance(12)) {
    const [from, to] = random.shuffle(rules.alive(state)) as [rules.PlayerState, rules.PlayerState];
    const pick = (id: string) =>
      state.deeds.flatMap((d, i) => (d?.owner === id && chance(25) ? [i] : [])).slice(0, 3);
    game.act(from.id, 'propose', {
      to: to.id,
      give: { cash: random.int(200), spaces: pick(from.id), jailCards: from.jailCards.length },
      want: { cash: random.int(200), spaces: pick(to.id), jailCards: 0 },
    });
    const [trade] = state.trades;
    if (trade && chance(60)) game.act(trade.to, chance(70) ? 'accept' : 'refuse', { id: trade.id });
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
  const game = start(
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
    if (absences && random.int(150) === 0 && !gone.has(candidate)) {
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
