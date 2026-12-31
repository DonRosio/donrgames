import { useEffect, useState, useSyncExternalStore } from 'react';
import { audioContext, resumeAudio } from '../../core/media/audio.ts';

/** Time left to the browser to start the sound by itself, before asking for a click. */
const SETTLE_MS = 600;

const subscribe = (listener: () => void) => {
  const context = audioContext();
  context.addEventListener('statechange', listener);
  return () => context.removeEventListener('statechange', listener);
};
const running = () => audioContext().state === 'running';

/**
 * Whether this page may make sound (television only): true, false when the browser wants a click
 * first (page reloaded), null while it is not known yet.
 */
export function useAudible(): boolean | null {
  const audible = useSyncExternalStore(subscribe, running);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    void resumeAudio().catch(() => {});
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  return audible ? true : settled ? false : null;
}
