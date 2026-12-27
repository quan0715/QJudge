import * as THREE from "three";
import type { QSlumpRig } from "./buildQSlump";
import { DEFAULT_TUNING, type MascotMood, type MascotTuning } from "./types";

class SpringValue {
  value: number;
  velocity = 0;

  constructor(initial = 0) {
    this.value = initial;
  }

  step(target: number, stiffness: number, damping: number, dt: number): number {
    const force = (target - this.value) * stiffness;
    this.velocity = (this.velocity + force * dt) * Math.exp(-damping * dt);
    this.value += this.velocity * dt;
    return this.value;
  }
}

export class QSlumpController {
  private rig: QSlumpRig;
  private mood: MascotMood = "daze";
  private tuning: MascotTuning = { ...DEFAULT_TUNING };
  private pointer = new THREE.Vector2(0, 0);
  private canvasHovered = false;
  private externalHovered = false;
  private lookingDown = false;
  private dragging = false;
  private dragTargetYaw = 0;
  private dragTargetPitch = 0;
  private prevSpinYaw = 0;

  private time = 0;
  private pokeTimer = 0;
  private easterEggTimer = 0;
  private greetTimer = 0;
  private pokeTimestamps: number[] = [];
  private blinkTimer = 2.8;
  private blinkProgress = 0;
  private pendingDoubleBlink = false;

  private headYaw = new SpringValue(0);
  private headPitch = new SpringValue(0);
  private headRoll = new SpringValue(0);
  private eyeLookX = new SpringValue(0);
  private eyeLookY = new SpringValue(0);
  private squashY = new SpringValue(1);
  private leftEarSwing = new SpringValue(0);
  private rightEarSwing = new SpringValue(0);
  private tailWag = new SpringValue(0);
  private bodyBob = new SpringValue(0);
  private spinYaw = new SpringValue(0);
  private spinPitch = new SpringValue(0);

  private lastEyeSpacing = -1;

  constructor(rig: QSlumpRig) {
    this.rig = rig;
    this.applyEyeSpacing(this.tuning.eyeSpacing);
  }

  setMood(mood: MascotMood): void {
    this.mood = mood;
  }

  setTuning(tuning: MascotTuning): void {
    this.tuning = { ...tuning };
    if (Math.abs(tuning.eyeSpacing - this.lastEyeSpacing) > 0.001) {
      this.applyEyeSpacing(tuning.eyeSpacing);
    }
  }

  setPointer(x: number, y: number): void {
    this.pointer.set(
      THREE.MathUtils.clamp(x, -1, 1),
      THREE.MathUtils.clamp(y, -1, 1),
    );
  }

  private get isHovered(): boolean {
    return this.canvasHovered || this.externalHovered;
  }

  setHovered(hovered: boolean): void {
    this.canvasHovered = hovered;
  }

  setExternalHovered(hovered: boolean): void {
    const wasHovered = this.externalHovered;
    this.externalHovered = hovered;
    if (!wasHovered && hovered) {
      this.greetTimer = 0.75;
      if (this.blinkProgress <= 0) {
        this.blinkProgress = 0.001;
        this.pendingDoubleBlink = true;
        this.blinkTimer = 0.22;
      }
      this.squashY.velocity += 1.4;
      this.leftEarSwing.velocity += 3.2;
      this.rightEarSwing.velocity -= 3.2;
      this.tailWag.velocity += 5.5;
    }
  }

  setLookingDown(active: boolean): void {
    this.lookingDown = active;
  }

