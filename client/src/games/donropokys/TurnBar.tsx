import { useEffect, useState } from 'react';
import { isProperty } from '@mini-jeux/shared/games/donropokys-board';
import type { DonropokysView } from '@mini-jeux/shared/games/donropokys';
import { Deed } from './Deed.tsx';
import { Icon } from './Icon.tsx';
import type { TableAct } from './TableScreen.tsx';
import { colorVars } from './css-vars.ts';
import { colorOf, formatMoney, nameOf } from './look.ts';
import { playSound } from './sounds.ts';
import styles from './donropokys.module.css';

type Playing = Extract<DonropokysView, { phase: 'playing' }>;

interface TurnBarProps {
  view: Playing;
  me: string;
  busy: boolean;
  run: TableAct;
  onProperties: () => void;
  onBankrupt: () => void;
}

/** Bottom of the screen: what is going on, and the buttons of whoever must act. */
export function TurnBar({ view, me, busy, run, onProperties, onBankrupt }: TurnBarProps) {
  const money = (amount: number) => formatMoney(amount, view.board.currency);
  const mine = view.current === me;
  const player = view.players.find((candidate) => candidate.id === view.current)!;
  const self = view.players.find((candidate) => candidate.id === me);
  if (busy || view.auction) return null;

  if (view.order) {
    const { rolls, waiting } = view.order;
    if (!waiting.includes(me)) {
      return (
        <Bar
          text={`On attend les dés de ${waiting.map((id) => nameOf(view, id)).join(', ')}…`}
          waiting
        />
      );
    }
    return (
      <Bar
        text={
          (rolls[me]?.length ?? 0) > 0
            ? 'Égalité ! Relance pour vous départager.'
            : 'Qui commence ? Le plus haut score joue en premier, le plus petit en dernier.'
        }
      >
        <button
          type="button"
          className={`btn btn-primary ${styles.big}`}
          onClick={() => run('roll', {})}
        >
          Lancer les dés
        </button>
      </Bar>
    );
  }

  const debt = view.debts[0];
  if (debt) {
    const total = view.debts.reduce((sum, d) => sum + (d.from === me ? d.amount : 0), 0);
    if (total === 0) {
      return (
        <Bar text={`${nameOf(view, debt.from)} doit trouver ${money(debt.amount)}…`} waiting />
      );
    }
    const creditor = view.debts.find((d) => d.from === me)!.to;
    return (
      <Bar
        alert
        text={`Tu dois ${money(total)} à ${nameOf(view, creditor)} et tu as ${money(self?.cash ?? 0)}. ${
          view.ruined
            ? 'Même en vendant tout, tu ne peux pas payer.'
            : 'Revends ou hypothèque pour payer.'
        }`}
      >
        <button type="button" className="btn btn-primary" onClick={onProperties}>
          Mes biens
        </button>
        {view.ruined && (
          <button type="button" className="btn btn-danger" onClick={onBankrupt}>
            Déclarer faillite
          </button>
        )}
      </Bar>
    );
  }

  if (!mine) {
    const doing = {
      order: '',
      roll: 'va lancer les dés',
      buy: 'réfléchit à un achat',
      card: 'lit sa carte',
      end: 'termine son tour',
      auction: '',
    }[view.step];
    return <Bar text={`${player.nickname} ${doing}…`} waiting />;
  }

  switch (view.step) {
    case 'roll':
      return (
        <Bar
          text={
            player.jail === null
              ? view.again
                ? 'Double ! Tu rejoues.'
                : 'À toi de jouer !'
              : `En prison : fais un double, ou paie (essai ${player.jail + 1} sur 3).`
          }
        >
          <button
            type="button"
            className={`btn btn-primary ${styles.big}`}
            onClick={() => run('roll', {})}
          >
            Lancer les dés
          </button>
          {player.jail !== null && player.cash >= view.board.bail && (
            <button type="button" className="btn" onClick={() => run('payBail', {})}>
              Payer {money(view.board.bail)}
            </button>
          )}
          {player.jail !== null && player.jailCards > 0 && (
            <button type="button" className="btn" onClick={() => run('useJailCard', {})}>
              Utiliser ma carte
            </button>
          )}
        </Bar>
      );
    case 'buy': {
      const space = view.board.spaces[player.position];
      if (!isProperty(space)) return null;
      const affordable = player.cash >= space.price;
      return (
        <Bar
          text={
            affordable
              ? `${space.name} est à vendre.`
              : `${space.name} coûte ${money(space.price)} : il te manque ${money(space.price - player.cash)}.`
          }
        >
          {affordable ? (
            <button
              type="button"
              className={`btn btn-primary ${styles.big}`}
              onClick={() => run('buy', {})}
            >
              Acheter {money(space.price)}
            </button>
          ) : (
            <button type="button" className="btn" onClick={onProperties}>
              Mes biens
            </button>
          )}
          <button type="button" className="btn" onClick={() => run('decline', {})}>
            {view.options.auctions ? 'Mettre aux enchères' : 'Laisser passer'}
          </button>
        </Bar>
      );
    }
    case 'end':
      return (
        <Bar text="Tu peux encore construire ou échanger.">
          <button
            type="button"
            className={`btn btn-primary ${styles.big}`}
            onClick={() => run('endTurn', {})}
          >
            Finir mon tour
          </button>
        </Bar>
      );
    default:
      return null;
  }
}

