import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, TrashCan } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import type { ExamPaperBlock } from "@/core/entities/contest.entity";
import type { ToolbarSaveStatus } from "@/features/contest/components/admin/examEditor/hooks/useToolbarSaveStatus";
import type { ExamPublishIssueItem } from "@/features/contest/domain/examPublishIssues";
import { Button, ToolbarSegment } from "@/shared/ui/kit";
import { EditSaveStatus } from "./EditSaveStatus";
import type { WorkbenchEditActions } from "./WorkbenchEditScreen";
import WorkbenchMarkdownField from "./WorkbenchMarkdownField";
import { WorkbenchQuestionEditor } from "./WorkbenchQuestionEditor";
import { WorkbenchQuestionTypeMenu } from "./WorkbenchQuestionTypeMenu";
import styles from "./WorkbenchEdit.module.scss";

export interface WorkbenchGroupEditorProps {
  block: Extract<ExamPaperBlock, { kind: "group" }>;
  label: string;
  childLabels: Map<string, string>;
  locked: boolean;
  workspace?: boolean;
  expandedChildId: string | null;
  onExpandChild(id: string | null): void;
  actions: WorkbenchEditActions;
  saveStatus: ToolbarSaveStatus;
  registerFlush?: (flush: (() => Promise<void>) | null) => void;
  answerCountsByQuestion?: Map<string, { total: number; graded: number }>;
  highlightField?: ExamPublishIssueItem["field"];
}

