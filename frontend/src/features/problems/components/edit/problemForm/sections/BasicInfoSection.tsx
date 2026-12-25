import { useTranslation } from "react-i18next";
import { Dialog, DialogBar, DialogTitle, DialogBody, DialogClose, DialogFooter, DialogAction, DialogCancel } from "@/shared/ui/kit";
import React, { useCallback, useEffect, useState } from "react";
import { TextInput, Notice, Select } from "@/shared/ui/kit";
import { Button, Combobox, Edit, NumberInput } from "@popcornt/ui";
import {
  getTags,
  createTag,
  updateTag,
  deleteTag,
} from "@/infrastructure/api/repositories/problem.repository";
import type { Tag as ProblemTag } from "@/core/entities/problem.entity";
import { useAuth } from "@/features/auth";
import { AutoSaveField } from "@/features/problems/components/edit/common";
import { Section, ActionRow } from "@/shared/layout/SettingsPanel";
import { ChoiceSummary } from "./ChoiceSummary";
import styles from "./BasicInfoSection.module.scss";
import { HintField } from "./ContentSection";

interface BasicInfoSectionProps {
  showTags?: boolean;
  /** Title and hint are edited on the exam editor's content tab. */
  hideContentFields?: boolean;
}

// Hex color options for tag creation/editing
const TAG_HEX_COLORS = [
  { label: "Blue", value: "#0f62fe" },
  { label: "Cyan", value: "#0072c3" },
  { label: "Teal", value: "#009d9a" },
  { label: "Green", value: "#198038" },
  { label: "Purple", value: "#8a3ffc" },
  { label: "Magenta", value: "#d02670" },
  { label: "Red", value: "#da1e28" },
  { label: "Gray", value: "#6f6f6f" },
];

/**
 * BasicInfoSection - Form section for basic problem info
 * Uses AutoSaveField for field-level auto-save
 */
