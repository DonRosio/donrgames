import { useEffect } from 'react';

/** Keeps the screen on: a phone that falls asleep leaves the game. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const granted = await navigator.wakeLock.request('screen');
        if (gone) void granted.release();
        else lock = granted;
      } catch {
        // Refused (battery saver…): the phone keeps its usual behaviour.
      }
    };
    void request();
    // The browser releases it when the page is hidden.
    document.addEventListener('visibilitychange', request);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}
