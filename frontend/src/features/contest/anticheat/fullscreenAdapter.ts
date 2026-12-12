import {
  exitFullscreen,
  isFullscreen,
  requestFullscreen,
} from "@/infrastructure/browser/fullscreen";

const DEFAULT_COOLDOWN_MS = 600;
const BROWSER_MODE = "(display-mode: browser)";

// Chrome can expose a fullscreen element while its window remains in browser
// mode. An unsupported media query does not veto a working Fullscreen API.
export const isExamFullscreen = () =>
  isFullscreen() && !window.matchMedia?.(BROWSER_MODE).matches;

export function observeExamDisplayMode(onChange: () => void) {
  const mode = window.matchMedia?.(BROWSER_MODE);
  mode?.addEventListener?.("change", onChange);
  return () => mode?.removeEventListener?.("change", onChange);
}

export async function requestExamFullscreen(): Promise<boolean> {
  if (isExamFullscreen()) return true;
  if (!(await requestFullscreen())) return false;

  // The OS window animation can finish after the DOM request resolves.
  const until = performance.now() + 1500;
  while (isFullscreen() && !isExamFullscreen() && performance.now() < until) {
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }
  return isExamFullscreen();
}

export interface FullscreenAdapter {
  isActive: () => boolean;
  request: () => Promise<boolean>;
  exit: () => Promise<boolean>;
}

export const createFullscreenAdapter = (
  cooldownMs: number = DEFAULT_COOLDOWN_MS
): FullscreenAdapter => {
  let lastRequestAt = 0;
  let lastExitAt = 0;

  const withinCooldown = (ts: number) => Date.now() - ts < cooldownMs;

  return {
    isActive: isExamFullscreen,
    request: async () => {
      if (isExamFullscreen()) return true;
      if (withinCooldown(lastRequestAt)) return false;
      lastRequestAt = Date.now();
      try {
        return await requestExamFullscreen();
      } catch {
        return false;
      }
    },
    exit: async () => {
      if (!isFullscreen()) return true;
      if (withinCooldown(lastExitAt)) return false;
      lastExitAt = Date.now();
      try {
        return await exitFullscreen();
      } catch {
        return false;
      }
    },
  };
};

export default createFullscreenAdapter;
