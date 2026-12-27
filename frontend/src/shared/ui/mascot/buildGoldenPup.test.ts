import { Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { buildGoldenPup } from "./buildGoldenPup";
import { QSlumpController } from "./QSlumpController";
import type { MascotMood } from "./types";

it("moves from typing to waving and back to rest on the same rig", () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const pup = buildGoldenPup();
  canvas.mockRestore();
  const controller = new QSlumpController(pup);
  const settle = (mood: MascotMood) => {
    controller.setMood(mood);
    for (let frame = 0; frame < 60; frame++) controller.update(1 / 60);
  };
  try {
    const headset = pup.headPivot.getObjectByName("Headset");
    const laptop = pup.bodyGroup.getObjectByName("Laptop");
    settle("thinking");
    expect(headset?.visible).toBe(true);
    expect(laptop?.visible).toBe(true);
    settle("happy");
    expect(headset?.visible).toBe(false);
    expect(laptop?.visible).toBe(false);
    expect(pup.rightArmPivot.rotation.z).toBeGreaterThan(Math.PI / 2);
    settle("daze");
    expect(Math.abs(pup.rightArmPivot.rotation.z)).toBeLessThan(0.1);
    expect(pup.root.scale.x).toBeCloseTo(1);
    const paw = pup.rightArmPivot.getObjectByName("ChinPaw")!;
    const contact = () => pup.headPivot.worldToLocal(paw.getWorldPosition(new Vector3()));
    const resting = contact();
    expect(pup.headPivot.rotation.z).toBeLessThan(-0.2);
    expect(resting.y).toBeLessThan(-0.1);
    expect(resting.z).toBeGreaterThan(0.7);
    controller.setPointer(1, -1);
    settle("daze");
    expect(contact().distanceTo(resting)).toBeLessThan(0.01);
    controller.setMood("listening");
    controller.update(1 / 60);
    expect(contact().distanceTo(resting)).toBeLessThan(0.1);
    settle("listening");
    expect(contact().y).toBeLessThan(resting.y - 0.4);
  } finally {
    pup.dispose();
  }
});