function Bar(props: {
  text: string;
  waiting?: boolean;
  alert?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={`${styles.bar} ${props.alert ? styles.barAlert : ''}`} role="status">
      <p className={props.waiting ? styles.waiting : undefined}>{props.text}</p>
      {props.children && <div className={styles.barButtons}>{props.children}</div>}
    </div>
  );
}

/** The card drawn, read by everybody; only its player turns the page. */
export function DrawnCard({ view, me, run }: { view: Playing; me: string; run: TableAct }) {
  if (!view.card) return null;
  const { deck, text } = view.card;
  const sign =
    deck === 'chest' ? (
      <Icon name="chest" />
    ) : (
      <b className={styles.mark} aria-hidden="true">
        ?
      </b>
    );
  return (
    <div className={styles.cardStage}>
      <article className={`${styles.drawn} ${deck === 'chance' ? styles.chance : styles.chest}`}>
        <div className={styles.cardBack} aria-hidden="true">
          {sign}
        </div>
        <h3>{view.board.decks[deck].name}</h3>
        <div className={styles.cardText}>
          {sign}
          <p>{text}</p>
        </div>
        {view.current === me ? (
          <button
            type="button"
            className="btn btn-primary"
            autoFocus
            onClick={() => run('acknowledge', {})}
          >
            C’est parti
          </button>
        ) : (
          <small>pour {nameOf(view, view.current)}</small>
        )}
      </article>
    </div>
  );
}

const RAISES = [10, 50, 100] as const;

export function AuctionPanel({
  view,
  me,
  run,
  serverNow,
}: {
  view: Playing;
  me: string;
  run: TableAct;
  serverNow: () => number;
}) {
  const auction = view.auction!;
  const left = useSecondsLeft(auction.endsAt, serverNow);
  const self = view.players.find((player) => player.id === me);
  const money = (amount: number) => formatMoney(amount, view.board.currency);
  const out = !self || self.bankrupt || auction.passed.includes(me);
  const best = auction.bidder === me;
  useEffect(() => {
    if (auction.bid > 0) playSound('bid');
  }, [auction.bid]);
  return (
    <section className={styles.auction} aria-label="Enchères">
      <Deed view={view} index={auction.space} />
      <div className={styles.auctionSide}>
        <h2>Aux enchères !</h2>
        <ul className={styles.bidders} aria-label="Enchérisseurs">
          {view.players
            .filter((player) => !player.bankrupt)
            .map((player) => (
              <li
                key={player.id}
                style={colorVars({ '--player': colorOf(view, player.id) })}
                className={auction.passed.includes(player.id) ? styles.gone : undefined}
              >
                <i className={styles.dot} />
                {player.nickname}
                {auction.bidder === player.id && <b> en tête</b>}
                {auction.passed.includes(player.id) && ' se retire'}
              </li>
            ))}
        </ul>
        <p className={`${styles.countdown} ${left <= 3 ? styles.urgent : ''}`}>{left} s</p>
        <p className={styles.bid}>
          {auction.bidder === null ? (
            'Aucune offre'
          ) : (
            <>
              <strong>{money(auction.bid)}</strong>{' '}
              {best ? 'par toi' : `par ${nameOf(view, auction.bidder)}`}
            </>
          )}
        </p>
        {out ? (
          <p className="muted">Tu ne participes plus à cette enchère.</p>
        ) : (
          <>
            <div className={styles.raises}>
              {RAISES.map((raise) => (
                <button
                  key={raise}
                  type="button"
                  className="btn btn-primary"
                  disabled={best || self.cash < auction.bid + raise}
                  onClick={() => run('bid', { amount: auction.bid + raise })}
                >
                  +{raise}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-small"
              disabled={best}
              onClick={() => run('passBid', {})}
            >
              Je me retire
            </button>
            <p className="muted">Tu as {money(self.cash)}.</p>
          </>
        )}
      </div>
    </section>
  );
}

export function useSecondsLeft(endsAt: number, serverNow: () => number): number {
  const compute = () => Math.max(0, Math.ceil((endsAt - serverNow()) / 1000));
  const [left, setLeft] = useState(compute);
  useEffect(() => {
    const update = () => setLeft(Math.max(0, Math.ceil((endsAt - serverNow()) / 1000)));
    update();
    const timer = window.setInterval(update, 200);
    return () => window.clearInterval(timer);
  }, [endsAt, serverNow]);
  return left;
}
