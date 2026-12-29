import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { DonropokysContract, DonropokysView } from '@mini-jeux/shared/games/donropokys';
import type { ActionTypeOf, PayloadOf } from '@mini-jeux/shared';
import { isProperty } from '@mini-jeux/shared/games/donropokys-board';
import type { GameScreenProps } from '../../core/game-host/client-game.ts';
import { resumeAudio } from '../../core/media/audio.ts';
import { ConfirmDialog } from '../../core/ui/ConfirmDialog.tsx';
import { Deed, ManageButtons } from './Deed.tsx';
import { PlayersPanel } from './PlayersPanel.tsx';
import { Offers, SpaceName, TradeForm } from './Trades.tsx';
import { AuctionPanel, DrawnCard, TurnBar, useSecondsLeft } from './TurnBar.tsx';
import { colorVars } from './css-vars.ts';
import type { Director, Shown } from './director.ts';
import { formatMoney, lookOf, nameOf, turnOf } from './look.ts';
import { neighbour } from './scene/layout.ts';
import type { Direction } from './scene/layout.ts';
import type { Stage } from './scene/stage.ts';
import { setSoundEnabled, useSoundEnabled } from './sounds.ts';
import styles from './donropokys.module.css';

/** Sends an action; true when accepted. A refusal is shown on the table. */
export type TableAct = <A extends ActionTypeOf<DonropokysContract>>(
  type: A,
  payload: PayloadOf<DonropokysContract, A>,
) => Promise<boolean>;

type Panel =
  | { kind: 'space'; index: number }
  | { kind: 'player'; id: string }
  | { kind: 'trade'; partner: string }
  | null;

interface Table {
  stage: Stage;
  director: Director;
}

const nothing = () => () => {};

const ARROWS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

