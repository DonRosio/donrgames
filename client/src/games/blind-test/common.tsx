import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { BlindTestContract, BlindTestView, Side } from '@mini-jeux/shared/games/blind-test';
import type { ActResult, GameScreenProps } from '../../core/game-host/client-game.ts';
import { resumeAudio } from '../../core/media/audio.ts';
import { useServerNow } from '../../core/session/context.ts';
import { sideStyle } from './look.ts';
import styles from './blind-test.module.css';

export type ScreenProps<P extends BlindTestView['phase']> = GameScreenProps<
  BlindTestContract,
  Extract<BlindTestView, { phase: P }>
>;

/** The phases with a track: the same screens show them all, so that nothing starts again. */
export type RoundPhase = 'ready' | 'playing' | 'buzzed' | 'reveal';
export type RoundProps = ScreenProps<RoundPhase>;

/**
 * Sends an action and keeps its refusal for the screen, for a few seconds. A button pressed
 * twice sends one action.
 */
export function useSend(act: RoundProps['act'] | ScreenProps<'setup'>['act']) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = async (action: () => Promise<ActResult>) => {
    if (busy) return;
    setBusy(true);
    const result = await action();
    setBusy(false);
    clearTimeout(timer.current);
    setError(result.ok ? null : result.message);
    if (!result.ok) timer.current = setTimeout(() => setError(null), 5_000);
  };
  return { error, busy, send, act };
}

export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className={styles.problem} role="alert">
      {text}
    </p>
  );
}

/** Seconds left before a server time. */
export function useSecondsLeft(until: number | null): number | null {
  const now = useServerNow(100);
  return until === null ? null : Math.max(0, Math.ceil((until - now) / 1000));
}

/** Name of a player or team on its colour. */
export function SideTag({ side, children }: { side: Side; children?: ReactNode }) {
  return (
    <span className={styles.tag} style={sideStyle(side)}>
      {children ?? side.name}
    </span>
  );
}

/** For the television, on a computer: a phone or an iPad may not have it. */
export function FullScreen() {
  const [full, setFull] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  if (full || !document.fullscreenEnabled) return null;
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

/** For the television: this click is what its browser waits for. */
export function SoundButton() {
  return (
    <button
      type="button"
      className={`btn btn-primary ${styles.big}`}
      onClick={() => void resumeAudio().catch(() => {})}
    >
      Activer le son
    </button>
  );
}
