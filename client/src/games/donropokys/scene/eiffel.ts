import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The Eiffel Tower of the background, 1 high, its feet on y = 0. Proportions of the real one:
// four curved legs of iron lattice that meet above the second floor, arches, three floors.

/** Half the width of the tower at each height. */
const PROFILE = [
  [0, 0.19],
  [0.06, 0.158],
  [0.12, 0.131],
  [0.175, 0.109],
  [0.26, 0.082],
  [0.35, 0.061],
  [0.45, 0.044],
  [0.58, 0.029],
  [0.72, 0.0195],
  [0.86, 0.0135],
] as const;
/** The legs are apart up to here. */
const JOINED = 0.45;

function halfAt(height: number): number {
  const next = PROFILE.findIndex(([y]) => y >= height);
  if (next === -1) return PROFILE.at(-1)![1];
  if (next === 0) return PROFILE[0][1];
  const [y1, w1] = PROFILE[next - 1]!;
  const [y2, w2] = PROFILE[next]!;
  return w1 + ((w2 - w1) * (height - y1)) / (y2 - y1);
}
const legWidth = (height: number) => Math.min(halfAt(height), 0.072 - 0.062 * height);

/** A face of a leg or of the spire: a band between two edges, with square lattice cells. */
function band(edge: (height: number) => [THREE.Vector3, THREE.Vector3], from: number, to: number) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const steps = Math.ceil((to - from) / 0.03);
  let v = 0;
  let [a, b] = edge(from);
  for (let i = 1; i <= steps; i++) {
    const [c, d] = edge(from + ((to - from) * i) / steps);
    const next = v + a.distanceTo(c) / Math.max(0.012, a.distanceTo(b));
    for (const [point, x, y] of [
      [a, 0, v],
      [b, 1, v],
      [d, 1, next],
      [a, 0, v],
      [d, 1, next],
      [c, 0, next],
    ] as const) {
      positions.push(...point.toArray());
      uvs.push(x, y);
    }
    [a, b, v] = [c, d, next];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function lattice(): THREE.BufferGeometry {
  const faces: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = (dx: number, dz: number) => (y: number) => {
        const [out, inner] = [halfAt(y), halfAt(y) - legWidth(y)];
        return at(sx * (dx ? inner : out), y, sz * (dz ? inner : out));
      };
      for (const [p, q] of [
        [corner(0, 0), corner(1, 0)],
        [corner(0, 0), corner(0, 1)],
        [corner(1, 1), corner(1, 0)],
        [corner(1, 1), corner(0, 1)],
      ] as const) {
        faces.push(band((y) => [p(y), q(y)], 0, JOINED));
      }
    }
  }
  for (let side = 0; side < 4; side++) {
    const turn = new THREE.Matrix4().makeRotationY((side * Math.PI) / 2);
    const edge = (y: number): [THREE.Vector3, THREE.Vector3] => {
      const half = halfAt(y);
      return [at(-half, y, half).applyMatrix4(turn), at(half, y, half).applyMatrix4(turn)];
    };
    faces.push(band(edge, JOINED, 0.9));
  }
  return mergeGeometries(faces);
}

/** Floors, arches, and what stands on the top: full iron, without lattice. */
function solids(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const block = (half: number, height: number, y: number) =>
    parts.push(new THREE.BoxGeometry(half * 2, height, half * 2).translate(0, y, 0).toNonIndexed());
  block(0.121, 0.012, 0.172);
  block(0.114, 0.014, 0.185);
  block(0.07, 0.009, 0.348);
  block(0.064, 0.012, 0.358);
  block(0.021, 0.008, 0.862);
  block(0.016, 0.022, 0.878);
  parts.push(
    new THREE.SphereGeometry(0.013, 12, 8).translate(0, 0.895, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.0016, 0.004, 0.1, 6).translate(0, 0.95, 0).toNonIndexed(),
  );
  for (let side = 0; side < 4; side++) {
    // Between two legs, leaning like them.
    const arch = new THREE.TorusGeometry(0.094, 0.0055, 6, 36, Math.PI)
      .scale(1, 1.02, 1)
      .rotateX(-0.4)
      .translate(0, 0.062, 0.156)
      .rotateY((side * Math.PI) / 2);
    parts.push(arch.toNonIndexed());
  }
  return mergeGeometries(parts);
}

/** Crossed beams between two edges; what is dark here is a hole. */
function latticeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  context.strokeStyle = '#fff';
  context.lineWidth = 15;
  for (const [x1, y1, x2, y2] of [
    [0, 0, size, size],
    [0, size, size, 0],
    [0, 0, size, 0],
    [0, size, size, size],
  ] as const) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }
  context.lineWidth = 34;
  context.strokeRect(0, -size, size, 3 * size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Lit from inside, as it is at nightfall. */
export function createEiffelTower(): THREE.Group {
  const iron = {
    color: '#6b4128',
    emissive: '#ff9a3c',
    roughness: 0.7,
    fog: false,
  };
  const beams = new THREE.MeshStandardMaterial({
    ...iron,
    emissiveIntensity: 0.34,
    alphaMap: latticeTexture(),
    // Smooth edges without sorting: the samples of the antialiasing do the blending.
    alphaToCoverage: true,
    side: THREE.DoubleSide,
  });
  const floors = new THREE.MeshStandardMaterial({ ...iron, emissiveIntensity: 0.55 });
  const tower = new THREE.Group();
  tower.add(new THREE.Mesh(lattice(), beams), new THREE.Mesh(solids(), floors));
  return tower;
}
