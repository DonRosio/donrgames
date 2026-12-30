import { ICONS } from './icons.ts';
import type { IconName } from './icons.ts';

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      {ICONS[name].map((shape) => (
        <path
          key={shape.d}
          d={shape.d}
          fill={'fill' in shape ? shape.fill : 'none'}
          stroke={'stroke' in shape ? shape.stroke : 'none'}
          strokeWidth={'width' in shape ? shape.width : 0}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
