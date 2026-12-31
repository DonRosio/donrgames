import { BuzzerScreen } from './BuzzerScreen.tsx';
import type { RoundProps } from './common.tsx';
import { RemoteScreen } from './RemoteScreen.tsx';
import { TvScreen } from './TvScreen.tsx';
import { useWakeLock } from './wake-lock.ts';

/** A track, from its preparation to its answer: each device has its own part. */
export function RoundScreen(props: RoundProps) {
  useWakeLock();
  switch (props.view.role) {
    case 'tv':
      return <TvScreen {...props} />;
    case 'presenter':
      return <RemoteScreen {...props} />;
    default:
      return <BuzzerScreen {...props} />;
  }
}
