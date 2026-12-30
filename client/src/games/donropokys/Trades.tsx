import { useState } from 'react';
import { isProperty } from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysView, Offer, Trade, TradeSide } from '@mini-jeux/shared/games/donropokys';
import type { TableAct } from './TableScreen.tsx';
import { colorVars } from './css-vars.ts';
import { colorOf, formatMoney, nameOf } from './look.ts';
import styles from './donropokys.module.css';

type Playing = Extract<DonropokysView, { phase: 'playing' }>;

const EMPTY: TradeSide = { cash: 0, spaces: [], jailCards: 0 };
const isEmpty = (side: TradeSide) =>
  side.cash === 0 && side.spaces.length === 0 && side.jailCards === 0;

/** Properties a player can hand over: no building left on their colour group. */
function tradable(view: Playing, id: string): number[] {
  const { board, deeds } = view;
  return deeds.flatMap((deed, index) => {
    const space = board.spaces[index];
    if (deed?.owner !== id || !isProperty(space)) return [];
    const built =
      space.kind === 'street' &&
      board.spaces.some(
        (other, i) =>
          other.kind === 'street' && other.group === space.group && (deeds[i]?.houses ?? 0) > 0,
      );
    return built ? [] : [index];
  });
}

// ---------------------------------------------------------------- the window

/** What the viewer is doing in the window, when they are writing an offer. */
export type Draft = { kind: 'new'; partner: string } | { kind: 'counter'; id: number };

/**
 * Large window in the middle of the table: the offer in progress, which everybody follows, or
 * the one the viewer is writing (first offer or counter-offer).
 */
export function TradeWindow({
  view,
  me,
  draft,
  onDraft,
  run,
}: {
  view: Playing;
  me: string;
  draft: Draft | null;
  onDraft: (draft: Draft | null) => void;
  run: TableAct;
}) {
  /** Put aside: by negotiation for a spectator, by offer for the two players. */
  const [aside, setAside] = useState<string | null>(null);
  if (view.auction) return null;

  const concerns = (trade: Trade) => trade.from === me || trade.to === me;
  const trade = view.trades.find(concerns) ?? view.trades[0];
  if (draft?.kind === 'new') {
    return (
      <Editor
        key={draft.partner}
        view={view}
        me={me}
        partner={draft.partner}
        onPartner={(partner) => onDraft({ kind: 'new', partner })}
        onSend={(to, give, want) => run('propose', { to, give, want })}
        onClose={() => onDraft(null)}
      />
    );
  }
  if (!trade) return null;
  if (draft?.kind === 'counter' && draft.id === trade.id) {
    return (
      <Editor
        key={trade.id}
        view={view}
        me={me}
        partner={trade.from}
        answers={trade}
        onSend={(_, give, want) => run('counter', { id: trade.id, give, want })}
        onClose={() => onDraft(null)}
      />
    );
  }
  const key = concerns(trade) ? `offer-${trade.id}` : `thread-${trade.thread}`;
  if (aside === key) {
    return (
      <button type="button" className={styles.tradeAside} onClick={() => setAside(null)}>
        Échange en cours : {nameOf(view, trade.opener)} et{' '}
        {nameOf(view, trade.opener === trade.from ? trade.to : trade.from)}
      </button>
    );
  }
  return (
    <CurrentOffer
      key={trade.id}
      view={view}
      me={me}
      trade={trade}
      run={run}
      onCounter={() => onDraft({ kind: 'counter', id: trade.id })}
      onAside={() => setAside(key)}
    />
  );
}

/** The two halves of an offer, seen from one player: the viewer when they are part of it. */
function halves(offer: Offer, left: string): [TradeSide, TradeSide] {
  return offer.from === left ? [offer.give, offer.want] : [offer.want, offer.give];
}

