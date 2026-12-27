import * as THREE from "three";
import type { MascotMood } from "./types";
import { applyVertexAO } from "./bakeAo";
import { createQSlumpMaterials, type QSlumpMaterials } from "./materials";

export interface QSlumpRig {
  eyeHeight: number;
  pose?: (mood: MascotMood, time: number, dt: number) => void;
  torsoMesh: THREE.Mesh;
  legs: THREE.Mesh[];
  collarGroup: THREE.Group;
  mouthAnchor: THREE.Group;
  root: THREE.Group;
  squashGroup: THREE.Group;
  bodyGroup: THREE.Group;
  headPivot: THREE.Group;
  headMesh: THREE.Mesh;
  leftEarPivot: THREE.Group;
  rightEarPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  tailPivot: THREE.Group;
  faceGroup: THREE.Group;
  leftEyeSlot: THREE.Group;
  rightEyeSlot: THREE.Group;
  leftEyeBead: THREE.Mesh;
  rightEyeBead: THREE.Mesh;
  leftEyeHappy: THREE.Mesh;
  rightEyeHappy: THREE.Mesh;
  leftEyeSleepy: THREE.Mesh;
  rightEyeSleepy: THREE.Mesh;
  mouthFlat: THREE.Mesh;
  mouthO: THREE.Mesh;
  mouthSmile: THREE.Mesh;
  materials: QSlumpMaterials;
  projectToHeadFront: (
    x: number,
    y: number,
    offset?: number,
  ) => {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  };
  dispose: () => void;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createLoftedCurveGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  radiusAt: (t: number) => number,
  tubularSegments = 36,
  radialSegments = 28,
  scaleX = 1,
  scaleZ = 1,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = tubularSegments + 1;
  const capRings = 8;
  const totalRings = capRings + ringCount + capRings;
  let ringIdx = 0;

  const startCenter = curve.getPointAt(0);
  const startTangent = frames.tangents[0].clone().negate();
  const startNormal = frames.normals[0];
  const startBinormal = frames.binormals[0];
  const startR = radiusAt(0);

  const addRing = (
    center: THREE.Vector3,
    nVec: THREE.Vector3,
    bVec: THREE.Vector3,
    axialDir: THREE.Vector3,
    r: number,
    axialOffset: number,
    normalTilt: number,
  ) => {
    const vCoord = ringIdx / Math.max(1, totalRings - 1);
    const ringCenter = center.clone().addScaledVector(axialDir, axialOffset);
    for (let j = 0; j <= radialSegments; j++) {
      const uCoord = j / radialSegments;
      const theta = uCoord * Math.PI * 2;
      const cos = Math.cos(theta) * scaleX;
      const sin = Math.sin(theta) * scaleZ;
      const radialDir = new THREE.Vector3()
        .addScaledVector(nVec, cos)
        .addScaledVector(bVec, sin);
      const vertex = ringCenter.clone().addScaledVector(radialDir, r);
      const normal = radialDir
        .clone()
        .normalize()
        .multiplyScalar(Math.cos(normalTilt))
        .addScaledVector(axialDir, Math.sin(normalTilt))
        .normalize();
      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(uCoord, vCoord);
    }
    ringIdx++;
  };