function hasWebGL(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

/** The whole game: the 3D board behind, the panels in front. */
export function TableScreen({
  view,
  room,
  me,
  isHost,
  act,
  serverNow,
}: GameScreenProps<DonropokysContract, DonropokysView>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(view);
  const [table, setTable] = useState<Table | null>(null);
  const [failed, setFailed] = useState<'webgl' | 'loading' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  /** Space under the camera in the view from above, null in the normal view. */
  const [above, setAbove] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'bankrupt' | 'finish' | null>(null);
  const [journalOpen, setJournalOpen] = useState(() => window.innerWidth > 1100);

  // three.js is heavy: only loaded here, when a game starts.
  useEffect(() => {
    let gone = false;
    let created: Table | null = null;
    void Promise.all([import('./scene/stage.ts'), import('./director.ts')])
      .then(([{ Stage }, { Director }]) => {
        if (gone || !canvas.current) return;
        const start = latest.current;
        const tokens = start.players.map(({ id, seat }) => ({
          id,
          seat,
          color: lookOf(start, id).color,
        }));
        const stage = new Stage(canvas.current, start.board, tokens, me.id);
        stage.onPick = (index) => {
          setPanel(index === null ? null : { kind: 'space', index });
          if (index === null) return;
          setAbove((current) => {
            if (current !== null) stage.watchSpace(index);
            return current === null ? null : index;
          });
        };
        created = { stage, director: new Director(stage, start) };
        created.director.update(latest.current);
        setTable(created);
      })
      .catch((failure: unknown) => {
        if (gone) return;
        console.error(failure);
        setFailed(hasWebGL() ? 'loading' : 'webgl');
      });
    return () => {
      gone = true;
      created?.director.stop();
      created?.stage.dispose();
    };
  }, [attempt, me.id]);

  useEffect(() => {
    latest.current = view;
    table?.director.update(view);
  }, [view, table]);

  const fallback: Shown = {
    cash: Object.fromEntries(view.players.map((player) => [player.id, player.cash])),
    ...turnOf(view),
    busy: false,
    journal: [],
  };
  const shown = useSyncExternalStore(
    table?.director.subscribe ?? nothing,
    table?.director.getShown ?? (() => fallback),
  );

  const run: TableAct = useCallback(
    async (type, payload) => {
      void resumeAudio();
      if (type === 'roll') {
        // Back to one's own piece, where the dice fall.
        setAbove(null);
        table?.stage.watchMine();
      }
      const result = await act(type, payload);
      setError(result.ok ? null : result.message);
      return result.ok;
    },
    [act, table],
  );
  useEffect(() => {
    if (error === null) return;
    const timer = window.setTimeout(() => setError(null), 4500);
    return () => window.clearTimeout(timer);
  }, [error]);

  const playing = view.phase === 'playing' ? view : null;
  const self = view.players.find((player) => player.id === me.id);
  const active = playing !== null && self !== undefined && !self.bankrupt;
  const canManage = playing?.canManage ?? false;
  // The turn is over: so is the offer being written.
  if (panel?.kind === 'trade' && !canManage) setPanel(null);
  const position = view.players.find((player) => player.id === view.current)?.position ?? 0;
  const buying = playing?.step === 'buy' && !shown.busy && playing.debts.length === 0;

  // The spaces that matter for the open panel glow on the board.
  useEffect(() => {
    if (!table) return;
    const owned = (id: string) =>
      view.deeds.flatMap((deed, index) => (deed?.owner === id ? [index] : []));
    if (panel?.kind === 'space') table.stage.highlight([panel.index]);
    else if (panel?.kind === 'player') table.stage.highlight(owned(panel.id));
    else table.stage.highlight(buying ? [position] : []);
  }, [table, panel, view.deeds, buying, position]);

  const close = () => setPanel(null);

  /** From above, over a space; null goes back to the viewer's piece. */
  const lookAt = (index: number | null) => {
    setAbove(index);
    setPanel(index === null ? null : { kind: 'space', index });
    if (index === null) table?.stage.watchMine();
    else table?.stage.watchSpace(index);
  };
  const toggleAbove = () => lookAt(above === null ? (self?.position ?? 0) : null);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || asking !== null) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select')) return;
    const direction = ARROWS[event.key];
    if (event.key.toLowerCase() === 'r' && !event.repeat) toggleAbove();
    else if (event.key === 'Escape' && above !== null) lookAt(null);
    else if (direction && above !== null) lookAt(neighbour(above, direction));
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={styles.table}>
      <div className={styles.scene}>
        <canvas ref={canvas} aria-label="Plateau de jeu en 3D : clique sur une case pour la voir" />
        {!table && !failed && <p className={styles.loading}>On installe le plateau…</p>}
        {failed && (
          <div className={styles.loading} role="alert">
            <p>
              {failed === 'webgl'
                ? 'La 3D ne démarre pas : ton navigateur n’a pas accès à la carte graphique. Redémarre le PC (souvent nécessaire après une mise à jour du pilote), ou active l’accélération graphique dans les réglages du navigateur.'
                : 'La 3D ne démarre pas : le plateau n’a pas pu se charger.'}
            </p>
            <p>En attendant, tu peux jouer avec les boutons, sans le plateau.</p>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setFailed(null);
                setAttempt((count) => count + 1);
              }}
            >
              Réessayer
            </button>
          </div>
        )}
      </div>

      <div className={styles.left}>
        <PlayersPanel
          view={view}
          shown={shown}
          room={room}
          me={me.id}
          onSelect={(id) =>
            setPanel(panel?.kind === 'player' && panel.id === id ? null : { kind: 'player', id })
          }
        />
        <Status view={view} shown={shown} serverNow={serverNow} />
      </div>

      <Tools
        above={above !== null}
        onAbove={toggleAbove}
        onMine={() => lookAt(null)}
        journalOpen={journalOpen}
        onJournal={() => setJournalOpen((o) => !o)}
      >
        {active && (
          <button type="button" onClick={() => setPanel({ kind: 'player', id: me.id })}>
            Mes biens
          </button>
        )}
        {active && canManage && (
          <>
            <button
              type="button"
              onClick={() =>
                setPanel({
                  kind: 'trade',
                  partner: view.players.find((p) => p.id !== me.id && !p.bankrupt)?.id ?? '',
                })
              }
            >
              Échanger
            </button>
          </>
        )}
        {playing && isHost && (
          <button type="button" onClick={() => setAsking('finish')}>
            Terminer
          </button>
        )}
      </Tools>

      <div className={styles.right}>
        {panel?.kind === 'space' && (
          <section className={styles.panel} aria-label="Case">
            <button type="button" className={styles.close} onClick={close} aria-label="Fermer">
              ×
            </button>
            <Deed view={view} index={panel.index} />
            <ManageButtons view={view} index={panel.index} run={run} />
          </section>
        )}
        {panel?.kind === 'player' && (
          <Portfolio
            view={view}
            id={panel.id}
            mine={panel.id === me.id}
            run={run}
            onClose={close}
            {...(active && canManage && panel.id !== me.id
              ? { onTrade: () => setPanel({ kind: 'trade', partner: panel.id }) }
              : {})}
          />
        )}
        {panel?.kind === 'trade' && playing && active && (
          <TradeForm
            key={panel.partner}
            view={playing}
            me={me.id}
            partner={panel.partner}
            run={run}
            onClose={close}
          />
        )}
        {panel === null && buying && !playing.auction && (
          <section className={styles.panel} aria-label="Propriété à vendre">
            <Deed view={view} index={position} />
          </section>
        )}
        {playing && <Offers view={playing} me={me.id} run={run} />}
      </div>

      {journalOpen && shown.journal.length > 0 && <Journal view={view} shown={shown} />}

      <div className={styles.bottom}>
        {error && (
          <p className={styles.toast} role="alert">
            {error}
          </p>
        )}
        {playing?.auction && (
          <AuctionPanel view={playing} me={me.id} run={run} serverNow={serverNow} />
        )}
        {playing && (
          <TurnBar
            view={playing}
            me={me.id}
            busy={shown.busy}
            run={run}
            onProperties={() => setPanel({ kind: 'player', id: me.id })}
            onBankrupt={() => setAsking('bankrupt')}
          />
        )}
      </div>
      {playing && !shown.busy && <DrawnCard view={playing} me={me.id} run={run} />}
      {view.phase === 'over' && !shown.busy && (
        <Final view={view} isHost={isHost} onClose={() => void run('close', {})} />
      )}

      {asking === 'finish' && (
        <ConfirmDialog
          title="Terminer la partie ?"
          message="On compte tout : argent, propriétés et constructions. Le plus riche gagne."
          confirmLabel="Terminer et classer"
          onConfirm={() => {
            setAsking(null);
            void run('finish', {});
          }}
          onCancel={() => setAsking(null)}
        />
      )}
      {asking === 'bankrupt' && (
        <ConfirmDialog
          title="Déclarer faillite ?"
          message="Tout ce que tu as part à la personne à qui tu dois de l’argent, et tu quittes le plateau."
          confirmLabel="Je suis ruiné·e"
          danger
          onConfirm={() => {
            setAsking(null);
            void run('bankrupt', {});
          }}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  );
}

