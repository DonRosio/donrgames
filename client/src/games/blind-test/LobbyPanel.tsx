import type { GameInfo } from '@mini-jeux/shared';
import { QrCode } from './QrCode.tsx';
import styles from './blind-test.module.css';

/** Under the lobby columns: how to join with a phone, and what to prepare. */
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
            <strong>Le PC relié à la télé</strong> rejoint la partie comme un joueur, puis devient «
            la télé » une fois la partie lancée. C'est lui qui joue la musique.
          </li>
          <li>
            <strong>Les autres</strong> rejoignent avec leur téléphone : ce sera leur buzzer.
          </li>
        </ol>
        <details>
          <summary>Préparer les musiques</summary>
          <p>
            Un dossier sur le PC de la télé, avec un sous-dossier par catégorie. La réponse est dans
            le nom du fichier : <em>œuvre - titre</em>.
          </p>
          <pre>
            {[
              'Films/Interstellar - Cornfield Chase.mp3',
              'Animés/Naruto Shippuden - Blue Bird @45.mp3',
              'Jeux vidéo/Zelda Ocarina of Time - Lost Woods.mp3',
            ].join('\n')}
          </pre>
          <p>
            <code>@45</code> commence l'extrait à 45 secondes (<code>@1m20</code> marche aussi). Les
            fichiers restent sur le PC : seuls leurs noms sont envoyés.
          </p>
        </details>
      </div>
    </section>
  );
}