  for (let c = capRings; c >= 1; c--) {
    const phi = (c / capRings) * (Math.PI / 2);
    addRing(
      startCenter,
      startNormal,
      startBinormal,
      startTangent,
      startR * Math.cos(phi),
      startR * Math.sin(phi),
      phi,
    );
  }

  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    const r = radiusAt(t);
    addRing(p, frames.normals[i], frames.binormals[i], frames.tangents[i], r, 0, 0);
  }

  const endCenter = curve.getPointAt(1);
  const endTangent = frames.tangents[tubularSegments].clone();
  const endNormal = frames.normals[tubularSegments];
  const endBinormal = frames.binormals[tubularSegments];
  const endR = radiusAt(1);

  for (let c = 1; c <= capRings; c++) {
    const phi = (c / capRings) * (Math.PI / 2);
    addRing(
      endCenter,
      endNormal,
      endBinormal,
      endTangent,
      endR * Math.cos(phi),
      endR * Math.sin(phi),
      phi,
    );
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < totalRings - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createSeatedTorsoGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.34, 0.0),
    new THREE.Vector2(0.47, 0.03),
    new THREE.Vector2(0.55, 0.12),
    new THREE.Vector2(0.57, 0.25),
    new THREE.Vector2(0.55, 0.40),
    new THREE.Vector2(0.50, 0.55),
    new THREE.Vector2(0.43, 0.69),
    new THREE.Vector2(0.36, 0.80),
    new THREE.Vector2(0.30, 0.87),
    new THREE.Vector2(0.0, 0.89),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const bellyBand =
      smoothstep(0.06, 0.28, y) * (1 - smoothstep(0.48, 0.8, y));
    if (z > 0) {
      z += bellyBand * 0.055 * (z / Math.max(0.001, Math.hypot(x, z)));
    }
    pos.setXYZ(i, x * 1.03, y, z * 1.04);
  }
  geo.computeVertexNormals();

  applyVertexAO(
    geo,
    (x, y, z, _nx, ny) => {
      const floorRim = 1 - smoothstep(0.0, 0.14, y);
      const neckShadow = smoothstep(0.66, 0.84, y);
      const armCrease =
        smoothstep(0.36, 0.52, Math.abs(x)) *
        smoothstep(0.24, 0.42, y) *
        (1 - smoothstep(0.62, 0.78, y));
      const legCrease =
        smoothstep(0.18, 0.42, z) *
        (1 - smoothstep(0.14, 0.34, y)) *
        smoothstep(0.1, 0.28, Math.abs(x));
      const downward = Math.max(0, -ny) * 0.25;
      return Math.min(
        1,
        floorRim * 0.72 +
          neckShadow * 0.88 +
          armCrease * 0.52 +
          legCrease * 0.58 +
          downward,
      );
    },
    "#C8BBAE",
    0.38,
  );

  return geo;
}

function createMochiHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 64, 48);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    const cheek = Math.max(0, -ny);
    const crown = Math.max(0, ny);
    const rx = 0.635 + 0.048 * Math.sin(cheek * Math.PI * 0.85) - 0.032 * crown;
    const ry = 0.548;
    const rz = 0.585 + 0.03 * cheek * (nz > 0 ? 1 : 0.4);

    pos.setXYZ(i, nx * rx, ny * ry + 0.41, nz * rz);
  }
  geo.computeVertexNormals();

  applyVertexAO(
    geo,
    (x, y, _z, _nx, ny) => {
      const underJaw = 1 - smoothstep(-0.1, 0.22, y);
      const earCrease =
        smoothstep(0.45, 0.64, Math.abs(x)) *
        smoothstep(0.08, 0.35, y) *
        (1 - smoothstep(0.48, 0.72, y));
      const bottomShade = Math.max(0, -ny) * 0.35;
      return Math.min(1, underJaw * 0.72 + earCrease * 0.45 + bottomShade);
    },
    "#C8BBAE",
    0.34,
  );

  return geo;
}

function createDroopingEarGeometry(side: -1 | 1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(side * 0.075, -0.1, 0.025),
    new THREE.Vector3(side * 0.135, -0.24, 0.045),
    new THREE.Vector3(side * 0.155, -0.37, 0.035),
    new THREE.Vector3(side * 0.145, -0.45, 0.02),
  ]);
  const geo = createLoftedCurveGeometry(
    curve,
    (t) => {
      const topTaper = 0.052 + 0.082 * smoothstep(0, 0.62, t);
      const bottomRound = 1 - 0.14 * smoothstep(0.75, 1.0, t);
      return topTaper * bottomRound;
    },
    36,
    28,
    0.72,
    1.12,
  );

  applyVertexAO(
    geo,
    (_x, y, _z, nx, ny) => {
      const innerFace = smoothstep(-0.1, -0.75, nx * side);
      const rootShade = smoothstep(-0.14, 0.02, y);
      const bottomShade = Math.max(0, -ny) * 0.22;
      return Math.min(1, innerFace * 0.68 + rootShade * 0.48 + bottomShade);
    },
    "#C8BBAE",
    0.26,
  );

  return geo;
}

function createArmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.045, -0.13, 0.075),
    new THREE.Vector3(side * 0.005, -0.25, 0.18),
    new THREE.Vector3(-side * 0.05, -0.32, 0.245),
  ]);
  const geo = createLoftedCurveGeometry(
    curve,
    (t) => 0.112 - 0.018 * t,
    28,
    24,
    0.96,
    1.04,
  );

  applyVertexAO(
    geo,
    (_x, y, _z, nx, ny) => {
      const innerFace = smoothstep(-0.1, -0.8, nx * side);
      const shoulder = smoothstep(-0.12, 0.03, y);
      const bottomShade = Math.max(0, -ny) * 0.28;
      return Math.min(1, innerFace * 0.65 + shoulder * 0.55 + bottomShade);
    },
    "#C8BBAE",
    0.26,
  );

  return geo;
}

function createTailGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.05, -0.11),
    new THREE.Vector3(0.04, 0.16, -0.2),
    new THREE.Vector3(0.05, 0.29, -0.21),
    new THREE.Vector3(0.045, 0.37, -0.17),
  ]);
  const geo = createLoftedCurveGeometry(
    curve,
    (t) => {
      const swell = 0.058 + 0.032 * Math.sin(t * Math.PI * 0.85);
      const tip = 1 - 0.36 * smoothstep(0.75, 1.0, t);
      return swell * tip;
    },
    30,
    22,
    0.94,
    1.06,
  );

  applyVertexAO(
    geo,
    (_x, y, z) => {
      const base = smoothstep(-0.1, 0.03, z) * (1 - smoothstep(0.05, 0.22, y));
      return base * 0.85;
    },
    "#062573",
    0.45,
  );

  return geo;
}

function createRibbonTailGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.024, 0);
  s.lineTo(0.024, 0);
  s.bezierCurveTo(0.038, -0.07, 0.052, -0.135, 0.046, -0.175);
  s.quadraticCurveTo(0, -0.195, -0.046, -0.175);
  s.bezierCurveTo(-0.052, -0.135, -0.038, -0.07, -0.024, 0);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.center();
  geo.translate(0, -0.085, 0);

  applyVertexAO(
    geo,
    (_x, y, _z, _nx, _ny, nz) => {
      const topUnderKnot = smoothstep(-0.08, 0.01, y);
      const backFace = Math.max(0, -nz) * 0.45;
      return Math.min(1, topUnderKnot * 0.72 + backFace);
    },
    "#062573",
    0.42,
  );

  return geo;
}

function createCollarRingGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const count = 48;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rx = 0.365;
    const rz = 0.382;
    const frontFactor = Math.max(0, Math.cos(a));
    const y = 0.795 - 0.03 * frontFactor * frontFactor;
    pts.push(new THREE.Vector3(Math.sin(a) * rx, y, Math.cos(a) * rz));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const geo = new THREE.TubeGeometry(curve, 64, 0.052, 20, true);

  applyVertexAO(
    geo,
    (x, y, z, _nx, ny) => {
      const underside = Math.max(0, -ny) * 0.65;
      const topShadow = smoothstep(0.81, 0.85, y) * 0.55;
      const underKnot =
        (1 - smoothstep(0.0, 0.14, Math.abs(x))) *
        smoothstep(0.28, 0.42, z) *
        0.55;
      return Math.min(1, underside + topShadow + underKnot);
    },
    "#062573",
    0.42,
  );

  return geo;
}

function createEyeHappyGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.046, -0.011, -0.005),
    new THREE.Vector3(-0.023, 0.013, 0.002),
    new THREE.Vector3(0, 0.021, 0.004),
    new THREE.Vector3(0.023, 0.013, 0.002),
    new THREE.Vector3(0.046, -0.011, -0.005),
  ]);
  return new THREE.TubeGeometry(curve, 24, 0.0135, 12, false);
}

function createMouthSmileGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.044, 0.011, -0.004),
    new THREE.Vector3(-0.021, -0.005, 0.002),
    new THREE.Vector3(0, -0.01, 0.004),
    new THREE.Vector3(0.021, -0.005, 0.002),
    new THREE.Vector3(0.044, 0.011, -0.004),
  ]);
  return new THREE.TubeGeometry(curve, 24, 0.0115, 12, false);
}

export function buildQSlump(): QSlumpRig {
  const materials = createQSlumpMaterials();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  const root = new THREE.Group();
  root.name = "QSlump_Root";

  const squashGroup = new THREE.Group();
  squashGroup.name = "QSlump_SquashGroup";
  root.add(squashGroup);

  const bodyGroup = new THREE.Group();
  bodyGroup.name = "QSlump_BodyGroup";
  squashGroup.add(bodyGroup);

  const torsoMesh = new THREE.Mesh(
    trackGeo(createSeatedTorsoGeometry()),
    materials.porcelain,
  );
  torsoMesh.name = "Torso";
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyGroup.add(torsoMesh);

  const legGeo = trackGeo(new THREE.CapsuleGeometry(0.15, 0.21, 16, 28));
  applyVertexAO(
    legGeo,
    (_x, y, z) => {
      const bottom = smoothstep(0.04, -0.15, z) * 0.55;
      const rootJoint = smoothstep(0.02, 0.18, y) * 0.45;
      return Math.min(1, bottom + rootJoint);
    },
    "#C8BBAE",
    0.34,
  );
  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    const leg = new THREE.Mesh(legGeo, materials.porcelain);
    leg.name = side < 0 ? "Leg_Left" : "Leg_Right";
    leg.position.set(side * 0.285, 0.145, 0.355);
    leg.rotation.set(Math.PI / 2 - 0.07, side * 0.36, 0);
    leg.scale.set(1.06, 1.0, 0.92);
    leg.castShadow = true;
    leg.receiveShadow = true;
    bodyGroup.add(leg);
    legs.push(leg);
  }

  const leftArmPivot = new THREE.Group();
  leftArmPivot.name = "ArmPivot_Left";
  leftArmPivot.position.set(-0.44, 0.66, 0.04);
  const leftArmMesh = new THREE.Mesh(
    trackGeo(createArmGeometry(-1)),
    materials.porcelain,
  );
  leftArmMesh.name = "Arm_Left";
  leftArmMesh.castShadow = true;
  leftArmMesh.receiveShadow = true;
  leftArmPivot.add(leftArmMesh);
  bodyGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.name = "ArmPivot_Right";
  rightArmPivot.position.set(0.44, 0.66, 0.04);
  const rightArmMesh = new THREE.Mesh(
    trackGeo(createArmGeometry(1)),
    materials.porcelain,
  );
  rightArmMesh.name = "Arm_Right";
  rightArmMesh.castShadow = true;
  rightArmMesh.receiveShadow = true;
  rightArmPivot.add(rightArmMesh);
  bodyGroup.add(rightArmPivot);

  const collarGroup = new THREE.Group();
  collarGroup.name = "Collar_Group";
  const collarRing = new THREE.Mesh(
    trackGeo(createCollarRingGeometry()),
    materials.blueAccent,
  );
  collarRing.name = "Collar_Ring";
  collarRing.castShadow = true;
  collarRing.receiveShadow = true;
  collarGroup.add(collarRing);

  const knotGeo = trackGeo(new THREE.SphereGeometry(0.068, 24, 20));
  applyVertexAO(
    knotGeo,
    (_x, y, z) => (y < 0 || z < 0 ? 0.55 : 0.08),
    "#062573",
    0.35,
  );
  const knotMesh = new THREE.Mesh(knotGeo, materials.blueAccent);
  knotMesh.name = "Collar_Knot";
  knotMesh.position.set(0, 0.755, 0.425);
  knotMesh.scale.set(1.15, 0.92, 0.78);
  knotMesh.castShadow = true;
  collarGroup.add(knotMesh);

  const ribbonGeo = trackGeo(createRibbonTailGeometry());
  for (const side of [-1, 1] as const) {
    const ribbon = new THREE.Mesh(ribbonGeo, materials.blueAccent);
    ribbon.name = side < 0 ? "Ribbon_Left" : "Ribbon_Right";
    ribbon.position.set(side * 0.036, 0.735, 0.435);
    ribbon.rotation.set(-0.34, side * 0.14, side * 0.38);
    ribbon.castShadow = true;
    collarGroup.add(ribbon);
  }
  bodyGroup.add(collarGroup);

  const tailPivot = new THREE.Group();
  tailPivot.name = "TailPivot";
  tailPivot.position.set(0, 0.17, -0.47);
  const tailMesh = new THREE.Mesh(
    trackGeo(createTailGeometry()),
    materials.blueAccent,
  );
  tailMesh.name = "QTail";
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  tailPivot.add(tailMesh);
  bodyGroup.add(tailPivot);

  const headPivot = new THREE.Group();
  headPivot.name = "HeadPivot";
  headPivot.position.set(0, 0.81, 0.015);
  squashGroup.add(headPivot);

  const headGeo = trackGeo(createMochiHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, materials.porcelain);
  headMesh.name = "Head";
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  const leftEarPivot = new THREE.Group();
  leftEarPivot.name = "EarPivot_Left";
  leftEarPivot.position.set(-0.48, 0.56, -0.02);
  const leftEarMesh = new THREE.Mesh(
    trackGeo(createDroopingEarGeometry(-1)),
    materials.porcelain,
  );
  leftEarMesh.name = "Ear_Left";
  leftEarMesh.castShadow = true;
  leftEarMesh.receiveShadow = true;
  leftEarPivot.add(leftEarMesh);
  headPivot.add(leftEarPivot);

  const rightEarPivot = new THREE.Group();
  rightEarPivot.name = "EarPivot_Right";
  rightEarPivot.position.set(0.48, 0.56, -0.02);
  const rightEarMesh = new THREE.Mesh(
    trackGeo(createDroopingEarGeometry(1)),
    materials.porcelain,
  );
  rightEarMesh.name = "Ear_Right";
  rightEarMesh.castShadow = true;
  rightEarMesh.receiveShadow = true;
  rightEarPivot.add(rightEarMesh);
  headPivot.add(rightEarPivot);

  const localRaycastHead = new THREE.Mesh(headGeo);
  localRaycastHead.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDir = new THREE.Vector3(0, 0, -1);
  const zAxis = new THREE.Vector3(0, 0, 1);

  const projectToHeadFront = (x: number, y: number, offset = 0.012) => {
    rayOrigin.set(x, y, 2.0);
    raycaster.set(rayOrigin, rayDir);
    const hits = raycaster.intersectObject(localRaycastHead, false);
    if (hits.length > 0 && hits[0].face) {
      const localNormal = hits[0].face.normal.clone().normalize();
      const localPt = hits[0].point.clone().addScaledVector(localNormal, offset);
      const q = new THREE.Quaternion().setFromUnitVectors(zAxis, localNormal);
      return { position: localPt, quaternion: q };
    }
    return {
      position: new THREE.Vector3(x, y, 0.59 + offset),
      quaternion: new THREE.Quaternion(),
    };
  };

  const faceGroup = new THREE.Group();
  faceGroup.name = "FaceGroup";
  headPivot.add(faceGroup);

  const eyeBeadGeo = trackGeo(new THREE.SphereGeometry(0.047, 24, 20));
  const eyeHappyGeo = trackGeo(createEyeHappyGeometry());
  const eyeSleepyGeo = trackGeo(new THREE.CapsuleGeometry(0.0125, 0.064, 8, 16));
  eyeSleepyGeo.rotateZ(Math.PI / 2);

  const createEyeSlot = (side: -1 | 1) => {
    const slot = new THREE.Group();
    slot.name = side < 0 ? "EyeSlot_Left" : "EyeSlot_Right";
    const proj = projectToHeadFront(side * 0.23, 0.35, 0.008);
    slot.position.copy(proj.position);
    slot.quaternion.copy(proj.quaternion);

    const bead = new THREE.Mesh(eyeBeadGeo, materials.ink);
    bead.name = side < 0 ? "EyeBead_Left" : "EyeBead_Right";
    bead.scale.set(0.92, 1.06, 0.45);

    const happy = new THREE.Mesh(eyeHappyGeo, materials.ink);
    happy.name = side < 0 ? "EyeHappy_Left" : "EyeHappy_Right";
    happy.position.z = 0.005;
    happy.visible = false;

    const sleepy = new THREE.Mesh(eyeSleepyGeo, materials.ink);
    sleepy.name = side < 0 ? "EyeSleepy_Left" : "EyeSleepy_Right";
    sleepy.position.z = 0.004;
    sleepy.visible = false;

    slot.add(bead, happy, sleepy);
    faceGroup.add(slot);
    return { slot, bead, happy, sleepy };
  };

  const leftEye = createEyeSlot(-1);
  const rightEye = createEyeSlot(1);

  const mouthAnchor = new THREE.Group();
  mouthAnchor.name = "MouthSlot";
  const mouthProj = projectToHeadFront(0, 0.235, 0.01);
  mouthAnchor.position.copy(mouthProj.position);
  mouthAnchor.quaternion.copy(mouthProj.quaternion);

  const mouthFlatGeo = trackGeo(new THREE.CapsuleGeometry(0.012, 0.058, 8, 16));
  mouthFlatGeo.rotateZ(Math.PI / 2);
  const mouthFlat = new THREE.Mesh(mouthFlatGeo, materials.ink);
  mouthFlat.name = "Mouth_Flat";

  const mouthOGeo = trackGeo(new THREE.SphereGeometry(0.027, 20, 16));
  const mouthO = new THREE.Mesh(mouthOGeo, materials.ink);
  mouthO.name = "Mouth_O";
  mouthO.scale.set(0.92, 1.08, 0.45);
  mouthO.visible = false;

  const mouthSmile = new THREE.Mesh(
    trackGeo(createMouthSmileGeometry()),
    materials.ink,
  );
  mouthSmile.name = "Mouth_Smile";
  mouthSmile.position.z = 0.004;
  mouthSmile.visible = false;

  mouthAnchor.add(mouthFlat, mouthO, mouthSmile);
  faceGroup.add(mouthAnchor);

  return {
    eyeHeight: 0.35,
    torsoMesh,
    legs,
    collarGroup,
    mouthAnchor,
    root,
    squashGroup,
    bodyGroup,
    headPivot,
    headMesh,
    leftEarPivot,
    rightEarPivot,
    leftArmPivot,
    rightArmPivot,
    tailPivot,
    faceGroup,
    leftEyeSlot: leftEye.slot,
    rightEyeSlot: rightEye.slot,
    leftEyeBead: leftEye.bead,
    rightEyeBead: rightEye.bead,
    leftEyeHappy: leftEye.happy,
    rightEyeHappy: rightEye.happy,
    leftEyeSleepy: leftEye.sleepy,
    rightEyeSleepy: rightEye.sleepy,
    mouthFlat,
    mouthO,
    mouthSmile,
    materials,
    projectToHeadFront,
    dispose: () => {
      for (const g of geometriesToDispose) g.dispose();
      materials.dispose();
    },
  };
}
