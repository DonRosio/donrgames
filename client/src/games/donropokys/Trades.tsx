import { useState } from 'react';
import { isProperty } from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysView, Trade, TradeSide } from '@mini-jeux/shared/games/donropokys';
import type { TableAct } from './TableScreen.tsx';
import { colorVars } from './css-vars.ts';
import { formatMoney, lookOf, nameOf } from './look.ts';
import styles from './donropokys.module.css';

type Playing = Extract<DonropokysView, { phase: 'playing' }>;

const EMPTY: TradeSide = { cash: 0, spaces: [], jailCards: 0 };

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
          other.kind === 'street' && other.group === space.group && deeds[i]!.houses > 0,
      );
    return built ? [] : [index];
  });
}

/** Offer under construction, with one player. */
export function TradeForm({
  view,
  me,
  partner,
  run,
  onClose,
}: {
  view: Playing;
  me: string;
  partner: string;
  run: TableAct;
  onClose: () => void;
}) {
  const others = view.players.filter((player) => player.id !== me && !player.bankrupt);
  const [to, setTo] = useState(partner);
  const [give, setGive] = useState(EMPTY);
  const [want, setWant] = useState(EMPTY);
  const target = others.find((player) => player.id === to) ?? others[0];
  if (!target) return null;
  const empty = [give, want].every(
    (side) => side.cash === 0 && side.spaces.length === 0 && side.jailCards === 0,
  );
  const send = async () => {
    if (await run('propose', { to: target.id, give, want })) onClose();
  };
  return (
    <section className={styles.panel} aria-label="Proposer un échange">
      <header className={styles.panelHead}>
        <h2>Proposer un échange</h2>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      <div className={styles.partners} role="radiogroup" aria-label="Avec qui">
        {others.map((player) => (
          <button
            key={player.id}
            type="button"
            role="radio"
            aria-checked={player.id === target.id}
            style={colorVars({ '--player': lookOf(view, player.id).color })}
            onClick={() => {
              setTo(player.id);
              setWant(EMPTY);
            }}
          >
            <i className={styles.dot} /> {player.nickname}
          </button>
        ))}
      </div>
      <div className={styles.sides}>
        <Side title="Tu donnes" view={view} id={me} side={give} onChange={setGive} />
        <Side title="Tu reçois" view={view} id={target.id} side={want} onChange={setWant} />
      </div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={empty}
        onClick={() => void send()}
      >
        Proposer à {target.nickname}
      </button>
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
  const player = view.players.find((candidate) => candidate.id === id)!;
  const spaces = tradable(view, id);
  return (
    <fieldset className={styles.side}>
      <legend>{title}</legend>
      <label>
        Argent (max {formatMoney(player.cash, view.board.currency)})
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={player.cash}
          step={10}
          value={side.cash === 0 ? '' : side.cash}
          placeholder="0"
          onChange={(event) => {
            const cash = Math.floor(Number(event.target.value)) || 0;
            onChange({ ...side, cash: Math.min(player.cash, Math.max(0, cash)) });
          }}
        />
      </label>
      {player.jailCards > 0 && (
        <label className={styles.pick}>
          <input
            type="checkbox"
            checked={side.jailCards > 0}
            onChange={(event) => onChange({ ...side, jailCards: event.target.checked ? 1 : 0 })}
          />
          Carte de sortie
        </label>
      )}
      {spaces.map((index) => (
        <label key={index} className={styles.pick}>
          <input
            type="checkbox"
            checked={side.spaces.includes(index)}
            onChange={(event) =>
              onChange({
                ...side,
                spaces: event.target.checked
                  ? [...side.spaces, index]
                  : side.spaces.filter((other) => other !== index),
              })
            }
          />
          <SpaceName view={view} index={index} />
        </label>
      ))}
      {spaces.length === 0 && <p className="muted">Aucune propriété échangeable.</p>}
    </fieldset>
  );
}

export function SpaceName({ view, index }: { view: DonropokysView; index: number }) {
  const space = view.board.spaces[index]!;
  const color = space.kind === 'street' ? view.board.groups[space.group]!.color : '#dfe5f2';
  return (
    <span className={styles.spaceName} style={colorVars({ '--group': color })}>
      <i /> {space.name}
      {view.deeds[index]?.mortgaged && <small> (hypothéqué)</small>}
    </span>
  );
}

/** Offers the viewer received or made. */
export function Offers({ view, me, run }: { view: Playing; me: string; run: TableAct }) {
  const offers = view.trades.filter((trade) => trade.to === me || trade.from === me);
  if (offers.length === 0) return null;
  return (
    <div className={styles.offers}>
      {offers.map((trade) => (
        <Offer key={trade.id} view={view} trade={trade} me={me} run={run} />
      ))}
    </div>
  );
}

function Offer({
  view,
  trade,
  me,
  run,
}: {
  view: Playing;
  trade: Trade;
  me: string;
  run: TableAct;
}) {
  const received = trade.to === me;
  const other = received ? trade.from : trade.to;
  const [mine, theirs] = received ? [trade.want, trade.give] : [trade.give, trade.want];
  return (
    <section className={styles.offer} aria-label="Proposition d’échange">
      <h3>{received ? `${nameOf(view, other)} te propose` : `Proposé à ${nameOf(view, other)}`}</h3>
      <div className={styles.sides}>
        <Summary view={view} title="Tu donnes" side={mine} />
        <Summary view={view} title="Tu reçois" side={theirs} />
      </div>
      <div className={styles.barButtons}>
        {received && (
          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={view.auction !== null}
            onClick={() => run('accept', { id: trade.id })}
          >
            Accepter
          </button>
        )}
        <button
          type="button"
          className="btn btn-small"
          onClick={() => run('refuse', { id: trade.id })}
        >
          {received ? 'Refuser' : 'Retirer'}
        </button>
      </div>
    </section>
  );
}

function Summary({ view, title, side }: { view: Playing; title: string; side: TradeSide }) {
  return (
    <div>
      <h4>{title}</h4>
      <ul>
        {side.cash > 0 && <li>{formatMoney(side.cash, view.board.currency)}</li>}
        {side.jailCards > 0 && <li>Carte de sortie</li>}
        {side.spaces.map((index) => (
          <li key={index}>
            <SpaceName view={view} index={index} />
          </li>
        ))}
        {side.cash === 0 && side.jailCards === 0 && side.spaces.length === 0 && <li>rien</li>}
      </ul>
    </div>
  );
}
