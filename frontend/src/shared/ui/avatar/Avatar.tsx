import { Avatar as UiAvatar } from "@popcornt/ui";
import "@popcornt/ui/tokens.css";
import "@popcornt/ui/themes/edu.css";
import "@popcornt/ui/styles.css";
import { avatarPreset } from "./avatarPreset";

export interface AvatarProps {
  name?: string;
  identity?: string | number;
  url?: string;
  size?: "sm" | "md" | "lg";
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
