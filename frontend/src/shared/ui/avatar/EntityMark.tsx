import type { FC } from "react";
import styles from "./EntityMark.module.scss";
import { hashIdentity } from "./identicon";
import { GLYPH_STROKE, glyphParts, resolveEntityIcon, type EntityIconKey } from "./entityIcons";

export interface EntityMarkProps {
  /** Accessible label; also suggests a subject when no icon was chosen. */
  name: string;
  /** Stable id that decides the tile colour. */
  identity: string;
  /** Saved icon key; empty means the name or the Q decides. */
  icon?: string | null;
  /** sm 20px, md 32px, lg 48px, xl 64px */
  teacher?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

const sizeClassMap = {
  sm: styles.sm,
  md: styles.md,
  lg: styles.lg,
  xl: styles.xl,
};

const palette = [styles.blue, styles.purple, styles.magenta, styles.teal, styles.cyan, styles.green];

function entityTileClass(identity: string) {
  return palette[hashIdentity(identity) % palette.length];
}

/** The white glyph alone, on a 32×32 viewBox. */
const EntityGlyph: FC<{ glyph: EntityIconKey }> = ({ glyph }) => (
  <>
    {glyphParts(glyph).map((part, index) =>
      "fill" in part ? (
        <path key={index} d={part.fill} fill="currentColor" fillRule={part.evenOdd ? "evenodd" : undefined} />
      ) : (
        <path key={index} d={part.stroke} fill="none" stroke="currentColor"
          strokeWidth={part.width ?? GLYPH_STROKE} strokeLinecap="square" strokeMiterlimit={10} />
      ),
    )}
  </>
);

/** Square QJudge subject mark for classrooms and question banks. */
export const EntityMark: FC<EntityMarkProps> = ({ name, identity, icon, size = "md", teacher = false }) => {
  const glyph = resolveEntityIcon(icon, name);
  return (
    <svg role="img" aria-label={name} viewBox="0 0 32 32" data-glyph={glyph} data-teacher={teacher || undefined}
      className={`${styles.mark} ${entityTileClass(identity)} ${sizeClassMap[size]}`}>
      <rect className={styles.tile} width={32} height={32} />
      <EntityGlyph glyph={glyph} />
    </svg>
  );
};

export default EntityMark;
