import * as THREE from "three";

export interface MascotTextures {
  ceramicBump: THREE.CanvasTexture;
  ceramicRoughness: THREE.CanvasTexture;
  ribbonBump: THREE.CanvasTexture;
  ribbonRoughness: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTileableNoiseCanvas(
  size: number,
  seed: number,
  buildPixel: (u: number, v: number, n1: number, n2: number) => number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const rand = mulberry32(seed);
  const coarseN = 32;
  const coarse = new Float32Array(coarseN * coarseN);
  for (let i = 0; i < coarse.length; i++) coarse[i] = rand();

  const sampleCoarse = (u: number, v: number) => {
    const gx = (((u % 1) + 1) % 1) * coarseN;
    const gy = (((v % 1) + 1) % 1) * coarseN;
    const x0 = Math.floor(gx) % coarseN;
    const y0 = Math.floor(gy) % coarseN;
    const x1 = (x0 + 1) % coarseN;
    const y1 = (y0 + 1) % coarseN;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const c00 = coarse[y0 * coarseN + x0];
    const c10 = coarse[y0 * coarseN + x1];
    const c01 = coarse[y1 * coarseN + x0];
    const c11 = coarse[y1 * coarseN + x1];
    const top = c00 + (c10 - c00) * sx;
    const bot = c01 + (c11 - c01) * sx;
    return top + (bot - top) * sy;
  };

  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nCoarse = sampleCoarse(u, v);
      const nFine = rand();
      const val = Math.round(
        THREE.MathUtils.clamp(buildPixel(u, v, nCoarse, nFine), 0, 255),
      );
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function configureRepeatTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates seamless procedural tactile maps:
 * - Bisque ceramic / soft-touch art vinyl micro-grain
 * - Fine matte woven fabric grain for the Carbon Blue collar ribbon
 */
export function createMascotTextures(): MascotTextures {
  const size = 256;

  const ceramicBumpCanvas = makeTileableNoiseCanvas(
    size,
    104729,
    (_u, _v, coarse, fine) => 128 + (coarse - 0.5) * 34 + (fine - 0.5) * 44,
  );
  const ceramicRoughCanvas = makeTileableNoiseCanvas(
    size,
    224737,
    (_u, _v, coarse, fine) => {
      const r = 0.84 + (coarse - 0.5) * 0.09 + (fine - 0.5) * 0.05;
      return r * 255;
    },
  );

  const ribbonBumpCanvas = makeTileableNoiseCanvas(
    size,
    350377,
    (u, v, coarse, fine) => {
      const weave =
        Math.sin((u + v) * Math.PI * 64) * 0.5 +
        Math.sin((u - v) * Math.PI * 64) * 0.5;
      return 128 + weave * 22 + (coarse - 0.5) * 20 + (fine - 0.5) * 26;
    },
  );
  const ribbonRoughCanvas = makeTileableNoiseCanvas(
    size,
    479909,
    (_u, _v, coarse, fine) => {
      const r = 0.7 + (coarse - 0.5) * 0.09 + (fine - 0.5) * 0.05;
      return r * 255;
    },
  );

  const ceramicBump = configureRepeatTexture(ceramicBumpCanvas, 4, 4);
  const ceramicRoughness = configureRepeatTexture(ceramicRoughCanvas, 4, 4);
  const ribbonBump = configureRepeatTexture(ribbonBumpCanvas, 6, 6);
  const ribbonRoughness = configureRepeatTexture(ribbonRoughCanvas, 6, 6);

  return {
    ceramicBump,
    ceramicRoughness,
    ribbonBump,
    ribbonRoughness,
    dispose: () => {
      ceramicBump.dispose();
      ceramicRoughness.dispose();
      ribbonBump.dispose();
      ribbonRoughness.dispose();
    },
  };
}
