import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";

/**
 * A brushed pile attached to each articulated piece. Sample once in joint
 * space so that even the scaled paws have the same length of fibre as the body.
 */
export function createPlushPile() {
  let seed = 179;
  function random() {
    seed = Math.imul(seed, 16807) >>> 0;
    return seed / 4294967296;
  }

  // Short loops in the backing fabric remain visible between the longer fibres.
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const i = (row * size + col) * 4;
      const prev = i - size * 4;
      const grain = random() * 109 + 146;
      const value = row ? pixels[prev] * 0.55 + grain * 0.45 : grain;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  const weave = new THREE.DataTexture(pixels, size, size);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(3, 1.5);
  weave.magFilter = THREE.LinearFilter;
  weave.minFilter = THREE.LinearMipmapLinearFilter;
  weave.generateMipmaps = true;
  weave.needsUpdate = true;

  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Both sides of a tuft share the outward normal of the underlying cloth.
  cloth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;",
    );
  };
  const pieces: THREE.BufferGeometry[] = [];

  function brush(part: THREE.Mesh, color: string, count: number, length: number, width = 0.011) {
    part.updateMatrix();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(part.matrix);
    const sampler = new MeshSurfaceSampler(part).build();
    // The installed Three.js sampler supports a seed, but its typings lag behind.
    if ("setRandomGenerator" in sampler && typeof sampler.setRandomGenerator === "function") {
      sampler.setRandomGenerator(random);
    }
    const base = new THREE.Color(color);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const tip = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const points = new Float32Array(count * 9);
    const normals = new Float32Array(count * 9);
    const colors = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) {
      sampler.sample(p, n);
      p.applyMatrix4(part.matrix);
      n.applyNormalMatrix(normalMatrix);
      // Adjacent fibres gather in little clumps, combed towards the floor.
      const curl = Math.sin(37 * p.y + 13 * p.z) * Math.cos(43 * p.x - 22 * p.z);
      const size = length * (0.52 + random() * 0.57 + curl * 0.16);
      const shade = 0.65 + 0.44 * random() + 0.12 * curl;
      tangent.set(random() - 0.5, random() - 0.5, random() - 0.5)
        .cross(n).normalize().multiplyScalar(width * (0.42 + random() * 0.66));
      normal.copy(n).addScaledVector(tangent, (random() - 0.5) * 40).normalize();
      tip.set(0.38 * curl + random() * 0.42 - 0.21, -0.85, random() * 0.7 - 0.35);
      tip.addScaledVector(n, 0.67 - tip.dot(n)).multiplyScalar(size).add(p);
      const offset = i * 9;
      p.addScaledVector(tangent, -1).toArray(points, offset);
      p.addScaledVector(tangent, 2).toArray(points, offset + 3);
      tip.toArray(points, offset + 6);
      for (let j = 0; j < 9; j += 3) {
        normal.toArray(normals, offset + j);
        const light = shade * (j === 6 ? 1.42 : 0.73);
        colors[offset + j] = base.r * light;
        colors[offset + j + 1] = base.g * light;
        colors[offset + j + 2] = base.b * light;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(points, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const fibres = new THREE.Mesh(geometry, cloth);
    fibres.receiveShadow = true;
    part.parent?.add(fibres);
    pieces.push(geometry);
  }

  return {
    weave,
    brush,
    dispose() {
      pieces.forEach((piece) => piece.dispose());
      cloth.dispose();
      weave.dispose();
    },
  };
}
