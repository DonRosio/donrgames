import { useState } from 'react';
import { ConfirmDialog } from '../../core/ui/ConfirmDialog.tsx';
import type { RoundProps } from './common.tsx';
import { Problem, SideTag, useSecondsLeft, useSend } from './common.tsx';
import { sideStyle } from './look.ts';
import styles from './blind-test.module.css';

/** The phone of the presenter: the answer, and the only buttons that make sense right now. */
export function RemoteScreen({ view, act }: RoundProps) {
  const { error, busy, send } = useSend(act);
  const [ending, setEnding] = useState(false);
  const left = useSecondsLeft(view.phase === 'playing' ? view.music.endsAt : null);
  const toAnswer = useSecondsLeft(view.phase === 'buzzed' ? view.answerBy : null);
  const last = view.round >= view.total;
  const buzzing =
    view.phase === 'buzzed' ? view.sides.find((side) => side.id === view.side) : undefined;

  type Simple = 'play' | 'pause' | 'resume' | 'replay' | 'swap' | 'reveal' | 'next' | 'finish';
  const button = (label: string, action: Simple, main = false, blocked = false) => (
    <button
      type="button"
      className={main ? `btn btn-primary ${styles.big}` : `btn ${styles.wide}`}
      disabled={busy || blocked}
      onClick={() => void send(() => act(action, {}))}
    >
      {label}
    </button>
  );
  const verdict = (label: string, value: 'full' | 'work' | 'wrong' | 'cancel', look: string) => (
    <button
      type="button"
      className={`btn ${look}`}
      disabled={busy}
      onClick={() => void send(() => act('judge', { verdict: value }))}
    >
      {label}
    </button>
  );

  const trouble = !view.tv
    ? 'La télé a quitté la partie.'
    : !view.tv.connected
      ? 'La télé est déconnectée.'
      : view.sound === 'folder'
        ? 'La télé a perdu ses musiques : choisis de nouveau le dossier dessus.'
        : view.sound === 'broken'
          ? 'La télé ne peut pas lire ce fichier.'
          : null;

  return (
    <div className={`${styles.stage} ${styles.phone} ${styles.remote}`}>
      <header className={styles.remoteHead}>
        <span>
          Morceau {view.round} sur {view.total}
        </span>
        <span className={styles.chip}>{view.category}</span>
      </header>

      <section className={styles.answer} aria-label="Réponse">
        <strong>{view.answer?.work}</strong>
        {view.answer?.title && <span>{view.answer.title}</span>}
      </section>

      {trouble && (
        <p className={styles.problem} role="status">
          {trouble}
        </p>
      )}

      <div className={styles.controls}>
        {view.phase === 'ready' && (
          <>
            {button(
              view.sound === 'loading' && !trouble
                ? 'La télé prépare le morceau…'
                : 'Lancer la musique',
              'play',
              true,
              view.sound !== 'ready',
            )}
            {button('Changer de morceau', 'swap')}
          </>
        )}

        {view.phase === 'playing' && (
          <>
            <p className={styles.remoteState} role="status">
              {view.music.status === 'running'
                ? `Encore ${left ?? 0} s de musique`
                : view.music.status === 'over'
                  ? 'Musique terminée, les buzzers marchent encore.'
                  : 'En pause, les buzzers sont coupés.'}
            </p>
            {view.music.status === 'running'
              ? button('Pause', 'pause')
              : button('Reprendre la musique', 'resume', false, view.sound !== 'ready')}
            {button("Rejouer l'extrait", 'replay', false, view.sound !== 'ready')}
            {button('Donner la réponse', 'reveal')}
          </>
        )}

        {view.phase === 'buzzed' && buzzing && (
          <>
            <p className={styles.remoteBuzz} style={sideStyle(buzzing)} role="status">
              <strong>{view.by.nickname}</strong>
              {buzzing.members.length > 1 || buzzing.name !== view.by.nickname ? (
                <span>{buzzing.name}</span>
              ) : null}
              <span className={styles.remoteClock}>
                {toAnswer === 0 ? 'Temps écoulé' : `${toAnswer} s`}
              </span>
            </p>
            <div className={styles.verdicts}>
              {view.bonus && view.answer?.title ? (
                <>
                  {verdict('Œuvre + titre  +2', 'full', styles.good!)}
                  {verdict('Œuvre seule  +1', 'work', styles.good!)}
                </>
              ) : (
                verdict('Bonne réponse  +1', 'work', `${styles.good} ${styles.span}`)
              )}
              {verdict('Faux', 'wrong', `${styles.bad} ${styles.span}`)}
            </div>
            {verdict('Annuler ce buzz', 'cancel', 'btn-small')}
          </>
        )}

        {view.phase === 'reveal' && (
          <>
            <p className={styles.remoteState} role="status">
              {view.found
                ? `Trouvé par ${view.found.player.nickname} (+${view.found.points})`
                : 'Personne n’a trouvé.'}
            </p>
            {button(last ? 'Voir le podium' : 'Morceau suivant', 'next', true)}
            {view.music.status === 'running'
              ? button('Couper la musique', 'pause')
              : button('Remettre la musique', 'resume', false, view.sound !== 'ready')}
          </>
        )}
        <Problem text={error} />
      </div>

      <section className={styles.panel}>
        <h2>Scores</h2>
        <ul className={styles.scores} aria-label="Scores">
          {view.sides.map((side) => (
            <li key={side.id} data-locked={view.locked.includes(side.id) || undefined}>
              <SideTag side={side} />
              {(view.phase === 'ready' || view.phase === 'reveal') && (
                <button
                  type="button"
                  aria-label={`Retirer un point à ${side.name}`}
                  disabled={side.score === 0}
                  onClick={() => void send(() => act('adjust', { side: side.id, delta: -1 }))}
                >
                  −
                </button>
              )}
              <strong>{side.score}</strong>
              {(view.phase === 'ready' || view.phase === 'reveal') && (
                <button
                  type="button"
                  aria-label={`Ajouter un point à ${side.name}`}
                  onClick={() => void send(() => act('adjust', { side: side.id, delta: 1 }))}
                >
                  +
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <button
        type="button"
        className={`btn btn-small ${styles.endGame}`}
        onClick={() => setEnding(true)}
      >
        Finir maintenant
      </button>
      {ending && (
        <ConfirmDialog
          title="Finir la partie ?"
          message="Les morceaux restants ne seront pas joués, et le podium s'affiche tout de suite."
          confirmLabel="Voir le podium"
          onConfirm={() => {
            setEnding(false);
            void send(() => act('finish', {}));
          }}
          onCancel={() => setEnding(false)}
        />
      )}
    </div>
  );
}