const BasicInfoSection: React.FC<BasicInfoSectionProps> = ({ showTags = true, hideContentFields = false }) => {
  const { t } = useTranslation("problem");
  const executionLimits = [
    {
      name: "timeLimit", id: "time-limit", step: 100, max: 60000,
      label: t("editor.time"), description: t("editor.timeHint"),
    },
    {
      name: "memoryLimit", id: "memory-limit", step: 16, max: 1024,
      label: t("editor.memory"), description: t("editor.memoryHint"),
    },
  ] as const;
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || !!(user && "is_staff" in user && user.is_staff);
  const isTeacherOrAdmin = isAdmin || user?.role === "teacher";

  // Tags state (loaded from API)
  const [availableTags, setAvailableTags] = useState<ProblemTag[]>([]);
  const [tagsLoading, setTagsLoading] = useState(true);

  // Modal state
  const [tagView, setTagView] = useState<"list" | "create" | "edit" | "delete" | null>(null);
  const [query, setQuery] = useState("");
  const matchingTags = availableTags.filter(tag => tag.name.toLowerCase().includes(query.trim().toLowerCase()));
  const [modalTag, setModalTag] = useState<ProblemTag | null>(null);
  const [modalName, setModalName] = useState("");
  const [modalColor, setModalColor] = useState("#0f62fe");
  const [modalError, setModalError] = useState("");
  const [modalLoading, setModalLoading] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);
  const loadTags = useCallback(async () => {
    setLoadFailed(false);
    setTagsLoading(true);
    try {
      const tags = await getTags();
      setAvailableTags(tags);
    } catch {
      setLoadFailed(true);
    } finally {
      setTagsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showTags) void loadTags();
  }, [loadTags, showTags]);

  // Create tag handler
  const handleCreateTag = async (
    onAutoSaveChange: (value: number[]) => void,
    fieldValue: number[],
    fieldOnChange: (value: number[]) => void,
  ) => {
    if (!modalName.trim()) {
      setModalError(t("editor.missingName"));
      return;
    }
    setModalLoading(true);
    setModalError("");
    try {
      const newTag = await createTag({
        name: modalName.trim(),
        color: modalColor,
      });
      await loadTags();
      // Auto-select the newly created tag
      const newValue = [...(fieldValue || []), Number(newTag.id)];
      fieldOnChange(newValue);
      onAutoSaveChange(newValue);
      setTagView(null);
      setModalName("");
      setModalColor("#0f62fe");
    } catch (err) {
      setModalError((err instanceof Error && err.message) || t("editor.createError"));
    } finally {
      setModalLoading(false);
    }
  };

  // Edit tag handler
  const handleEditTag = async () => {
    if (!modalTag || !modalName.trim()) {
      setModalError(t("editor.missingName"));
      return;
    }
    setModalLoading(true);
    setModalError("");
    try {
      await updateTag(modalTag.slug, {
        name: modalName.trim(),
        color: modalColor,
      });
      await loadTags();
      setTagView(null);
      setModalTag(null);
    } catch (err) {
      setModalError((err instanceof Error && err.message) || t("editor.editError"));
    } finally {
      setModalLoading(false);
    }
  };

  // Delete tag handler
  const handleDeleteTag = async (
    onAutoSaveChange: (value: number[]) => void,
    fieldValue: number[],
    fieldOnChange: (value: number[]) => void,
  ) => {
    if (!modalTag) return;
    setModalLoading(true);
    setModalError("");
    try {
      await deleteTag(modalTag.slug);
      // Remove from selection if selected
      const tagId = Number(modalTag.id);
      const newValue = (fieldValue || []).filter((id: number) => id !== tagId);
      if (newValue.length !== fieldValue.length) {
        fieldOnChange(newValue);
        onAutoSaveChange(newValue);
      }
      await loadTags();
      setTagView(null);
      setModalTag(null);
    } catch (err) {
      setModalError((err instanceof Error && err.message) || t("editor.deleteError"));
    } finally {
      setModalLoading(false);
    }
  };

  return (
    <Section title={t("editor.basic")}>
      {!hideContentFields && (
        <>
      <ActionRow label={t("editor.title")} description={t("editor.titleHint")} descriptionId="problem-title-help">
        <div className={styles.control}>
          <AutoSaveField name="title">
            {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
              <TextInput
                id="problem-title"
                aria-describedby="problem-title-help"
                label={t("editor.title")}
                hideLabel
                placeholder={t("editor.example")}
                error={invalid ? error : undefined}
                {...field}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  field.onChange(e);
                  onAutoSaveChange(e.target.value);
                }}
                onBlur={() => {
                  field.onBlur();
                  onAutoSaveBlur();
                }}
              />
            )}
          </AutoSaveField>
        </div>
      </ActionRow>

      <HintField />
        </>
      )}

      <ActionRow label={t("editor.difficulty")} description={t("editor.difficultyHint")} descriptionId="difficulty-help">
        <div className={styles.control}>
          <AutoSaveField name="difficulty">
            {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
              <Select
                id="difficulty-select"
                aria-describedby="difficulty-help"
                label={t("editor.difficulty")}
                hideLabel
                {...field}
                error={invalid ? error : undefined}
                onBlur={() => {
                  field.onBlur()
                  onAutoSaveBlur()
                }}
                onChange={(next) => {
                  field.onChange(next)
                  onAutoSaveChange(next)
                }}
                options={[
                  { value: "easy", label: t("difficulty.easy") },
                  { value: "medium", label: t("difficulty.medium") },
                  { value: "hard", label: t("difficulty.hard") },
                ]}
              />
            )}
          </AutoSaveField>
        </div>
      </ActionRow>

      {executionLimits.map(({ name, id, label, description, step, max }) => (
        <ActionRow key={name} label={label} description={description} descriptionId={id + "-help"}>
          <AutoSaveField name={name} className={styles.control}>
            {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
              <NumberInput
                id={id}
                name={field.name}
                ref={field.ref}
                label={label}
                hideLabel
                aria-describedby={id + "-help"}
                value={field.value}
                error={invalid ? error : undefined}
                max={max}
                incrementLabel={t("editor.increase", { name: label })}
                decrementLabel={t("editor.decrease", { name: label })}
                onChange={(next) => {
                  if (next === null) return;
                  field.onChange(next);
                  onAutoSaveChange(next);
                }}
                onBlur={() => {
                  field.onBlur();
                  onAutoSaveBlur();
                }}
                min={step}
                step={step}
              />
            )}
          </AutoSaveField>
        </ActionRow>
      ))}

      {showTags && <AutoSaveField name="existingTagIds">
          {({ field, onAutoSaveChange }) => {
            const selectedTags = availableTags.filter((t) =>
              field.value?.includes(Number(t.id))
            );

            return (
              <ChoiceSummary label={t("editor.tags")} values={selectedTags.map(tag => tag.name)} empty={tagsLoading ? t("editor.loading") : t("editor.none")}>
                <div className={styles.tagsContainer}>
                  {loadFailed && (
                    <Button type="button" kind="ghost" onClick={() => void loadTags()}>
                      {t("editor.loadError")} · {t("editor.retry")}
                    </Button>
                  )}
                  <Combobox
                    className={styles.search}
                    label={t("editor.tags")}
                    hideLabel
                    multiple
                    placeholder={t("editor.search")}
                    emptyLabel={t("editor.notFound")}
                    removeLabel={(name) => t("editor.remove", { name })}
                    options={availableTags.map((tag) => ({ value: String(tag.id), label: tag.name }))}
                    value={tagsLoading ? [] : (field.value ?? []).map(String)}
                    onChange={(values) => {
                      const ids = values.map(Number);
                      field.onChange(ids);
                      onAutoSaveChange(ids);
                    }}
                    disabled={tagsLoading || loadFailed}
                  />
                  {isTeacherOrAdmin && !loadFailed && (
                    <Button type="button" kind="ghost" aria-label={t("editor.manageTags")} onClick={() => {
                      setQuery("");
                      setModalError("");
                      setTagView("list");
                    }}>{t("editor.manage")}</Button>
                  )}
                </div>
                <Dialog open={tagView !== null} onClose={() => { if (!modalLoading) setTagView(null); }} size="sm">
                  <DialogBar>
                    <DialogTitle>
                      {tagView === "create" ? t("editor.addTag") : tagView === "edit" ? t("editor.editTag") :
                        tagView === "delete" ? t("editor.deleteTag") : t("editor.sharedTags")}
                    </DialogTitle>
                    <DialogClose label={t("editor.close")} disabled={modalLoading} />
                  </DialogBar>
                  <DialogBody>
                    <div className={styles.fields}>
                      {modalError && <Notice tone="danger" title={modalError} />}
                      {tagView === "list" && (
                        <>
                          <TextInput label={t("editor.searchShared")} hideLabel placeholder={t("editor.searchShared")} value={query}
                            onChange={(e) => setQuery(e.target.value)} />
                          <div className={styles.tagList}>
                            {matchingTags.length === 0 && <span>{t("editor.notFound")}</span>}
                            {matchingTags.map(tag => (
                              <Button key={tag.id} type="button" kind="ghost" justify="between" icon={<Edit size={16} />}
                                aria-label={t("editor.edit", { name: tag.name })} onClick={() => {
                                  setModalTag(tag);
                                  setModalName(tag.name);
                                  setModalColor(tag.color || "#0f62fe");
                                  setTagView("edit");
                                }}>{tag.name}</Button>
                            ))}
                          </div>
                        </>
                      )}
                      {(tagView === "create" || tagView === "edit") && (
                        <>
                          <TextInput id="tag-name" label={t("editor.tagName")} value={modalName}
                            onChange={(e) => setModalName(e.target.value)} />
                          <Select id="tag-color" label={t("editor.color")} value={modalColor}
                            onChange={setModalColor} options={TAG_HEX_COLORS.map(({ value, label }) => ({ value, label: t("editor." + label.toLowerCase()) }))} />
                          {tagView === "edit" && isAdmin && (
                            <Button type="button" kind="ghost" disabled={modalLoading} onClick={() => {
                              setModalError("");
                              setTagView("delete");
                            }}>{t("editor.deleteTag")}</Button>
                          )}
                        </>
                      )}
                      {tagView === "delete" && (
                        <p>{t("editor.deleteWarning", { name: modalTag?.name })}</p>
                      )}
                    </div>
                  </DialogBody>
                  <DialogFooter>
                    {tagView === "list" ? (
                      <DialogAction onClick={() => {
                        setModalName(query.trim());
                        setModalColor("#0f62fe");
                        setTagView("create");
                      }}>{t("editor.addTag")}</DialogAction>
                    ) : (
                      <>
                        <DialogCancel disabled={modalLoading} onClick={() => {
                          setModalError("");
                          setTagView(tagView === "delete" ? "edit" : "list");
                        }}>{t("editor.back")}</DialogCancel>
                        {tagView === "delete" && isAdmin
                          ? <DialogAction kind="danger" loading={modalLoading} onClick={() => handleDeleteTag(onAutoSaveChange, field.value || [], field.onChange)}>{t("editor.confirm")}</DialogAction>
                          : <DialogAction loading={modalLoading} onClick={() => tagView === "create"
                            ? handleCreateTag(onAutoSaveChange, field.value || [], field.onChange)
                            : handleEditTag()}>{tagView === "create" ? t("editor.create") : t("editor.save")}</DialogAction>}
                      </>
                    )}
                  </DialogFooter>
                </Dialog>
              </ChoiceSummary>
          );
        }}
        </AutoSaveField>}
    </Section>
  );
};

export default BasicInfoSection;
