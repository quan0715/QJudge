import { LEGACY_PRESET_COVER_URLS } from "./presetCoverImages";

/** Returns the cover URL, or undefined for empty values and retired preset covers. */
export function effectiveCoverUrl(url: string | null | undefined): string | undefined {
  if (!url || LEGACY_PRESET_COVER_URLS.includes(url)) return undefined;
  return url;
}
