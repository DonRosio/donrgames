// Rules of Donropokys: functions over one mutable state, without network, timers nor views.
// Every function assumes its caller checked the action (index.ts), except the ones named can…

import {
  BANK_HOTELS,
  BANK_HOUSES,
  BOARD_SIZE,
  HOTEL,
  JAIL_INDEX,
  groupSpaces,
  isProperty,
  mortgageInterest,
  mortgageValue,
  ownsGroup,
  redeemCost,
  rentOf,
} from '@mini-jeux/shared/games/donropokys-board';
import type {
  Board,
  Card,
  DeckId,
  Deed,
  Property,
  StreetSpace,
} from '@mini-jeux/shared/games/donropokys-board';
import type {
  Debt,
  EndRule,
  GameEvent,
  MoneyReason,
  Offer,
  Piece,
  Step,
  Trade,
  TradeSide,
} from '@mini-jeux/shared/games/donropokys';
import { PIECES } from '@mini-jeux/shared/games/donropokys';
import type { GameRandom } from '../../core/engine/random.ts';

export interface PlayerState {
  id: string;
  /** Fixed, unlike the place in the playing order. */
  seat: number;
  piece: Piece;
  /** Totals of the draw for the playing order, one more after each tie. */
  orderRolls: number[];
  cash: number;
  position: number;
  /** Failed attempts to leave the jail, null when free. */
  jail: number | null;
  /** "Get out of jail" cards kept, to put back in their deck. */
  jailCards: { deck: DeckId; index: number }[];
  bankrupt: boolean;
}

export interface Auction {
  space: number;
  bid: number;
  bidder: string | null;
  passed: Set<string>;
  endsAt: number;
}

export interface Options {
  startCash: number;
  end: EndRule;
  auctions: boolean;
  doubleGo: boolean;
  parkingPot: boolean;
}

/** What the rules need from the engine. */
export interface Env {
  now(): number;
  random: GameRandom;
}

export interface TableState {
  board: Board;
  options: Options;
  /** In playing order. */
  players: PlayerState[];
  deeds: (Deed | null)[];
  /** Index in `players`. */
  current: number;
  round: number;
  startedAt: number;
  step: Step;
  /** The current player rolled a double: another roll follows this move. */
  again: boolean;
  /** Doubles in a row in this turn. */
  doubles: number;
  dice: [number, number] | null;
  card: { deck: DeckId; index: number } | null;
  auction: Auction | null;
  /** Money owed that its debtor could not pay at once: the game waits for them. */
  debts: Debt[];
  /** Move to make once the debts are paid (bail forced after the third attempt). */
  pendingMove: number | null;
  pot: number;
  /** Card indexes, next one first. */
  decks: Record<DeckId, number[]>;
  trades: Trade[];
  nextTrade: number;
  events: GameEvent[];
  nextEvent: number;
  /** Players in the order they went bankrupt. */
  ruined: string[];
  over: boolean;
}

export const AUCTION_MS = 12_000;
/** A late bid leaves at least this long to answer. */
export const AUCTION_EXTENSION_MS = 7_000;
const EVENTS_KEPT = 80;

type NewEvent = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, 'seq'> : never) : never;

function emit(state: TableState, event: NewEvent): void {
  state.events.push({ ...event, seq: state.nextEvent++ } as GameEvent);
  if (state.events.length > EVENTS_KEPT) state.events.splice(0, state.events.length - EVENTS_KEPT);
}

// ---------------------------------------------------------------- reading the state

export const playerOf = (state: TableState, id: string) =>
  state.players.find((player) => player.id === id)!;
export const currentOf = (state: TableState) => state.players[state.current]!;
export const alive = (state: TableState) => state.players.filter((player) => !player.bankrupt);

const propertyAt = (state: TableState, index: number) => state.board.spaces[index] as Property;
const streetAt = (state: TableState, index: number) => state.board.spaces[index] as StreetSpace;
const owned = (state: TableState, id: string) =>
  state.deeds.flatMap((deed, index) => (deed?.owner === id ? [index] : []));

export function bankStock(state: TableState): { houses: number; hotels: number } {
  let houses = BANK_HOUSES;
  let hotels = BANK_HOTELS;
  for (const deed of state.deeds) {
    if (deed?.houses === HOTEL) hotels--;
    else houses -= deed?.houses ?? 0;
  }
  return { houses, hotels };
}

