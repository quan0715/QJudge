import { SubjectIcon } from "@popcornt/ui";
import { resolveEntityIcon } from "./entityIcons";
import styles from "./EntityMark.module.scss";

export interface EntityMarkProps {
  name: string;
  icon?: string | null;
  teacher?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

const sizes = { sm: 20, md: 32, lg: 48, xl: 64 };

export function EntityMark({ name, icon, teacher, size = "md" }: EntityMarkProps) {
  const glyph = resolveEntityIcon(icon, name);
  return (
    <SubjectIcon
      name={glyph}
      aria-label={name}
      size={teacher && size === "lg" ? 52 : sizes[size]}
      data-glyph={glyph}
      data-teacher={teacher || undefined}
      className={styles.mark}
    />
  );
}

export default EntityMark;
