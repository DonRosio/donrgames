import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BOARD_SIZE, HOTEL, isProperty } from '@mini-jeux/shared/games/donropokys-board';
import type { PublicBoard } from '@mini-jeux/shared/games/donropokys-board';
import type { Piece } from '@mini-jeux/shared/games/donropokys';
import { BOARD_FONT, DECK_COLORS, drawBoard } from './board-texture.ts';
import type { Box } from './layout.ts';
import {
  BAR_DEPTH,
  CELL_DEPTH,
  CELL_WIDTH,
  FRAME,
  HALF,
  deckBoxes,
  isCorner,
  pointOn,
  sideAngle,
  sideOf,
  spaceAt,
  tokenPoint,
} from './layout.ts';
import { createHotel, createHouse, createToken } from './models.ts';
import { DIE_SIZE, createDice } from './dice.ts';
import { billsFor, createBills } from './bills.ts';
import type { Bills } from './bills.ts';
import { throwDice } from './throw.ts';
import { paintIcon } from '../icons.ts';
import { addTerrace, disposeTree, frameMaterial, lightScene } from './surroundings.ts';

// The 3D scene: it draws and animates what it is told (director.ts), and knows no rule.

type Ease = (t: number) => number;
const easeOut: Ease = (t) => 1 - (1 - t) ** 3;
const easeInOut: Ease = (t) => t * t * (3 - 2 * t);
const bounce: Ease = (t) => {
  if (t < 0.55) return (t / 0.55) ** 2;
  if (t < 0.82) return 1 - 0.16 * (1 - ((t - 0.685) / 0.135) ** 2);
  return 1 - 0.04 * (1 - ((t - 0.91) / 0.09) ** 2);
};

/** Step of a pause: nothing moves. */
const STILL = () => {};

interface Tween {
  elapsed: number;
  duration: number;
  step: (t: number) => void;
  resolve: () => void;
}

export interface TokenInfo {
  id: string;
  seat: number;
  piece: Piece;
  color: string;
}

export interface DeedLook {
  color: string | null;
  houses: number;
  mortgaged: boolean;
}

interface Token {
  group: THREE.Group;
  piece: Piece;
  color: string;
  position: number;
  jailed: boolean;
  spot: number;
}

interface DeedPieces {
  look: DeedLook;
  plaque: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  veil: THREE.Mesh;
  buildings: THREE.Group[];
}

/** What the camera looks at: the whole board, the viewer's piece, or a space from above. */
type Shot = { kind: 'board' } | { kind: 'mine' } | { kind: 'above'; space: number };

/**
 * Pixels drawn per pixel of the page, from the finest to the lightest. Above 1 on an ordinary
 * screen, the picture is drawn larger than shown: finer texts and edges.
 */
const DEFINITIONS = [2, 1.5, 1.25, 1, 0.8, 0.5] as const;
/** Rank of the ordinary definition: a pixel for a pixel. */
const ORDINARY = DEFINITIONS.indexOf(1);
/** Below this many images per second, for as long as this, the picture is made lighter. */
const SLOW = 42;
const SLOW_SECONDS = 2.4;
/** The last steps make the picture blurry: they wait until it is really jerky. */
const VERY_SLOW = 20;
/** Below this, there is no graphics card at work: straight to the lightest picture. */
const HOPELESS = 8;
/** After this long without slowness, a finer picture gets another chance. */
const CALM_SECONDS = 25;
/** Time of the graphics card per image (ms) that leaves room for a finer picture. */
const ROOM = 5;

/** Side of the shadow picture on the slowest machines. */
const LIGHT_SHADOWS = 1024;

/** How far ahead of the viewer's piece the camera aims. */
const AHEAD = 6;