  setDragSpin(yaw: number, pitch: number, active: boolean): void {
    if (active) {
      this.dragging = true;
      this.dragTargetYaw = yaw;
      this.dragTargetPitch = THREE.MathUtils.clamp(pitch, -0.32, 0.38);
    } else if (this.dragging) {
      this.dragging = false;
      const twoPi = Math.PI * 2;
      this.spinYaw.value =
        ((((this.spinYaw.value + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
      this.dragTargetYaw = 0;
      this.dragTargetPitch = 0;
    }
  }

  triggerPoke(): boolean {
    this.pokeTimestamps.push(this.time);
    this.pokeTimestamps = this.pokeTimestamps.filter(
      (stamp) => this.time - stamp <= 1.45,
    );

    this.pokeTimer = 1.15;
    this.squashY.velocity -= 4.2;
    this.leftEarSwing.velocity += 5.5;
    this.rightEarSwing.velocity -= 5.0;
    this.tailWag.velocity += 7.5;
    this.headPitch.velocity -= 1.8;

    if (this.pokeTimestamps.length >= 3 && this.easterEggTimer <= 0) {
      this.pokeTimestamps = [];
      this.easterEggTimer = 2.2;
      this.pokeTimer = 0;
      this.spinYaw.value -= Math.PI * 2;
      this.spinYaw.velocity = 1.5;
      this.squashY.velocity += 2.6;
      this.bodyBob.velocity += 1.4;
      this.leftEarSwing.velocity += 8.5;
      this.rightEarSwing.velocity -= 8.5;
      this.tailWag.velocity += 14;
      return true;
    }
    return false;
  }

  private applyEyeSpacing(spacing: number): void {
    this.lastEyeSpacing = spacing;
    const leftProj = this.rig.projectToHeadFront(-spacing, this.rig.eyeHeight, 0.008);
    const rightProj = this.rig.projectToHeadFront(spacing, this.rig.eyeHeight, 0.008);
    this.rig.leftEyeSlot.position.copy(leftProj.position);
    this.rig.leftEyeSlot.quaternion.copy(leftProj.quaternion);
    this.rig.rightEyeSlot.position.copy(rightProj.position);
    this.rig.rightEyeSlot.quaternion.copy(rightProj.quaternion);
  }

  private updateExpression(dt: number): void {
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkProgress <= 0) {
      this.blinkProgress = 0.001;
      if (!this.pendingDoubleBlink && Math.random() < 0.28) {
        this.pendingDoubleBlink = true;
        this.blinkTimer = 0.24;
      } else {
        this.pendingDoubleBlink = false;
        this.blinkTimer = 3.1 + Math.random() * 2.8;
      }
    }

    let blinkScale = 1;
    if (this.blinkProgress > 0) {
      this.blinkProgress += dt / 0.16;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = 0;
      } else {
        blinkScale = 1 - 0.88 * Math.sin(this.blinkProgress * Math.PI);
      }
    }

    const activeMood: MascotMood =
      this.easterEggTimer > 0
        ? "happy"
        : this.pokeTimer > 0
          ? "listening"
          : this.mood;
    const useHappyEyes = activeMood === "happy";
    const useSleepyEyes = activeMood === "sleepy";
    const useBeadEyes = !useHappyEyes && !useSleepyEyes;

    this.rig.leftEyeBead.visible = useBeadEyes;
    this.rig.rightEyeBead.visible = useBeadEyes;
    this.rig.leftEyeHappy.visible = useHappyEyes;
    this.rig.rightEyeHappy.visible = useHappyEyes;
    this.rig.leftEyeSleepy.visible = useSleepyEyes;
    this.rig.rightEyeSleepy.visible = useSleepyEyes;

    const beadBaseY =
      activeMood === "listening"
        ? 1.18
        : activeMood === "thinking"
          ? 0.94
          : 1.04;
    const rightBeadSquint =
      activeMood === "thinking"
        ? 0.72 + 0.1 * Math.sin(this.time * 2.4)
        : beadBaseY;
    this.rig.leftEyeBead.scale.set(0.92, beadBaseY * blinkScale, 0.45);
    this.rig.rightEyeBead.scale.set(0.92, rightBeadSquint * blinkScale, 0.45);

    if (this.pokeTimer > 0 || activeMood === "listening") {
      this.rig.mouthFlat.visible = false;
      this.rig.mouthO.visible = true;
      this.rig.mouthSmile.visible = false;
    } else if (activeMood === "happy") {
      this.rig.mouthFlat.visible = false;
      this.rig.mouthO.visible = false;
      this.rig.mouthSmile.visible = true;
    } else if (activeMood === "blank" || this.tuning.mouthStyle === "none") {
      this.rig.mouthFlat.visible = false;
      this.rig.mouthO.visible = false;
      this.rig.mouthSmile.visible = false;
    } else {
      this.rig.mouthFlat.visible = true;
      this.rig.mouthO.visible = false;
      this.rig.mouthSmile.visible = false;
      this.rig.mouthFlat.position.x =
        activeMood === "thinking" ? Math.sin(this.time * 1.9) * 0.018 : 0;
    }
  }

  update(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    if (this.pokeTimer > 0) {
      this.pokeTimer = Math.max(0, this.pokeTimer - dt);
    }
    if (this.easterEggTimer > 0) {
      this.easterEggTimer = Math.max(0, this.easterEggTimer - dt);
    }
    if (this.greetTimer > 0) {
      this.greetTimer = Math.max(0, this.greetTimer - dt);
    }

    this.updateExpression(dt);

    const t = this.time;
    const baseTiltRad = THREE.MathUtils.degToRad(this.tuning.headTiltDeg);
    const hovered = this.isHovered;
    const hoverGain = hovered ? 1.28 : 1.0;

    let targetYaw = this.pointer.x * 0.34 * hoverGain;
    let targetPitch = -this.pointer.y * 0.22 * hoverGain;
    let targetRoll = baseTiltRad - this.pointer.x * 0.09;

    if (this.mood === "thinking") {
      targetYaw += Math.sin(t * 1.1) * 0.1;
      targetRoll += 0.14;
      targetPitch -= 0.07;
    } else if (this.mood === "sleepy") {
      targetPitch += 0.14 + Math.sin(t * 1.1) * 0.04;
      targetRoll += 0.08;
      targetYaw *= 0.35;
    } else if (this.mood === "listening") {
      targetRoll += 0.1;
      targetPitch -= 0.06;
    } else if (this.mood === "happy") {
      targetRoll += Math.sin(t * 4.2) * 0.06;
      targetPitch -= 0.04;
    }

    if (this.lookingDown && this.easterEggTimer <= 0 && this.pokeTimer <= 0) {
      targetYaw *= 0.45;
      targetPitch += 0.24;
      targetRoll += 0.05;
    }

    if (this.greetTimer > 0) {
      const k = this.greetTimer / 0.75;
      targetRoll += 0.13 * k;
      targetPitch -= 0.08 * k;
    }

    if (this.easterEggTimer > 0) {
      targetRoll += Math.sin(t * 6.0) * 0.11;
      targetPitch -= 0.05;
    } else if (this.pokeTimer > 0) {
      targetPitch -= 0.12 * (this.pokeTimer / 1.15);
    }

    const yaw = this.headYaw.step(targetYaw, 48, 8.5, dt);
    const pitch = this.headPitch.step(targetPitch, 52, 8.8, dt);
    const roll = this.headRoll.step(targetRoll, 42, 7.6, dt);

    this.rig.headPivot.rotation.set(pitch, yaw, roll);

    const eyeTargetY =
      this.lookingDown && this.easterEggTimer <= 0 && this.pokeTimer <= 0
        ? -0.016 + this.pointer.y * 0.005
        : this.pointer.y * 0.015;
    const eyeX = this.eyeLookX.step(this.pointer.x * 0.022, 85, 12, dt);
    const eyeY = this.eyeLookY.step(eyeTargetY, 85, 12, dt);
    const leftBase = this.rig.projectToHeadFront(
      -this.tuning.eyeSpacing + eyeX,
      this.rig.eyeHeight + eyeY,
      0.008,
    );
    const rightBase = this.rig.projectToHeadFront(
      this.tuning.eyeSpacing + eyeX,
      this.rig.eyeHeight + eyeY,
      0.008,
    );
    this.rig.leftEyeSlot.position.copy(leftBase.position);
    this.rig.leftEyeSlot.quaternion.copy(leftBase.quaternion);
    this.rig.rightEyeSlot.position.copy(rightBase.position);
    this.rig.rightEyeSlot.quaternion.copy(rightBase.quaternion);

    const breathe = Math.sin(t * 2.1) * 0.012;
    const targetSquashY =
      this.easterEggTimer > 0
        ? 1 + Math.abs(Math.sin(t * 7.5)) * 0.05
        : this.mood === "happy"
          ? 1 + Math.abs(Math.sin(t * 4.2)) * 0.035
          : hovered
            ? 1.022 + breathe
            : 1 + breathe;
    const sy = this.squashY.step(targetSquashY, 160, 11, dt);
    const invXz = 1 / Math.sqrt(Math.max(0.7, sy));
    this.rig.squashGroup.scale.set(invXz, sy, invXz);

    const bobTarget =
      this.easterEggTimer > 0
        ? Math.abs(Math.sin(t * 7.5)) * 0.055
        : this.mood === "happy"
          ? Math.abs(Math.sin(t * 4.2)) * 0.03
          : 0;
    this.rig.squashGroup.position.y = this.bodyBob.step(bobTarget, 140, 12, dt);

    const spinYawTarget = this.dragging ? this.dragTargetYaw : 0;
    const spinPitchTarget = this.dragging ? this.dragTargetPitch : 0;
    const spinYawVal = this.spinYaw.step(
      spinYawTarget,
      this.dragging ? 140 : 38,
      this.dragging ? 16 : 6.2,
      dt,
    );
    const spinPitchVal = this.spinPitch.step(
      spinPitchTarget,
      this.dragging ? 140 : 48,
      this.dragging ? 16 : 7.5,
      dt,
    );
    const spinVel = THREE.MathUtils.clamp(
      (spinYawVal - this.prevSpinYaw) / Math.max(dt, 0.001),
      -12,
      12,
    );
    this.prevSpinYaw = spinYawVal;
    this.rig.squashGroup.rotation.set(spinPitchVal, spinYawVal, 0);

    const asym = this.tuning.earAsymmetry;
    const leftEarBaseZ = -0.06 - asym * 0.14;
    const rightEarBaseZ = 0.06 + asym * 0.04;
    const earIdle = Math.sin(t * 1.9 + 0.6) * 0.025;
    const earHoverKick = hovered ? 0.09 : 0;
    const earTypingPerk =
      this.lookingDown && this.easterEggTimer <= 0 && this.pokeTimer <= 0
        ? 0.05
        : 0;
    const earSpinInertia = -spinVel * 0.03;

    const lEarZ = this.leftEarSwing.step(
      leftEarBaseZ - earIdle - earHoverKick - earTypingPerk - roll * 0.35 + earSpinInertia,
      58,
      6.4,
      dt,
    );
    const rEarZ = this.rightEarSwing.step(
      rightEarBaseZ + earIdle + earHoverKick + earTypingPerk - roll * 0.35 + earSpinInertia,
      54,
      6.0,
      dt,
    );

    this.rig.leftEarPivot.rotation.set(pitch * 0.25, 0.06, lEarZ);
    this.rig.rightEarPivot.rotation.set(
      pitch * 0.25,
      -0.06 - asym * 0.08,
      rEarZ,
    );

    const armWave =
      this.easterEggTimer > 0
        ? Math.sin(t * 9.5) * 0.22
        : this.mood === "happy"
          ? Math.sin(t * 6.5) * 0.14
          : this.pokeTimer > 0
            ? -0.16 * (this.pokeTimer / 1.15)
            : Math.sin(t * 2.1 - 0.5) * 0.028;
    this.rig.leftArmPivot.rotation.set(armWave, 0, -0.04 - armWave * 0.4);
    this.rig.rightArmPivot.rotation.set(
      -armWave * 0.6,
      0,
      0.04 + armWave * 0.4,
    );

    const wagSpeed =
      this.easterEggTimer > 0
        ? 14
        : this.mood === "happy" || this.pokeTimer > 0
          ? 9.5
          : hovered || this.mood === "listening"
            ? 5.2
            : this.lookingDown
              ? 3.8
              : 1.8;
    const wagAmp =
      this.easterEggTimer > 0
        ? 0.34
        : this.mood === "happy" || this.pokeTimer > 0
          ? 0.26
          : hovered || this.mood === "listening"
            ? 0.14
            : this.lookingDown
              ? 0.09
              : 0.045;
    const tailSpinInertia = THREE.MathUtils.clamp(-spinVel * 0.04, -0.35, 0.35);
    const wagTarget = -0.18 + Math.sin(t * wagSpeed) * wagAmp + tailSpinInertia;
    const wag = this.tailWag.step(wagTarget, 85, 6.2, dt);
    this.rig.tailPivot.rotation.set(-0.08, wag * 0.5, wag);
    this.rig.pose?.(this.mood, t, dt);
  }
}
