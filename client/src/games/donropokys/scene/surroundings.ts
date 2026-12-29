import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// What is around the board: a terrace table at golden hour, above the rooftops of Paris.

/** Lights the scene; returns the sun, the only light casting shadows. */
export function lightScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  shadows: number,
): THREE.Light {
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
  return new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.38,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
}

export function addTerrace(scene: THREE.Scene): void {
  const wood = woodTexture('#5a3520', '#a56f3f', 7);
  const table = new THREE.Mesh(
    new THREE.CylinderGeometry(25, 24.4, 1.2, 96),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.42 }),
  );
  table.position.y = -1.42;
  table.receiveShadow = true;
  scene.add(table);

  const haze = new THREE.Color('#d98a6a');
  scene.fog = new THREE.Fog(haze, 60, 210);
  const sky = canvasTexture([4, 512], (context) => {
    const gradient = context.createLinearGradient(0, 0, 0, 512);
    for (const [stop, color] of [
      [0, '#2a2f66'],
      [0.28, '#6d4a86'],
      [0.42, '#d9727a'],
      [0.5, '#ffb765'],
      [0.56, '#d98a6a'],
      [1, '#7a4458'],
    ] as const) {
      gradient.addColorStop(stop, color);
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4, 512);
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(230, 32, 24),
    new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false }),
  );
  scene.add(dome, city());
}

/** Rooftops all around, far below the terrace. */
function city(): THREE.Object3D {
  const group = new THREE.Group();
  const facade = canvasTexture([128, 128], (context) => {
    context.fillStyle = '#b98a78';
    context.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        context.fillStyle = Math.random() < 0.4 ? '#ffd98a' : '#6b4553';
        context.fillRect(8 + x * 25, 10 + y * 25, 10, 15);
      }
    }
  });
  facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
  facade.repeat.set(2, 5);
  const walls = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.9 });
  const zinc = new THREE.MeshStandardMaterial({ color: '#5f6f92', roughness: 0.6 });
  const count = 420;
  const blocks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0),
    walls,
    count,
  );
  const roofGeometry = new THREE.CylinderGeometry(0.52, 0.72, 0.18, 4).rotateY(Math.PI / 4);
  const roofs = new THREE.InstancedMesh(roofGeometry, zinc, count);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 78 + Math.random() ** 0.8 * 110;
    const [width, depth] = [7 + Math.random() * 8, 7 + Math.random() * 6];
    const top = -24 + Math.random() * 7;
    const position = new THREE.Vector3(Math.cos(angle) * distance, top, Math.sin(angle) * distance);
    turn.setFromAxisAngle(up, angle + (Math.random() - 0.5) * 0.6);
    blocks.setMatrixAt(i, matrix.compose(position, turn, new THREE.Vector3(width, 26, depth)));
    position.y += 1.2;
    roofs.setMatrixAt(i, matrix.compose(position, turn, new THREE.Vector3(width, 14, depth)));
  }
  group.add(blocks, roofs);

  const half = (t: number) => 9 * (1 - t) ** 2.3 + 0.35;
  const profile = Array.from(
    { length: 24 },
    (_, i) => new THREE.Vector2(half(i / 23) * Math.SQRT2, (i / 23) * 62),
  );
  const tower = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 4),
    new THREE.MeshStandardMaterial({ color: '#6b4038', roughness: 0.8 }),
  );
  tower.position.set(-52, -26, -118);
  group.add(tower);
  return group;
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
