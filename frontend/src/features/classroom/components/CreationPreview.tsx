import { Add, Calendar, Timer, UserAvatar } from "@carbon/icons-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ContestType } from "@/core/entities/contest.entity";
import { Button, InlineText, PageHeader } from "@/shared/ui/kit";
import styles from "./CreationPreview.module.scss";

export function ExamFormatIcon({ type }: { type: ContestType }) {
  return (
    <svg className={styles.formatIcon} data-format={type} viewBox="0 0 44 36" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {type === "paper_exam" ? (
        <g strokeWidth="2">
          <circle cx="9" cy="11" r="4.5" stroke="var(--qj-brand)" />
          <circle cx="9" cy="11" r="2" fill="var(--qj-brand)" stroke="none" />
          <circle cx="9" cy="25" r="4.5" />
          <path d="M20 11h19M20 25h14" />
        </g>
      ) : (
        <>
          <path d="M13 10 4 18l9 8M31 10l9 8-9 8" strokeWidth="2" />
          <path d="M26 5 18 31" stroke="var(--qj-brand)" strokeWidth="2.5" />
        </>
      )}
    </svg>
  );
}

// Miniature of the student split view. Both formats keep the statement on the left.
function Statement() {
  return (
    <g className={styles.statement}>
      <path d="M50 52h77" strokeWidth="7" />
      <path d="M50 75h110 M50 87h94 M50 99h103 M50 111h60" />
      <rect x="48" y="131" width="116" height="58" rx="3" />
      <path d="M59 145h38 M59 158h77 M59 171h58" />
    </g>
  );
}

function PaperSample() {
  return (
    <>
      <g className={styles.choices}>
        {[54, 94, 134, 174].map((y, index) => (
          <g key={y} transform={`translate(202 ${y})`} className={index === 1 ? styles.selected : undefined}>
            <rect x=".5" y=".5" width="195" height="31" rx="5" />
            <circle cx="16" cy="16" r="6" />
            {index === 1 && <circle className={styles.dot} cx="16" cy="16" r="3.3" />}
            <path d={`M34 16h${[111, 79, 133, 94][index]}`} />
          </g>
        ))}
      </g>
      <g strokeWidth="1.5">
        <rect x="356.5" y="6.5" width="23" height="21" rx="4" stroke="var(--qj-border)" strokeWidth="1" />
        <path d="m370 13-4 4 4 4" stroke="var(--qj-text-muted)" />
        <g className={styles.advance}>
          <rect x="384.5" y="6.5" width="23" height="21" rx="4" fill="var(--qj-brand-soft)" />
          <path d="m394 13 4 4-4 4" stroke="currentColor" />
        </g>
      </g>
      <g className={styles.paperPointer}><Pointer /></g>
    </>
  );
}

function Pointer() {
  return <path d="M0 0v16l4-4 3 7 3-1.5-3-7h6Z" fill="var(--qj-text)" stroke="var(--qj-surface)" strokeWidth="1.4" />;
}

function CodingSample() {
  return (
    <>
      <g className={styles.editor}>
        <path d="M205 56h4 M205 72h4 M205 88h4 M205 104h4 M205 120h4 M205 136h4" />
        <g className={styles.program}>
          <g><path d="M225 56h24" stroke="var(--qj-brand)" /><path d="M260 56h71" /></g>
          <g><path d="M240 72h44" /><path d="M293 72h39" stroke="var(--qj-text-secondary)" /></g>
          <g><path d="M240 88h24" stroke="var(--qj-brand)" /><path d="M275 88h41" /><path d="M325 88h32" stroke="var(--qj-text-secondary)" /></g>
          <g><path d="M240 104h27" /><path d="M277 104h65" stroke="var(--qj-text-secondary)" /></g>
          <g><path d="M225 120h35" stroke="var(--qj-brand)" /><path d="M270 120h47" /></g>
          <g><path d="M225 136h12" /></g>
        </g>
      </g>
      <path d="M182 155H420" stroke="var(--qj-border)" />
      <g className={styles.send}>
        <rect x="367" y="6" width="40" height="22" rx="4" fill="currentColor" />
        <path d="M381 16.5 393 11l-4 12-3-5-5-1.5Zm5 1.5 7-7" stroke="var(--qj-surface)" strokeWidth="1.4" />
      </g>
      <g className={styles.codingPointer}><Pointer /></g>
      <g className={styles.results}>
        {[209, 275, 341].map((x) => (
          <g key={x} transform={`translate(${x} 188)`}>
            <circle r="8" fill="var(--qj-success)" />
            <path d="M-4 0l3 3 5-6" stroke="var(--qj-surface)" strokeWidth="2" />
            <path d="M16 0h28" stroke="var(--qj-border-strong)" strokeWidth="5" />
          </g>
        ))}
      </g>
    </>
  );
}

