import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildGoldenPup } from "./buildGoldenPup";
import { buildQSlump } from "./buildQSlump";
import { QSlumpController } from "./QSlumpController";
import { createSoftboxStudioEnv } from "./studioEnv";
import { DEFAULT_TUNING, type MascotMode, type MascotMood, type MascotTuning } from "./types";

export interface QSlumpCanvasProps {
  mode: MascotMode;
  golden?: boolean;
  mood: MascotMood;
  tuning?: MascotTuning;
  theme?: "light" | "dark";
  modelUrl?: string;
  hovered?: boolean;
  lookingDown?: boolean;
  draggableSpin?: boolean;
  onPoke?: () => void;
  onEasterEgg?: () => void;
  className?: string;
  ariaLabel?: string;
  interactive?: boolean;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.06,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, "rgba(18, 22, 32, 0.36)");
    grad.addColorStop(0.45, "rgba(18, 22, 32, 0.16)");
    grad.addColorStop(1, "rgba(18, 22, 32, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getCameraConfig(mode: MascotMode): {
  fov: number;
  pos: [number, number, number];
  targetY: number;
} {
  switch (mode) {
    case "avatar":
      return { fov: 32, pos: [0.22, 1.3, 2.75], targetY: 1.22 };
    case "dock":
      return { fov: 32, pos: [0.45, 1.12, 3.4], targetY: 0.88 };
    case "sidebar":
      return { fov: 31, pos: [0.5, 1.04, 3.45], targetY: 0.78 };
    case "composer":
      return { fov: 31, pos: [0.58, 1.15, 3.35], targetY: 0.82 };
    case "panel":
      return { fov: 32, pos: [0.55, 1.18, 4.15], targetY: 0.9 };
    case "studio":
    default:
      return { fov: 33, pos: [1.52, 1.34, 3.8], targetY: 0.86 };
  }
}

