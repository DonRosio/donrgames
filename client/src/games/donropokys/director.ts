import type { DonropokysView, GameEvent } from '@mini-jeux/shared/games/donropokys';
import { JAIL_INDEX } from '@mini-jeux/shared/games/donropokys-board';
import { describe } from './journal.ts';
import type { JournalLine } from './journal.ts';
import { colorOf, turnOf } from './look.ts';
import type { Turn } from './look.ts';
import type { Stage } from './scene/stage.ts';
import { playSound } from './sounds.ts';

// Plays the events of the server one after the other on the stage. What the page shows (cash,
// current player…) follows the animations, not the server, so that nothing is given away early.

/** What the interface shows at this point of the animations. */
export interface Shown extends Turn {
  cash: Record<string, number>;
  /** Animations are running: the buttons of the turn wait. */
  busy: boolean;
  journal: readonly JournalLine[];
}

/** Beyond this backlog (page in the background, reconnection), jump to the present. */
const MAX_BACKLOG = 26;
const JOURNAL_LINES = 60;

export class Director {
  readonly #stage: Stage;
  readonly #listeners = new Set<() => void>();
  #view: DonropokysView;
  #queue: GameEvent[] = [];
  #lastSeq: number;
  #running = false;
  #stopped = false;
  #shown: Shown;

  constructor(stage: Stage, view: DonropokysView) {
    this.#stage = stage;
    this.#view = view;
    this.#lastSeq = view.events.at(-1)?.seq ?? 0;
    const journal = view.events.flatMap((event) => describe(event, view) ?? []);
    this.#shown = { cash: {}, current: null, players: [], order: null, busy: false, journal };
    this.#snap();
    if (view.phase === 'over') stage.watchBoard();
    stage.onHit = (kind) => playSound(kind);
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  getShown = () => this.#shown;

  stop(): void {
    this.#stopped = true;
  }

  update(view: DonropokysView): void {
    if (view === this.#view) return;
    this.#view = view;
    const fresh = view.events.filter((event) => event.seq > this.#lastSeq);
    this.#lastSeq = view.events.at(-1)?.seq ?? this.#lastSeq;
    this.#queue.push(...fresh);
    if (!this.#running) void this.#run();
  }

  #show(change: Partial<Shown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** Everything at once, as the server says. */
  #snap(): void {
    const view = this.#view;
    for (const player of view.players) {
      this.#stage.setPiece(player.id, player.piece);
      this.#stage.putToken(player.id, player.position, player.jail !== null, player.bankrupt);
    }
    view.deeds.forEach((_, index) => this.#drawDeed(index, false));
    this.#show({
      cash: Object.fromEntries(view.players.map((player) => [player.id, player.cash])),
      ...turnOf(view),
    });
    this.#stage.setCurrent(this.#shown.current);
  }

  #drawDeed(index: number, animated: boolean): void {
    const deed = this.#view.deeds[index];
    if (!deed) return;
    const color = deed.owner === null ? null : colorOf(this.#view, deed.owner);
    const { houses, mortgaged } = deed;
    this.#stage.setDeed(index, { color, houses, mortgaged }, animated);
  }

  async #run(): Promise<void> {
    this.#running = true;
    if (this.#queue.length > 0) this.#show({ busy: true });
    while (!this.#stopped && this.#queue.length > 0) {
      if (document.hidden || this.#queue.length > MAX_BACKLOG) {
        const lines = this.#queue.flatMap((event) => describe(event, this.#view) ?? []);
        this.#log(...lines);
        this.#queue = [];
        break;
      }
      this.#stage.pace = this.#queue.length > 12 ? 0.55 : 1;
      const event = this.#queue.shift()!;
      const line = describe(event, this.#view);
      // The result of the dice is only told once they stopped.
      if (line && event.type !== 'roll') this.#log(line);
      await this.#play(event);
      if (line && event.type === 'roll') this.#log(line);
    }
    if (!this.#stopped) {
      this.#snap();
      this.#show({ busy: false });
    }
    this.#running = false;
  }

  #log(...lines: JournalLine[]): void {
    this.#show({ journal: [...this.#shown.journal, ...lines].slice(-JOURNAL_LINES) });
  }

  #addCash(id: string | null, amount: number): void {
    if (id === null) return;
    const { cash } = this.#shown;
    this.#show({ cash: { ...cash, [id]: (cash[id] ?? 0) + amount } });
  }

  #addOrderRoll(id: string, total: number): void {
    const { order } = this.#shown;
    this.#show({ order: { ...order, [id]: [...(order?.[id] ?? []), total] } });
  }

  async #play(event: GameEvent): Promise<void> {
    const stage = this.#stage;
    const currency = this.#view.board.currency;
    switch (event.type) {
      case 'turn':
        this.#show({ current: event.player });
        stage.setCurrent(event.player);
        playSound('turn');
        return stage.wait(450);
      case 'roll':
        playSound('throw');
        await stage.roll(event.player, event.dice);
        if (event.order) this.#addOrderRoll(event.player, event.dice[0] + event.dice[1]);
        return;
      case 'order':
        playSound('free');
        this.#show({ players: event.players });
        await stage.wait(2200);
        this.#show({ order: null });
        return;
      case 'move':
        await stage.walk(event.player, event.from, event.steps);
        return stage.wait(180);
      case 'jail':
        playSound('jail');
        return stage.arrest(event.player, JAIL_INDEX);
      case 'free':
        playSound('free');
        stage.putToken(event.player, JAIL_INDEX, false, false);
        return stage.wait(500);
      case 'money': {
        const { from, to, amount } = event;
        this.#addCash(from, -amount);
        playSound(to === null ? 'pay' : 'cash');
        if (from !== null) void stage.float(from, `− ${amount} ${currency}`, '#ff9d8c');
        await stage.coins(from, to, amount);
        this.#addCash(to, amount);
        if (to !== null) void stage.float(to, `+ ${amount} ${currency}`, '#b6f59f');
        return stage.wait(120);
      }
      case 'owner':
        this.#drawDeed(event.space, true);
        playSound('stamp');
        return stage.wait(260);
      case 'houses':
        this.#drawDeed(event.space, true);
        playSound(event.built ? 'build' : 'pay');
        return stage.wait(420);
      case 'mortgage':
        this.#drawDeed(event.space, true);
        playSound('stamp');
        return stage.wait(200);
      case 'card':
        playSound('card');
        return stage.wait(250);
      case 'auction':
        playSound('auction');
        return;
      case 'offer':
        playSound('card');
        return;
      case 'refusal':
        playSound('pay');
        return;
      case 'trade':
        playSound('free');
        return stage.wait(250);
      case 'bankrupt':
        playSound('bankrupt');
        return stage.remove(event.player);
      case 'over':
        stage.watchBoard();
        playSound('win');
        void stage.confetti();
        return;
      case 'unsold':
        return;
    }
  }
}
