import { donropokysContract } from '@mini-jeux/shared/games/donropokys';
import type { DonropokysContract, DonropokysView } from '@mini-jeux/shared/games/donropokys';
import type { Board } from '@mini-jeux/shared/games/donropokys-board';
import { defineGame } from '../../core/engine/types.ts';
import type { GameContext } from '../../core/engine/types.ts';
import { DEFAULT_BOARD, parseBoard } from './board.ts';
import * as rules from './rules.ts';
import type { TableState } from './rules.ts';

type Ctx = GameContext<DonropokysContract>;

/** A card nobody confirms takes effect by itself. */
export const CARD_MS = 15_000;
/** Pause before playing for someone who left the table, so that the others can follow. */
export const ABSENT_MS = 2_500;

/** After every change: timers that match the new state, and the end of the game. */
function sync(state: TableState, ctx: Ctx): void {
  if (state.over) {
    if (ctx.phase === 'playing') ctx.goto('over');
    return;
  }
  if (state.auction) ctx.schedule('auction', Math.max(0, state.auction.endsAt - ctx.now()));
  else ctx.cancel('auction');

  if (absentees(state, ctx).length > 0) ctx.schedule('absent', ABSENT_MS);
  else ctx.cancel('absent');
  if (state.card) ctx.schedule('card', CARD_MS);
  else ctx.cancel('card');
}

/** Players the game is waiting for, who are not there any more. */
const absentees = (state: TableState, ctx: Ctx) =>
  rules.awaitedPlayers(state).filter((id) => !ctx.players.awaited().includes(id));

/** The sender must be the current player, at one of these steps, and nobody in debt. */
function checkTurn(state: TableState, ctx: Ctx, from: string, ...steps: TableState['step'][]) {
  if (state.step === 'order') ctx.reject('NOT_NOW');
  if (rules.currentOf(state).id !== from) ctx.reject('NOT_YOUR_TURN');
  if (state.debts.length > 0) ctx.reject('DEBT_FIRST');
  if (!steps.includes(state.step)) ctx.reject('NOT_NOW');
}

function checkManage(state: TableState, ctx: Ctx, from: string): void {
  if (rules.canManage(state, from)) return;
  if (state.step === 'order') ctx.reject('NOT_NOW');
  if (state.debts.length > 0) ctx.reject('DEBT_FIRST');
  ctx.reject(rules.currentOf(state).id === from ? 'NOT_NOW' : 'NOT_YOUR_TURN');
}

/** Buildings and mortgages. */
function checkOwner(state: TableState, ctx: Ctx, from: string, space: number): void {
  checkManage(state, ctx, from);
  if (state.deeds[space]?.owner !== from) ctx.reject('NOT_YOURS');
}

/** Spending is closed to a debtor. */
function checkSpending(state: TableState, ctx: Ctx, from: string, cost: number): void {
  if (rules.debtOf(state, from) > 0) ctx.reject('DEBT_FIRST');
  if (rules.playerOf(state, from).cash < cost) ctx.reject('NOT_ENOUGH_CASH');
}

function checkInJail(state: TableState, ctx: Ctx, from: string): void {
  checkTurn(state, ctx, from, 'roll');
  if (rules.currentOf(state).jail === null) ctx.reject('NOT_IN_JAIL');
}

