import * as THREE from "three";
import { createMascotTextures, type MascotTextures } from "./textures";

export interface QSlumpMaterials {
  porcelain: THREE.MeshPhysicalMaterial;
  blueAccent: THREE.MeshPhysicalMaterial;
  ink: THREE.MeshStandardMaterial;
  textures: MascotTextures;
  dispose: () => void;
}

export function createQSlumpMaterials(): QSlumpMaterials {
  const textures = createMascotTextures();

  const porcelain = new THREE.MeshPhysicalMaterial({
    name: "QSlump_PorcelainBisque",
    color: new THREE.Color("#F4EFE6"),
    vertexColors: true,
    roughness: 1.0,
    roughnessMap: textures.ceramicRoughness,
    bumpMap: textures.ceramicBump,
    bumpScale: 0.0038,
    metalness: 0.0,
    clearcoat: 0.04,
    clearcoatRoughness: 0.72,
    sheen: 0.36,
    sheenRoughness: 0.82,
    sheenColor: new THREE.Color("#FFFDF9"),
    envMapIntensity: 0.78,
  });

  const blueAccent = new THREE.MeshPhysicalMaterial({
    name: "QSlump_CarbonBlueMatte",
    color: new THREE.Color("#0F62FE"),
    vertexColors: true,
    roughness: 1.0,
    roughnessMap: textures.ribbonRoughness,
    bumpMap: textures.ribbonBump,
    bumpScale: 0.0045,
    metalness: 0.02,
    clearcoat: 0.06,
    clearcoatRoughness: 0.58,
    sheen: 0.34,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color("#8BB5FF"),
    envMapIntensity: 0.85,
  });

  const ink = new THREE.MeshStandardMaterial({
    name: "QSlump_CharcoalInk",
    color: new THREE.Color("#1B1F27"),
    roughness: 0.24,
    metalness: 0.05,
    envMapIntensity: 1.05,
  });

  return {
    porcelain,
    blueAccent,
    ink,
    textures,
    dispose: () => {
      porcelain.dispose();
      blueAccent.dispose();
      ink.dispose();
      textures.dispose();
    },
  };
}
