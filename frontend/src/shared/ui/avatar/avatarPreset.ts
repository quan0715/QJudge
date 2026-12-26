import { avatarCharacters } from "@popcornt/ui";

export function avatarPreset(url?: string | null) {
  if (!url) return;
  try {
    const asset = new URL(url, window.location.origin);
    if (asset.origin === window.location.origin) {
      return avatarCharacters.find(key => asset.pathname === `/avatars/${key}.svg`);
    }
  } catch {
    // Let the shared image loader handle malformed URLs and fall back.
  }
}
