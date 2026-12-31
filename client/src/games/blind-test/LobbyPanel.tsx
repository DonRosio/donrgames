import type { GameInfo } from '@mini-jeux/shared';
import { QrCode } from './QrCode.tsx';
import styles from './blind-test.module.css';

/** Under the lobby columns: how to join with a phone, and who does what. */
export function LobbyPanel({ info }: { info: GameInfo }) {
  const code = location.pathname.split('/').at(-1) ?? '';
  return (
    <section className={`card ${styles.lobby}`}>
      <div className={styles.join}>
        <QrCode text={`${location.origin}/join/${code}`} className={styles.qr} />
        <p>Filme ce code avec ton téléphone pour rejoindre.</p>
      </div>
      <div className={styles.guide}>
        <p className="muted">{info.meta.description}</p>
        <ol>
          <li>
            <strong>Le présentateur</strong> crée la partie sur son téléphone : ce sera sa
            télécommande. Il y voit les réponses.
          </li>
          <li>
            <strong>Les joueurs</strong> rejoignent avec leur téléphone : ce sera leur buzzer.
          </li>
          <li>
            <strong>Le PC branché à la télé</strong> rejoint comme un joueur. Une fois la partie
            lancée, le présentateur le choisit comme écran : il affiche le jeu et joue la musique.
          </li>
        </ol>
      </div>
    </section>
  );
}