export class Stage {
  /** Multiplies the duration of every animation: the director shortens them to catch up. */
  pace = 1;
  onPick: (space: number | null) => void = () => {};
  /** A die hits the table, a token lands on a space. */
  onHit: (kind: 'die' | 'step') => void = () => {};

  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(38, 1, 0.5, 500);
  readonly #controls: OrbitControls;
  readonly #clock = new THREE.Timer();
  readonly #tweens = new Set<Tween>();
  readonly #tokens = new Map<string, Token>();
  readonly #deeds = new Map<number, DeedPieces>();
  readonly #dice: [THREE.Mesh, THREE.Mesh];
  readonly #halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly #outlines = new Map<number, THREE.Mesh>();
  readonly #outlineMaterial: THREE.MeshBasicMaterial;
  readonly #resizer: ResizeObserver;
  readonly #still: boolean;
  #current: string | null = null;
  #shot: Shot = { kind: 'mine' };
  /** Player looking at this stage. */
  readonly #me: string;
  /** The player took the camera: it stays where they put it until recentred. */
  #free = false;
  /** Where the camera goes: a point, and an angle and a distance around it. */
  #goal = { target: new THREE.Vector3(), orbit: new THREE.Spherical(), lens: 50 };
  #disposed = false;
  readonly #definition: Definition;
  readonly #bills: Bills;
  /** What stands in the way of the dice. */
  readonly #piles: readonly Box[];
  /** Something moved: the shadows must be drawn again. */
  #moved = true;
  /** When nothing but the halo moves, one image out of two is enough. */
  #skipped = false;
  /** The scene is painted, sent to the graphics card, and shown. */
  readonly ready: Promise<void>;
  /** The graphics card dropped the scene (driver restarted, memory exhausted…). */
  onLost: () => void = () => {};

