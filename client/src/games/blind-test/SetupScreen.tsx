import { useEffect } from 'react';
import type { Side } from '@mini-jeux/shared/games/blind-test';
import { useAudible } from './audible.ts';
import { FullScreen, Problem, SideTag, SoundButton, useSend } from './common.tsx';
import type { ScreenProps } from './common.tsx';
import { sideOf, sideStyle, songs } from './look.ts';
import { useWakeLock } from './wake-lock.ts';
import styles from './blind-test.module.css';

type Props = ScreenProps<'setup'>;

/** The television of the previous game, on the phone that chose it: it is chosen again. */
let lastTv: string | null = null;

/** Before the first track: the presenter chooses the television, the players their team. */
export function SetupScreen(props: Props) {
  useWakeLock();
  const { view } = props;
  if (view.role === 'tv') return <TelevisionSetup {...props} />;
  if (view.role === 'presenter') return <PresenterSetup {...props} />;
  return <PlayerSetup {...props} />;
}

function PlayerSetup({ view, me, act }: Props) {
  const { error, busy, send } = useSend(act);
  const mine = sideOf(view, me.id);

  return (
    <div className={`${styles.stage} ${styles.phone}`}>
      <div className={styles.setupHead}>
        <h1>Blind test</h1>
        <p>
          {!view.presenter
            ? 'Le présentateur est parti : quelqu’un doit prendre sa place.'
            : view.tv
              ? `${view.presenter.name} présente et lancera la première musique.`
              : `${view.presenter.name} présente et choisit l’écran de la télé.`}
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

      {!view.presenter && (
        <button
          type="button"
          className={`btn ${styles.wide}`}
          disabled={busy}
          onClick={() => void send(() => act('present', {}))}
        >
          Je présente
        </button>
      )}
      <Problem text={error} />
    </div>
  );
}

function TelevisionSetup({ view }: Props) {
  const audible = useAudible();
  return (
    <div className={`${styles.stage} ${styles.tvSetup}`}>
      <div className={styles.setupHead}>
        <h1>Blind test</h1>
        <p>
          {view.presenter
            ? `${view.presenter.name} lance la première musique depuis son téléphone.`
            : 'Il manque un présentateur : quelqu’un doit prendre sa place sur son téléphone.'}
        </p>
      </div>
      <Sides sides={view.sides} teams={view.teams > 0} />
      <div className={styles.tvReady}>
        {audible === false && <SoundButton />}
        <FullScreen />
      </div>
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
    ? 'Choisis l’écran de la télé.'
    : available === 0
      ? 'Garde au moins une catégorie.'
      : filled === 0
        ? 'Il manque des joueurs.'
        : view.teams > 0 && filled < 2
          ? 'Il faut des joueurs dans au moins deux équipes.'
          : null;

  // Next game of the evening: the same screen, without asking again.
  const same = view.devices.some((device) => device.id === lastTv) ? lastTv : null;
  const again = view.tv === null && same !== null;
  useEffect(() => {
    if (!again) return;
    lastTv = null;
    void act('tv', { player: same });
  }, [again, same, act]);
  const chosen = view.tv?.id ?? null;
  useEffect(() => {
    if (chosen !== null) lastTv = chosen;
  }, [chosen]);

  return (
    <div className={`${styles.stage} ${styles.phone}`}>
      <div className={styles.setupHead}>
        <h1>Tu présentes</h1>
        <p>Garde ton téléphone pour toi : les réponses s'afficheront ici.</p>
      </div>

      <section className={styles.panel}>
        <h2>Qui est la télé ?</h2>
        <div className={styles.toggles} role="group" aria-label="Télé">
          {view.devices.map((device) => (
            <button
              key={device.id}
              type="button"
              aria-pressed={device.id === chosen}
              disabled={busy}
              onClick={() => void send(() => act('tv', { player: device.id }))}
            >
              <strong>{device.nickname}</strong>
            </button>
          ))}
        </div>
        <p className={styles.hint}>
          {view.tv
            ? `${view.tv.name} affiche le jeu et joue la musique, sans jouer.`
            : 'Choisis le PC branché à la télé : il ne jouera pas.'}
        </p>
      </section>

      <section className={styles.panel}>
        <h2>Musiques</h2>
        <div
          className={`${styles.toggles} ${styles.categoryToggles}`}
          role="group"
          aria-label="Catégories"
        >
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
          {fresh < available && `, ${fresh} sur ${available} pas encore entendus ce soir`}. Toi seul
          vois les catégories.
        </p>
      </section>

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
