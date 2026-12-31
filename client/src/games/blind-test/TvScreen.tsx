import { useEffect, useRef, useState } from 'react';
import type { BlindTestView, SoundStatus } from '@mini-jeux/shared/games/blind-test';
import { ANSWER_MS } from '@mini-jeux/shared/games/blind-test-data';
import { resumeAudio } from '../../core/media/audio.ts';
import type { RoundProps } from './common.tsx';
import { useSecondsLeft } from './common.tsx';
import { cueOf } from './cues.ts';
import { FolderButton } from './FolderButton.tsx';
import { markHeard, useTracks } from './library.ts';
import { sideStyle } from './look.ts';
import { music } from './music.ts';
import { Record } from './Record.tsx';
import { playCue, playSecond } from './sounds.ts';
import styles from './blind-test.module.css';

const RETRY_MS = 1_500;

/** Loads the current track, tells the server, and plays what it decides. */
function useMusic({ view, act, serverNow }: RoundProps) {
  const tracks = useTracks();
  const { track, sound } = view;
  const local = track === null ? undefined : tracks.get(track);
  const [loaded, setLoaded] = useState<{ file: File; ok: boolean } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const status: Exclude<SoundStatus, 'loading'> | null = !local
    ? tracks.size === 0
      ? 'folder'
      : 'broken'
    : loaded?.file === local.file
      ? loaded.ok
        ? 'ready'
        : 'broken'
      : null;

  useEffect(() => {
    if (!local) return;
    let current = true;
    void music.load(local).then((ok) => {
      if (current) setLoaded({ file: local.file, ok });
    });
    return () => {
      current = false;
    };
  }, [local]);

  // The server forgets it when this page loses its connection: it is told again.
  useEffect(() => {
    if (track === null || status === null || sound === status) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void act('sound', { track, status }).then((result) => {
      if (!result.ok) timer = setTimeout(() => setAttempt((count) => count + 1), RETRY_MS);
    });
    return () => clearTimeout(timer);
  }, [track, status, sound, act, attempt]);

  const { status: wanted, positionMs, since } = view.music;
  useEffect(() => {
    if (status !== 'ready') return;
    if (wanted !== 'running') {
      music.hold();
      return;
    }
    if (track !== null) markHeard(track);
    void music
      .play(positionMs + Math.max(0, serverNow() - since))
      .then((playing) => setBlocked(!playing));
  }, [status, track, wanted, positionMs, since, serverNow, attempt]);

  useEffect(() => () => music.stop(), []);

  return {
    status,
    blocked,
    unblock: () => {
      void resumeAudio().then(() => setAttempt((count) => count + 1));
    },
  };
}

/** The sounds of the show follow the changes of view. */
function useCues(view: BlindTestView): void {
  const before = useRef<BlindTestView | null>(null);
  useEffect(() => {
    const cue = cueOf(before.current, view);
    before.current = view;
    if (!cue) return;
    const side = view.phase === 'buzzed' ? view.side : undefined;
    playCue(cue, view.sides.find((candidate) => candidate.id === side)?.color);
  }, [view]);
}

/** Leaving this page by mistake would end the music: the browser asks first. */
function useLeaveWarning(): void {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
}

/** The television: the record, what is going on in large letters, and the scores. */
export function TvScreen(props: RoundProps) {
  const { view } = props;
  const { status, blocked, unblock } = useMusic(props);
  useCues(view);
  useLeaveWarning();

  const left = useSecondsLeft(view.phase === 'playing' ? view.music.endsAt : null);
  const toAnswer = useSecondsLeft(view.phase === 'buzzed' ? view.answerBy : null);
  useEffect(() => {
    if (toAnswer !== null && toAnswer <= 3) playSecond(toAnswer);
  }, [toAnswer]);

  const buzzing = view.phase === 'buzzed' ? view.side : null;
  const winner = view.phase === 'reveal' ? view.found?.side : null;

  return (
    <div className={`${styles.stage} ${styles.tv}`} data-phase={view.phase}>
      <header className={styles.tvHead}>
        <span>
          Morceau {view.round} sur {view.total}
        </span>
        {view.presenter && !view.presenter.connected && (
          <span className={styles.problem}>{view.presenter.name} est déconnecté du salon.</span>
        )}
        {document.fullscreenEnabled && <FullScreen />}
      </header>

      <div className={styles.show}>
        <Record>
          {left !== null ? (
            <span className={styles.seconds} data-short={left <= 5 || undefined}>
              {left}
            </span>
          ) : (
            <span className={styles.seconds}>{view.phase === 'reveal' ? '♪' : '?'}</span>
          )}
        </Record>
        <div className={styles.words} key={`${view.round}:${view.phase}`} role="status">
          {blocked ? (
            <button type="button" className={`btn btn-primary ${styles.big}`} onClick={unblock}>
              Activer le son
            </button>
          ) : status === 'folder' ? (
            <>
              <strong>Il faut choisir de nouveau le dossier</strong>
              <FolderButton primary />
            </>
          ) : (
            <Words view={view} toAnswer={toAnswer} />
          )}
        </div>
      </div>

      <ul className={styles.tvSides} aria-label="Scores">
        {view.sides.map((side) => (
          <li
            key={side.id}
            style={sideStyle(side)}
            data-locked={view.locked.includes(side.id) || undefined}
            data-buzzing={side.id === buzzing || undefined}
            data-winner={side.id === winner || undefined}
          >
            <span className={styles.tvName}>{side.name}</span>
            <strong>{side.score}</strong>
            {side.members.length > 1 && (
              <span className={styles.tvMembers}>
                {side.members.map((member) => member.nickname).join(', ')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Words({ view, toAnswer }: { view: RoundProps['view']; toAnswer: number | null }) {
  switch (view.phase) {
    case 'ready':
      return (
        <>
          <strong className={styles.shout}>{view.category}</strong>
          <span>Préparez vos buzzers.</span>
        </>
      );
    case 'playing':
      return (
        <>
          <span className={styles.chip}>{view.category}</span>
          <strong className={styles.shout}>
            {view.music.status === 'paused' ? 'Pause' : 'Buzzez !'}
          </strong>
          {view.music.status === 'over' && <span>La musique est finie, mais pas les buzzers.</span>}
        </>
      );
    case 'buzzed': {
      const side = view.sides.find((candidate) => candidate.id === view.side);
      return (
        <div className={styles.floor} style={side && sideStyle(side)}>
          <strong>{view.by.nickname}</strong>
          <span>
            {side && side.name !== view.by.nickname ? `répond pour les ${side.name}` : 'répond'}
          </span>
          <span className={styles.clock} data-over={toAnswer === 0 || undefined}>
            <i style={{ animationDuration: `${ANSWER_MS}ms` }} />
          </span>
        </div>
      );
    }
    case 'reveal': {
      const { found, answer } = view;
      const side = view.sides.find((candidate) => candidate.id === found?.side);
      return (
        <>
          <span className={styles.chip}>{view.category}</span>
          <strong className={styles.work}>{answer.work}</strong>
          {answer.title && <span className={styles.title}>{answer.title}</span>}
          {found && side ? (
            <span className={styles.winner} style={sideStyle(side)}>
              {found.player.nickname} <b>+{found.points}</b>
            </span>
          ) : (
            <span className={styles.nobody}>Personne n'a trouvé.</span>
          )}
        </>
      );
    }
  }
}

function FullScreen() {
  const [full, setFull] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  if (full) return null;
  return (
    <button
      type="button"
      className="btn btn-small"
      onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}
    >
      Plein écran
    </button>
  );
}
