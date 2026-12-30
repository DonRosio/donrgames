import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCity, createStreets } from './city.ts';
import { createEiffelTower } from './eiffel.ts';
import { facadesTexture } from './facades.ts';
import { createBalloons, createGardens, createLights, type Light } from './gardens.ts';
import { createMonuments } from './monuments.ts';
import { createPaints, ORDER, seeded, STREETS } from './paint.ts';
import { createRiver } from './river.ts';
import { createSky } from './sky.ts';
import { createTable, FLAMES } from './table.ts';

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
  // The side of the sunset, but higher: the faces of the pieces must stay readable.
  sun.position.set(-17, 24, -9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadows, shadows);
  Object.assign(sun.shadow.camera, {
    left: -18,
    right: 18,
    top: 18,
    bottom: -18,
    near: 5,
    far: 60,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  scene.add(sun, new THREE.HemisphereLight('#b9a6ff', '#7a4526', 0.75));
  return sun;
}

export interface Terrace {
  /** What moves by itself: water, boats, balloons, sparkles. */
  live: (seconds: number) => void;
}

export function addTerrace(scene: THREE.Scene): Terrace {
  const paints = createPaints(facadesTexture());
  const river = createRiver(paints.surface, paints.water);
  const balloons = createBalloons(paints.surface);

  const tower = createEiffelTower();
  tower.position.copy(TOWER);
  tower.scale.setScalar(TOWER_HEIGHT);
  // Seen from a corner: two of its faces show.
  tower.rotation.y = 0.5;
  tower.updateMatrixWorld(true);
  tower.traverse((part) => (part.renderOrder = ORDER.city));

  scene.add(
    ...createTable(),
    ...createCity(paints.facade),
    ...createMonuments(paints.surface),
    ...createGardens(paints),
    ...river.objects,
    ...balloons.objects,
    tower,
    createStreets(paints.surface),
    createSky(),
    createLights([...sparkles(tower), ...FLAMES.map(flame)], paints.lights),
  );

  const live = (seconds: number) => {
    paints.time.value = seconds;
    river.sail(seconds);
    balloons.drift(seconds);
  };
  live(0);
  return { live };
}

const TOWER = new THREE.Vector3(-26, STREETS, -150);
const TOWER_HEIGHT = 50;

const flame = (place: THREE.Vector3): Light => ({ place, size: 2.6, phase: 0 });

/** Lamps all over the iron, each one flashing at its own moment. */
function sparkles(tower: THREE.Object3D): Light[] {
  const random = seeded(2);
  const iron = tower.children[0] as THREE.Mesh;
  const points = iron.geometry.getAttribute('position');
  return Array.from({ length: 170 }, () => {
    const place = new THREE.Vector3().fromBufferAttribute(
      points,
      Math.floor(random() * points.count),
    );
    return { place: place.applyMatrix4(iron.matrixWorld), size: 1.9, phase: 0.01 + random() };
  });
}

/** Frees the GPU memory of everything under this object. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) &&
      !(object instanceof THREE.Sprite) &&
      !(object instanceof THREE.Points)
    ) {
      return;
    }
    object.geometry.dispose();
    for (const material of [object.material].flat() as THREE.Material[]) {
      const uniforms = material instanceof THREE.ShaderMaterial ? material.uniforms : {};
      const values = Object.values(uniforms).map(({ value }): unknown => value);
      for (const value of [...values, ...Object.values(material)]) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  });
}