/** Cash, properties (half when mortgaged) and buildings at their price. */
export function worthOf(state: TableState, id: string): number {
  return owned(state, id).reduce((sum, index) => {
    const space = propertyAt(state, index);
    const deed = state.deeds[index]!;
    const land = deed.mortgaged ? mortgageValue(space) : space.price;
    return sum + land + (space.kind === 'street' ? deed.houses * space.house : 0);
  }, playerOf(state, id).cash);
}

/** Cash a player can gather by selling every building and mortgaging everything. */
export function raisable(state: TableState, id: string): number {
  return owned(state, id).reduce((sum, index) => {
    const space = propertyAt(state, index);
    const deed = state.deeds[index]!;
    const buildings = space.kind === 'street' ? deed.houses * Math.floor(space.house / 2) : 0;
    return sum + buildings + (deed.mortgaged ? 0 : mortgageValue(space));
  }, playerOf(state, id).cash);
}

/** What a player owes, all creditors together. */
export const debtOf = (state: TableState, id: string) =>
  state.debts.reduce((sum, debt) => sum + (debt.from === id ? debt.amount : 0), 0);

/** The players the game is waiting for (nobody in particular during an auction). */
export function awaitedPlayers(state: TableState): string[] {
  if (state.over) return [];
  if (state.step === 'order') return orderWaiting(state);
  const [debt] = state.debts;
  if (debt) return [debt.from];
  return state.step === 'auction' ? [] : [currentOf(state).id];
}

/** Properties and trades: only during one's own turn, or to pay a debt. */
export function canManage(state: TableState, id: string): boolean {
  if (state.over || state.step === 'order') return false;
  if (state.debts.length > 0) return debtOf(state, id) > 0;
  return currentOf(state).id === id && ['roll', 'buy', 'end'].includes(state.step);
}

const housesInGroup = (state: TableState, index: number) =>
  groupSpaces(state.board, streetAt(state, index).group).map((i) => state.deeds[i]!.houses);

export function canBuild(state: TableState, id: string, index: number): boolean {
  const space = state.board.spaces[index];
  const deed = state.deeds[index];
  if (space?.kind !== 'street' || deed?.owner !== id || deed.houses >= HOTEL) return false;
  if (!ownsGroup(state.board, state.deeds, index)) return false;
  const group = groupSpaces(state.board, space.group);
  if (group.some((other) => state.deeds[other]!.mortgaged)) return false;
  return deed.houses <= Math.min(...housesInGroup(state, index));
}

export function canSell(state: TableState, id: string, index: number): boolean {
  const deed = state.deeds[index];
  if (deed?.owner !== id || deed.houses === 0) return false;
  return deed.houses >= Math.max(...housesInGroup(state, index));
}

export function hasBuildings(state: TableState, index: number): boolean {
  return (
    state.board.spaces[index]?.kind === 'street' &&
    housesInGroup(state, index).some((houses) => houses > 0)
  );
}

export function canMortgage(state: TableState, id: string, index: number): boolean {
  const deed = state.deeds[index];
  return deed?.owner === id && !deed.mortgaged && !hasBuildings(state, index);
}

export function canRedeem(state: TableState, id: string, index: number): boolean {
  const deed = state.deeds[index];
  return deed?.owner === id && deed.mortgaged;
}

export function manageable(state: TableState, id: string) {
  const mine = canManage(state, id) ? owned(state, id) : [];
  return {
    build: mine.filter((index) => canBuild(state, id, index)),
    sell: mine.filter((index) => canSell(state, id, index)),
    mortgage: mine.filter((index) => canMortgage(state, id, index)),
    redeem: mine.filter((index) => canRedeem(state, id, index)),
  };
}

// ---------------------------------------------------------------- money

function transfer(
  state: TableState,
  from: string | null,
  to: string | null,
  amount: number,
  reason: MoneyReason,
  extra: { space?: number; pot?: true } = {},
): void {
  if (amount <= 0) return;
  if (from !== null) playerOf(state, from).cash -= amount;
  if (to !== null) playerOf(state, to).cash += amount;
  emit(state, { type: 'money', from, to, amount, reason, ...extra });
}

/** Taxes and fines feed the free parking when the option is on. */
const FINES: ReadonlySet<MoneyReason> = new Set(['tax', 'card', 'bail']);

