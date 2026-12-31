import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { music } from './music.ts';
import styles from './blind-test.module.css';

const SIZE = 720;
const BARS = 72;
const DISC = 236;
const BAR_START = 252;
const BAR_LENGTH = 100;
/** 33 turns a minute. */
const TURN_PER_MS = (33.3 / 60_000) * 2 * Math.PI;

/** The record itself, drawn once and only turned afterwards. */
function drawDisc(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = DISC * 2;
  const context = canvas.getContext('2d')!;
  context.translate(DISC, DISC);
  const disc = (radius: number, fill: string | CanvasGradient) => {
    context.beginPath();
    context.arc(0, 0, radius, 0, 2 * Math.PI);
    context.fillStyle = fill;
    context.fill();
  };
  disc(DISC, '#0d0710');
  context.lineWidth = 1;
  for (let radius = 112; radius < DISC - 6; radius += 4) {
    context.beginPath();
    context.arc(0, 0, radius, 0, 2 * Math.PI);
    context.strokeStyle = `rgb(255 240 220 / ${radius % 28 === 0 ? 14 : 5}%)`;
    context.stroke();
  }
  // Two reflections, which make the rotation visible.
  const shine = context.createConicGradient(0.5, 0, 0);
  for (const [at, alpha] of [
    [0, 0],
    [0.06, 0.16],
    [0.12, 0],
    [0.5, 0],
    [0.56, 0.16],
    [0.62, 0],
    [1, 0],
  ] as const) {
    shine.addColorStop(at, `rgb(255 225 190 / ${alpha})`);
  }
  disc(DISC - 4, shine);
  return canvas;
}

/** A record that turns with the music, its spectrum around it, and something in the middle. */
export function Record({ children }: { children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const disc = drawDisc();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const spectrum = new Uint8Array(256);
    const heights = new Float32Array(BARS);
    const sun = context.createRadialGradient(0, 0, BAR_START, 0, 0, BAR_START + BAR_LENGTH);
    sun.addColorStop(0, '#ff6f61');
    sun.addColorStop(0.5, '#ffb347');
    sun.addColorStop(1, '#fff0a0');
    let angle = 0;
    let before = performance.now();
    let frame = 0;
    let drawn = false;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const elapsed = Math.min(100, now - before);
      before = now;
      if (music.playing) music.spectrum(spectrum);
      else spectrum.fill(0);
      let highest = 0;
      for (let i = 0; i < BARS; i++) {
        // Mirrored, low notes at the bottom; the ear hears pitch on a logarithmic scale.
        const place = Math.abs(i - BARS / 2) / (BARS / 2);
        const value = spectrum[Math.round(2 * 60 ** (1 - place) - 1)]! / 255;
        const height = heights[i]! + (value * value - heights[i]!) * Math.min(1, elapsed / 70);
        heights[i] = height;
        highest = Math.max(highest, height);
      }
      // Nothing moves any more: the last picture stays.
      if (!music.playing && highest < 0.005 && drawn) return;
      drawn = true;
      if (music.playing && !still) angle += elapsed * TURN_PER_MS;

      context.setTransform(1, 0, 0, 1, SIZE / 2, SIZE / 2);
      context.clearRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
      context.strokeStyle = sun;
      context.lineWidth = 9;
      context.lineCap = 'round';
      context.beginPath();
      for (let i = 0; i < BARS; i++) {
        const direction = ((i + 0.5) / BARS) * 2 * Math.PI + Math.PI / 2;
        const end = BAR_START + 2 + heights[i]! * BAR_LENGTH;
        const x = Math.cos(direction);
        const y = -Math.sin(direction);
        context.moveTo(x * BAR_START, y * BAR_START);
        context.lineTo(x * end, y * end);
      }
      context.stroke();
      context.rotate(angle);
      context.drawImage(disc, -DISC, -DISC);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className={styles.record}>
      <canvas ref={canvas} width={SIZE} height={SIZE} aria-hidden="true" />
      <div className={styles.recordLabel}>{children}</div>
    </div>
  );
}
