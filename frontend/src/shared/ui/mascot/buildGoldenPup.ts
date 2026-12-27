import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createPlushPile } from "./plushPile";
import { buildQSlump } from "./buildQSlump";
import type { MascotMood } from "./types";

type Point = [number, number, number];

/** Soft toy in the same studio and animation rig as the original companion. */
export function buildGoldenPup() {
  const rig = buildQSlump();
  const { bodyGroup, headPivot, materials } = rig;
  const geometries = new Set<THREE.BufferGeometry>();
  const finishes = new Set<THREE.Material>();
  const pile = createPlushPile();
  function felt(color: string) {
    const finish = new THREE.MeshStandardMaterial({ color, roughness: 1, envMapIntensity: 0.52 });
    finishes.add(finish);
    return finish;
  }
  function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, finish: THREE.Material, at: Point) {
    const part = new THREE.Mesh(geometry, finish);
    geometries.add(geometry);
    part.position.set(...at);
    part.castShadow = part.receiveShadow = true;
    parent.add(part);
    return part;
  }
  const sphere = new THREE.SphereGeometry(1, 40, 32);
  function oval(parent: THREE.Object3D, finish: THREE.Material, at: Point, radii: Point) {
    const part = mesh(parent, sphere, finish, at);
    part.scale.set(...radii);
    return part;
  }
  function stroke(parent: THREE.Object3D, finish: THREE.Material, points: Point[], radius: number) {
    const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return mesh(parent, new THREE.TubeGeometry(path, 32, radius, 10), finish, [0, 0, 0]);
  }

  const wheat = "#dca86f";
  const flax = "#dfaf7a";
  const earColor = "#d39c67";
  const honey = felt(wheat);
  const earFabric = felt(earColor);
  const cream = felt(flax);
  const thread = felt("#251817");
  for (const fabric of [honey, cream, earFabric, thread]) {
    fabric.map = fabric.bumpMap = pile.weave;
    fabric.bumpScale = fabric === thread ? 0.02 : 0.012;
  }
  const reflection = new THREE.MeshBasicMaterial({ color: "#fff1d8" });
  finishes.add(reflection);
  materials.ink.color.set("#311913");
  materials.ink.roughness = 0.86;
  materials.ink.envMapIntensity = 0.24;
  rig.headMesh.material = rig.torsoMesh.material = honey;
  const neckHeight = 1.03;
  const shoulderHeight = 0.695;
  const pawDrop = shoulderHeight - 0.163;
  headPivot.scale.set(0.714, 0.806, 0.79);
  headPivot.position.y = neckHeight;
  rig.torsoMesh.scale.set(0.79, 1.33, 0.73);
  rig.collarGroup.visible = rig.mouthAnchor.visible = false;
  rig.tailPivot.children.forEach((part) => {
    if (part instanceof THREE.Mesh) part.material = honey;
  });

  // The muzzle almost meets the eyes, with just a short embroidered seam below the nose.
  const snout = oval(headPivot, cream, [0, 0.263, 0.534], [0.414, 0.363, 0.428]);
  const button = oval(headPivot, thread, [0, 0.419, 0.939], [0.167, 0.139, 0.123]);
  stroke(headPivot, thread, [[0, 0.32, 0.967], [0.003, 0.231, 0.971], [0, 0.128, 0.941]], 0.011);
  pile.brush(rig.headMesh, wheat, 12700, 0.046);
  pile.brush(rig.torsoMesh, wheat, 8000, 0.056);
  pile.brush(snout, flax, 8400, 0.031, 0.009);
  pile.brush(button, "#271c19", 2100, 0.011, 0.005);
  for (const side of [-1, 1]) {
    stroke(headPivot, thread, [[0, 0.128, 0.941], [side * 0.033, 0.119, 0.935],
      [side * 0.066, 0.114, 0.927]], 0.01);
    const left = side < 0;
    const eye = left ? rig.leftEyeSlot : rig.rightEyeSlot;
    eye.scale.set(1.4, 1.7, 1.84);
    const bead = left ? rig.leftEyeBead : rig.rightEyeBead;
    oval(bead, reflection, [0.009, 0.015, 0.044], [0.009, 0.009, 0.006]);

    // Fold the top close to the temple, with more weight and a gentle curl at the tip.
    const pivot = left ? rig.leftEarPivot : rig.rightEarPivot;
    pivot.clear();
    pivot.position.set(side * 0.498, 0.542, 0.085);
    const ear = new THREE.SphereGeometry(1, 40, 36);
    const pos = ear.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = (1 - pos.getY(i)) / 2;
      const bend = 0.222 * Math.sin(u * 2.24);
      pos.setXYZ(i,
        side * bend + pos.getX(i) * (0.083 + 0.058 * u),
        0.062 - u * (left ? 0.88 : 0.825),
        0.13 * u + pos.getZ(i) * (0.162 + 0.126 * u),
      );
    }
    ear.computeVertexNormals();
    pile.brush(mesh(pivot, ear, earFabric, [0, 0, 0]), earColor, 2900, 0.046);

    const arm = left ? rig.leftArmPivot : rig.rightArmPivot;
    arm.clear();
    arm.position.set(side * 0.255, shoulderHeight, 0.318);
    if (left) {
      const foreleg = oval(arm, honey, [-side * 0.024, -pawDrop / 2, 0.159], [0.126, 0.4, 0.139]);
      foreleg.rotation.set(-Math.atan2(0.293, pawDrop), 0, -side * 0.135);
      const paw = oval(arm, honey, [-side * 0.056, -pawDrop, 0.293], [0.135, 0.144, 0.15]);
      pile.brush(foreleg, wheat, 1900, 0.057);
      pile.brush(paw, wheat, 1000, 0.053);
    }
    const leg = rig.legs[left ? 0 : 1];
    leg.material = honey;
    leg.position.set(side * 0.408, 0.182, 0.238);
    leg.scale.set(1.13, 1.32, 1.12);
    pile.brush(leg, wheat, 2000, 0.051);
  }

  // Two padded sections let the paw reach the chin without turning the
  // whole arm through the chest. All three pieces move with their own pile.
  const upper = new THREE.Group();
  const lower = new THREE.Group();
  const hand = new THREE.Group();
  hand.name = "ChinPaw";
  const arm = rig.rightArmPivot;
  arm.add(upper, lower, hand);
  for (const segment of [upper, lower]) {
    const padding = oval(segment, honey, [0, 0, 0], [0.129, 0.235, 0.13]);
    pile.brush(padding, wheat, 1250, 0.051);
  }
  pile.brush(oval(hand, honey, [0, 0, 0], [0.142, 0.153, 0.152]), wheat, 1150, 0.052);

  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const chin = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const inverse = new THREE.Quaternion();
  function align(segment: THREE.Group, start: THREE.Vector3, end: THREE.Vector3) {
    axis.subVectors(end, start);
    segment.position.lerpVectors(start, end, 0.5);
    segment.scale.y = (axis.length() + 0.193) / 0.47;
    segment.quaternion.setFromUnitVectors(up, axis.normalize());
  }

  function supportChin(amount: number) {
    // Track the underside of the muzzle, even when following the pointer.
    chin.set(0.163, -0.166, 0.811).multiply(headPivot.scale)
      .applyQuaternion(headPivot.quaternion).add(headPivot.position)
      .sub(arm.position).applyQuaternion(inverse.copy(arm.quaternion).invert());
    hand.position.set(-0.056, -pawDrop, 0.293).lerp(chin, amount);
    // Arc forward around the belly, then let the elbow settle out to the side.
    hand.position.z += 0.14 * Math.sin(amount * Math.PI);
    elbow.set(-0.02 + 0.152 * amount, -pawDrop / 2, 0.154 + 0.065 * amount);
    align(upper, origin, elbow);
    align(lower, elbow, hand.position);
  }

  const graphite = felt("#323138");
  const metal = new THREE.MeshStandardMaterial({ color: "#565764", roughness: 0.42, metalness: 0.28 });
  finishes.add(metal);
  const headset = new THREE.Group();
  headset.name = "Headset";
  headPivot.add(headset);
  stroke(headset, graphite, [[-0.737, 0.456, 0.115], [-0.56, 0.887, 0.09], [0, 1.038, 0.07],
    [0.56, 0.887, 0.09], [0.737, 0.456, 0.115]], 0.048);
  for (const side of [-1, 1]) {
    oval(headset, graphite, [side * 0.749, 0.422, 0.195], [0.122, 0.249, 0.242]);
    oval(headset, metal, [side * 0.812, 0.422, 0.212], [0.086, 0.211, 0.205]);
  }
  const laptop = new THREE.Group();
  laptop.name = "Laptop";
  bodyGroup.add(laptop);
  laptop.position.set(0, 0.055, 0.804);
  mesh(laptop, new RoundedBoxGeometry(1.02, 0.048, 0.49, 3, 0.023), graphite, [0, 0, 0]);
  const lid = mesh(laptop, new RoundedBoxGeometry(1.02, 0.59, 0.047, 3, 0.031), metal, [0, 0.294, 0.247]);
  lid.rotation.x = 0.18;
  oval(lid, cream, [0, 0, 0.024], [0.04, 0.04, 0.005]);

  let rest: number | undefined;
  let wave = 0;
  let work = 0;
  function pose(mood: MascotMood, t: number, dt: number) {
    const idle = mood === "daze" || mood === "blank";
    rest = THREE.MathUtils.damp(rest ?? (idle ? 1 : 0), idle ? 1 : 0, idle ? 4.5 : 7, dt);
    const lean = THREE.MathUtils.smoothstep(rest, 0, 0.85);
    const lift = THREE.MathUtils.smoothstep(rest, 0.11, 1);
    work = THREE.MathUtils.damp(work, mood === "thinking" ? 1 : 0, 12, dt);
    wave = THREE.MathUtils.damp(wave, mood === "happy" ? 1 : 0, 9, dt);
    if (mood === "happy") {
      rig.leftEyeHappy.visible = rig.rightEyeHappy.visible = false;
      rig.leftEyeBead.visible = rig.rightEyeBead.visible = true;
    }
    rig.rightArmPivot.rotation.z += wave * (1.94 + Math.sin(3.4 * t) * 0.106);
    rig.rightArmPivot.rotation.x -= wave * 0.43;
    rig.root.position.y = work * 0.137;
    rig.root.scale.setScalar(1 - work * 0.06);
    headset.visible = laptop.visible = work > 0.01;
    headset.scale.setScalar(0.72 + work * 0.28);
    laptop.scale.setScalar(work);
    headPivot.rotation.x *= 0.62;
    headPivot.rotation.y = headPivot.rotation.y * 0.68 + 0.095;
    headPivot.rotation.x += -0.097 + work * (0.274 + Math.sin(5 * t) * 0.025);
    headPivot.rotation.z -= 0.17 * work;
    // A small shift of weight keeps the nose above the supporting paw.
    headPivot.rotation.z += lean * (-0.42 + 0.028 * Math.sin(t * 0.95));
    headPivot.rotation.x -= lean * (0.044 + 0.014 * Math.sin(t * 1.48));
    headPivot.position.x = -0.058 * lean;
    headPivot.position.y = neckHeight - 0.023 * lift;
    rig.rightEarPivot.rotation.z += 0.21 * lean;
    rig.leftEarPivot.rotation.z += 0.18 * lean;
    const tap = Math.sin(t * 16) * 0.095;
    rig.leftArmPivot.rotation.x -= work * (0.19 + tap);
    rig.rightArmPivot.rotation.x -= work * (0.19 - tap);
    supportChin(lift);
  }
  return {
    ...rig,
    eyeHeight: 0.55,
    pose,
    dispose() {
      geometries.forEach((geo) => geo.dispose());
      finishes.forEach((finish) => finish.dispose());
      pile.dispose();
      rig.dispose();
    },
  };
}
