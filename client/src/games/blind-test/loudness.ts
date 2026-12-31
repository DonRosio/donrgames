/** Level every track is brought to (mean power, full scale = 1): about -18 dB. */
const TARGET = 0.125;
/** Quieter blocks (silence, fades) do not count: about -50 dB. */
const GATE = 0.003;
const BLOCK_SECONDS = 0.4;

/**
 * Gain that brings an extract to the common level, so that nobody has to reach for the remote
 * control between two tracks. Bounded: an old recording is not blown up into noise.
 */
export function levelGain(
  channels: readonly Float32Array[],
  sampleRate: number,
  fromSeconds: number,
  toSeconds: number,
): number {
  const block = Math.max(1, Math.round(sampleRate * BLOCK_SECONDS));
  const length = channels[0]?.length ?? 0;
  const end = Math.min(length, Math.round(toSeconds * sampleRate));
  let power = 0;
  let blocks = 0;
  for (let at = Math.round(fromSeconds * sampleRate); at + block <= end; at += block) {
    let sum = 0;
    for (const samples of channels) {
      for (let i = at; i < at + block; i++) sum += samples[i]! * samples[i]!;
    }
    const mean = sum / (block * channels.length);
    if (mean < GATE * GATE) continue;
    power += mean;
    blocks++;
  }
  if (blocks === 0) return 1;
  return Math.min(3, Math.max(0.15, TARGET / Math.sqrt(power / blocks)));
}
