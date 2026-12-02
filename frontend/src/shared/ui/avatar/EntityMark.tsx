import type { FC } from "react";
import styles from "./EntityMark.module.scss";
import { hashIdentity, identiconCells } from "./identicon";

export interface EntityMarkProps {
  /** Accessible label. */
  name: string;
  /** Stable id that decides pattern and colour. */
  identity: string;
  /** sm 20px, md 32px, lg 48px, xl 64px */
  size?: "sm" | "md" | "lg" | "xl";
}

const sizeClassMap = {
  sm: styles.sm,
  md: styles.md,
  lg: styles.lg,
  xl: styles.xl,
};

const palette = [styles.blue, styles.purple, styles.magenta, styles.teal, styles.cyan, styles.green];

/** Square identicon for classrooms and question banks. */
export const EntityMark: FC<EntityMarkProps> = ({ name, identity, size = "md" }) => {
  const hash = hashIdentity(identity);
  return (
    <svg role="img" aria-label={name} viewBox="0 0 32 32" shapeRendering="crispEdges"
      className={`${styles.mark} ${palette[hash % palette.length]} ${sizeClassMap[size]}`}>
      {identiconCells(hash).map(({ index, y, xs }) => <g key={index}>
        {xs.map(x => <rect key={x} x={x} y={y} width={4} height={4} />)}
      </g>)}
    </svg>
  );
};

export default EntityMark;