/** Round, time left and free parking pot. */
function Status(props: { view: DonropokysView; shown: Shown; serverNow: () => number }) {
  const { view, shown, serverNow } = props;
  const [kind, limit] = view.options.end.split('-');
  return (
    <p className={styles.status}>
      {shown.order ? 'Qui commence ?' : `Tour ${view.round}`}
      {!shown.order && kind === 'rounds' && ` / ${limit}`}
      {view.endsAt !== null && <TimeLeft endsAt={view.endsAt} serverNow={serverNow} />}
      {view.options.parkingPot && ` · parc : ${formatMoney(view.pot, view.board.currency)}`}
    </p>
  );
}

function TimeLeft({ endsAt, serverNow }: { endsAt: number; serverNow: () => number }) {
  const left = useSecondsLeft(endsAt, serverNow);
  if (left === 0) return <> · dernier tour !</>;
  return left < 60 ? <> · {left} s</> : <> · {Math.ceil(left / 60)} min</>;
}

function Tools(props: {
  above: boolean;
  onAbove: () => void;
  onMine: () => void;
  journalOpen: boolean;
  onJournal: () => void;
  children: React.ReactNode;
}) {
  const sound = useSoundEnabled();
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };
  return (
    <div className={styles.tools} role="toolbar" aria-label="Outils">
      {props.children}
      <button
        type="button"
        aria-pressed={props.above}
        onClick={props.onAbove}
        title="Touche R, puis les flèches pour aller d’une case à l’autre"
      >
        Vue de dessus (R)
      </button>
      <button type="button" onClick={props.onMine}>
        Mon pion
      </button>
      <button type="button" aria-pressed={props.journalOpen} onClick={props.onJournal}>
        Journal
      </button>
      <button
        type="button"
        aria-pressed={sound}
        onClick={() => {
          if (!sound) void resumeAudio();
          setSoundEnabled(!sound);
        }}
      >
        Son
      </button>
      <button type="button" onClick={toggleFullscreen}>
        Plein écran
      </button>
    </div>
  );
}