function pay(state: TableState, debt: Debt): void {
  const toPot = debt.to === null && state.options.parkingPot && FINES.has(debt.reason);
  transfer(state, debt.from, debt.to, debt.amount, debt.reason, toPot ? { pot: true } : {});
  if (toPot) state.pot += debt.amount;
}

/** Makes a player pay: at once if they can, else the game waits for them to raise the money. */
function charge(
  state: TableState,
  from: string,
  to: string | null,
  amount: number,
  reason: MoneyReason,
): void {
  if (amount <= 0) return;
  const debt: Debt = { from, to, amount, reason };
  if (playerOf(state, from).cash >= amount && debtOf(state, from) === 0) pay(state, debt);
  else state.debts.push(debt);
}

/** Pays every debt whose debtor now has the cash, then makes the move that waited for it. */
export function settleDebts(state: TableState, env: Env): void {
  for (let index = 0; index < state.debts.length;) {
    const debt = state.debts[index]!;
    if (playerOf(state, debt.from).cash < debt.amount) {
      index++;
      continue;
    }
    state.debts.splice(index, 1);
    pay(state, debt);
    // The creditor may be a debtor too: look again from the start.
    index = 0;
  }
  if (state.debts.length > 0 || state.pendingMove === null) return;
  const steps = state.pendingMove;
  state.pendingMove = null;
  walk(state, env, steps);
}

// ---------------------------------------------------------------- playing order

/**
 * Who must still roll: those who have not, and those tied with somebody. A tie is broken by
 * rolling again, only between the tied players, whose later totals count after the first ones.
 */
export function orderWaiting(state: TableState): string[] {
  const players = alive(state);
  return players
    .filter((player) =>
      players.some(
        (other) =>
          other !== player && player.orderRolls.every((total, i) => other.orderRolls[i] === total),
      ),
    )
    .map((player) => player.id);
}

export function rollForOrder(state: TableState, env: Env, id: string): void {
  const dice: [number, number] = [1 + env.random.int(6), 1 + env.random.int(6)];
  playerOf(state, id).orderRolls.push(dice[0] + dice[1]);
  emit(state, { type: 'roll', player: id, dice, order: true });
  settleOrder(state);
}

/** Once everybody is told apart: the highest total starts, the lowest plays last. */
function settleOrder(state: TableState): void {
  if (orderWaiting(state).length > 0) return;
  state.players.sort((a, b) => {
    const tie = a.orderRolls.findIndex((total, i) => total !== b.orderRolls[i]);
    return (b.orderRolls[tie] ?? 0) - (a.orderRolls[tie] ?? 0);
  });
  state.current = state.players.findIndex((player) => !player.bankrupt);
  emit(state, { type: 'order', players: alive(state).map((player) => player.id) });
  beginTurn(state);
}

// ---------------------------------------------------------------- turns and moves

export function beginTurn(state: TableState): void {
  // Trades are made during the turn of the one who proposes them.
  state.trades = [];
  Object.assign(state, { step: 'roll', again: false, doubles: 0, dice: null });
  emit(state, { type: 'turn', player: currentOf(state).id, round: state.round });
}

function limitReached(state: TableState, env: Env): boolean {
  const [kind, value] = state.options.end.split('-');
  if (kind === 'time') return env.now() >= state.startedAt + Number(value) * 60_000;
  if (kind === 'rounds') return state.round > Number(value);
  return false;
}

export function finish(state: TableState): void {
  if (state.over) return;
  Object.assign(state, { over: true, auction: null, card: null, debts: [], trades: [] });
  emit(state, { type: 'over' });
}

/** Next player still in the game. A limit only ends the game between two rounds. */
export function endTurn(state: TableState, env: Env): void {
  const count = state.players.length;
  for (let offset = 1; offset <= count; offset++) {
    const index = (state.current + offset) % count;
    if (index === 0) state.round++;
    if (state.players[index]!.bankrupt) continue;
    if (index <= state.current && limitReached(state, env)) return finish(state);
    state.current = index;
    return beginTurn(state);
  }
}

/** End of a move: roll again after a double, or manage one's properties and end the turn. */
function rest(state: TableState): void {
  state.step = state.again && currentOf(state).jail === null ? 'roll' : 'end';
}

function sendToJail(state: TableState): void {
  const player = currentOf(state);
  emit(state, { type: 'jail', player: player.id, from: player.position });
  Object.assign(player, { position: JAIL_INDEX, jail: 0 });
  Object.assign(state, { again: false, step: 'end' });
}

