import * as THREE from "three";

/**
 * Bakes smooth procedural crevice Ambient Occlusion into linear vertex colors.
 */
export function applyVertexAO(
  geometry: THREE.BufferGeometry,
  occlusionFn: (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
  ) => number,
  shadowTintHex = "#CFC3B4",
  maxStrength = 0.38,
): void {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const lit = new THREE.Color("#FFFFFF");
  const shadow = new THREE.Color(shadowTintHex);
  const out = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? norm.getX(i) : 0;
    const ny = norm ? norm.getY(i) : 1;
    const nz = norm ? norm.getZ(i) : 0;

    const occ = THREE.MathUtils.clamp(occlusionFn(x, y, z, nx, ny, nz), 0, 1);
    out.lerpColors(lit, shadow, occ * maxStrength);
    colors[i * 3] = out.r;
    colors[i * 3 + 1] = out.g;
    colors[i * 3 + 2] = out.b;
  }

  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}
