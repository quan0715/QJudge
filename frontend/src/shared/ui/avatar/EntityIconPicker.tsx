import { useId, type FC } from "react";
import { useTranslation } from "react-i18next";
import { EntityMark } from "./EntityMark";
import { ENTITY_ICON_KEYS, resolveEntityIcon, type EntityIconKey } from "./entityIcons";
import styles from "./EntityIconPicker.module.scss";

export interface EntityIconPickerProps {
  /** Accessible name of the group. */
  label: string;
  /** The entity's name and id, so every option previews its real tile. */
  name: string;
  identity: string;
  /** Saved icon key; empty shows what the name suggests as selected. */
  value: string | null | undefined;
  disabled?: boolean;
  teacher?: boolean;
  onChange: (icon: EntityIconKey) => void;
}

/** One row of tiles; arrow keys move the choice like any radio group. */
export const EntityIconPicker: FC<EntityIconPickerProps> = ({
  label,
  name,
  identity,
  value,
  disabled,
  teacher,
  onChange,
}) => {
  const { t } = useTranslation("common");
  const group = useId();
  const selected = resolveEntityIcon(value, name);
  return (
    <div role="radiogroup" aria-label={label} className={styles.picker}>
      {ENTITY_ICON_KEYS.map((key) => {
        const optionLabel = t(`entityIcon.${key}`);
        return (
          <label key={key} className={styles.option} title={optionLabel}>
            <input
              type="radio"
              className={styles.input}
              name={group}
              value={key}
              checked={selected === key}
              disabled={disabled}
              aria-label={optionLabel}
              onChange={() => onChange(key)}
            />
            <span className={styles.swatch} aria-hidden="true">
              <EntityMark name={optionLabel} identity={identity} icon={key} size="md" teacher={teacher} />
            </span>
          </label>
        );
      })}
    </div>
  );
};

export default EntityIconPicker;
