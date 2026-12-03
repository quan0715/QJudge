import { useState, type FC } from "react";
import styles from "./Avatar.module.scss";
import { hashIdentity, identiconCells } from "./identicon";

export interface AvatarProps {
  /** 使用者名稱（用於替代文字與未提供 identity 時的預設圖樣） */
  name?: string;
  /** 穩定的使用者識別，讓改名後仍保有同一預設頭像。 */
  identity?: string | number;
  /** 頭像圖片 URL */
  url?: string;
  /** 尺寸：sm (28px)、md (40px)、lg (56px) */
  size?: "sm" | "md" | "lg";
}

const sizeClassMap = {
  sm: styles.avatarSm,
  md: styles.avatarMd,
  lg: styles.avatarLg,
};

const palette = [styles.blue, styles.purple, styles.magenta, styles.teal, styles.cyan, styles.green];

/** Actual profile image first; otherwise a locally generated symmetric identicon. */
export const Avatar: FC<AvatarProps> = ({ name, identity, url, size = "md" }) => {
  const [failedUrl, setFailedUrl] = useState<string>();
  const hash = hashIdentity(String(identity ?? name ?? "anonymous"));
  const sizeClass = sizeClassMap[size];

  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        alt={name || "avatar"}
        onError={() => setFailedUrl(url)}
        className={`${styles.avatar} ${sizeClass}`}
      />
    );
  }

  return (
    <svg role="img" aria-label={name || "avatar"} viewBox="0 0 32 32" shapeRendering="crispEdges"
      className={`${styles.avatar} ${styles.identicon} ${palette[hash % palette.length]} ${sizeClass}`}>
      {identiconCells(hash).map(({ index, y, xs }) => <g key={index}>
        {xs.map(x => <rect key={x} x={x} y={y} width={4} height={4} />)}
      </g>)}
    </svg>
  );
};

export default Avatar;