  constructor(
    canvas: HTMLCanvasElement,
    board: PublicBoard,
    players: readonly TokenInfo[],
    me: string,
  ) {
    this.#me = me;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.#still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.#renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    canvas.addEventListener('webglcontextlost', this.#lost);
    this.#renderer.toneMapping = THREE.NeutralToneMapping;
    this.#renderer.toneMappingExposure = 0.92;
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = THREE.PCFShadowMap;
    this.#renderer.shadowMap.autoUpdate = false;

    const sun = lightScene(this.#scene, this.#renderer, small ? 1024 : 2048);
    this.#definition = new Definition(this.#renderer, sun, small);
    addTerrace(this.#scene);
    const painted = this.#addBoard(board, small ? 2048 : 4096);
    this.#piles = this.#addDecks(board.palette !== undefined);

    this.#dice = createDice();
    this.#dice.forEach((die, i) => {
      die.position.set(i === 0 ? -0.9 : 0.9, DIE_SIZE / 2, 0.6);
      this.#scene.add(die);
    });

    this.#halo = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, depthWrite: false }),
    );
    this.#scene.add(this.#halo);
    this.#outlineMaterial = new THREE.MeshBasicMaterial({
      color: '#fff2b0',
      transparent: true,
      depthWrite: false,
      opacity: 0.4,
    });

    for (const { id, seat, piece, color } of players) {
      const group = new THREE.Group().add(createToken(piece, color));
      this.#scene.add(group);
      this.#tokens.set(id, { group, piece, color, position: 0, jailed: false, spot: seat });
    }

    this.#bills = createBills(board.title.toUpperCase());
    this.#scene.add(...this.#bills.values());

    this.#controls = new OrbitControls(this.#camera, canvas);
    Object.assign(this.#controls, {
      enableDamping: true,
      minDistance: 7,
      maxDistance: 48,
      maxPolarAngle: Math.PI * 0.49,
      enablePan: false,
    });
    this.#controls.addEventListener('start', () => (this.#free = true));
    this.#listenToClicks(canvas);

    this.#resizer = new ResizeObserver(() => this.#resize());
    this.#resizer.observe(canvas.parentElement!);
    this.#resize();
    this.#aim();
    // Arrives from low over the table, the city in sight.
    const { target } = this.#goal;
    this.#controls.target.set(0, 3, 0);
    this.#camera.position.set(9, 6, 30);
    if (this.#still) this.#camera.position.setFromSpherical(this.#goal.orbit).add(target);
    this.ready = painted.then(async () => {
      if (this.#disposed) return;
      // Everything is sent to the graphics card before the first image, not during the game.
      const samples = new THREE.Group().add(createHouse(), createHotel(), new THREE.Sprite());
      this.#scene.add(samples);
      await this.#renderer.compileAsync(this.#scene, this.#camera);
      if (this.#disposed) return;
      this.#rehearse();
      samples.removeFromParent();
      this.#renderer.setAnimationLoop((time) => this.#frame(time));
    });
  }

  /**
   * Draws everything once, hidden or out of sight included, on a few pixels: many drivers only
   * finish their work when a thing is drawn, which would freeze the picture in the middle of a turn.
   */
  #rehearse(): void {
    const changed: [THREE.Object3D, visible: boolean, culled: boolean][] = [];
    this.#scene.traverse((object) => {
      changed.push([object, object.visible, object.frustumCulled]);
      object.visible = true;
      object.frustumCulled = false;
    });
    const viewport = this.#renderer.getViewport(new THREE.Vector4());
    this.#renderer.setViewport(0, 0, 8, 8);
    this.#renderer.shadowMap.needsUpdate = true;
    this.#renderer.render(this.#scene, this.#camera);
    this.#renderer.setViewport(viewport);
    for (const [object, visible, culled] of changed)
      Object.assign(object, { visible, frustumCulled: culled });
  }

  readonly #lost = () => {
    this.#renderer.setAnimationLoop(null);
    this.onLost();
  };

  dispose(): void {
    this.#disposed = true;
    this.#renderer.domElement.removeEventListener('webglcontextlost', this.#lost);
    this.#renderer.setAnimationLoop(null);
    this.#resizer.disconnect();
    this.#controls.dispose();
    for (const tween of this.#tweens) tween.resolve();
    this.#tweens.clear();
    disposeTree(this.#scene);
    this.#scene.environment?.dispose();
    this.#renderer.dispose();
  }

  // ---------------------------------------------------------------- camera

  /** The player whose turn it is: a halo marks their piece. */
  setCurrent(id: string | null): void {
    this.#current = id;
  }

  /** Back to the viewer's piece, in the middle of the picture. */
  watchMine(): void {
    this.#film({ kind: 'mine' });
  }

  watchBoard(): void {
    this.#film({ kind: 'board' });
  }

  /** From above, over a space. */
  watchSpace(space: number): void {
    this.#film({ kind: 'above', space });
  }

  #film(shot: Shot): void {
    this.#shot = shot;
    this.#free = false;
    this.#aim();
  }

  #aim(): void {
    const goal = this.#goal;
    const { target, orbit } = goal;
    // A narrow window needs to step back to keep the same width of the board.
    const back = Math.max(1, 1.35 / this.#camera.aspect);
    if (this.#shot.kind === 'above') {
      const { x, z } = pointOn(this.#shot.space);
      target.set(x, 0, z);
      // Not quite vertical: straight down, the camera would not know which way is up.
      orbit.set(19 * back, 0.02, 0);
      goal.lens = 38;
      return;
    }
    // Wide lens, low over the table: the board in front, the city behind it.
    goal.lens = 62;
    const mine = this.#tokens.get(this.#me);
    if (this.#shot.kind === 'board' || !mine?.group.visible) {
      target.set(0, 0, -0.4);
      orbit.set(27.5 * back, 1.0, 0);
      return;
    }
    // Aims ahead of the piece, toward the middle of the board.
    const angle = sideAngle(sideOf(mine.position));
    const { x, z } = mine.group.position;
    target.set(x - Math.sin(angle) * AHEAD, 0.4, z - Math.cos(angle) * AHEAD);
    orbit.set(17 * back, 0.98, angle);
  }

  /** Turns around the target rather than cutting through the board. */
  #follow(delta: number): void {
    const { target, orbit } = this.#goal;
    const now = this.#controls.target;
    const offset = this.#camera.position.clone().sub(now);
    const place = new THREE.Spherical().setFromVector3(offset);
    const slow = 1 - Math.exp(-delta * 2.8);
    const turn = orbit.theta - place.theta;
    place.theta += Math.atan2(Math.sin(turn), Math.cos(turn)) * slow;
    place.phi += (orbit.phi - place.phi) * slow;
    place.radius += (orbit.radius - place.radius) * slow;
    place.makeSafe();
    now.lerp(target, 1 - Math.exp(-delta * 4));
    this.#camera.position.setFromSpherical(place).add(now);
    if (Math.abs(this.#camera.fov - this.#goal.lens) < 0.01) return;
    this.#camera.fov += (this.#goal.lens - this.#camera.fov) * slow;
    this.#camera.updateProjectionMatrix();
  }

  #resize(): void {
    const parent = this.#renderer.domElement.parentElement;
    if (!parent) return;
    const { clientWidth: width, clientHeight: height } = parent;
    if (width === 0 || height === 0) return;
    this.#renderer.setSize(width, height, false);
    this.#moved = true;
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#aim();
  }

  #frame(time: number): void {
    this.#clock.update(time);
    const elapsed = this.#clock.getDelta();
    // Slow machines keep the real pace; a page coming back from the background does not jump.
    const delta = Math.min(elapsed, 0.6);
    for (const tween of this.#tweens) {
      if (tween.step !== STILL) this.#moved = true;
      tween.elapsed += (delta * 1000) / this.pace;
      const t = Math.min(1, tween.elapsed / tween.duration);
      tween.step(t);
      if (t < 1) continue;
      this.#tweens.delete(tween);
      tween.resolve();
    }
    if (this.#shot.kind === 'mine') this.#aim();
    const before = this.#camera.position.clone();
    if (!this.#free) this.#follow(delta);
    this.#controls.update();

    const busy = this.#moved || before.distanceToSquared(this.#camera.position) > 1e-6;
    this.#skipped = !busy && !this.#skipped;
    if (this.#skipped) return;

    const pulse = 0.5 + 0.5 * Math.sin(time / 260);
    const token = this.#current === null ? undefined : this.#tokens.get(this.#current);
    this.#halo.visible = token?.group.visible ?? false;
    if (token) this.#halo.position.set(token.group.position.x, 0.03, token.group.position.z);
    this.#halo.scale.setScalar(1 + pulse * 0.18);
    this.#halo.material.opacity = 0.9 - pulse * 0.45;
    this.#outlineMaterial.opacity = 0.22 + pulse * 0.28;
    this.#renderer.shadowMap.needsUpdate = this.#moved;
    this.#moved = false;
    this.#definition.measure(busy ? elapsed : null, () =>
      this.#renderer.render(this.#scene, this.#camera),
    );
  }

  #tween(duration: number, step: (t: number) => void): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    return new Promise((resolve) => {
      this.#tweens.add({ elapsed: 0, duration: Math.max(1, duration), step, resolve });
    });
  }

  wait(ms: number): Promise<void> {
    return this.#tween(ms, STILL);
  }

  // ---------------------------------------------------------------- picking a space

  #listenToClicks(canvas: HTMLCanvasElement): void {
    let down = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', (event) => {
      down = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointerup', (event) => {
      // A drag turns the camera.
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
      const bounds = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
          1 - ((event.clientY - bounds.top) / bounds.height) * 2,
        ),
        this.#camera,
      );
      const hit = ray.ray.intersectPlane(
        new THREE.Plane(new THREE.Vector3(0, 1, 0)),
        new THREE.Vector3(),
      );
      this.onPick(hit && spaceAt(hit));
    });
  }

  /** Makes these spaces glow (what the player may choose). */
  highlight(spaces: readonly number[]): void {
    for (const [index, outline] of this.#outlines) {
      if (spaces.includes(index)) continue;
      outline.removeFromParent();
      outline.geometry.dispose();
      this.#outlines.delete(index);
    }
    for (const index of spaces) {
      if (this.#outlines.has(index)) continue;
      const width = isCorner(index) ? CELL_DEPTH : CELL_WIDTH;
      const geometry = new THREE.PlaneGeometry(width, CELL_DEPTH).rotateX(-Math.PI / 2);
      const outline = new THREE.Mesh(geometry, this.#outlineMaterial);
      this.#place(outline, index, 0.02);
      this.#outlines.set(index, outline);
    }
  }

  // ---------------------------------------------------------------- the board

  #addBoard(board: PublicBoard, size: number): Promise<void> {
    const print = new THREE.MeshStandardMaterial({ roughness: 0.62 });
    const painted = drawBoard(board, size).then(({ color, shine }) => {
      if (this.#disposed) return;
      const anisotropy = this.#renderer.capabilities.getMaxAnisotropy();
      const map = new THREE.CanvasTexture(color);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;
      print.map = map;
      if (shine) {
        const gilding = new THREE.CanvasTexture(shine);
        gilding.anisotropy = anisotropy;
        print.roughnessMap = print.metalnessMap = gilding;
        print.roughness = print.metalness = 1;
        this.#send(gilding, shine);
      }
      this.#send(map, color);
    });
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(2 * HALF, 2 * HALF).rotateX(-Math.PI / 2),
      print,
    );
    top.receiveShadow = true;

    // Frame: a square with rounded edges, slightly under the print.
    const outer = HALF + FRAME;
    const outline = new THREE.Shape();
    const r = 0.7;
    outline.moveTo(-outer + r, -outer);
    outline.lineTo(outer - r, -outer);
    outline.quadraticCurveTo(outer, -outer, outer, -outer + r);
    outline.lineTo(outer, outer - r);
    outline.quadraticCurveTo(outer, outer, outer - r, outer);
    outline.lineTo(-outer + r, outer);
    outline.quadraticCurveTo(-outer, outer, -outer, outer - r);
    outline.lineTo(-outer, -outer + r);
    outline.quadraticCurveTo(-outer, -outer, -outer + r, -outer);
    const frame = new THREE.Mesh(
      new THREE.ExtrudeGeometry(outline, {
        depth: 0.5,
        bevelSize: 0.12,
        bevelThickness: 0.12,
        bevelSegments: 5,
      }).rotateX(-Math.PI / 2),
      frameMaterial(),
    );
    frame.position.y = -0.64;
    frame.castShadow = frame.receiveShadow = true;
    this.#scene.add(top, frame);

    const veil = new THREE.MeshBasicMaterial({
      map: mortgageTexture(),
      transparent: true,
      depthWrite: false,
    });
    for (let index = 0; index < BOARD_SIZE; index++) {
      if (!isProperty(board.spaces[index])) continue;
      const plaque = new THREE.Mesh(
        new THREE.BoxGeometry(1.62, 0.12, 0.42),
        new THREE.MeshStandardMaterial({ roughness: 0.2 }),
      );
      plaque.castShadow = true;
      plaque.visible = false;
      const cover = new THREE.Mesh(
        new THREE.PlaneGeometry(CELL_WIDTH, CELL_DEPTH).rotateX(-Math.PI / 2),
        veil,
      );
      cover.visible = false;
      this.#place(plaque, index, 0.04, 0, CELL_DEPTH / 2 + FRAME / 2);
      this.#place(cover, index, 0.012);
      this.#deeds.set(index, {
        look: { color: null, houses: 0, mortgaged: false },
        plaque,
        veil: cover,
        buildings: [],
      });
    }
    return painted;
  }

  /** To the graphics card at once; the canvas is not needed any more, and it is large. */
  #send(texture: THREE.Texture, canvas: HTMLCanvasElement): void {
    this.#renderer.initTexture(texture);
    canvas.width = canvas.height = 0;
  }

  /** The two piles of cards, face down; returns the room they take. */
  #addDecks(printed: boolean): Box[] {
    const boxes = deckBoxes(printed);
    for (const deck of ['chance', 'chest'] as const) {
      const { x, z, angle, width, height, depth } = boxes[deck];
      const back = new THREE.CanvasTexture(cardBack(deck));
      back.colorSpace = THREE.SRGBColorSpace;
      back.anisotropy = 8;
      const side = new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.8 });
      const face = new THREE.MeshStandardMaterial({ map: back, roughness: 0.55 });
      const pile = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), [
        side,
        side,
        face,
        side,
        side,
        side,
      ]);
      pile.position.set(x, height / 2, z);
      pile.rotation.y = angle;
      pile.castShadow = pile.receiveShadow = true;
      this.#scene.add(pile);
    }
    return Object.values(boxes);
  }

  /** Puts an object on a space, turned toward the players of that side. */
  #place(object: THREE.Object3D, index: number, y: number, along = 0, out = 0): void {
    const { x, z } = pointOn(index, along, out);
    object.position.set(x, y, z);
    object.rotation.y = sideAngle(sideOf(index));
    this.#scene.add(object);
  }

  // ---------------------------------------------------------------- properties

  setDeed(index: number, look: DeedLook, animated: boolean): void {
    const deed = this.#deeds.get(index);
    if (!deed) return;
    const { plaque, veil, look: before } = deed;
    deed.look = { ...look };
    this.#moved = true;
    veil.visible = look.mortgaged;
    if (look.color !== before.color) {
      plaque.visible = look.color !== null;
      if (look.color !== null) {
        plaque.material.color.set(look.color);
        if (animated) {
          void this.#tween(620, (t) => {
            plaque.position.y = 0.04 + (1 - bounce(t)) * 4;
            plaque.scale.setScalar(0.4 + 0.6 * easeOut(t));
          });
        }
      }
    }
    if (look.houses !== before.houses) this.#setBuildings(index, deed, look.houses, animated);
  }

  #setBuildings(index: number, deed: DeedPieces, houses: number, animated: boolean): void {
    const wanted = houses === HOTEL ? 1 : houses;
    const rebuilt = houses === HOTEL || deed.buildings[0]?.name === 'hotel';
    while (deed.buildings.length > (rebuilt ? 0 : wanted)) {
      const building = deed.buildings.pop()!;
      if (!animated) {
        building.removeFromParent();
        continue;
      }
      void this.#tween(380, (t) => {
        building.scale.setScalar(Math.max(0.001, 1 - easeInOut(t)));
        building.position.y = t * 1.5;
      }).then(() => building.removeFromParent());
    }
    while (deed.buildings.length < wanted) {
      const slot = deed.buildings.length;
      const building = houses === HOTEL ? createHotel() : createHouse();
      building.name = houses === HOTEL ? 'hotel' : 'house';
      const along = houses === HOTEL ? 0 : -0.72 + slot * 0.48;
      this.#place(building, index, 0, along, -CELL_DEPTH / 2 + BAR_DEPTH / 2);
      deed.buildings.push(building);
      if (animated) {
        void this.#tween(700, (t) => (building.position.y = (1 - bounce(t)) * 5));
      }
    }
  }

  // ---------------------------------------------------------------- tokens

  /** Changes the design of a piece, which grows on its place. */
  setPiece(id: string, piece: Piece): void {
    const token = this.#tokens.get(id);
    if (!token || token.piece === piece) return;
    token.piece = piece;
    const [before] = token.group.children;
    if (before) {
      before.removeFromParent();
      before.traverse((part) => {
        if (part instanceof THREE.Mesh) (part.geometry as THREE.BufferGeometry).dispose();
      });
    }
    const body = createToken(piece, token.color);
    token.group.add(body);
    void this.#tween(450, (t) => body.scale.setScalar(0.3 + 0.7 * bounce(t)));
  }

  /** Puts a token down without animation. */
  putToken(id: string, position: number, jailed: boolean, out: boolean): void {
    const token = this.#tokens.get(id);
    if (!token) return;
    this.#moved = true;
    Object.assign(token, { position, jailed });
    token.group.visible = !out;
    const { x, z } = tokenPoint(position, token.spot, jailed);
    token.group.position.set(x, 0, z);
    token.group.rotation.y = sideAngle(sideOf(position));
  }

  /** Hops from space to space; `steps` is negative when going backwards. */
  async walk(id: string, from: number, steps: number): Promise<void> {
    const token = this.#tokens.get(id);
    if (!token) return;
    const direction = Math.sign(steps);
    const count = Math.abs(steps);
    const duration = Math.max(105, 210 - count * 5);
    for (let step = 1; step <= count; step++) {
      const position = (from + direction * step + BOARD_SIZE) % BOARD_SIZE;
      const start = token.group.position.clone();
      const end = tokenPoint(position, token.spot, false);
      const startAngle = token.group.rotation.y;
      let turn = sideAngle(sideOf(position)) - startAngle;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      await this.#tween(duration, (t) => {
        token.group.position.set(
          start.x + (end.x - start.x) * t,
          Math.sin(Math.PI * t) * 0.75,
          start.z + (end.z - start.z) * t,
        );
        token.group.rotation.y = startAngle + turn * t;
        const squash = 1 + 0.12 * Math.sin(Math.PI * t);
        token.group.scale.set(1 / squash, squash, 1 / squash);
      });
      Object.assign(token, { position, jailed: false });
      this.onHit('step');
    }
    token.group.scale.setScalar(1);
  }

  /** Flies to the cell. */
  async arrest(id: string, jail: number): Promise<void> {
    const token = this.#tokens.get(id);
    if (!token) return;
    const start = token.group.position.clone();
    const end = tokenPoint(jail, token.spot, true);
    const angle = token.group.rotation.y;
    await this.#tween(1150, (t) => {
      const e = easeInOut(t);
      token.group.position.set(
        start.x + (end.x - start.x) * e,
        Math.sin(Math.PI * t) * 6,
        start.z + (end.z - start.z) * e,
      );
      token.group.rotation.y = angle + e * Math.PI * 4;
    });
    this.putToken(id, jail, true, false);
    this.onHit('step');
  }

  /** Leaves the table: the token shrinks and falls through the board. */
  async remove(id: string): Promise<void> {
    const token = this.#tokens.get(id);
    if (!token) return;
    const x = token.group.position.x;
    await this.#tween(1100, (t) => {
      token.group.position.x = x + Math.sin(t * 40) * 0.06 * (1 - t);
      token.group.position.y = -easeInOut(t) * 1.7;
      token.group.rotation.z = easeInOut(t) * 1.1;
    });
    token.group.visible = false;
    token.group.rotation.z = 0;
  }

  // ---------------------------------------------------------------- dice

  /**
   * Throws the dice from the side of the player; they stop on the given values. They land
   * between the viewer's piece and the middle, where the viewer is looking.
   */
  async roll(id: string, values: readonly [number, number]): Promise<void> {
    const mine = this.#tokens.get(this.#me)?.group;
    const near = mine?.visible && this.#shot.kind !== 'board' ? 0.28 : 0;
    const aim = {
      x: (mine?.position.x ?? 0) * near,
      z: (mine?.position.z ?? 0) * near,
      angle: sideAngle(sideOf(this.#tokens.get(id)?.position ?? 0)),
    };
    const { duration, hits, pose } = throwDice(values, aim, this.#piles);
    let heard = 0;
    await this.#tween(duration * 1000, (t) => {
      const time = t * duration;
      pose(time, this.#dice);
      const due = hits.filter((hit) => hit <= time).length;
      if (due > heard) this.onHit('die');
      heard = due;
    });
    await this.wait(380);
  }

  // ---------------------------------------------------------------- effects

  #above(id: string | null): THREE.Vector3 {
    const token = id === null ? undefined : this.#tokens.get(id);
    if (!token?.group.visible) return new THREE.Vector3(0, 0.5, 0);
    return token.group.position.clone().setY(1.1);
  }

  /**
   * Banknotes from one player to another (null: the bank, in the middle): taken out like a hand of
   * cards, then given one by one.
   */
  async pay(from: string | null, to: string | null, amount: number): Promise<void> {
    const notes = billsFor(amount);
    if (notes.length === 0) return;
    const [start, end] = [this.#above(from), this.#above(to)];
    const [taken, held, flight, kept] = [190, 70, 480, 230];
    const gap = Math.min(55, 330 / notes.length);
    const leaves = (i: number) => taken + held + i * gap;
    const total = leaves(notes.length - 1) + flight + kept;

    const used = new Map<number, number>();
    const bills = notes.map((value, i) => {
      const slot = used.get(value) ?? 0;
      used.set(value, slot + 1);
      return {
        mesh: this.#bills.get(value)!,
        slot,
        place: i - (notes.length - 1) / 2,
        peak: 1.4 + Math.random() * 1.2,
        askew: (Math.random() - 0.5) * 0.5,
        flutter: (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.4),
      };
    });
    for (const [value, mesh] of this.#bills) {
      mesh.count = used.get(value) ?? 0;
      mesh.visible = mesh.count > 0;
    }

    const bill = new THREE.Object3D();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const toward = new THREE.Vector3();
    const hand = new THREE.Vector3();
    const pocket = new THREE.Vector3();
    const tilt = new THREE.Quaternion();
    const lean = new THREE.Euler();
    await this.#tween(total, (progress) => {
      const time = progress * total;
      // Always turned toward the viewer, wherever the camera goes.
      this.#camera.matrixWorld.extractBasis(right, up, toward);
      bills.forEach(({ mesh, slot, place, peak, askew, flutter }, i) => {
        const out = easeOut(THREE.MathUtils.clamp(time / taken, 0, 1));
        const gone = THREE.MathUtils.clamp((time - leaves(i)) / flight, 0, 1);
        const away = THREE.MathUtils.clamp((time - (total - kept * 0.7)) / (kept * 0.7), 0, 1);
        const e = easeInOut(gone);
        // Spread like a fan, each note in front of the previous one.
        hand
          .copy(start)
          .addScaledVector(up, (1.1 - 0.035 * place * place) * out)
          .addScaledVector(right, place * 0.36 * out)
          .addScaledVector(toward, 0.8 + i * 0.03);
        pocket
          .copy(end)
          .addScaledVector(up, 1.1 * (1 - away))
          .addScaledVector(toward, 0.8 + i * 0.03);
        bill.position.lerpVectors(hand, pocket, e);
        bill.position.y += Math.sin(Math.PI * gone) * peak;
        const wave = Math.sin(Math.PI * gone) * flutter;
        lean.set(wave * 1.3, wave, -place * 0.1 * out * (1 - e) + askew * e);
        bill.quaternion.copy(this.#camera.quaternion).multiply(tilt.setFromEuler(lean));
        bill.scale.setScalar(Math.max(0.001, out * (1 - easeInOut(away))));
        bill.updateMatrix();
        mesh.setMatrixAt(slot, bill.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      });
    });
    for (const mesh of this.#bills.values()) mesh.visible = false;
  }

  /** An amount rising above a token. */
  async float(id: string, text: string, color: string): Promise<void> {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [512, 160];
    const context = canvas.getContext('2d')!;
    context.font = `bold 104px ${BOARD_FONT}`;
    context.textAlign = 'center';
    context.lineWidth = 18;
    context.lineJoin = 'round';
    context.strokeStyle = '#1a1020';
    context.strokeText(text, 256, 118);
    context.fillStyle = color;
    context.fillText(text, 256, 118);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({
      map,
      transparent: true,
      depthTest: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    const start = this.#above(id);
    this.#scene.add(sprite);
    await this.#tween(1500, (t) => {
      sprite.position.copy(start).setY(1.7 + easeOut(t) * 1.8);
      const size = 1.1 * easeOut(Math.min(1, t * 5));
      sprite.scale.set(3.2 * size, size, 1);
      material.opacity = t < 0.7 ? 1 : (1 - t) / 0.3;
    });
    sprite.removeFromParent();
    map.dispose();
    material.dispose();
  }

  /** The end of the game. */
  async confetti(): Promise<void> {
    const count = 420;
    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 });
    const papers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.34), material, count);
    papers.frustumCulled = false;
    const palette = ['#ff6b5e', '#ffd46a', '#5fc9f3', '#8fe07f', '#c99bff'];
    const flakes = Array.from({ length: count }, (_, i) => {
      papers.setColorAt(i, new THREE.Color(palette[i % palette.length]));
      return {
        x: (Math.random() - 0.5) * 26,
        z: (Math.random() - 0.5) * 26,
        y: 12 + Math.random() * 16,
        speed: 2.4 + Math.random() * 2.2,
        phase: Math.random() * 6.3,
      };
    });
    this.#scene.add(papers);
    const dummy = new THREE.Object3D();
    await this.#tween(9000, (t) => {
      const seconds = t * 9;
      flakes.forEach((flake, i) => {
        const y = Math.max(0.03, flake.y - flake.speed * seconds);
        const flying = y > 0.03 ? seconds : (flake.y - 0.03) / flake.speed;
        dummy.position.set(
          flake.x + Math.sin(flying * 2 + flake.phase) * 0.8,
          y,
          flake.z + Math.cos(flying * 1.6 + flake.phase) * 0.8,
        );
        if (y > 0.03) dummy.rotation.set(flying * 3 + flake.phase, flying * 2, flake.phase);
        else dummy.rotation.set(-Math.PI / 2, 0, flake.phase);
        dummy.scale.setScalar(t < 0.9 ? 1 : (1 - t) * 10);
        dummy.updateMatrix();
        papers.setMatrixAt(i, dummy.matrix);
      });
      papers.instanceMatrix.needsUpdate = true;
    });
    papers.removeFromParent();
    papers.geometry.dispose();
    papers.dispose();
    material.dispose();
  }
}

