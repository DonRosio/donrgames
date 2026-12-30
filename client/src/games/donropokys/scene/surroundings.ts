import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createEiffelTower } from './eiffel.ts';
import { createMonuments, isOpen } from './monuments.ts';

// What is around the board: a terrace table at golden hour, above the rooftops of Paris.

/** Lights the scene; returns the sun, the only light casting shadows. */
export function lightScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  shadows: number,
): THREE.DirectionalLight {
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = generator.fromScene(room, 0.03).texture;
  scene.environmentIntensity = 0.42;
  room.dispose();
  generator.dispose();

  const sun = new THREE.DirectionalLight('#ffd3a0', 3.1);
  sun.position.set(-16, 24, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadows, shadows);
  Object.assign(sun.shadow.camera, {
    left: -16,
    right: 16,
    top: 16,
    bottom: -16,
    near: 5,
    far: 60,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  scene.add(sun, new THREE.HemisphereLight('#b9a6ff', '#7a4526', 0.75));
  return sun;
}

function canvasTexture(size: [number, number], draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = size;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function woodTexture(dark: string, light: string, planks: number): THREE.CanvasTexture {
  const texture = canvasTexture([1024, 1024], (context) => {
    const width = 1024 / planks;
    for (let plank = 0; plank < planks; plank++) {
      const shade = Math.random() * 0.35;
      context.fillStyle = dark;
      context.fillRect(plank * width, 0, width, 1024);
      context.globalAlpha = shade;
      context.fillStyle = light;
      context.fillRect(plank * width, 0, width, 1024);
      const phase = Math.random() * 10;
      for (let i = 0; i < 70; i++) {
        context.globalAlpha = 0.05 + Math.random() * 0.14;
        context.strokeStyle = Math.random() < 0.6 ? '#1c0d06' : light;
        context.lineWidth = 0.6 + Math.random() * 1.8;
        context.beginPath();
        const x = plank * width + Math.random() * width;
        for (let y = 0; y <= 1024; y += 64) {
          context.lineTo(x + Math.sin(y / 190 + phase + x * 0.02) * 5, y);
        }
        context.stroke();
      }
      context.globalAlpha = 0.7;
      context.fillStyle = '#160a05';
      context.fillRect(plank * width, 0, 2, 1024);
      context.globalAlpha = 1;
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Varnished wood of the frame of the board. */
export function frameMaterial(): THREE.Material {
  const map = woodTexture('#4a2413', '#8a4a22', 2);
  map.repeat.set(0.15, 0.15);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.3 });
}

export function addTerrace(scene: THREE.Scene): void {
  const wood = woodTexture('#5a3520', '#a56f3f', 7);
  const table = new THREE.Mesh(
    new THREE.CylinderGeometry(TABLE, TABLE - 0.6, 1.2, 96),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.5 }),
  );
  table.position.y = -1.42;
  table.receiveShadow = true;
  table.renderOrder = ORDER.table;
  scene.add(table);

  scene.fog = new THREE.Fog(HAZE, 45, 300);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(400, 48, 32),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false }),
  );
  // The seam of the image is behind the players; the sun, on the left of the tower.
  dome.rotation.y = -Math.PI / 2;
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#4a3340' }),
  );
  ground.position.y = STREETS;
  dome.renderOrder = ORDER.sky;
  ground.renderOrder = ORDER.ground;
  scene.add(dome, ground, city());

  const tower = createEiffelTower();
  tower.position.copy(TOWER);
  tower.scale.setScalar(TOWER_HEIGHT);
  // Seen from a corner: two of its faces show.
  tower.rotation.y = 0.5;
  const monuments = createMonuments();
  monuments.position.y = STREETS;
  monuments.traverse((object) => (object.renderOrder = ORDER.city));
  // A group of its own would be drawn in one go, before or after all the rest.
  monuments.renderOrder = 0;
  scene.add(tower, monuments);
}

/** From the nearest to the farthest: what the board hides is not painted for nothing. */
const ORDER = { table: 1, city: 2, ground: 3, sky: 4 };
/** Parts of the city, all around: those behind the camera are not drawn. */
const SECTORS = 10;
/** Radius of the table: just enough for the board, so that the city shows behind it. */
const TABLE = 21;
const HAZE = '#d98872';
/** How far below the table the streets are. */
const STREETS = -46;
const TOWER = new THREE.Vector3(-26, STREETS, -150);
const TOWER_HEIGHT = 50;

