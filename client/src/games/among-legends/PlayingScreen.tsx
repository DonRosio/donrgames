import { useEffect, useRef, useState } from 'react';
import { ROLES } from '@mini-jeux/shared/games/among-legends-roles';
import { playAlarm } from '../../core/media/alarm.ts';
import { useServerNow } from '../../core/session/context.ts';
import { ConfirmDialog } from '../../core/ui/ConfirmDialog.tsx';
import { RoleCard, formatClock } from './common.tsx';
import type { ScreenProps } from './common.tsx';
import { speak, useHasVoice } from './speech.ts';
import { VoiceCheck } from './VoiceCheck.tsx';
import styles from './among-legends.module.css';

/** How long the banner of the last alert stays on screen. */
const BANNER_MS = 60_000;
/** The order is read once the alarm (about 2.4 s) is over. */
const AFTER_ALARM_MS = 2_600;

/**
 * Rings when the server raises a new alert for this player. The alert present when the screen
 * appears (page reloaded) does not ring again.
 */
function useAlarm(seq: number | undefined): boolean {
  const seen = useRef(seq ?? 0);
  const [recent, setRecent] = useState(false);
  useEffect(() => {
    if (seq === undefined || seq <= seen.current) return;
    seen.current = seq;
    playAlarm();
    setRecent(true);
    const timer = setTimeout(() => setRecent(false), BANNER_MS);
    return () => clearTimeout(timer);
  }, [seq]);
  return recent;
}

/**
 * Reads aloud every new order of the Droïde, after the alarm. The orders already there when the
 * screen appears (page reloaded) are not read again.
 */
function useSpokenOrders(orders: readonly string[] | undefined): void {
  const heard = useRef(orders?.length ?? 0);
  const count = orders?.length ?? 0;
  const last = orders?.at(-1);
  useEffect(() => {
    if (last === undefined || count <= heard.current) return;
    heard.current = count;
    const timer = setTimeout(() => speak(last), AFTER_ALARM_MS);
    return () => clearTimeout(timer);
  }, [count, last]);
}

export function PlayingScreen({ view, isHost, act }: ScreenProps<'playing'>) {
  const now = useServerNow(1000);
  const recent = useAlarm(view.alert?.seq);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const revealed = view.chameleon?.role ?? null;
  useSpokenOrders(view.droid?.orders);
  const hasVoice = useHasVoice();
  const orders = view.droid?.orders ?? [];
  const order = orders.at(-1);

  const end = async () => {
    setConfirming(false);
    const result = await act('end', {});
    setError(result.ok ? null : result.message);
  };

  return (
    <section className={styles.screen}>
      <div className={styles.clock} role="timer" aria-label="Temps de jeu">
        {formatClock(now - view.startedAt)}
      </div>

      {view.twoFace && (
        <div
          className={`card ${styles.mode} ${view.twoFace.mode === 'ally' ? styles.ally : styles.foe} ${recent ? styles.flash : ''}`}
        >
          <p className={styles.modeLabel}>
            {view.twoFace.mode === 'ally' ? 'Mode Allié' : 'Mode Imposteur'}
          </p>
          <p className={styles.modeOrder}>
            {view.twoFace.mode === 'ally' ? 'Tu dois GAGNER' : 'Tu dois PERDRE'}
          </p>
          <p className="muted">
            Prochain changement dans {formatClock(view.twoFace.nextSwitchAt - now)}
          </p>
        </div>
      )}

      {view.chameleon && !revealed && (
        <p className={styles.notice}>
          Ton vrai rôle arrive à 15:00 de jeu, dans {formatClock(view.chameleon.revealAt - now)}.
        </p>
      )}
      {revealed && (
        <p className={`${styles.notice} ${recent && !view.twoFace ? styles.flash : ''}`}>
          Caméléon : ton vrai rôle est <strong>{ROLES[revealed].name}</strong>. Remplis sa mission
          pour gagner 1 point de plus.
        </p>
      )}

      {view.droid && (
        <div className={`card ${styles.droid} ${recent && order ? styles.flash : ''}`}>
          {order ? (
            <>
              <p className={styles.modeLabel}>Ordre n°{orders.length}</p>
              <p className={styles.droidOrder}>{order}</p>
              {hasVoice && (
                <button type="button" className="btn btn-small" onClick={() => speak(order)}>
                  Réécouter
                </button>
              )}
            </>
          ) : (
            <p className={styles.modeLabel}>Premier ordre dans 3 à 7 minutes</p>
          )}
          <p className="muted">Si tu es mort, exécute-le dès ta réapparition.</p>
          {!hasVoice && <VoiceCheck />}
          {orders.length > 1 && (
            <details className={styles.droidHistory}>
              <summary>Ordres précédents</summary>
              <ol>
                {orders.slice(0, -1).map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}

      <RoleCard role={revealed ?? view.role} compact />

      {isHost && (
        <div className={`card ${styles.hostPanel}`}>
          <p>À la fin de la partie de League of Legends :</p>
          <button
            type="button"
            className={`btn btn-primary ${styles.mainAction}`}
            onClick={() => setConfirming(true)}
          >
            La partie est terminée
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title="La partie est terminée ?"
          message="Le chrono s'arrête pour tout le monde. Chacun votera, et tu saisiras les statistiques de la partie."
          confirmLabel="Oui, terminée"
          onConfirm={() => void end()}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
