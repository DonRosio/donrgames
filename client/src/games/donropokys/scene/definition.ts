import type * as THREE from 'three';

// How fine the picture is: as fine as the computer allows, and never blurry with a graphics card.

/**
 * Pixels drawn per pixel of the page, from the finest to the lightest. Above 1 on an ordinary
 * screen, the picture is drawn larger than shown: finer texts and edges. Below 1 it is blurry:
 * only without a graphics card, where the game could not be played otherwise.
 */
const DEFINITIONS = [2, 1.5, 1.25, 1, 0.5] as const;
/** Rank of the ordinary definition: a pixel for a pixel. */
const ORDINARY = DEFINITIONS.indexOf(1);
/** Below this many images per second, for as long as this, the picture is made lighter. */
const SLOW = 42;
const SLOW_SECONDS = 2.4;
/** Below this, there is no graphics card at work: straight to the lightest picture. */
const HOPELESS = 8;
/** After this long without slowness, a finer picture gets another chance; then twice as long… */
const CALM_SECONDS = 25;
/** …but the way out of a blurry picture is short. */
const BLURRY_SECONDS = 5;
/** Time of the graphics card per image (ms) that leaves room for a finer picture. */
const ROOM = 5;

/** Side of the shadow picture on the slowest machines. */
const LIGHT_SHADOWS = 1024;

/** Finds the finest picture that this computer draws smoothly. */
export class Definition {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #gl: WebGL2RenderingContext;
  /** Measures the time of the graphics card; not every browser gives it. */
  readonly #timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  #query: WebGLQuery | null = null;
  #waiting = false;
  #level: number;
  /** Levels finer than this one proved too slow. */
  #finest = 0;
  #slow = 0;
  /** Late images since the last time the pace was right. */
  #late = 0;
  #calm = 0;
  #patience = CALM_SECONDS;
  #costs: number[] = [];
  readonly #sun: THREE.DirectionalLight;

  constructor(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, small: boolean) {
    this.#renderer = renderer;
    this.#sun = sun;
    this.#gl = renderer.getContext() as WebGL2RenderingContext;
    this.#timer = this.#gl.getExtension('EXT_disjoint_timer_query_webgl2') as never;
    // Starts from what the screen can show.
    const wanted = Math.max(1, Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    this.#level = DEFINITIONS.findIndex((pixels) => pixels <= wanted);
    this.#apply();
  }

  #apply(): void {
    this.#renderer.setPixelRatio(DEFINITIONS[this.#level]!);
    this.#slow = this.#late = this.#calm = 0;
    this.#costs = [];
  }

  /** Draws, and learns from it. `elapsed`: seconds since the last image, null after a pause. */
  measure(elapsed: number | null, draw: () => void): void {
    // First: changing the size of the picture erases it.
    if (this.#timer !== null && this.#waiting) this.#read(this.#timer);
    // A long time may only be a page coming back from the background: it counts, but not for much.
    if (elapsed !== null) this.#watch(Math.min(elapsed, 0.5));
    const gl = this.#gl;
    const timer = this.#waiting || this.#level <= this.#finest ? null : this.#timer;
    if (timer === null) return draw();
    this.#query ??= gl.createQuery();
    gl.beginQuery(timer.TIME_ELAPSED_EXT, this.#query!);
    draw();
    gl.endQuery(timer.TIME_ELAPSED_EXT);
    this.#waiting = true;
  }

  #watch(elapsed: number): void {
    // Loading and compiling slow every machine down for a moment: only a lasting slowness counts.
    const blurry = this.#level > ORDINARY;
    const late = elapsed > 1 / (blurry ? HOPELESS * 2 : SLOW);
    this.#slow = Math.max(0, this.#slow + (late ? elapsed : -elapsed));
    this.#late = this.#slow === 0 ? 0 : this.#late + 1;
    this.#calm = late && this.#slow > 0.5 ? 0 : this.#calm + elapsed;
    const patience = blurry ? BLURRY_SECONDS : this.#patience;
    if (this.#calm > patience && this.#level === this.#finest && this.#level > 0) {
      // Another program may have been using the graphics card.
      this.#finest--;
      this.#calm = 0;
      this.#patience *= 2;
      if (blurry) this.#change(this.#level - 1);
      return;
    }
    if (this.#slow < SLOW_SECONDS) return;
    const lightest = DEFINITIONS.length - 1;
    const hopeless = this.#late < SLOW_SECONDS * HOPELESS;
    if (hopeless || this.#level >= ORDINARY) this.#lightenShadows();
    // Never below the ordinary definition when a graphics card is at work, however slow.
    const next = hopeless ? lightest : Math.min(this.#level + 1, ORDINARY);
    this.#slow = this.#late = 0;
    if (next <= this.#level) return;
    this.#finest = next;
    this.#change(next);
  }

  /** Coarser shadows. Without any, every material would be compiled again: a long freeze. */
  #lightenShadows(): void {
    const { shadow } = this.#sun;
    if (shadow.mapSize.width <= LIGHT_SHADOWS) return;
    shadow.mapSize.setScalar(LIGHT_SHADOWS);
    shadow.map?.dispose();
    shadow.map = null;
    this.#renderer.shadowMap.needsUpdate = true;
  }

  #change(level: number): void {
    this.#level = level;
    this.#apply();
  }

  #read(timer: { GPU_DISJOINT_EXT: number }): void {
    const gl = this.#gl;
    if (gl.getQueryParameter(this.#query!, gl.QUERY_RESULT_AVAILABLE) !== true) return;
    this.#waiting = false;
    if (gl.getParameter(timer.GPU_DISJOINT_EXT) === true) return;
    this.#costs.push((gl.getQueryParameter(this.#query!, gl.QUERY_RESULT) as number) / 1e6);
    if (this.#costs.length < 40) return;
    const usual = this.#costs.toSorted((a, b) => a - b)[30]!;
    this.#costs = [];
    const finer = DEFINITIONS[this.#level - 1];
    // Twice as many pixels cost about twice as much.
    if (finer === undefined || usual * (finer / DEFINITIONS[this.#level]!) ** 2 > ROOM) return;
    this.#change(this.#level - 1);
  }
}