export const donropokysGame = defineGame({
  contract: donropokysContract,
  data: { file: 'board.json', parse: parseBoard },
  setup: (ctx, { players, settings }): TableState => {
    const board = (ctx.data as Board | null) ?? DEFAULT_BOARD;
    return rules.createTable(ctx, board, settings, players);
  },
  initialPhase: 'playing',
  phases: {
    playing: {
      actions: [
        'roll',
        'payBail',
        'useJailCard',
        'buy',
        'decline',
        'bid',
        'passBid',
        'acknowledge',
        'endTurn',
        'build',
        'sell',
        'mortgage',
        'redeem',
        'bankrupt',
        'propose',
        'accept',
        'counter',
        'refuse',
        'piece',
        'giveUp',
        'finish',
      ],
      next: ['over'],
      enter: sync,
      on: {
        roll(state, ctx, from) {
          if (state.step === 'order') {
            if (!rules.orderWaiting(state).includes(from)) ctx.reject('NOT_NOW');
            rules.rollForOrder(state, ctx, from);
            return sync(state, ctx);
          }
          checkTurn(state, ctx, from, 'roll');
          rules.roll(state, ctx);
          sync(state, ctx);
        },
        payBail(state, ctx, from) {
          checkInJail(state, ctx, from);
          checkSpending(state, ctx, from, state.board.bail);
          rules.payBail(state);
          sync(state, ctx);
        },
        useJailCard(state, ctx, from) {
          checkInJail(state, ctx, from);
          if (rules.currentOf(state).jailCards.length === 0) ctx.reject('NO_JAIL_CARD');
          rules.useJailCard(state);
          sync(state, ctx);
        },
        buy(state, ctx, from) {
          checkTurn(state, ctx, from, 'buy');
          const player = rules.currentOf(state);
          const space = state.board.spaces[player.position] as { price: number };
          if (player.cash < space.price) ctx.reject('NOT_ENOUGH_CASH');
          rules.buy(state);
          sync(state, ctx);
        },
        decline(state, ctx, from) {
          checkTurn(state, ctx, from, 'buy');
          rules.decline(state, ctx);
          sync(state, ctx);
        },
        bid(state, ctx, from, { amount }) {
          const { auction } = state;
          if (!auction || auction.passed.has(from)) return ctx.reject('NOT_NOW');
          if (rules.playerOf(state, from).bankrupt) ctx.reject('NOT_NOW');
          if (amount <= auction.bid) ctx.reject('BID_TOO_LOW');
          if (rules.playerOf(state, from).cash < amount) ctx.reject('NOT_ENOUGH_CASH');
          rules.bid(state, ctx, from, amount);
          if (rules.auctionDecided(state)) rules.closeAuction(state, ctx);
          sync(state, ctx);
        },
        passBid(state, ctx, from) {
          const { auction } = state;
          if (!auction || auction.bidder === from) return ctx.reject('NOT_NOW');
          auction.passed.add(from);
          if (rules.auctionDecided(state)) rules.closeAuction(state, ctx);
          sync(state, ctx);
        },
        acknowledge(state, ctx, from) {
          checkTurn(state, ctx, from, 'card');
          rules.resolveCard(state, ctx);
          sync(state, ctx);
        },
        endTurn(state, ctx, from) {
          checkTurn(state, ctx, from, 'end');
          rules.endTurn(state, ctx);
          sync(state, ctx);
        },
        build(state, ctx, from, { space }) {
          checkOwner(state, ctx, from, space);
          if (!rules.canBuild(state, from, space)) ctx.reject('CANNOT_BUILD');
          const stock = rules.bankStock(state);
          const hotel = state.deeds[space]!.houses === 4;
          if ((hotel ? stock.hotels : stock.houses) === 0) ctx.reject('NO_BUILDING_LEFT');
          const street = state.board.spaces[space] as { house: number };
          checkSpending(state, ctx, from, street.house);
          rules.build(state, space);
          sync(state, ctx);
        },
        sell(state, ctx, from, { space }) {
          checkOwner(state, ctx, from, space);
          if (!rules.canSell(state, from, space)) ctx.reject('CANNOT_SELL');
          rules.sell(state, space);
          rules.settleDebts(state, ctx);
          sync(state, ctx);
        },
        mortgage(state, ctx, from, { space }) {
          checkOwner(state, ctx, from, space);
          if (!rules.canMortgage(state, from, space)) ctx.reject('CANNOT_MORTGAGE');
          rules.mortgage(state, space);
          rules.settleDebts(state, ctx);
          sync(state, ctx);
        },
        redeem(state, ctx, from, { space }) {
          checkOwner(state, ctx, from, space);
          if (!rules.canRedeem(state, from, space)) ctx.reject('CANNOT_REDEEM');
          checkSpending(state, ctx, from, rules.redeemPrice(state, space));
          rules.redeem(state, space);
          sync(state, ctx);
        },
        bankrupt(state, ctx, from) {
          const debt = state.debts.find((candidate) => candidate.from === from);
          if (!debt) return ctx.reject('NOT_NOW');
          if (rules.raisable(state, from) >= rules.debtOf(state, from)) ctx.reject('CAN_STILL_PAY');
          rules.eliminate(state, ctx, from, debt.to);
          sync(state, ctx);
        },
        propose(state, ctx, from, { to, give, want }) {
          checkManage(state, ctx, from);
          const offer = { from, to, give, want };
          if (!rules.isValidTrade(state, offer)) ctx.reject('BAD_TRADE');
          rules.openTrade(state, offer);
        },
        counter(state, ctx, from, { id, give, want }) {
          // Allowed out of turn: the negotiation was opened by the other player during theirs.
          const trade = state.trades.find((other) => other.id === id && other.to === from);
          if (!trade) return ctx.reject('TRADE_GONE');
          const offer = { from, to: trade.from, give, want };
          if (!rules.isValidTrade(state, offer)) ctx.reject('BAD_TRADE');
          rules.counterTrade(state, trade, offer);
        },
        accept(state, ctx, from, { id }) {
          const trade = state.trades.find((other) => other.id === id && other.to === from);
          if (!trade) return ctx.reject('TRADE_GONE');
          if (state.auction) ctx.reject('NOT_NOW');
          if (!rules.isValidTrade(state, trade)) ctx.reject('BAD_TRADE');
          rules.carryOutTrade(state, trade);
          rules.settleDebts(state, ctx);
          sync(state, ctx);
        },
        refuse(state, ctx, from, { id }) {
          const trade = state.trades.find(
            (other) => other.id === id && (other.to === from || other.from === from),
          );
          if (!trade) return ctx.reject('TRADE_GONE');
          rules.refuseTrade(state, trade, from);
        },
        piece(state, ctx, from, { piece }) {
          if (state.players.some((player) => player.piece === piece && player.id !== from)) {
            ctx.reject('PIECE_TAKEN');
          }
          rules.playerOf(state, from).piece = piece;
        },
        giveUp(state, ctx, from) {
          if (rules.playerOf(state, from).bankrupt) ctx.reject('NOT_NOW');
          // Giving up does not get anybody out of a debt: the creditor takes everything.
          const debt = state.debts.find((candidate) => candidate.from === from);
          rules.eliminate(state, ctx, from, debt?.to ?? null);
          sync(state, ctx);
        },
        finish(state, ctx) {
          rules.finish(state);
          sync(state, ctx);
        },
      },
      timer(state, ctx, id) {
        if (id === 'auction') rules.closeAuction(state, ctx);
        if (id === 'card' && state.card) rules.resolveCard(state, ctx);
        if (id === 'absent') rules.autoStep(state, ctx, absentees(state, ctx));
        sync(state, ctx);
      },
    },
    over: {
      actions: ['close'],
      next: [],
      on: {
        close(state, ctx) {
          ctx.end(rules.ranking(state).map(({ id, worth }) => ({ playerId: id, score: worth })));
        },
      },
    },
  },
  view(state, viewer, ctx): DonropokysView {
    const { decks, ...board } = state.board;
    const { startCash: _startCash, ...options } = state.options;
    const [kind, value] = options.end.split('-');
    const table = {
      board: {
        ...board,
        decks: { chance: { name: decks.chance.name }, chest: { name: decks.chest.name } },
      },
      options,
      players: state.players.map((player) => ({
        id: player.id,
        seat: player.seat,
        piece: player.piece,
        nickname: ctx.players.get(player.id)?.nickname ?? '?',
        cash: player.cash,
        position: player.position,
        jail: player.jail,
        jailCards: player.jailCards.length,
        worth: player.bankrupt ? 0 : rules.worthOf(state, player.id),
        bankrupt: player.bankrupt,
      })),
      deeds: state.deeds,
      current: rules.currentOf(state).id,
      round: state.round,
      endsAt: kind === 'time' ? state.startedAt + Number(value) * 60_000 : null,
      dice: state.dice,
      pot: state.pot,
      bank: rules.bankStock(state),
      events: state.events,
    };
    if (ctx.phase === 'over') return { ...table, phase: 'over', ranking: rules.ranking(state) };
    const { auction, card } = state;
    return {
      ...table,
      phase: 'playing',
      step: state.step,
      order:
        state.step === 'order'
          ? {
              rolls: Object.fromEntries(state.players.map((p) => [p.id, p.orderRolls])),
              waiting: rules.orderWaiting(state),
            }
          : null,
      canManage: rules.canManage(state, viewer),
      again: state.again,
      card: card && { deck: card.deck, text: rules.cardOf(state, card).text },
      auction: auction && { ...auction, passed: [...auction.passed] },
      debts: state.debts,
      trades: state.trades,
      manage: rules.manageable(state, viewer),
      ruined:
        rules.debtOf(state, viewer) > 0 &&
        rules.raisable(state, viewer) < rules.debtOf(state, viewer),
    };
  },
  /** Plays the most cautious move for whoever is holding the game up. */
  onSkip(state, ctx) {
    if (ctx.phase !== 'playing') return;
    rules.autoStep(state, ctx);
    sync(state, ctx);
  },
  onPlayerChange(state, ctx, change) {
    if (ctx.phase !== 'playing') return;
    if (change.kind === 'left') rules.eliminate(state, ctx, change.playerId, null);
    sync(state, ctx);
  },
});