export function ExamFormatPreview({ type }: { type: ContestType }) {
  return (
    <div className={styles.stage} aria-hidden="true" data-tone={type} data-testid="exam-workspace-preview">
      <svg className={styles.workspace} viewBox="0 0 420 224" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0 0h32v224H0Z" fill="var(--qj-surface-muted)" />
        <path d="M32 0v224 M182 0v224 M32 34h388" stroke="var(--qj-border)" />
        <path d="M50 17h52 M205 17h62" stroke="var(--qj-border-strong)" strokeWidth="6" />
        {[14, 40, 66, 92, 118].map(y => <rect key={y} x="9" y={y} width="14" height="14" rx="3" fill="var(--qj-border)" />)}
        <rect className={styles.activeQuestion} x="9" y="14" width="14" height="14" rx="3" fill="currentColor" />
        <Statement />
        {type === "coding" ? <CodingSample /> : <PaperSample />}
      </svg>
    </div>
  );
}

interface TimingProps {
  start: string | null;
  cutoff: string | null;
  minutes?: number;
}

export function ExamTimingPreview({ start, cutoff, minutes }: TimingProps) {
  const { t, i18n } = useTranslation("contest");
  const minute = 60_000;
  const opening = start ? new Date(start) : new Date(2000, 0, 1, 9);
  const windowMinutes = cutoff ? (Date.parse(cutoff) - opening.getTime()) / minute : 90;
  const length = minutes ?? windowMinutes;
  // Sample three arrivals strictly inside the entry window, with equal working time.
  // Zoom in on the first arrivals when the window spans many sittings.
  const shownWindow = minutes ? Math.min(windowMinutes, minutes * 3) : 0;
  const stagger = shownWindow / 3;
  const total = shownWindow + length;
  const at = (offset: number) => new Date(opening.getTime() + offset * minute);
  const overnight = opening.toDateString() !== at(total).toDateString();
  const clock = new Intl.DateTimeFormat(i18n.language, {
    ...(overnight && { month: "numeric", day: "numeric" }),
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });

  return (
    <div className={styles.timeline} aria-hidden="true">
      <div className={styles.axis}>
        <span>{t("createModal.exampleTimeline", "作答示意")}</span>
        <span>{clock.format(opening)}</span>
        {!overnight && total % 2 === 0 && <span className={styles.midpoint}>{clock.format(at(total / 2))}</span>}
        <span>{clock.format(at(total))}</span>
      </div>
      <div key={opening.getTime() + "/" + total + "/" + length} className={styles.lanes}>
        {minutes && shownWindow === windowMinutes && <span className={styles.cutoff} style={{ left: 100 * windowMinutes / total + "%" }} />}
        {[0, 1, 2].map((row) => (
          <div key={row} className={styles.student}>
            <UserAvatar size={18} />
            <div className={styles.track}>
              <span className={styles.interval} style={{
                width: 100 * length / total + "%",
                marginInlineStart: 100 * stagger * row / total + "%",
              }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface CreationCardProps {
  nameLabel: string;
  name: string;
  onNameChange(value: string): void;
  description: string;
  onDescriptionChange(value: string): void;
  leading?: ReactNode;
  type?: ContestType;
  schedule?: string;
  duration?: string;
  children?: ReactNode;
}

export function CreationCard({
  nameLabel, name, onNameChange, description, onDescriptionChange, leading, type, schedule, duration, children,
}: CreationCardProps) {
  const { t } = useTranslation("classroom");
  const { t: exam } = useTranslation("contest");
  const [adding, setAdding] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (adding) card.current?.querySelector("textarea")?.focus();
  }, [adding]);

  return (
    <div ref={card} className={styles.card}>
      <PageHeader
        variant="classroom"
        leading={type ? (
          <span role="img" aria-label={exam(type === "coding" ? "createModal.typeCoding" : "createModal.typeExam")}>
            <ExamFormatIcon type={type} />
          </span>
        ) : leading}
        title={<InlineText variant="title" label={nameLabel} value={name} onChange={onNameChange} />}
        meta={adding || description ? (
          <InlineText multiline label={t("creation.description", "說明（選填）")} value={description} onChange={onDescriptionChange} />
        ) : (
          <Button kind="ghost" type="button" className={styles.add} onClick={() => setAdding(true)}>
            <Add aria-hidden="true" />{t("creation.addDescription", "新增說明")}
          </Button>
        )}
      />
      {type && (
        <div className={styles.meta}>
          <span><Calendar />{schedule}</span>
          {duration && <span><Timer />{duration}</span>}
        </div>
      )}
      {children}
    </div>
  );
}
