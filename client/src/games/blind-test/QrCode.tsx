import { useMemo } from 'react';
import { qrCode } from './qr.ts';

const MARGIN = 4;

/** The code as one drawing, dark on light whatever the page: that is what phones expect. */
export function QrCode({ text, className }: { text: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const rows = qrCode(text);
    const squares = rows.flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x + MARGIN} ${y + MARGIN}h1v1h-1z` : '')),
    );
    return { size: rows.length + 2 * MARGIN, path: squares.join('') };
  }, [text]);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code pour rejoindre la partie"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#150c18" />
    </svg>
  );
}
