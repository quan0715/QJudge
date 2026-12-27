import { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import type { MascotMode, MascotMood, MascotTuning } from "./types";

const LazyQSlumpCanvas = lazy(() => import("./QSlumpCanvas"));

const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function canUseWebGL(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    // A browser without GPU acceleration renders WebGL in software, where building the model freezes the page
    // for seconds; it keeps the still mascot instead.
    // Not every browser refuses the caveat, so the renderer's own name is checked too.
    const options: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true };
    if (!window.WebGLRenderingContext) return false;
    const gl = canvas.getContext("webgl2", options) || canvas.getContext("webgl", options);
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "") : "";
    return !SOFTWARE_RENDERERS.test(renderer);
  } catch {
    return false;
  }
}

function readDocumentTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "dark" ? "dark" : "light";
}

export interface QSlumpMascotProps {
  mode: MascotMode;
  golden?: boolean;
  mood?: MascotMood;
  tuning?: MascotTuning;
  modelUrl?: string;
  hovered?: boolean;
  lookingDown?: boolean;
  draggableSpin?: boolean;
  onPoke?: () => void;
  onEasterEgg?: () => void;
  interactive?: boolean;
  className?: string;
  ariaLabel?: string;
  fallback?: ReactNode;
}

/**
 * Lazy-loaded Q-Slump 3D companion with automatic theme tracking
 * and safe fallback when WebGL is unavailable (SSR / jsdom tests).
 */
export function QSlumpMascot({
  mode,
  golden = false,
  mood = "daze",
  tuning,
  modelUrl,
  hovered,
  lookingDown,
  draggableSpin,
  onPoke,
  onEasterEgg,
  interactive = true,
  className,
  ariaLabel,
  fallback = null,
}: QSlumpMascotProps) {
  const [webglReady] = useState(() => canUseWebGL());
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    readDocumentTheme(),
  );

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return;
    }
    const obs = new MutationObserver(() => {
      setTheme(readDocumentTheme());
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => obs.disconnect();
  }, []);

  if (!webglReady) {
    return <>{fallback}</>;
  }

  return (
    <Suspense fallback={fallback}>
      <LazyQSlumpCanvas
        mode={mode}
        golden={golden}
        mood={mood}
        tuning={tuning}
        theme={theme}
        modelUrl={modelUrl}
        hovered={hovered}
        lookingDown={lookingDown}
        draggableSpin={draggableSpin}
        onPoke={onPoke}
        onEasterEgg={onEasterEgg}
        interactive={interactive}
        className={className}
        ariaLabel={ariaLabel}
      />
    </Suspense>
  );
}