function CurrentOffer({
  view,
  me,
  trade,
  run,
  onCounter,
  onAside,
}: {
  view: Playing;
  me: string;
  trade: Trade;
  run: TableAct;
  onCounter: () => void;
  onAside: () => void;
}) {
  const { from, to, round, previous } = trade;
  const received = to === me;
  const sent = from === me;
  // Everybody keeps the same side from one offer to the next.
  const left = received || sent ? me : trade.opener;
  const right = left === from ? to : from;
  const sides = halves(trade, left);
  const before = previous && halves(previous, left);
  const what = round === 1 ? 'Offre' : 'Contre-offre';
  return (
    <section className={styles.trade} aria-label="Proposition d’échange">
      <header className={styles.tradeHead}>
        <div>
          <h2>
            {received
              ? `${nameOf(view, from)} te propose`
              : sent
                ? `Ta proposition à ${nameOf(view, to)}`
                : `${nameOf(view, from)} propose à ${nameOf(view, to)}`}
          </h2>
          <p>
            {what}
            {round > 1 && ` n° ${round - 1}`}
          </p>
        </div>
        <button type="button" className="btn btn-small" onClick={onAside}>
          Réduire
        </button>
      </header>
      <div className={styles.tradeSides}>
        {[left, right].map((id, i) => (
          <div
            key={id}
            className={styles.tradeSide}
            style={colorVars({ '--player': colorOf(view, id) })}
          >
            <h3>{id === me ? 'Tu donnes' : `${nameOf(view, id)} donne`}</h3>
            <Contents view={view} side={sides[i]!} />
            {before && <p className={styles.before}>Avant : {summary(view, before[i]!)}</p>}
          </div>
        ))}
      </div>
      <div className={styles.barButtons}>
        {received && (
          <>
            <button
              type="button"
              className={`btn btn-primary ${styles.big}`}
              onClick={() => run('accept', { id: trade.id })}
            >
              Accepter
            </button>
            <button type="button" className={`btn ${styles.big}`} onClick={onCounter}>
              Contre-offre
            </button>
          </>
        )}
        {!received && <p className={styles.waiting}>{nameOf(view, to)} réfléchit…</p>}
        {(received || sent) && (
          <button
            type="button"
            className={received ? `btn btn-danger ${styles.big}` : 'btn'}
            onClick={() => run('refuse', { id: trade.id })}
          >
            {received ? 'Refuser' : 'Retirer mon offre'}
          </button>
        )}
      </div>
    </section>
  );
}

function summary(view: Playing, side: TradeSide): string {
  const parts = side.spaces.map((index) => view.board.spaces[index]?.name ?? '?');
  if (side.cash > 0) parts.unshift(formatMoney(side.cash, view.board.currency));
  if (side.jailCards > 0) parts.push('carte de sortie');
  return parts.length > 0 ? parts.join(', ') : 'rien';
}

function Contents({ view, side }: { view: Playing; side: TradeSide }) {
  return (
    <ul className={styles.tiles}>
      {side.cash > 0 && (
        <li className={styles.money}>{formatMoney(side.cash, view.board.currency)}</li>
      )}
      {side.spaces.map((index) => (
        <li key={index}>
          <Tile view={view} index={index} />
        </li>
      ))}
      {side.jailCards > 0 && <li className={styles.tile}>Carte de sortie de prison</li>}
      {isEmpty(side) && <li className={styles.nothing}>Rien</li>}
    </ul>
  );
}

// ---------------------------------------------------------------- writing an offer

function Editor({
  view,
  me,
  partner,
  answers,
  onPartner,
  onSend,
  onClose,
}: {
  view: Playing;
  me: string;
  partner: string;
  /** Offer received that this one answers. */
  answers?: Trade;
  onPartner?: (id: string) => void;
  onSend: (to: string, give: TradeSide, want: TradeSide) => Promise<boolean>;
  onClose: () => void;
}) {
  const others = view.players.filter((player) => player.id !== me && !player.bankrupt);
  // A counter-offer starts from the offer received.
  const [give, setGive] = useState(answers?.want ?? EMPTY);
  const [want, setWant] = useState(answers?.give ?? EMPTY);
  const target = others.find((player) => player.id === partner) ?? others[0];
  if (!target) return null;
  const send = async () => {
    if (await onSend(target.id, give, want)) onClose();
  };
  return (
    <section
      className={styles.trade}
      aria-label={answers ? 'Ta contre-offre' : 'Proposer un échange'}
    >
      <header className={styles.tradeHead}>
        <h2>{answers ? `Ta contre-offre à ${target.nickname}` : 'Proposer un échange'}</h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      {onPartner && others.length > 1 && (
        <div className={styles.partners} role="radiogroup" aria-label="Avec qui">
          {others.map((player) => (
            <button
              key={player.id}
              type="button"
              role="radio"
              aria-checked={player.id === target.id}
              style={colorVars({ '--player': colorOf(view, player.id) })}
              onClick={() => onPartner(player.id)}
            >
              <i className={styles.dot} /> {player.nickname}
            </button>
          ))}
        </div>
      )}
      <div className={styles.tradeSides}>
        <Side title="Tu donnes" view={view} id={me} side={give} onChange={setGive} />
        <Side
          title={`${target.nickname} donne`}
          view={view}
          id={target.id}
          side={want}
          onChange={setWant}
        />
      </div>
      <div className={styles.barButtons}>
        <button
          type="button"
          className={`btn btn-primary ${styles.big}`}
          disabled={isEmpty(give) && isEmpty(want)}
          onClick={() => void send()}
        >
          {answers ? 'Envoyer la contre-offre' : `Proposer à ${target.nickname}`}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Annuler
        </button>
      </div>
    </section>
  );
}