/** Everything a player owns; the viewer manages their own properties from here. */
function Portfolio(props: {
  view: DonropokysView;
  id: string;
  mine: boolean;
  run: TableAct;
  onClose: () => void;
  onTrade?: () => void;
}) {
  const { view, id } = props;
  const player = view.players.find((candidate) => candidate.id === id)!;
  const owned = view.deeds.flatMap((deed, index) => (deed?.owner === id ? [index] : []));
  const [open, setOpen] = useState<number | null>(null);
  const selected = open !== null && owned.includes(open) ? open : null;
  return (
    <section className={styles.panel} aria-label="Propriétés">
      <header className={styles.panelHead}>
        <h2>{props.mine ? 'Mes biens' : player.nickname}</h2>
        <button type="button" className={styles.close} onClick={props.onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      <p className="muted">Fortune : {formatMoney(player.worth, view.board.currency)}</p>
      {owned.length === 0 && <p>Aucune propriété pour l’instant.</p>}
      {props.mine && owned.length > 0 && view.phase === 'playing' && !view.canManage && (
        <p className="muted">Tu pourras construire, hypothéquer ou échanger pendant ton tour.</p>
      )}
      <ul className={styles.owned}>
        {owned.map((index) => (
          <li key={index}>
            <button
              type="button"
              aria-expanded={selected === index}
              onClick={() => setOpen(selected === index ? null : index)}
            >
              <SpaceName view={view} index={index} />
              <Buildings count={view.deeds[index]!.houses} />
            </button>
            {selected === index && (
              <>
                {props.mine && <ManageButtons view={view} index={index} run={props.run} />}
                <Deed view={view} index={index} />
              </>
            )}
          </li>
        ))}
      </ul>
      {props.onTrade && (
        <button type="button" className="btn btn-primary" onClick={props.onTrade}>
          Proposer un échange
        </button>
      )}
    </section>
  );
}

function Buildings({ count }: { count: number }) {
  if (count === 0) return null;
  return <small>{count === 5 ? 'hôtel' : `${count} maison${count > 1 ? 's' : ''}`}</small>;
}

function Journal({ view, shown }: { view: DonropokysView; shown: Shown }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [shown.journal]);
  return (
    <ol className={styles.journal} ref={list} aria-label="Journal de la partie">
      {shown.journal.map((line) => (
        <li
          key={line.seq}
          style={colorVars({
            '--player': line.player === null ? '#d8c9a6' : lookOf(view, line.player).color,
          })}
        >
          {line.text}
        </li>
      ))}
    </ol>
  );
}

function Final({
  view,
  isHost,
  onClose,
}: {
  view: Extract<DonropokysView, { phase: 'over' }>;
  isHost: boolean;
  onClose: () => void;
}) {
  const [winner] = view.ranking;
  const estates = (id: string) =>
    view.deeds.filter((deed, i) => deed?.owner === id && isProperty(view.board.spaces[i])).length;
  return (
    <section className={styles.final} aria-label="Fin de la partie">
      <h2>{nameOf(view, winner?.id ?? null)} rachète tout Paris</h2>
      <ol>
        {view.ranking.map(({ id, worth }) => (
          <li key={id} style={colorVars({ '--player': lookOf(view, id).color })}>
            <i className={styles.dot} />
            <b>{nameOf(view, id)}</b>
            <span>
              {worth > 0
                ? `${formatMoney(worth, view.board.currency)} · ${estates(id)} propriété${estates(id) > 1 ? 's' : ''}`
                : 'en faillite'}
            </span>
          </li>
        ))}
      </ol>
      {isHost ? (
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Voir le classement
        </button>
      ) : (
        <p className="muted">L’hôte va afficher le classement.</p>
      )}
    </section>
  );
}
