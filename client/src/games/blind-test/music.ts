import { audioContext, resumeAudio } from '../../core/media/audio.ts';
import type { LocalTrack } from './library.ts';
import { levelGain } from './loudness.ts';

/** Larger files are played at their own level: measuring them would take too much memory. */
const MEASURE_MAX_BYTES = 30 * 1024 * 1024;
/** The level is worked out from this much of the extract, and waited for this long at most. */
const MEASURE_SECONDS = 90;
const MEASURE_WAIT_MS = 4_000;
const FADE_SECONDS = 0.12;
/** The fade, and a little more to be sure that it is over. */
const FADE_MS = FADE_SECONDS * 1000 + 30;
/** Beyond this gap (page reloaded…), the music jumps to the position given by the server. */
const DRIFT_SECONDS = 1.5;

interface Graph {
  level: GainNode;
  fade: GainNode;
  analyser: AnalyserNode;
}

async function measure(track: LocalTrack): Promise<number> {
  if (track.file.size > MEASURE_MAX_BYTES) return 1;
  try {
    // 8 kHz is enough for a level, and takes six times less memory.
    const context = new OfflineAudioContext(1, 1, 8_000);
    const buffer = await context.decodeAudioData(await track.file.arrayBuffer());
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      buffer.getChannelData(i),
    );
    const from = track.startMs / 1000;
    return levelGain(channels, buffer.sampleRate, from, from + MEASURE_SECONDS);
  } catch {
    return 1;
  }
}

/** Plays one track at a time on the television, from the file on its disk. */
class MusicPlayer {
  #element: HTMLAudioElement | null = null;
  #graph: Graph | null = null;
  #url: string | null = null;
  /** Number of the last call that changed the track: an older one still waiting gives up. */
  #turn = 0;
  #start = 0;
  #wanted = false;
  #pausing: ReturnType<typeof setTimeout> | undefined;

  /** Made at the first track: only the television needs it. */
  get #audio(): HTMLAudioElement {
    if (this.#element) return this.#element;
    const audio = new Audio();
    audio.preload = 'auto';
    // Shorter than the time it is listened to: it starts again.
    audio.addEventListener('ended', () => {
      audio.currentTime = this.#start;
      if (this.#wanted) void audio.play().catch(() => {});
    });
    this.#element = audio;
    return audio;
  }

  /** Gets a track ready to start at once; false when the browser cannot play it. */
  async load(track: LocalTrack): Promise<boolean> {
    const turn = ++this.#turn;
    if (this.#wanted) {
      this.hold();
      await new Promise((resolve) => setTimeout(resolve, FADE_MS));
      if (turn !== this.#turn) return false;
    }
    this.#release();
    this.#url = URL.createObjectURL(track.file);
    const playable = new Promise<boolean>((resolve) => {
      const settle = (result: boolean) => () => {
        this.#audio.removeEventListener('canplay', good);
        this.#audio.removeEventListener('error', bad);
        resolve(result);
      };
      const good = settle(true);
      const bad = settle(false);
      this.#audio.addEventListener('canplay', good);
      this.#audio.addEventListener('error', bad);
    });
    this.#audio.src = this.#url;
    this.#audio.load();
    const [ok, gain] = await Promise.all([
      playable,
      Promise.race([
        measure(track),
        new Promise<number>((resolve) => setTimeout(() => resolve(1), MEASURE_WAIT_MS)),
      ]),
    ]);
    if (turn !== this.#turn || !ok) return false;
    const { duration } = this.#audio;
    this.#start = track.startMs / 1000 < duration ? track.startMs / 1000 : 0;
    this.#audio.currentTime = this.#start;
    this.#nodes().level.gain.value = gain;
    return true;
  }

  /** Plays from this position of the extract (ms). False when the browser wants a click first. */
  async play(positionMs: number): Promise<boolean> {
    clearTimeout(this.#pausing);
    this.#wanted = true;
    const { fade } = this.#nodes();
    const length = this.#audio.duration - this.#start;
    const position = positionMs / 1000;
    const target =
      this.#start + (Number.isFinite(length) && length > 0 ? position % length : position);
    if (Math.abs(this.#audio.currentTime - target) > DRIFT_SECONDS) {
      this.#audio.currentTime = target;
    }
    this.#ramp(fade.gain, 1);
    try {
      // Without a click on the page, the context stays suspended without any error.
      void resumeAudio();
      await this.#audio.play();
      return audioContext().state === 'running' || (await this.#running());
    } catch {
      return !this.#wanted;
    }
  }

  /** Fades out, then stops where it is. */
  hold(): void {
    if (!this.#wanted) return;
    this.#wanted = false;
    this.#ramp(this.#nodes().fade.gain, 0);
    clearTimeout(this.#pausing);
    this.#pausing = setTimeout(() => this.#audio.pause(), FADE_MS);
  }

  /** Fades out and lets go of the track. */
  stop(): void {
    const turn = ++this.#turn;
    if (!this.#wanted) return this.#release();
    this.hold();
    setTimeout(() => {
      if (turn === this.#turn) this.#release();
    }, FADE_MS);
  }

  /** What is being heard, for the drawing around the record. */
  spectrum(into: Uint8Array<ArrayBuffer>): void {
    if (this.#graph) this.#graph.analyser.getByteFrequencyData(into);
  }

  get playing(): boolean {
    return this.#wanted && !this.#audio.paused;
  }

  #release(): void {
    clearTimeout(this.#pausing);
    this.#audio.pause();
    if (this.#url) {
      this.#audio.removeAttribute('src');
      URL.revokeObjectURL(this.#url);
      this.#url = null;
    }
  }

  #running(): Promise<boolean> {
    return new Promise((resolve) => {
      setTimeout(() => resolve(audioContext().state === 'running'), 300);
    });
  }

  #ramp(gain: AudioParam, value: number): void {
    const now = audioContext().currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(value, now + FADE_SECONDS);
  }

  #nodes(): Graph {
    if (this.#graph) return this.#graph;
    const context = audioContext();
    const level = context.createGain();
    const fade = context.createGain();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.75;
    // Safety net for the tracks whose level was raised.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    context
      .createMediaElementSource(this.#audio)
      .connect(level)
      .connect(fade)
      .connect(analyser)
      .connect(limiter)
      .connect(context.destination);
    this.#graph = { level, fade, analyser };
    return this.#graph;
  }
}

export const music = new MusicPlayer();
