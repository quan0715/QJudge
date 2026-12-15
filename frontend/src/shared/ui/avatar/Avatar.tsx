import { Avatar as UiAvatar, avatarCharacters } from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";

export interface AvatarProps {
  name?: string;
  identity?: string | number;
  url?: string;
  size?: "sm" | "md" | "lg";
}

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

export function Avatar({ name, identity, url, size }: AvatarProps) {
  const character = avatarPreset(url);
  return (
    <UiAvatar
      name={name || "avatar"}
      identity={identity}
      character={character}
      url={character ? undefined : url}
      size={size}
    />
  );
}
