import { speak, useHasVoice } from './speech.ts';
import styles from './among-legends.module.css';

/** Droïde: a button to hear the voice before the game, or why there will be none. */
export function VoiceCheck() {
  const hasVoice = useHasVoice();
  if (!hasVoice) {
    return (
      <p className={styles.hint}>
        Ce navigateur n’a aucune voix : les ordres s’afficheront sans être lus. Sous Linux, utilise
        Firefox, ou lance Chrome / Brave avec l’option <code>--enable-speech-dispatcher</code>.
      </p>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-small"
      onClick={() => speak('Unité droïde opérationnelle. En attente des ordres.')}
    >
      Tester la voix
    </button>
  );
}
