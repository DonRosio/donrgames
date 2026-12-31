import { useEffect, useRef, useState } from 'react';
import type { Side } from '@mini-jeux/shared/games/blind-test';
import { resumeAudio } from '../../core/media/audio.ts';
import { Problem, SideTag, useSend } from './common.tsx';
import type { ScreenProps } from './common.tsx';
import { FolderButton } from './FolderButton.tsx';
import { announced, useTracks } from './library.ts';
import { sideOf, sideStyle, songs } from './look.ts';
import { toMessages } from './tracks.ts';
import { useWakeLock } from './wake-lock.ts';
import styles from './blind-test.module.css';

type Props = ScreenProps<'setup'>;

/** Before the first track: who is the television, who presents, the teams and the music. */
export function SetupScreen(props: Props) {
  useWakeLock();
  const { view } = props;
  if (view.role === 'tv') return <TelevisionSetup {...props} />;
  if (view.role === 'presenter') return <PresenterSetup {...props} />;
  return <PlayerSetup {...props} />;
}

function PlayerSetup({ view, me, act }: Props) {
  const { error, busy, send } = useSend(act);
  const tracks = useTracks();
  const mine = sideOf(view, me.id);
  // The television of the previous game takes its place again by itself, with its music.
  const back = tracks.size > 0 && view.tv === null;
  useEffect(() => {
    if (back) void act('role', { role: 'tv' });
  }, [back, act]);

  const become = (role: 'tv' | 'presenter') => {
    void resumeAudio().catch(() => {});
    void send(() => act('role', { role }));
  };

  return (
    <div className={`${styles.stage} ${styles.phone}`}>
      <div className={styles.setupHead}>
        <h1>Blind test</h1>
        <p>
          {view.presenter
            ? `${view.presenter.name} présente et lancera la première musique.`
            : 'Il manque un présentateur.'}
        </p>
      </div>

      {view.teams > 0 ? (
        <section className={styles.panel}>
          <h2>Choisis ton équipe</h2>
          <div className={styles.teamChoice} role="group" aria-label="Équipe">
            {view.sides.map((side, team) => (
              <button
                key={side.id}
                type="button"
                className={styles.teamButton}
                style={sideStyle(side)}
                aria-pressed={side.id === mine?.id}
                aria-label={side.name}
                onClick={() => void send(() => act('team', { team }))}
              >
                <strong>{side.name}</strong>
                <span>
                  {side.members.map((member) => member.nickname).join(', ') || 'Personne'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        mine && (
          <section className={styles.panel}>
            <p className={styles.yourColor} style={sideStyle(mine)}>
              <strong>{mine.name}</strong>
              <span>Voici ta couleur sur la télé.</span>
            </p>
          </section>
        )
      )}

      <section className={styles.panel}>
        <h2>Cet appareil n'est pas un buzzer ?</h2>
        <div className={styles.roleButtons}>
          <button
            type="button"
            className="btn"
            disabled={busy || view.tv !== null}
            onClick={() => become('tv')}
          >
            {view.tv ? 'La télé est déjà branchée' : 'C’est la télé'}
          </button>
          {!view.presenter && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => become('presenter')}
            >
              C'est le présentateur
            </button>
          )}
        </div>
      </section>
      <Problem text={error} />
    </div>
  );
}

function TelevisionSetup({ view, act }: Props) {
  const { error, send } = useSend(act);
  const tracks = useTracks();
  const known = view.categories.reduce((sum, category) => sum + category.count, 0);
  const sent = useRef<unknown>(null);
  const [sending, setSending] = useState<string | null>(null);

  // The list goes to the server as soon as a folder is chosen (or kept from the last game).
  useEffect(() => {
    if (tracks.size === 0 || sent.current === tracks) return;
    sent.current = tracks;
    void (async () => {
      for (const message of toMessages(announced(tracks))) {
        const result = await act('tracks', message);
        if (!result.ok) {
          setSending(result.message);
          return;
        }
      }
      setSending(null);
    })();
  }, [tracks, act]);

  return (
    <div className={`${styles.stage} ${styles.tvSetup}`}>
      <div className={styles.setupHead}>
        <h1>Blind test</h1>
        <p>
          {known === 0
            ? 'Cet écran est la télé. Choisis le dossier de musiques, il reste sur ce PC.'
            : view.presenter
              ? `${view.presenter.name} lance la première musique depuis son téléphone.`
              : 'Il manque un présentateur : quelqu’un doit prendre ce rôle sur son téléphone.'}
        </p>
      </div>

      <div className={styles.tvMusic}>
        {view.categories.length > 0 && (
          <ul className={styles.categories} aria-label="Musiques">
            {view.categories.map((category) => (
              <li key={category.name} data-off={!category.enabled || undefined}>
                <strong>{category.name}</strong>
                <span>{songs(category.count)}</span>
              </li>
            ))}
          </ul>
        )}
        <FolderButton primary={known === 0} />
      </div>

      <Sides sides={view.sides} teams={view.teams > 0} />
      <button
        type="button"
        className={`btn btn-small ${styles.leaveRole}`}
        onClick={() => void send(() => act('role', { role: 'player' }))}
      >
        Cet écran n'est pas la télé
      </button>
      <Problem text={error ?? sending} />
    </div>
  );
}

function PresenterSetup({ view, act }: Props) {
  const { error, busy, send } = useSend(act);
  const enabled = view.categories.filter((category) => category.enabled);
  const available = enabled.reduce((sum, category) => sum + category.count, 0);
  const fresh = enabled.reduce((sum, category) => sum + category.fresh, 0);
  const filled = view.sides.filter((side) => side.members.length > 0).length;
  const missing = !view.tv
    ? 'Sur le PC de la télé, appuie sur « C’est la télé ».'
    : view.categories.length === 0
      ? 'Sur la télé, choisis le dossier de musiques.'
      : available === 0
        ? 'Garde au moins une catégorie.'
        : filled === 0
          ? 'Il manque des joueurs.'
          : view.teams > 0 && filled < 2
            ? 'Il faut des joueurs dans au moins deux équipes.'
            : null;

  return (
    <div className={`${styles.stage} ${styles.phone}`}>
      <div className={styles.setupHead}>
        <h1>Tu présentes</h1>
        <p>Garde ton téléphone pour toi : les réponses s'afficheront ici.</p>
      </div>

      {view.categories.length > 0 && (
        <section className={styles.panel}>
          <h2>Musiques</h2>
          <div className={styles.toggles} role="group" aria-label="Catégories">
            {view.categories.map((category) => (
              <button
                key={category.name}
                type="button"
                aria-pressed={category.enabled}
                onClick={() =>
                  void send(() =>
                    act('category', { name: category.name, enabled: !category.enabled }),
                  )
                }
              >
                <strong>{category.name}</strong> {category.count}
              </button>
            ))}
          </div>
          <p className={styles.hint}>
            {songs(Math.min(view.wanted, available))} dans cette partie
            {fresh < available && `, ${fresh} sur ${available} pas encore entendus ce soir`}.
          </p>
        </section>
      )}

      <section className={styles.panel}>
        <h2>{view.teams > 0 ? 'Équipes' : 'Joueurs'}</h2>
        <Sides sides={view.sides} teams={view.teams > 0} />
        {view.teams > 0 && (
          <button
            type="button"
            className="btn btn-small"
            onClick={() => void send(() => act('shuffle', {}))}
          >
            Mélanger les équipes
          </button>
        )}
      </section>

      <div className={styles.bottom}>
        <Problem text={error} />
        {missing && <p className={styles.hint}>{missing}</p>}
        <button
          type="button"
          className={`btn btn-primary ${styles.big}`}
          disabled={missing !== null || busy}
          onClick={() => void send(() => act('start', {}))}
        >
          Commencer
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => void send(() => act('role', { role: 'player' }))}
        >
          Laisser quelqu'un d'autre présenter
        </button>
      </div>
    </div>
  );
}

function Sides({ sides, teams }: { sides: Side[]; teams: boolean }) {
  return (
    <ul className={styles.sides} aria-label={teams ? 'Équipes' : 'Joueurs'}>
      {sides.map((side) => (
        <li key={side.id}>
          <SideTag side={side} />
          {teams && (
            <span>{side.members.map((member) => member.nickname).join(', ') || 'Personne'}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
