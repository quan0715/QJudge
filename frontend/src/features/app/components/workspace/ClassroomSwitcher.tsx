import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { Popover, PopoverContent, Tag } from "@carbon/react";
import { Add, Catalog, Checkmark, ChevronDown } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { Classroom, ClassroomScopeRole } from "@/core/entities/classroom.entity";
import { EntityMark } from "@/shared/ui/avatar";
import styles from "./ClassroomSwitcher.module.scss";

export interface ClassroomSwitcherProps {
  /**
   * The current classroom's name, or the user's name outside a classroom;
   * null while the current classroom's name is still loading.
   */
  label: string | null;
  activeId: string | null;
  /** The current classroom's saved icon key. */
  activeIcon?: string | null;
  /** Already sorted. */
  classrooms: Classroom[];
  /** Teachers and admins create classrooms and own question banks. */
  canCreate: boolean;
  /** Exam navigation lock: the trigger stays a plain label. */
  readOnly: boolean;
  onSwitch: (id: string) => void;
  onCreate: () => void;
}

const ROLE_COPY: Record<ClassroomScopeRole, [key: string, fallback: string]> = {
  owner: ["owner", "建立者"],
  manager: ["switcher.role.manager", "助教"],
  member: ["switcher.role.member", "學生"],
  platform_admin: ["switcher.role.platformAdmin", "平台管理員"],
};

/**
 * The classroom at the start of the header. The whole of it opens a panel of
 * every classroom to switch to, plus creating one and the question banks.
 */
export function ClassroomSwitcher({
  label,
  activeId,
  activeIcon,
  classrooms,
  canCreate,
  readOnly,
  onSwitch,
  onCreate,
}: ClassroomSwitcherProps) {
  const { t } = useTranslation("classroom");
  const [open, setOpen] = useState(false);
  // Closes on a route change, as following a link in the panel does.
  const { pathname } = useLocation();
  const [at, setAt] = useState(pathname);
  if (at !== pathname) {
    setAt(pathname);
    if (open) setOpen(false);
  }
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const expandable = !readOnly && (classrooms.length > 0 || canCreate);
  const expanded = expandable && open;

  function close(refocus = false) {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  }

  // Arrow keys move between the panel's entries; Escape returns to the trigger.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!expanded) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const entries = Array.from(
      document.querySelectorAll<HTMLElement>(`#${CSS.escape(panelId)} [data-entry]`),
    );
    if (!entries.length) return;
    event.preventDefault();
    const current = entries.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next =
      current === -1
        ? step === 1
          ? 0
          : entries.length - 1
        : (current + step + entries.length) % entries.length;
    entries[next]!.focus();
  }

  return (
    <Popover
      open={expanded}
      isTabTip
      align="bottom-start"
      className={styles.root}
      onRequestClose={() => close()}
      onKeyDown={onKeyDown}
    >
      <button
        ref={trigger}
        type="button"
        data-testid="classroom-switcher-trigger"
        className={styles.trigger}
        aria-haspopup={expandable ? "true" : undefined}
        aria-expanded={expandable ? expanded : undefined}
        aria-controls={expanded ? panelId : undefined}
        aria-disabled={readOnly ? "true" : undefined}
        aria-busy={label === null ? "true" : undefined}
        aria-label={label === null ? t("switcher.allClassrooms", "所有教室") : undefined}
        onClick={() => {
          if (expandable) setOpen((v) => !v);
        }}
      >
        {activeId ? (
          <span className={styles.mark} aria-hidden="true">
            <EntityMark name={label ?? ""} identity={activeId} icon={activeIcon} size="sm" />
          </span>
        ) : null}
        {label === null ? (
          <span className={styles.namePlaceholder} aria-hidden="true" />
        ) : (
          <span className={styles.name}>{label}</span>
        )}
        {expandable ? (
          <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
        ) : null}
      </button>
      <PopoverContent className={styles.panel} id={panelId}>
        {/* Rendered only while open, so its entries never sit hidden in the page. */}
        {expanded && (
          <>
            <section aria-labelledby={`${panelId}-all`}>
              <div id={`${panelId}-all`} className={styles.heading}>
                {t("switcher.allClassrooms", "所有教室")}
              </div>
              <ul className={styles.list}>
                {classrooms.map((classroom) => {
                  const current = classroom.id === activeId;
                  const role = classroom.currentUserRole
                    ? ROLE_COPY[classroom.currentUserRole]
                    : null;
                  return (
                    <li key={classroom.id}>
                      <button
                        type="button"
                        data-entry
                        className={styles.entry}
                        aria-current={current ? "true" : undefined}
                        onClick={() => {
                          close(true);
                          if (!current) onSwitch(classroom.id);
                        }}
                      >
                        <span className={styles.mark} aria-hidden="true">
                          <EntityMark name={classroom.name} identity={classroom.id} icon={classroom.icon} size="sm" />
                        </span>
                        <span className={styles.entryName}>{classroom.name}</span>
                        {role ? (
                          <Tag size="sm" type="gray" className={styles.role}>
                            {t(role[0], role[1])}
                          </Tag>
                        ) : null}
                        {current ? (
                          <Checkmark size={16} className={styles.check} aria-hidden="true" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
                {canCreate ? (
                  <li>
                    <button
                      type="button"
                      data-entry
                      data-testid="classroom-switcher-create"
                      className={styles.entry}
                      onClick={() => {
                        close();
                        onCreate();
                      }}
                    >
                      <span className={`${styles.icon} ${styles.add}`} aria-hidden="true">
                        <Add size={16} />
                      </span>
                      <span className={styles.entryName}>
                        {t("switcher.create", "建立教室")}
                      </span>
                    </button>
                  </li>
                ) : null}
              </ul>
            </section>
            {canCreate ? (
              <ul className={`${styles.list} ${styles.section}`}>
                <li>
                  <RouterLink
                    to="/question-banks"
                    data-entry
                    className={styles.entry}
                    onClick={() => close()}
                  >
                    <span className={styles.icon} aria-hidden="true">
                      <Catalog size={16} />
                    </span>
                    <span className={styles.entryName}>
                      {t("switcher.questionBanks", "我的題庫")}
                    </span>
                  </RouterLink>
                </li>
              </ul>
            ) : null}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