export function QSlumpCanvas({
  mode,
  golden = false,
  mood,
  tuning = DEFAULT_TUNING,
  theme = "light",
  modelUrl,
  hovered = false,
  lookingDown = false,
  draggableSpin = mode === "panel",
  onPoke,
  onEasterEgg,
  className,
  ariaLabel,
  interactive = true,
}: QSlumpCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<QSlumpController | null>(null);
  const domElementRef = useRef<HTMLCanvasElement | null>(null);
  const onPokeRef = useRef(onPoke);
  onPokeRef.current = onPoke;
  const onEasterEggRef = useRef(onEasterEgg);
  onEasterEggRef.current = onEasterEgg;

  const moodRef = useRef(mood);
  moodRef.current = mood;
  const tuningRef = useRef(tuning);
  tuningRef.current = tuning;
  const hoveredRef = useRef(hovered);
  hoveredRef.current = hovered;
  const lookingDownRef = useRef(lookingDown);
  lookingDownRef.current = lookingDown;
  const draggableSpinRef = useRef(draggableSpin);
  draggableSpinRef.current = draggableSpin;

  useEffect(() => {
    controllerRef.current?.setMood(mood);
  }, [mood]);

  useEffect(() => {
    controllerRef.current?.setTuning(tuning);
  }, [tuning]);

  useEffect(() => {
    controllerRef.current?.setExternalHovered(hovered);
  }, [hovered]);

  useEffect(() => {
    controllerRef.current?.setLookingDown(lookingDown);
  }, [lookingDown]);

  useEffect(() => {
    const dom = domElementRef.current;
    if (!dom) return;
    dom.style.touchAction = draggableSpin && interactive ? "none" : "";
    dom.style.cursor = interactive
      ? draggableSpin
        ? "grab"
        : "pointer"
      : "";
  }, [draggableSpin, interactive]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 32);
    const height = Math.max(container.clientHeight, 32);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = mode !== "dock" && mode !== "avatar";
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = createSoftboxStudioEnv(renderer);
    scene.environment = envTex;

    const camCfg = getCameraConfig(mode);
    const camera = new THREE.PerspectiveCamera(
      camCfg.fov,
      width / height,
      0.1,
      30,
    );
    camera.position.set(...camCfg.pos);
    camera.lookAt(0, camCfg.targetY, 0);

    const hemi = new THREE.HemisphereLight("#FFFDF7", "#BCC6D8", 0.62);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#FFF8EC", 1.65);
    keyLight.position.set(2.6, 3.8, 2.9);
    if (mode !== "dock" && mode !== "avatar") {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 10;
      keyLight.shadow.camera.left = -1.6;
      keyLight.shadow.camera.right = 1.6;
      keyLight.shadow.camera.top = 2.2;
      keyLight.shadow.camera.bottom = -1.2;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.028;
      keyLight.shadow.radius = 4;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#DCE9FF", 0.95);
    rimLight.position.set(-2.6, 2.3, -2.6);
    scene.add(rimLight);

    const bounceLight = new THREE.DirectionalLight("#EDE4D6", 0.32);
    bounceLight.position.set(-1.6, 0.4, 2.2);
    scene.add(bounceLight);

    const shadowTex = createRadialShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: theme === "dark" ? 0.52 : 0.78,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, 0.002, 0.05);
    shadowPlane.visible = mode !== "avatar";
    scene.add(shadowPlane);

    const rig = golden ? buildGoldenPup() : buildQSlump();
    scene.add(rig.root);

    const controller = new QSlumpController(rig);
    controller.setMood(moodRef.current);
    controller.setTuning(tuningRef.current);
    controller.setExternalHovered(hoveredRef.current);
    controller.setLookingDown(lookingDownRef.current);
    controllerRef.current = controller;

    let externalRoot: THREE.Object3D | null = null;
    let cancelled = false;
    if (modelUrl) {
      const loader = new GLTFLoader();
      loader.load(
        modelUrl,
        (gltf) => {
          if (cancelled) return;
          rig.root.visible = false;
          externalRoot = gltf.scene;
          externalRoot.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          scene.add(externalRoot);
        },
        undefined,
        () => {
          // Keep procedural fallback if external GLB fails to load
        },
      );
    }

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const nextW = Math.max(entry.contentRect.width, 24);
            const nextH = Math.max(entry.contentRect.height, 24);
            camera.aspect = nextW / nextH;
            camera.updateProjectionMatrix();
            renderer.setSize(nextW, nextH);
          })
        : null;
    resizeObserver?.observe(container);

    const handleWindowPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const scaleX = Math.max(rect.width * 0.65, 220);
      const scaleY = Math.max(rect.height * 0.65, 220);
      const nx = (e.clientX - cx) / scaleX;
      const ny = (cy - e.clientY) / scaleY;
      controller.setPointer(nx, ny);
    };
    window.addEventListener("pointermove", handleWindowPointerMove, {
      passive: true,
    });

    const dom = renderer.domElement;
    domElementRef.current = dom;
    dom.style.touchAction =
      draggableSpinRef.current && interactive ? "none" : "";
    dom.style.cursor = interactive
      ? draggableSpinRef.current
        ? "grab"
        : "pointer"
      : "";

    let downPos: { x: number; y: number } | null = null;
    let isDragging = false;
    let activePointerId: number | null = null;

    const handlePointerEnter = () => controller.setHovered(true);
    const handlePointerLeave = () => controller.setHovered(false);
    const handlePointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      downPos = { x: e.clientX, y: e.clientY };
      isDragging = false;
      activePointerId = e.pointerId;
      if (draggableSpinRef.current) {
        try {
          dom.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic events
        }
      }
    };
    const handlePointerMove = (e: PointerEvent) => {
      if (!downPos || !draggableSpinRef.current || !interactive) return;
      const dx = e.clientX - downPos.x;
      const dy = e.clientY - downPos.y;
      if (!isDragging && Math.hypot(dx, dy) >= 6) {
        isDragging = true;
        dom.style.cursor = "grabbing";
      }
      if (isDragging) {
        controller.setDragSpin(dx * 0.026, dy * 0.012, true);
      }
    };
    const finishPointer = (e: PointerEvent) => {
      if (!downPos) return;
      if (activePointerId !== null) {
        try {
          if (dom.hasPointerCapture(activePointerId)) {
            dom.releasePointerCapture(activePointerId);
          }
        } catch {
          // Ignore pointer capture release errors
        }
      }
      if (isDragging) {
        controller.setDragSpin(0, 0, false);
        dom.style.cursor = draggableSpinRef.current ? "grab" : "pointer";
      } else if (e.type === "pointerup" && interactive) {
        const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (dist < 6) {
          const egg = controller.triggerPoke();
          onPokeRef.current?.();
          if (egg) {
            onEasterEggRef.current?.();
          }
        }
      }
      downPos = null;
      isDragging = false;
      activePointerId = null;
    };

    dom.addEventListener("pointerenter", handlePointerEnter);
    dom.addEventListener("pointerleave", handlePointerLeave);
    dom.addEventListener("pointerdown", handlePointerDown);
    dom.addEventListener("pointermove", handlePointerMove);
    dom.addEventListener("pointerup", finishPointer);
    dom.addEventListener("pointercancel", finishPointer);

    let rafId = 0;
    let prevTime = performance.now();
    const tick = (now: number) => {
      const dt = (now - prevTime) / 1000;
      prevTime = now;
      controller.update(dt);
      if (externalRoot) {
        const headNode = externalRoot.getObjectByName("HeadPivot");
        if (headNode) {
          headNode.rotation.copy(rig.headPivot.rotation);
        }
        externalRoot.scale.copy(rig.squashGroup.scale);
        externalRoot.rotation.copy(rig.squashGroup.rotation);
        externalRoot.position.y = rig.squashGroup.position.y;
      }
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener("pointermove", handleWindowPointerMove);
      dom.removeEventListener("pointerenter", handlePointerEnter);
      dom.removeEventListener("pointerleave", handlePointerLeave);
      dom.removeEventListener("pointerdown", handlePointerDown);
      dom.removeEventListener("pointermove", handlePointerMove);
      dom.removeEventListener("pointerup", finishPointer);
      dom.removeEventListener("pointercancel", finishPointer);
      rig.dispose();
      if (externalRoot) {
        scene.remove(externalRoot);
      }
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      dom.remove();
      domElementRef.current = null;
      controllerRef.current = null;
    };
  }, [golden, interactive, mode, modelUrl, theme]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: "100%", height: "100%" }}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    />
  );
}

export default QSlumpCanvas;
