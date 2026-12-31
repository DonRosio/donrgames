import { useState } from 'react';
import type { RoundProps } from './common.tsx';
import { useSecondsLeft } from './common.tsx';
import { points, sideOf, sideStyle } from './look.ts';
import styles from './blind-test.module.css';

type State = 'wait' | 'open' | 'mine' | 'other' | 'locked' | 'won' | 'answer';

/** The phone of a player: one big button, and what it means right now. */
export function BuzzerScreen({ view, me, act }: RoundProps) {
  const mine = sideOf(view, me.id);
  // Pressed for this track and not answered by the server yet.
  const [pressed, setPressed] = useState<string | null>(null);
  const moment = `${view.round}:${view.phase}:${view.locked.length}`;
  const seconds = useSecondsLeft(view.phase === 'buzzed' ? view.answerBy : null);

  const locked = mine !== undefined && view.locked.includes(mine.id);
  const listening = view.music.status === 'running' || view.music.status === 'over';
  const state: State =
    view.phase === 'reveal'
      ? view.found?.side === mine?.id
        ? 'won'
        : 'answer'
      : view.phase === 'buzzed'
        ? view.by.id === me.id
          ? 'mine'
          : 'other'
        : locked
          ? 'locked'
          : view.phase === 'playing' && listening
            ? 'open'
            : 'wait';

  const buzz = () => {
    if (state !== 'open' || pressed === moment) return;
    setPressed(moment);
    navigator.vibrate?.(80);
    // Too late or refused: the next view says who was first, there is nothing more to explain.
    void act('buzz', { round: view.round }).then((result) => {
      if (!result.ok) setPressed(null);
    });
  };

  const [title, text] = labels();

  return (
    <div
      className={`${styles.stage} ${styles.buzzer}`}
      style={mine && sideStyle(mine)}
      data-state={state}
    >
      <header className={styles.buzzerHead}>
        <span className={styles.buzzerName}>{mine?.name ?? me.nickname}</span>
        <span>{points(mine?.score ?? 0)}</span>
        <span className={styles.buzzerRound}>
          {view.round}/{view.total}
        </span>
      </header>
      <button
        type="button"
        className={styles.buzzButton}
        aria-disabled={state !== 'open'}
        data-pressed={pressed === moment || undefined}
        // As soon as the finger touches the screen, not when it leaves it.
        onPointerDown={buzz}
        onClick={buzz}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span>{title}</span>
      </button>
      <p className={styles.buzzerText} role="status">
        {text}
      </p>
    </div>
  );

  function labels(): [string, string] {
    switch (state) {
      case 'open':
        return ['BUZZ', 'Appuie dès que tu as trouvé.'];
      case 'mine':
        return [
          seconds === null || seconds > 0 ? 'À toi !' : 'Vite !',
          'Donne ta réponse à voix haute.',
        ];
      case 'other': {
        if (view.phase !== 'buzzed') return ['…', ''];
        const team = view.side === mine?.id && view.sides.some((side) => side.members.length > 1);
        return ['…', `${view.by.nickname} répond${team ? ' pour ton équipe' : ''}.`];
      }
      case 'locked':
        return ['Raté', 'Tu pourras rebuzzer au prochain morceau.'];
      case 'won':
      case 'answer': {
        if (view.phase !== 'reveal') return ['', ''];
        const answer = [view.answer.work, view.answer.title].filter(Boolean).join(' · ');
        return [state === 'won' ? `+${view.found?.points}` : 'C’était', answer];
      }
      default:
        return ['…', view.phase === 'ready' ? 'La musique arrive.' : 'La musique est en pause.'];
    }
  }
}