export function WorkbenchGroupEditor({
  block,
  label,
  childLabels,
  locked,
  workspace = false,
  expandedChildId,
  onExpandChild,
  actions,
  saveStatus,
  registerFlush,
  answerCountsByQuestion,
  highlightField,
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
  const childSections = useRef(new Map<string, HTMLElement>());
  const scrollToChild = useCallback((id: string) => {
    const section = childSections.current.get(id);
    section?.scrollIntoView({ block: "start", behavior: "smooth" });
    section?.querySelector("button")?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (expandedChildId) scrollToChild(expandedChildId);
  }, [expandedChildId, scrollToChild]);

  const childFlush = useRef<(() => Promise<void>) | null>(null);
  const registerChildFlush = useCallback(
    (flush: (() => Promise<void>) | null) => {
      childFlush.current = flush;
    },
    [],
  );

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

  const flushAll = useCallback(async () => {
    await flush();
    await childFlush.current?.();
  }, [flush]);

  useEffect(() => {
    registerFlush?.(flushAll);
    return () => registerFlush?.(null);
  }, [registerFlush, flushAll]);

  const expand = async (id: string, toggle = true) => {
    if (!toggle && expandedChildId === id) {
      scrollToChild(id);
      return;
    }
    try {
      await flushAll();
      onExpandChild(toggle && expandedChildId === id ? null : id);
    } catch {
      /* Stay on the unsaved child; the save action reports the error. */
    }
  };

  const names = {
    single_choice: "單選題",
    multiple_choice: "多選題",
    true_false: "是非題",
    short_answer: "簡答題",
    essay: "問答題",
  };
  const titleId = `group-title-${block.id}`;

  return (
    <article className={styles.editor}>
        {locked && !workspace && (
          <div className={styles.noticeBanner} role="status">
            {t(
              "workbench.edit.lockedNotice",
              "已有考生開始作答。可修正題幹與選項文字，也可在末尾新增選項。既有作答會保留原選項位置。",
            )}
          </div>
        )}

        <header className={styles.editorHeader}>
          <h1>
            <span className={styles.questionLabel}>{label}</span>
            <span className={styles.questionTitle}>{form.title}</span>
          </h1>
          <EditSaveStatus status={saveStatus} />
          {!locked && (
            <div className={styles.questionActions}>
              <ToolbarSegment
                square
                aria-label={t("workbench.edit.deleteGroup", "刪除題組")}
                title={t("workbench.edit.deleteGroup", "刪除題組")}
                onClick={() => {
                  void actions.remove(block.id);
                }}
              >
                <TrashCan size={16} aria-hidden="true" />
              </ToolbarSegment>
            </div>
          )}
        </header>

        <div className={styles.groupSettings}>
          <div className={styles.textFieldWrap}>
            <label htmlFor={titleId} className={styles.textFieldLabel}>
              {t("workbench.edit.groupTitle", "題組標題")}
            </label>
            <input
              id={titleId}
              type="text"
              className={styles.textInput}
              value={form.title}
              onChange={(event) =>
                setForm((p) => ({ ...p, title: event.target.value }))
              }
            />
          </div>
        </div>

        {block.children.length > 0 && (
          <nav
            className={styles.childJump}
            aria-label={t("workbench.edit.childNavigation", "子題導覽")}
          >
            <span className={styles.childJumpLabel}>
              {t("workbench.edit.children", "子題")}
            </span>
            {block.children.map((child) => (
              <button
                key={child.id}
                type="button"
                data-navigation=""
                className={styles.childJumpButton}
                aria-label={t("workbench.edit.editChild", "編輯 {{label}}", {
                  label: childLabels.get(child.id),
                })}
                aria-pressed={expandedChildId === child.id}
                onClick={() => {
                  void expand(child.id, false);
                }}
              >
                {childLabels.get(child.id)}
              </button>
            ))}
          </nav>
        )}

        <section
          className={styles.field}
          aria-label={t("workbench.edit.sharedStem", "共同題幹")}
        >
          <div className={styles.sectionHead}>
            <h2>{t("workbench.edit.sharedStem", "共同題幹")}</h2>
          </div>
          <WorkbenchMarkdownField
            id={`group-stem-${block.id}`}
            labelText={t("workbench.edit.sharedStem", "共同題幹")}
            placeholder={t(
              "workbench.edit.sharedStemPlaceholder",
              "點此撰寫共同題幹或閱讀材料…",
            )}
            value={form.stem}
            onChange={(stem) => setForm((p) => ({ ...p, stem }))}
          />
        </section>

        <section className={styles.field}>
          <div className={styles.childListHeader}>
            <h2>{t("workbench.edit.children", "子題")}</h2>
            {!locked && (
              <WorkbenchQuestionTypeMenu
                questionsOnly
                label={t("workbench.edit.addChild", "新增子題")}
                onAdd={(choice) => {
                  if (choice.kind === "question") {
                    void actions.addChild(block.id, choice.type);
                  }
                }}
              />
            )}
          </div>
          {block.children.length === 0 && (
            <p className={styles.markdownEmpty}>
              {t("workbench.edit.emptyGroup", "尚無子題")}
            </p>
          )}
          <div className={styles.childListStack}>
            {block.children.map((child, index) => {
              const open = expandedChildId === child.id;
              return (
                <section
                  key={child.id}
                  className={styles.childSection}
                  ref={(node) => {
                    if (node) childSections.current.set(child.id, node);
                    else childSections.current.delete(child.id);
                  }}
                >
                  <button
                    type="button"
                    data-navigation=""
                    className={styles.childHeading}
                    aria-expanded={open}
                    aria-controls={`child-editor-${child.id}`}
                    onClick={() => {
                      void expand(child.id);
                    }}
                  >
                    <span className={styles.childNum}>{childLabels.get(child.id)}</span>
                    <span className={styles.childType}>
                      {t(
                        `common:questionType.label.${child.questionType}`,
                        names[child.questionType],
                      )}
                    </span>
                    <span className={styles.childPrompt}>
                      {child.prompt.split("\n")[0]}
                    </span>
                    {open ? (
                      <ChevronUp size={16} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={16} aria-hidden="true" />
                    )}
                  </button>
                  {open && (
                    <div
                      id={`child-editor-${child.id}`}
                      className={styles.childEditor}
                    >
                      <WorkbenchQuestionEditor
                        key={child.id}
                        compact
                        question={child}
                        label={childLabels.get(child.id) ?? ""}
                        locked={locked}
                        workspace={workspace}
                        actions={actions}
                        saveStatus={saveStatus}
                        onNavigate={() => {}}
                        registerFlush={registerChildFlush}
                        answerCounts={answerCountsByQuestion?.get(child.id)}
                        highlightField={highlightField}
                      />
                      {!locked && (
                        <div className={styles.childActions}>
                          <Button
                            kind="ghost"
                            size="sm"
                            disabled={index === 0}
                            onClick={() => {
                              void actions.move(child.id, {
                                zone: "group",
                                groupId: block.id,
                                refQuestionId: block.children[index - 1].id,
                                position: "before",
                              });
                            }}
                          >
                            <ArrowUp size={14} aria-hidden="true" />
                            <span>{t("workbench.edit.moveUp", "上移")}</span>
                          </Button>
                          <Button
                            kind="ghost"
                            size="sm"
                            disabled={index === block.children.length - 1}
                            onClick={() => {
                              void actions.move(child.id, {
                                zone: "group",
                                groupId: block.id,
                                refQuestionId: block.children[index + 1].id,
                                position: "after",
                              });
                            }}
                          >
                            <ArrowDown size={14} aria-hidden="true" />
                            <span>{t("workbench.edit.moveDown", "下移")}</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </section>
      </article>
  );
}
