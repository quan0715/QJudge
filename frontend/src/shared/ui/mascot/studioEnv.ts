import * as THREE from "three";

/**
 * Custom miniature studio-softbox PMREM environment for matte ceramic depth.
 */
export function createSoftboxStudioEnv(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#1E232D");

  const disposables: Array<{ dispose: () => void }> = [];

  const addPanel = (
    color: string,
    intensity: number,
    size: [number, number],
    pos: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0],
  ) => {
    const geo = new THREE.PlaneGeometry(size[0], size[1]);
    const col = new THREE.Color(color).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  addPanel("#FFF8EC", 2.35, [7.5, 6.0], [4.2, 5.5, 3.8]);
  addPanel("#D8E6FF", 1.15, [6.5, 5.0], [-5.2, 2.4, 2.8]);
  addPanel("#EEF4FF", 1.75, [4.0, 6.0], [-3.8, 3.2, -5.0]);
  addPanel("#EAE1D4", 0.72, [10.0, 10.0], [0, -4.5, 0.5]);

  const target = pmrem.fromScene(envScene, 0.045);
  for (const d of disposables) d.dispose();
  pmrem.dispose();

  return target.texture;
}
