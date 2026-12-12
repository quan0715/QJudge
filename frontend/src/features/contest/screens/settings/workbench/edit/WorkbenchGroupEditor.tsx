import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ExamPaperBlock } from "@/core/entities/contest.entity";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import { EditSaveStatus } from "@/features/contest/components/questionWorkbench/EditSaveStatus";
import type { WorkbenchEditActions } from "./WorkbenchEditScreen";
import ClickToEditMarkdown from "@/features/contest/components/questionWorkbench/ClickToEditMarkdown";
import { TranslationTools } from "@/features/contest/components/translations/TranslationTools";
import { QuestionEditorFrame } from "@/features/contest/components/questionWorkbench/QuestionEditorFrame";
import { formatScoreCompact } from "@/shared/utils/scoreFormat";
import { WorkbenchQuestionTypeMenu } from "./WorkbenchQuestionTypeMenu";
import styles from "./WorkbenchEdit.module.scss";
import { QuestionTitleInput } from "@/features/contest/components/questionWorkbench/QuestionTitleInput";
import { promptSummary } from "./editRailModel";

export interface WorkbenchGroupEditorProps {
  contestId?: string;
  block: Extract<ExamPaperBlock, { kind: "group" }>;
  label: string;
  childLabels: Map<string, string>;
  /** Opens a child question as its own editor page. */
  onOpenChild(id: string): void;
  actions: WorkbenchEditActions;
  saveStatus: ToolbarSaveStatus;
  registerFlush?: (flush: (() => Promise<void>) | null) => void;
  prevLabel?: string;
  nextLabel?: string;
  onNavigate?: (direction: "prev" | "next") => void;
}

export function WorkbenchGroupEditor({
  contestId,
  block,
  label,
  childLabels,
  onOpenChild,
  actions,
  saveStatus,
  registerFlush,
  prevLabel,
  nextLabel,
  onNavigate,
}: WorkbenchGroupEditorProps) {
  const { t } = useTranslation("contest");
  const [form, setForm] = useState(() => ({
    title: block.group.title,
    stem: block.group.sharedStemMarkdown,
  }));
  const [saved, setSaved] = useState(form);
  const latest = useRef({ form, saved, actions, id: block.id });
  useLayoutEffect(() => {
    latest.current = { form, saved, actions, id: block.id };
  });
  const pending = useRef<Promise<void> | null>(null);
  const flush = useCallback(async () => {
    if (pending.current) await pending.current;
    const current = latest.current;
    const changes: { title?: string; shared_stem_markdown?: string } = {};
    if (current.form.title !== current.saved.title) {
      changes.title = current.form.title;
    }
    if (current.form.stem !== current.saved.stem) {
      changes.shared_stem_markdown = current.form.stem;
    }
    if (Object.keys(changes).length === 0) return;
    const operation = current.actions
      .saveGroup(current.id, changes)
      .then(() => {
        latest.current = { ...latest.current, saved: current.form };
        setSaved(current.form);
      });
    pending.current = operation;
    try {
      await operation;
    } finally {
      if (pending.current === operation) pending.current = null;
    }
  }, []);

  useEffect(() => {
    if (form.title === saved.title && form.stem === saved.stem) {
      return;
    }
    const timer = setTimeout(() => {
      void flush().catch(() => {});
    }, 1000);
    return () => clearTimeout(timer);
  }, [form, saved, flush]);

  useLayoutEffect(
    () => () => {
      void flush().catch(() => {});
    },
    [flush],
  );

  useEffect(() => {
    registerFlush?.(flush);
    return () => registerFlush?.(null);
  }, [registerFlush, flush]);

  const openChild = async (id: string) => {
    try {
      await flush();
      onOpenChild(id);
    } catch {
      /* Stay on the group; the save action reports the error. */
    }
  };

  const names = {
    single_choice: "單選題",
    multiple_choice: "多選題",
    true_false: "是非題",
    short_answer: "簡答題",
    essay: "問答題",
  };

  const content = (
    <>
      <section className={styles.field} aria-label={t("workbench.edit.sharedStem", "共同題幹")}>
        <div className={styles.sectionHead}>
          <h2>{t("workbench.edit.sharedStem", "共同題幹")}</h2>
        </div>
        <ClickToEditMarkdown
          id={`group-stem-${block.id}`}
          labelText={t("workbench.edit.sharedStem", "共同題幹")}
          placeholder={t("workbench.edit.sharedStemPlaceholder", "點此撰寫共同題幹或閱讀材料…")}
          value={form.stem}
          onChange={(stem) => setForm((p) => ({ ...p, stem }))}
        />
      </section>

      <section className={styles.field} aria-label={t("workbench.edit.children", "子題")}>
        <div className={styles.childListHeader}>
          <h2>{t("workbench.edit.children", "子題")}</h2>
          <WorkbenchQuestionTypeMenu
            questionsOnly
            label={t("workbench.edit.addChild", "新增子題")}
            onAdd={(choice) => {
              if (choice.kind === "question") void actions.addChild(block.id, choice.type);
            }}
          />
        </div>
        {block.children.length === 0 ? (
          <p className={styles.markdownEmpty}>{t("workbench.edit.emptyGroup", "尚無子題")}</p>
        ) : (
          <ul className={styles.childListStack}>
            {block.children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  data-navigation=""
                  className={styles.childHeading}
                  onClick={() => void openChild(child.id)}
                >
                  <span className={styles.childNum}>{childLabels.get(child.id)}</span>
                  <span className={styles.childType}>
                    {t(`common:questionType.label.${child.questionType}`, names[child.questionType])}
                  </span>
                  <span className={styles.childPrompt}>{promptSummary(child.prompt)}</span>
                  <span className={styles.childScore}>
                    {t("examEditor.scoreUnit", "{{score}} 分", { score: formatScoreCompact(child.score ?? 0) })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );

  return (
    <QuestionEditorFrame
      label={label}
      title={
        <QuestionTitleInput
          label={t("workbench.edit.groupTitle", "題組標題")}
          placeholder={t("workbench.edit.addGroup", "題組")}
          value={form.title}
          onChange={(title) => setForm((p) => ({ ...p, title }))}
        />
      }
      translationTools={contestId && <TranslationTools contestId={contestId} currentId={block.children[0]?.id}
        sourceRevision={block} flushSource={flush} />}
      status={<EditSaveStatus status={saveStatus} />}
      onDelete={() => void actions.remove(block.id)}
      deleteLabel={t("workbench.edit.deleteGroup", "刪除題組")}
      tabs={[{ id: "content", content }]}
      prevLabel={prevLabel}
      nextLabel={nextLabel}
      onNavigate={onNavigate}
    />
  );
}
