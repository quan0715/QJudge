import { useEffect, useState } from "react";

// Keep the plain content mounted while optional formatting downloads.
export function useOptionalModule<T extends object>(enabled: boolean, load: () => Promise<T>) {
  const [loaded, setLoaded] = useState<T>();
  useEffect(() => {
    if (!enabled || loaded) return;
    let active = true;
    void load().then(
      (module) => { if (active) setLoaded(module); },
      (error) => { if (active) console.warn("Optional formatting unavailable", error); },
    );
    return () => { active = false; };
  }, [enabled, load, loaded]);
  return enabled ? loaded : undefined;
}