/** Sunset: the whole turn of the horizon, with its clouds. */
function skyTexture(): THREE.CanvasTexture {
  const [width, height] = [2048, 1024];
  return canvasTexture([width, height], (context) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    for (const [stop, color] of [
      [0, '#232a5c'],
      [0.25, '#574488'],
      [0.38, '#b0608c'],
      [0.45, '#ee8a72'],
      [0.495, '#ffc27a'],
      [0.51, HAZE],
      [1, '#7a4458'],
    ] as const) {
      gradient.addColorStop(stop, color);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const [sunX, sunY] = [width * 0.56, height * 0.475];
    const glow = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 330);
    glow.addColorStop(0, 'rgb(255 247 214)');
    glow.addColorStop(0.06, 'rgb(255 236 180 / 95%)');
    glow.addColorStop(0.09, 'rgb(255 214 140 / 55%)');
    glow.addColorStop(1, 'rgb(255 180 110 / 0%)');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height * 0.52);
    // Long thin clouds, lit from below.
    for (let i = 0; i < 70; i++) {
      const y = height * (0.28 + Math.random() * 0.2);
      const x = Math.random() * width;
      const long = 60 + Math.random() * 260;
      const cloud = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      cloud.addColorStop(
        0,
        Math.random() < 0.6 ? 'rgb(255 205 170 / 34%)' : 'rgb(120 70 120 / 30%)',
      );
      cloud.addColorStop(1, 'rgb(255 190 150 / 0%)');
      context.fillStyle = cloud;
      // Twice, so that nothing is cut at the seam.
      for (const shift of [0, -width]) {
        context.save();
        context.translate(x + shift, y);
        context.scale(long, 5 + Math.random() * 9);
        context.fillRect(-1, -1, 2, 2);
        context.restore();
      }
    }
  });
}

/** Pale stone, tall windows, some of them lit. */
function facadeTexture(): THREE.CanvasTexture {
  const texture = canvasTexture([256, 256], (context) => {
    context.fillStyle = '#d9b596';
    context.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 4; y++) {
      context.fillStyle = 'rgb(110 70 60 / 45%)';
      context.fillRect(0, y * 64 + 58, 256, 4);
      for (let x = 0; x < 6; x++) {
        context.fillStyle = Math.random() < 0.35 ? '#ffd98a' : '#6d4c58';
        context.fillRect(12 + x * 42, y * 64 + 14, 17, 36);
      }
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.repeat.set(1, 2);
  return texture;
}

/** Blocks of buildings all around, along the avenues that lead to the terrace. */
function city(): THREE.Object3D {
  const group = new THREE.Group();
  const sectors: Place[][] = Array.from({ length: SECTORS }, () => []);
  for (let ring = 0; ring < 13; ring++) {
    const distance = 58 + ring * 16;
    // Uneven blocks, side by side around the ring.
    let angle = ring;
    while (angle < ring + Math.PI * 2 - 0.05) {
      const width = 7 + Math.random() * 9;
      angle += (width + 2) / 2 / distance;
      const [x, z] = [Math.sin(angle) * distance, Math.cos(angle) * distance];
      if (!isOpen(x, z, width)) {
        const sector = Math.floor((angle / (Math.PI * 2)) * SECTORS) % SECTORS;
        sectors[sector]!.push({ x, z, angle, width, depth: 8 + Math.random() * 5 });
      }
      angle += (width + 2) / 2 / distance;
    }
  }
  const block = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const facade = new THREE.MeshLambertMaterial({ map: facadeTexture() });
  const zinc = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const brick = new THREE.MeshLambertMaterial({ color: '#6d3a34' });
  const slopes = new THREE.CylinderGeometry(0.74, 1, 1, 4, 1, true).toNonIndexed();
  const flat = new THREE.CircleGeometry(0.74, 4).rotateX(-Math.PI / 2).translate(0, 0.5, 0);
  const roof = mergeGeometries([slopes, flat.toNonIndexed()])
    .rotateY(Math.PI / 4)
    .translate(0, 0.5, 0);
  roof.scale(Math.SQRT1_2, 1, Math.SQRT1_2);
  roof.computeVertexNormals();
  for (const places of sectors) {
    const walls = new THREE.InstancedMesh(block, facade, places.length);
    const roofs = new THREE.InstancedMesh(roof, zinc, places.length);
    const chimneys = new THREE.InstancedMesh(block, brick, places.length);
    build(places, walls, roofs, chimneys);
    for (const mesh of [walls, roofs, chimneys]) {
      mesh.renderOrder = ORDER.city;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}

interface Place {
  x: number;
  z: number;
  angle: number;
  width: number;
  depth: number;
}

/** Raises a building of uneven height and colour on each place. */
function build(
  places: readonly Place[],
  walls: THREE.InstancedMesh,
  roofs: THREE.InstancedMesh,
  chimneys: THREE.InstancedMesh,
): void {
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  places.forEach(({ x, z, angle, width, depth }, i) => {
    const height = 15 + Math.random() * 7;
    const position = new THREE.Vector3(x, STREETS, z);
    turn.setFromAxisAngle(up, angle);
    walls.setMatrixAt(i, matrix.compose(position, turn, new THREE.Vector3(width, height, depth)));
    walls.setColorAt(i, tint.setHSL(0.05, 0.3, 0.42 + Math.random() * 0.16));
    position.y += height;
    const roofSize = new THREE.Vector3(width + 0.8, 3.6 + Math.random(), depth + 0.8);
    roofs.setMatrixAt(i, matrix.compose(position, turn, roofSize));
    roofs.setColorAt(i, tint.setHSL(0.64, 0.24, 0.17 + Math.random() * 0.1));
    position.add(
      new THREE.Vector3(width * (Math.random() - 0.5) * 0.7, 2, 0).applyAxisAngle(up, angle),
    );
    chimneys.setMatrixAt(i, matrix.compose(position, turn, new THREE.Vector3(1.5, 3.3, 0.8)));
  });
}

/** Frees the GPU memory of everything under this object. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as THREE.Material[]) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  });
}
