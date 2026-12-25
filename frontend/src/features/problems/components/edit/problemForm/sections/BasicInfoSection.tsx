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

const executionLimits = [
  {
    name: "timeLimit", id: "time-limit", step: 100, max: 60000,
    label: "時間限制 (ms)", description: "每次提交的最長執行時間，超過將判定為 TLE",
  },
  {
    name: "memoryLimit", id: "memory-limit", step: 16, max: 1024,
    label: "記憶體限制 (MB)", description: "每次提交可使用的最大記憶體，超過將判定為 MLE",
  },
] as const;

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

  // Load tags
  const loadTags = useCallback(async () => {
    setTagsLoading(true);
    try {
      const tags = await getTags();
      setAvailableTags(tags);
    } catch (error) {
      console.error("Failed to load tags:", error);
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
      setModalError("名稱不能為空");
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
      setModalError((err instanceof Error && err.message) || "建立標籤失敗");
    } finally {
      setModalLoading(false);
    }
  };

  // Edit tag handler
  const handleEditTag = async () => {
    if (!modalTag || !modalName.trim()) {
      setModalError("名稱不能為空");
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
      setModalError((err instanceof Error && err.message) || "更新標籤失敗");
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
      setModalError((err instanceof Error && err.message) || "刪除標籤失敗");
    } finally {
      setModalLoading(false);
    }
  };

  return (
    <Section title="基本資訊">
      {!hideContentFields && (
        <>
      <ActionRow label="題目標題" description="顯示於題目列表與題目頁面的標題" descriptionId="problem-title-help">
        <div className={styles.control}>
          <AutoSaveField name="title">
            {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
              <TextInput
                id="problem-title"
                aria-describedby="problem-title-help"
                label="題目標題"
                hideLabel
                placeholder="例如: Two Sum"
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

      <ActionRow label="難度" description="顯示於題庫與競賽列表中" descriptionId="difficulty-help">
        <div className={styles.control}>
          <AutoSaveField name="difficulty">
            {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
              <Select
                id="difficulty-select"
                aria-describedby="difficulty-help"
                label="難度"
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
                  { value: "easy", label: "Easy" },
                  { value: "medium", label: "Medium" },
                  { value: "hard", label: "Hard" },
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
                incrementLabel={`增加${label}`}
                decrementLabel={`減少${label}`}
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
              <ChoiceSummary label="標籤" values={selectedTags.map(tag => tag.name)} empty={tagsLoading ? "載入中…" : "未選擇"}>
                <div className={styles.tagsContainer}>
                  <Combobox
                    className={styles.search}
                    label="標籤"
                    hideLabel
                    multiple
                    placeholder="搜尋標籤"
                    emptyLabel="找不到標籤"
                    removeLabel={(name) => `移除 ${name}`}
                    options={availableTags.map((tag) => ({ value: String(tag.id), label: tag.name }))}
                    value={tagsLoading ? [] : (field.value ?? []).map(String)}
                    onChange={(values) => {
                      const ids = values.map(Number);
                      field.onChange(ids);
                      onAutoSaveChange(ids);
                    }}
                    disabled={tagsLoading}
                  />
                  {isTeacherOrAdmin && (
                    <Button type="button" kind="ghost" aria-label="管理標籤" onClick={() => {
                      setQuery("");
                      setModalError("");
                      setTagView("list");
                    }}>管理</Button>
                  )}
                </div>
                <Dialog open={tagView !== null} onClose={() => { if (!modalLoading) setTagView(null); }} size="sm">
                  <DialogBar>
                    <DialogTitle>
                      {tagView === "create" ? "新增標籤" : tagView === "edit" ? "編輯共用標籤" :
                        tagView === "delete" ? "刪除共用標籤" : "管理共用標籤"}
                    </DialogTitle>
                    <DialogClose label="關閉" disabled={modalLoading} />
                  </DialogBar>
                  <DialogBody>
                    <div className={styles.fields}>
                      {modalError && <Notice tone="danger" title={modalError} />}
                      {tagView === "list" && (
                        <>
                          <TextInput label="搜尋共用標籤" hideLabel placeholder="搜尋共用標籤" value={query}
                            onChange={(e) => setQuery(e.target.value)} />
                          <div className={styles.tagList}>
                            {matchingTags.length === 0 && <span>找不到標籤</span>}
                            {matchingTags.map(tag => (
                              <Button key={tag.id} type="button" kind="ghost" justify="between" icon={<Edit size={16} />}
                                aria-label={`編輯 ${tag.name}`} onClick={() => {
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
                          <TextInput id="tag-name" label="標籤名稱 *" value={modalName}
                            onChange={(e) => setModalName(e.target.value)} />
                          <Select id="tag-color" label="顏色" value={modalColor}
                            onChange={setModalColor} options={TAG_HEX_COLORS} />
                          {tagView === "edit" && isAdmin && (
                            <Button type="button" kind="ghost" disabled={modalLoading} onClick={() => {
                              setModalError("");
                              setTagView("delete");
                            }}>刪除共用標籤</Button>
                          )}
                        </>
                      )}
                      {tagView === "delete" && (
                        <p>刪除「{modalTag?.name}」會從所有使用它的題目移除此標籤，且無法復原。</p>
                      )}
                    </div>
                  </DialogBody>
                  <DialogFooter>
                    {tagView === "list" ? (
                      <DialogAction onClick={() => {
                        setModalName(query.trim());
                        setModalColor("#0f62fe");
                        setTagView("create");
                      }}>新增標籤</DialogAction>
                    ) : (
                      <>
                        <DialogCancel disabled={modalLoading} onClick={() => {
                          setModalError("");
                          setTagView(tagView === "delete" ? "edit" : "list");
                        }}>返回</DialogCancel>
                        {tagView === "delete" && isAdmin
                          ? <DialogAction kind="danger" loading={modalLoading} onClick={() => handleDeleteTag(onAutoSaveChange, field.value || [], field.onChange)}>確認刪除</DialogAction>
                          : <DialogAction loading={modalLoading} onClick={() => tagView === "create"
                            ? handleCreateTag(onAutoSaveChange, field.value || [], field.onChange)
                            : handleEditTag()}>{tagView === "create" ? "建立並套用" : "儲存"}</DialogAction>}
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
