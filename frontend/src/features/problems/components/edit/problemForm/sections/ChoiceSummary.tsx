import { useTranslation } from "react-i18next";
import { Disclosure } from "@popcornt/ui";
import { useState, type ReactNode } from "react";
import styles from "./ChoiceSummary.module.scss";

export function ChoiceSummary({ label, values, empty, children }: {
  label: string;
  values: string[];
  empty: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { i18n } = useTranslation("problem");
  const text = values.slice(0, 3).join(["zh-TW", "ja"].includes(i18n.language) ? "、" : ", ") + (values.length > 3 ? ` +${values.length - 3}` : "");
  return (
    <Disclosure
      compact
      label=""
      panelLabel={label}
      open={open}
      onOpenChange={setOpen}
      summary={
        <span className={styles.row}>
          <span>{label}</span>
          {!open && <span className={styles.value}>{text || empty}</span>}
        </span>
      }
    >
      {children}
    </Disclosure>
  );
}
