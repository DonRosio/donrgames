import * as THREE from 'three';
import { PIECES } from '@mini-jeux/shared/games/donropokys';
import type { Piece } from '@mini-jeux/shared/games/donropokys';
import { createToken } from './models.ts';

const SIZE = 160;
let portraits: Record<Piece, string> | null = null;

/** Pictures of the pieces, to choose one: drawn once, by a renderer that only lives for this. */
export function drawPortraits(): Record<Piece, string> {
  if (portraits) return portraits;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  try {
    renderer.setSize(SIZE, SIZE, false);
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight('#ffe6c4', 3.4);
    key.position.set(-3, 5, 4);
    const edge = new THREE.DirectionalLight('#b8c8ff', 1.8);
    edge.position.set(4, 3, -3);
    scene.add(key, edge, new THREE.HemisphereLight('#ffffff', '#8a6a5a', 1.6));
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    camera.position.set(1.3, 2, 3.5);
    camera.lookAt(0, 0.68, 0);
    const pictures = PIECES.map((piece) => {
      const token = createToken(piece, '#d9a441');
      scene.add(token);
      renderer.render(scene, camera);
      const picture = renderer.domElement.toDataURL();
      token.removeFromParent();
      token.traverse((part) => {
        if (part instanceof THREE.Mesh) (part.geometry as THREE.BufferGeometry).dispose();
      });
      return [piece, picture] as const;
    });
    portraits = Object.fromEntries(pictures) as Record<Piece, string>;
    return portraits;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