/** Moves the current player step by step, pays their salary, then applies the space. */
function walk(state: TableState, env: Env, steps: number, special?: 'nearest'): void {
  const player = currentOf(state);
  const from = player.position;
  const to = (((from + steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  player.position = to;
  emit(state, { type: 'move', player: player.id, from, to, steps });
  if (steps > 0 && from + steps >= BOARD_SIZE) {
    const factor = to === 0 && state.options.doubleGo ? 2 : 1;
    transfer(state, null, player.id, state.board.salary * factor, 'go');
  }
  rest(state);
  land(state, env, special);
}

function land(state: TableState, env: Env, special?: 'nearest'): void {
  const player = currentOf(state);
  const index = player.position;
  const space = state.board.spaces[index]!;
  switch (space.kind) {
    case 'go':
    case 'jail':
      return;
    case 'parking':
      transfer(state, null, player.id, state.pot, 'parking', { pot: true });
      state.pot = 0;
      return;
    case 'police':
      return sendToJail(state);
    case 'tax':
      return charge(state, player.id, null, space.amount, 'tax');
    case 'card': {
      const [drawn] = state.decks[space.deck];
      // Every card of the deck is kept by a player: nothing to draw.
      if (drawn === undefined) return;
      state.decks[space.deck].shift();
      state.card = { deck: space.deck, index: drawn };
      state.step = 'card';
      const { text } = cardOf(state, state.card);
      emit(state, { type: 'card', player: player.id, deck: space.deck, text });
      return;
    }
    default: {
      const deed = state.deeds[index]!;
      if (deed.owner === null) {
        state.step = 'buy';
        return;
      }
      if (deed.owner === player.id) return;
      const dice = (state.dice?.[0] ?? 0) + (state.dice?.[1] ?? 0);
      let rent = rentOf(state.board, state.deeds, index, dice);
      if (special === 'nearest' && !deed.mortgaged) {
        rent = space.kind === 'utility' ? dice * Math.max(...state.board.utilityFactors) : rent * 2;
      }
      charge(state, player.id, deed.owner, rent, 'rent');
    }
  }
}

export function roll(state: TableState, env: Env): void {
  const player = currentOf(state);
  const dice: [number, number] = [1 + env.random.int(6), 1 + env.random.int(6)];
  const double = dice[0] === dice[1];
  const steps = dice[0] + dice[1];
  state.dice = dice;
  emit(state, { type: 'roll', player: player.id, dice });

  if (player.jail !== null) {
    // A double opens the door, but does not give another roll.
    state.again = false;
    if (double) {
      player.jail = null;
      emit(state, { type: 'free', player: player.id, how: 'double' });
      return walk(state, env, steps);
    }
    player.jail++;
    if (player.jail < 3) {
      state.step = 'end';
      return;
    }
    // Third failure: the bail is due, then the move is made.
    leaveOnBail(state);
    state.step = 'end';
    state.pendingMove = steps;
    return settleDebts(state, env);
  }

  state.doubles = double ? state.doubles + 1 : 0;
  if (state.doubles === 3) return sendToJail(state);
  state.again = double;
  walk(state, env, steps);
}

function leaveOnBail(state: TableState): void {
  const player = currentOf(state);
  charge(state, player.id, null, state.board.bail, 'bail');
  player.jail = null;
  emit(state, { type: 'free', player: player.id, how: 'bail' });
}

/** Before rolling: the caller checked that the player has the cash. */
export const payBail = leaveOnBail;

export function useJailCard(state: TableState): void {
  const player = currentOf(state);
  const card = player.jailCards.shift()!;
  state.decks[card.deck].push(card.index);
  player.jail = null;
  emit(state, { type: 'free', player: player.id, how: 'card' });
}

export const cardOf = (state: TableState, ref: { deck: DeckId; index: number }): Card =>
  state.board.decks[ref.deck].cards[ref.index]!;

/** Applies the card on the table. */
export function resolveCard(state: TableState, env: Env): void {
  const ref = state.card!;
  const { effect } = cardOf(state, ref);
  const player = currentOf(state);
  state.card = null;
  rest(state);
  if (effect.type === 'jailFree') {
    player.jailCards.push(ref);
    return;
  }
  state.decks[ref.deck].push(ref.index);

  const others = alive(state).filter((other) => other.id !== player.id);
  switch (effect.type) {
    case 'money':
      if (effect.amount > 0) transfer(state, null, player.id, effect.amount, 'card');
      else charge(state, player.id, null, -effect.amount, 'card');
      return;
    case 'each':
      for (const other of others) {
        if (effect.amount > 0) charge(state, other.id, player.id, effect.amount, 'card');
        else charge(state, player.id, other.id, -effect.amount, 'card');
      }
      return;
    case 'goto':
      return walk(state, env, forward(player.position, effect.space));
    case 'steps':
      return walk(state, env, effect.steps);
    case 'nearest': {
      let target = player.position;
      do target = (target + 1) % BOARD_SIZE;
      while (state.board.spaces[target]!.kind !== effect.kind);
      return walk(state, env, forward(player.position, target), 'nearest');
    }
    case 'jail':
      return sendToJail(state);
    case 'repairs': {
      const cost = owned(state, player.id).reduce((sum, index) => {
        const { houses } = state.deeds[index]!;
        return sum + (houses === HOTEL ? effect.hotel : houses * effect.house);
      }, 0);
      return charge(state, player.id, null, cost, 'card');
    }
  }
}

/** Spaces to walk to reach a target, a whole lap when already there. */
const forward = (from: number, to: number) => (to - from + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE;

// ---------------------------------------------------------------- properties

function give(state: TableState, index: number, to: string | null): void {
  state.deeds[index]!.owner = to;
  emit(state, { type: 'owner', space: index, player: to });
}

export function buy(state: TableState): void {
  const player = currentOf(state);
  const index = player.position;
  rest(state);
  transfer(state, player.id, null, propertyAt(state, index).price, 'buy', { space: index });
  give(state, index, player.id);
}

export function decline(state: TableState, env: Env): void {
  const space = currentOf(state).position;
  rest(state);
  if (!state.options.auctions) return;
  state.step = 'auction';
  state.auction = {
    space,
    bid: 0,
    bidder: null,
    passed: new Set(),
    endsAt: env.now() + AUCTION_MS,
  };
  emit(state, { type: 'auction', space });
}

export function bid(state: TableState, env: Env, id: string, amount: number): void {
  const auction = state.auction!;
  Object.assign(auction, { bid: amount, bidder: id });
  auction.endsAt = Math.max(auction.endsAt, env.now() + AUCTION_EXTENSION_MS);
}

/** Everybody but the best bidder gave up. */
export function auctionDecided(state: TableState): boolean {
  const { bidder, passed } = state.auction!;
  return alive(state).every((player) => player.id === bidder || passed.has(player.id));
}

export function closeAuction(state: TableState, env: Env): void {
  const { space, bid: price, bidder } = state.auction!;
  state.auction = null;
  if (bidder !== null) {
    transfer(state, bidder, null, price, 'auction', { space });
    give(state, space, bidder);
  } else {
    emit(state, { type: 'unsold', space });
  }
  if (currentOf(state).bankrupt) endTurn(state, env);
  else rest(state);
}

export function build(state: TableState, index: number): void {
  const deed = state.deeds[index]!;
  transfer(state, deed.owner, null, streetAt(state, index).house, 'build', { space: index });
  deed.houses++;
  emit(state, { type: 'houses', space: index, houses: deed.houses, built: true });
}

/**
 * Sells one building at half price. A hotel goes back to 4 houses; when the bank has fewer
 * left, it goes down to what there is, and the missing houses are paid too.
 */
export function sell(state: TableState, index: number): void {
  const deed = state.deeds[index]!;
  const left = deed.houses === HOTEL ? Math.min(4, bankStock(state).houses) : deed.houses - 1;
  const half = Math.floor(streetAt(state, index).house / 2);
  const gain = (deed.houses - left) * half;
  deed.houses = left;
  emit(state, { type: 'houses', space: index, houses: left, built: false });
  transfer(state, null, deed.owner, gain, 'sell', { space: index });
}

export function mortgage(state: TableState, index: number): void {
  const deed = state.deeds[index]!;
  deed.mortgaged = true;
  emit(state, { type: 'mortgage', space: index, mortgaged: true });
  transfer(state, null, deed.owner, mortgageValue(propertyAt(state, index)), 'mortgage', {
    space: index,
  });
}

export const redeemPrice = (state: TableState, index: number) =>
  redeemCost(propertyAt(state, index));

export function redeem(state: TableState, index: number): void {
  const deed = state.deeds[index]!;
  transfer(state, deed.owner, null, redeemCost(propertyAt(state, index)), 'redeem', {
    space: index,
  });
  deed.mortgaged = false;
  emit(state, { type: 'mortgage', space: index, mortgaged: false });
}

// ---------------------------------------------------------------- trades

/** Whether an offer can be carried out right now (checked when made, then when accepted). */
export function isValidTrade(state: TableState, offer: Offer): boolean {
  const { from, to, give: given, want } = offer;
  const isPlaying = (id: string) => state.players.some((p) => p.id === id && !p.bankrupt);
  if (from === to || !isPlaying(from) || !isPlaying(to)) return false;
  const canHandOver = (id: string, side: TradeSide) =>
    playerOf(state, id).cash >= side.cash &&
    playerOf(state, id).jailCards.length >= side.jailCards &&
    new Set(side.spaces).size === side.spaces.length &&
    side.spaces.every((index) => state.deeds[index]?.owner === id && !hasBuildings(state, index));
  const isEmpty = (side: TradeSide) =>
    side.cash === 0 && side.spaces.length === 0 && side.jailCards === 0;
  if (isEmpty(given) && isEmpty(want)) return false;
  return canHandOver(from, given) && canHandOver(to, want);
}

/** Opens a negotiation. One at a time per player: a new one replaces the previous one. */
export function openTrade(state: TableState, offer: Offer): void {
  const { from, to } = offer;
  state.trades = state.trades.filter((other) => other.opener !== from);
  const id = state.nextTrade++;
  state.trades.push({ ...offer, id, thread: id, opener: from, round: 1, previous: null });
  emit(state, { type: 'offer', from, to, counter: false });
}

/** Answers an offer with another one: it is now up to the other player. */
export function counterTrade(state: TableState, trade: Trade, offer: Offer): void {
  const { from, to, give: given, want } = trade;
  Object.assign(trade, offer, {
    // A new number: nobody accepts an offer they have not seen.
    id: state.nextTrade++,
    round: trade.round + 1,
    previous: { from, to, give: given, want },
  });
  emit(state, { type: 'offer', from: offer.from, to: offer.to, counter: true });
}

export function refuseTrade(state: TableState, trade: Trade, player: string): void {
  state.trades = state.trades.filter((other) => other !== trade);
  const other = trade.from === player ? trade.to : trade.from;
  emit(state, { type: 'refusal', player, other });
}

export function carryOutTrade(state: TableState, trade: Offer): void {
  state.trades = state.trades.filter((other) => other !== trade);
  emit(state, { type: 'trade', from: trade.from, to: trade.to });
  const sides = [
    [trade.from, trade.to, trade.give],
    [trade.to, trade.from, trade.want],
  ] as const;
  for (const [from, to, side] of sides) {
    transfer(state, from, to, side.cash, 'trade');
    const cards = playerOf(state, from).jailCards.splice(0, side.jailCards);
    playerOf(state, to).jailCards.push(...cards);
    for (const index of side.spaces) give(state, index, to);
  }
  // Ten percent on each mortgaged property received.
  for (const [, to, side] of sides) chargeInterest(state, to, side.spaces);
  state.trades = state.trades.filter((other) => isValidTrade(state, other));
}

function chargeInterest(state: TableState, id: string, spaces: readonly number[]): void {
  const interest = spaces.reduce(
    (sum, index) =>
      sum + (state.deeds[index]!.mortgaged ? mortgageInterest(propertyAt(state, index)) : 0),
    0,
  );
  charge(state, id, null, interest, 'interest');
}

// ---------------------------------------------------------------- bankruptcy

/**
 * Takes a player out: everything goes to the creditor, or back to the bank, unowned and free
 * of mortgage. Used for a debt that cannot be paid, and for a player who gave up or left.
 */
export function eliminate(state: TableState, env: Env, id: string, creditor: string | null): void {
  const player = playerOf(state, id);
  if (player.bankrupt || state.over) return;
  const spaces = owned(state, id);
  for (const index of spaces) {
    const deed = state.deeds[index]!;
    if (deed.houses === 0) continue;
    transfer(state, null, id, deed.houses * Math.floor(streetAt(state, index).house / 2), 'sell', {
      space: index,
    });
    deed.houses = 0;
    emit(state, { type: 'houses', space: index, houses: 0, built: false });
  }
  transfer(state, id, creditor, player.cash, 'bankruptcy');
  for (const index of spaces) {
    if (creditor === null) state.deeds[index]!.mortgaged = false;
    give(state, index, creditor);
  }
  if (creditor !== null) playerOf(state, creditor).jailCards.push(...player.jailCards);
  else for (const card of player.jailCards) state.decks[card.deck].push(card.index);
  Object.assign(player, { bankrupt: true, jailCards: [], jail: null });
  state.ruined.push(id);
  state.debts = state.debts.filter((debt) => debt.from !== id && debt.to !== id);
  state.trades = state.trades.filter((trade) => isValidTrade(state, trade));
  emit(state, { type: 'bankrupt', player: id, to: creditor });

  if (alive(state).length <= 1) return finish(state);
  if (state.step === 'order') return settleOrder(state);
  if (creditor !== null) chargeInterest(state, creditor, spaces);

  if (state.auction?.bidder === id) {
    // The best bid is gone with its bidder: bids start again.
    Object.assign(state.auction, { bid: 0, bidder: null, endsAt: env.now() + AUCTION_MS });
  }
  if (currentOf(state).id !== id) return settleDebts(state, env);
  state.pendingMove = null;
  if (state.card) {
    state.decks[state.card.deck].push(state.card.index);
    state.card = null;
  }
  // An auction goes on without them; closeAuction() then moves to the next player.
  if (state.auction === null) endTurn(state, env);
  settleDebts(state, env);
}

// ---------------------------------------------------------------- playing for someone absent

/** Sells and mortgages until the debts of a player are paid, or takes them out. */
function raiseCash(state: TableState, env: Env, id: string): void {
  while (debtOf(state, id) > 0) {
    if (raisable(state, id) < debtOf(state, id)) {
      return eliminate(state, env, id, state.debts.find((debt) => debt.from === id)!.to);
    }
    const mine = owned(state, id);
    const free = mine.filter((index) => canMortgage(state, id, index));
    const cheapest = free.toSorted(
      (a, b) => propertyAt(state, a).price - propertyAt(state, b).price,
    )[0];
    if (cheapest !== undefined) mortgage(state, cheapest);
    else
      sell(
        state,
        mine.find((index) => canSell(state, id, index))!,
      );
    settleDebts(state, env);
  }
}

/** The most cautious move for whoever the game is waiting for (absent player, or host's skip). */
export function autoStep(state: TableState, env: Env, ids = awaitedPlayers(state)): void {
  const [debt] = state.debts;
  if (state.over) return;
  if (state.step === 'order') {
    for (const id of ids) rollForOrder(state, env, id);
    return;
  }
  if (debt) return raiseCash(state, env, debt.from);
  switch (state.step) {
    case 'roll':
      return roll(state, env);
    case 'buy':
      return decline(state, env);
    case 'auction':
      return closeAuction(state, env);
    case 'card':
      return resolveCard(state, env);
    case 'end':
      return endTurn(state, env);
  }
}

// ---------------------------------------------------------------- start and end

export function createTable(
  env: Env,
  board: Board,
  options: Options,
  players: readonly string[],
): TableState {
  const deck = (id: DeckId) => env.random.shuffle(board.decks[id].cards.map((_, index) => index));
  return {
    board,
    options,
    players: env.random.shuffle(players).map((id, seat) => ({
      id,
      seat,
      piece: PIECES[seat % PIECES.length]!,
      orderRolls: [],
      cash: options.startCash,
      position: 0,
      jail: null,
      jailCards: [],
      bankrupt: false,
    })),
    deeds: board.spaces.map((space) =>
      isProperty(space) ? { owner: null, houses: 0, mortgaged: false } : null,
    ),
    current: 0,
    round: 1,
    startedAt: env.now(),
    step: 'order',
    again: false,
    doubles: 0,
    dice: null,
    card: null,
    auction: null,
    debts: [],
    pendingMove: null,
    pot: 0,
    decks: { chance: deck('chance'), chest: deck('chest') },
    trades: [],
    nextTrade: 1,
    events: [],
    nextEvent: 1,
    ruined: [],
    over: false,
  };
}

/** Best first: the richest, then the bankrupt players, the latest ruined first. */
export function ranking(state: TableState): { id: string; worth: number }[] {
  const richest = alive(state)
    .map(({ id }) => ({ id, worth: worthOf(state, id) }))
    .sort((a, b) => b.worth - a.worth);
  return [...richest, ...state.ruined.toReversed().map((id) => ({ id, worth: 0 }))];
}
