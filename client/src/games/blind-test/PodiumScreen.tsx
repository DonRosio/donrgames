import { useEffect } from 'react';
import type { ScreenProps } from './common.tsx';
import { Problem, useSend } from './common.tsx';
import { points, sideStyle, songs } from './look.ts';
import { playCue } from './sounds.ts';
import styles from './blind-test.module.css';

/** The end: the first three on their steps, the others under them. */
export function PodiumScreen({ view, act }: ScreenProps<'podium'>) {
  const { error, busy, send } = useSend(act);
  const isTv = view.role === 'tv';
  useEffect(() => {
    if (isTv) playCue('podium');
  }, [isTv]);

  const steps = view.ranking.filter((side) => side.rank <= 3).slice(0, 3);
  const others = view.ranking.slice(steps.length);
  const canClose = view.role === 'presenter' || !view.presenter?.connected;

  return (
    <div className={`${styles.stage} ${styles.podium}`} data-tv={isTv || undefined}>
      <div className={styles.setupHead}>
        <h1>Podium</h1>
        <p>Après {songs(view.played)}</p>
      </div>
      <ol className={styles.steps} aria-label="Podium">
        {steps.map((side, index) => (
          <li key={side.id} style={sideStyle(side)} data-place={index + 1} data-rank={side.rank}>
            <strong>{side.name}</strong>
            {side.members.length > 1 && (
              <span>{side.members.map((member) => member.nickname).join(', ')}</span>
            )}
            <span className={styles.step}>
              <b>{side.rank}</b>
              <span>{points(side.score)}</span>
            </span>
          </li>
        ))}
      </ol>
      {others.length > 0 && (
        <ol className={styles.others} aria-label="Suite du classement">
          {others.map((side) => (
            <li key={side.id} style={sideStyle(side)}>
              <span>{side.rank}</span>
              <strong>{side.name}</strong>
              <span>{points(side.score)}</span>
            </li>
          ))}
        </ol>
      )}
      <Problem text={error} />
      {canClose && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void send(() => act('finish', {}))}
        >
          Retour au salon
        </button>
      )}
    </div>
  );
}