/** Back of the cards: the sign of the deck in a thin frame. */
function cardBack(deck: 'chance' | 'chest'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [768, 512];
  const context = canvas.getContext('2d')!;
  context.fillStyle = DECK_COLORS[deck];
  context.fillRect(0, 0, 768, 512);
  context.strokeStyle = '#fffaf0';
  context.lineWidth = 12;
  context.strokeRect(30, 30, 708, 452);
  context.translate(384, 256);
  if (deck === 'chest') {
    paintIcon(context, 'chest', 340);
    return canvas;
  }
  context.font = `bold 420px ${BOARD_FONT}`;
  context.textAlign = 'center';
  context.lineJoin = 'round';
  context.lineWidth = 26;
  context.strokeStyle = '#1b1a1f';
  context.strokeText('?', 0, 148);
  context.fillStyle = '#fffaf0';
  context.fillText('?', 0, 148);
  return canvas;
}

/** Dark veil with a stamp, over a mortgaged property. */
function mortgageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [320, 512];
  const context = canvas.getContext('2d')!;
  context.fillStyle = 'rgb(28 20 38 / 62%)';
  context.fillRect(0, 0, 320, 512);
  context.translate(160, 290);
  context.rotate(-0.75);
  context.strokeStyle = context.fillStyle = '#ff9d8c';
  context.lineWidth = 7;
  context.strokeRect(-165, -38, 330, 76);
  context.font = `bold 44px ${BOARD_FONT}`;
  context.textAlign = 'center';
  context.fillText('HYPOTHÈQUE', 0, 16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Finds the finest picture that this computer draws smoothly. */
class Definition {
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
    const late = elapsed > 1 / (this.#level < DEFINITIONS.length - 2 ? SLOW : VERY_SLOW);
    this.#slow = Math.max(0, this.#slow + (late ? elapsed : -elapsed));
    this.#late = this.#slow === 0 ? 0 : this.#late + 1;
    this.#calm = late && this.#slow > 0.5 ? 0 : this.#calm + elapsed;
    if (this.#calm > CALM_SECONDS && this.#level === this.#finest && this.#level > 0) {
      // Another program may have been using the graphics card.
      this.#finest--;
      this.#calm = 0;
      if (this.#level > ORDINARY) this.#change(this.#level - 1);
      return;
    }
    if (this.#slow < SLOW_SECONDS) return;
    const lightest = DEFINITIONS.length - 1;
    const hopeless = this.#late < SLOW_SECONDS * HOPELESS;
    if (hopeless || this.#level === lightest) this.#lightenShadows();
    if (this.#level === lightest) return;
    this.#finest = hopeless ? lightest : this.#level + 1;
    this.#change(this.#finest);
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
