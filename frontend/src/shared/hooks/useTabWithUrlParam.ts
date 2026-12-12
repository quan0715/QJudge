import { useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

interface UseTabWithUrlParamOptions<K extends string> {
  /** URL search param name (e.g. "tab", "panel") */
  param: string;
  /** Ordered list of valid tab keys */
  keys: readonly K[];
  /** Default key when param is absent or invalid (default: keys[0]) */
  defaultKey?: K;
  /** Legacy alias map: { oldKey: canonicalKey } */
  aliases?: Record<string, K>;
}

interface UseTabWithUrlParamResult<K extends string> {
  /** Current active tab key (always valid) */
  activeKey: K;
  /** Set active tab by key — updates URL */
  setActiveKey: (key: K) => void;
}

function resolve<K extends string>(
  raw: string | null,
  keys: readonly K[],
  defaultKey: K,
  aliases?: Record<string, K>,
): K {
  if (!raw) return defaultKey;
  const normalized = aliases?.[raw] ?? raw;
  return keys.includes(normalized as K) ? (normalized as K) : defaultKey;
}

export function useTabWithUrlParam<K extends string>(
  options: UseTabWithUrlParamOptions<K>,
): UseTabWithUrlParamResult<K> {
  const { param, keys, defaultKey = keys[0], aliases } = options;
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get(param);
  const activeKey = resolve(raw, keys, defaultKey, aliases);

  const updateKey = useCallback(
    (key: K, replace = false) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (key === defaultKey) next.delete(param);
        else next.set(param, key);
        return next;
      }, { replace });
    },
    [setSearchParams, param, defaultKey],
  );

  // Auto-normalize: if URL has alias or invalid value, rewrite silently
  const didNormalize = useRef(false);
  useEffect(() => {
    if (raw === (activeKey === defaultKey ? null : activeKey)) return;

    // Prevent infinite loop
    if (didNormalize.current) return;
    didNormalize.current = true;

    updateKey(activeKey, true);
  }, [raw, activeKey, defaultKey, updateKey]);

  // Reset normalization guard when raw changes
  useEffect(() => {
    didNormalize.current = false;
  }, [raw]);

  const setActiveKey = useCallback((key: K) => updateKey(key), [updateKey]);
  return { activeKey, setActiveKey };
}