function Side(props: {
  title: string;
  view: Playing;
  id: string;
  side: TradeSide;
  onChange: (side: TradeSide) => void;
}) {
  const { title, view, id, side, onChange } = props;
  const player = view.players.find((candidate) => candidate.id === id);
  const max = player?.cash ?? 0;
  const spaces = tradable(view, id);
  const setCash = (value: string) => {
    const cash = Math.floor(Number(value)) || 0;
    onChange({ ...side, cash: Math.min(max, Math.max(0, cash)) });
  };
  return (
    <fieldset
      className={styles.tradeSide}
      style={colorVars({ '--player': colorOf(view, id) })}
      aria-label={title}
    >
      <h3>{title}</h3>
      <div className={styles.cashRow}>
        <input
          type="range"
          min={0}
          max={max}
          step={10}
          value={side.cash}
          aria-label="Régler l’argent"
          onChange={(event) => setCash(event.target.value)}
        />
        <label>
          Argent (max {formatMoney(max, view.board.currency)})
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={max}
            value={side.cash === 0 ? '' : side.cash}
            placeholder="0"
            onChange={(event) => setCash(event.target.value)}
          />
        </label>
      </div>
      <div className={styles.tiles}>
        {spaces.map((index) => {
          const chosen = side.spaces.includes(index);
          return (
            <button
              key={index}
              type="button"
              aria-pressed={chosen}
              onClick={() =>
                onChange({
                  ...side,
                  spaces: chosen
                    ? side.spaces.filter((other) => other !== index)
                    : [...side.spaces, index],
                })
              }
            >
              <Tile view={view} index={index} />
            </button>
          );
        })}
        {(player?.jailCards ?? 0) > 0 && (
          <button
            type="button"
            aria-pressed={side.jailCards > 0}
            onClick={() => onChange({ ...side, jailCards: side.jailCards > 0 ? 0 : 1 })}
          >
            <span className={styles.tile}>Carte de sortie de prison</span>
          </button>
        )}
        {spaces.length === 0 && <p className="muted">Aucune propriété échangeable.</p>}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------- properties

const groupColor = (view: DonropokysView, index: number) => {
  const space = view.board.spaces[index];
  return (space?.kind === 'street' ? view.board.groups[space.group]?.color : null) ?? '#dfe5f2';
};

/** Small title deed: colour, name and price. */
function Tile({ view, index }: { view: DonropokysView; index: number }) {
  const space = view.board.spaces[index];
  return (
    <span className={styles.tile} style={colorVars({ '--group': groupColor(view, index) })}>
      <b>{space?.name}</b>
      <small>
        {isProperty(space) && formatMoney(space.price, view.board.currency)}
        {view.deeds[index]?.mortgaged && ' · hypothéqué'}
      </small>
    </span>
  );
}

export function SpaceName({ view, index }: { view: DonropokysView; index: number }) {
  return (
    <span className={styles.spaceName} style={colorVars({ '--group': groupColor(view, index) })}>
      <i /> {view.board.spaces[index]?.name}
      {view.deeds[index]?.mortgaged && <small> (hypothéqué)</small>}
    </span>
  );
}
