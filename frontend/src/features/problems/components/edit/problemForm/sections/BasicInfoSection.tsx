import { Dialog, DialogBar, DialogTitle, DialogBody, DialogClose, DialogFooter, DialogAction, DialogCancel } from "@/shared/ui/kit";
import React, { useCallback, useEffect, useState } from "react";
import { NumberInput, FilterableMultiSelect, Stack, Button, OverflowMenu, OverflowMenuItem } from "@carbon/react";
import { TextInput, Tag, Notice, Select } from "@/shared/ui/kit";
import { Add } from "@popcornt/ui";
import {
  getTags,
  createTag,
  updateTag,
  deleteTag,
} from "@/infrastructure/api/repositories/problem.repository";
import type { Tag as ProblemTag } from "@/core/entities/problem.entity";
import { useAuth } from "@/features/auth";
import { AutoSaveField } from "@/features/problems/components/edit/common";
import { Section, FieldRow, ActionRow } from "@/shared/layout/SettingsPanel";
import styles from "./BasicInfoSection.module.scss";
import { HintField } from "./ContentSection";

const executionLimits = [
  {
    name: "timeLimit", id: "time-limit", step: 100,
    label: "時間限制 (ms)", description: "每次提交的最長執行時間，超過將判定為 TLE",
  },
  {
    name: "memoryLimit", id: "memory-limit", step: 16,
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
  const isAdmin = user?.role === "admin" || (user as any)?.is_staff;
  const isTeacherOrAdmin =
    user?.role === "admin" || user?.role === "teacher" || (user as any)?.is_staff;

  // Tags state (loaded from API)
  const [availableTags, setAvailableTags] = useState<ProblemTag[]>([]);
  const [tagsLoading, setTagsLoading] = useState(true);

  // Track initial load to reset FilterableMultiSelect when data is ready
  const [tagsReady, setTagsReady] = useState(false);

  // Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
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
      setCreateModalOpen(false);
      setModalName("");
      setModalColor("#0f62fe");
    } catch (err: any) {
      setModalError(err?.message || "建立標籤失敗");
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
      setEditModalOpen(false);
      setModalTag(null);
    } catch (err: any) {
      setModalError(err?.message || "更新標籤失敗");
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
      fieldOnChange(newValue);
      onAutoSaveChange(newValue);
      await loadTags();
      setDeleteConfirmOpen(false);
      setModalTag(null);
    } catch (err: any) {
      setModalError(err?.message || "刪除標籤失敗");
    } finally {
      setModalLoading(false);
    }
  };

  return (
    <Section title="基本資訊">
      {!hideContentFields && (
        <>
      <ActionRow label="題目標題" description="顯示於題目列表與題目頁面的標題" descriptionId="problem-title-help">
        <div style={{ width: "18rem" }}>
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
        <div style={{ width: "10rem" }}>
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

      {executionLimits.map(({ name, id, label, description, step }) => (
        <ActionRow key={name} label={label} description={description}>
          <AutoSaveField name={name}>
            {({ field, error, invalid, onAutoSaveChange, onAutoSaveBlur }) => (
              <NumberInput
                id={id}
                label=""
                value={field.value}
                invalid={invalid}
                invalidText={error}
                onChange={(_, { value }) => {
                  const next = Number(value);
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

      {showTags && <FieldRow label="標籤" description="用於分類題目，便於學生篩選與教師管理">
        <AutoSaveField name="existingTagIds">
          {({ field, onAutoSaveChange }) => {
            const selectedTags = availableTags.filter((t) =>
              field.value?.includes(Number(t.id))
            );

            const handleRemoveTag = (tagId: number) => {
              const newValue = field.value?.filter((id: number) => id !== tagId) || [];
              field.onChange(newValue);
              onAutoSaveChange(newValue);
            };

            if (!tagsLoading && !tagsReady && field.value !== undefined) {
              setTimeout(() => setTagsReady(true), 0);
            }

            const selectionKey = `tags-${tagsReady ? "ready" : "loading"}`;

            return (
              <div className={styles.tagsContainer}>
                <div className={styles.row}>
                  <div style={{ flex: 1 }}>
                    <FilterableMultiSelect
                      key={selectionKey}
                      id="tags-select"
                      titleText=""
                      placeholder="選擇標籤"
                      items={availableTags}
                      itemToString={(item: ProblemTag | null) => (item ? item.name : "")}
                      initialSelectedItems={selectedTags}
                      onChange={({ selectedItems }: { selectedItems: ProblemTag[] }) => {
                        const newValue = selectedItems.map((t) => Number(t.id));
                        field.onChange(newValue);
                        onAutoSaveChange(newValue);
                      }}
                      disabled={tagsLoading}
                    />
                  </div>
                  {isTeacherOrAdmin && (
                    <div style={{ alignSelf: "flex-end" }}>
                      <Button
                        kind="ghost"
                        size="md"
                        renderIcon={Add}
                        iconDescription="新增標籤"
                        hasIconOnly
                        onClick={() => {
                          setModalName("");
                          setModalColor("#0f62fe");
                          setModalError("");
                          setCreateModalOpen(true);
                        }}
                        tooltipPosition="left"
                      />
                    </div>
                )}
              </div>

              {/* Selected tags with overflow menu */}
              {selectedTags.length > 0 && (
                <div className={styles.selectedTags}>
                  {selectedTags.map((tag) =>
                    isTeacherOrAdmin ? (
                      <span
                        key={tag.id}
                        style={{ display: "inline-flex", alignItems: "center" }}
                      >
                        <Tag onDismiss={() => handleRemoveTag(Number(tag.id))} dismissLabel={`移除 ${tag.name}`}>{tag.name}</Tag>
                        <OverflowMenu size="sm" flipped>
                          <OverflowMenuItem
                            itemText="編輯"
                            onClick={() => {
                              setModalTag(tag);
                              setModalName(tag.name);
                              setModalColor(tag.color || "#0f62fe");
                              setModalError("");
                              setEditModalOpen(true);
                            }}
                          />
                          {isAdmin && (
                            <OverflowMenuItem
                              itemText="刪除"
                              isDelete
                              onClick={() => {
                                setModalTag(tag);
                                setModalError("");
                                setDeleteConfirmOpen(true);
                              }}
                            />
                          )}
                        </OverflowMenu>
                      </span>
                    ) : (
                      <Tag key={tag.id} onDismiss={() => handleRemoveTag(Number(tag.id))} dismissLabel={`移除 ${tag.name}`}>{tag.name}</Tag>
                    )
                  )}
                </div>
              )}

              {/* Create Tag Modal */}
              <Dialog open={createModalOpen} onClose={() => { if (!modalLoading) setCreateModalOpen(false); }} size="sm">
                <DialogBar>
                  <DialogTitle>新增標籤</DialogTitle>
                  <DialogClose label="關閉" disabled={modalLoading} />
                </DialogBar>
                <DialogBody>
                  <Stack gap={5}>
                    {modalError && (
                      <Notice
                        tone="danger"
                        title={modalError}
                      />
                    )}
                    <TextInput
                      id="new-tag-name"
                      label="標籤名稱 *"
                      value={modalName}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setModalName(e.target.value)
                      }
                      placeholder="例如: Dynamic Programming"
                    />
                    <Select
                      id="new-tag-color"
                      label="顏色"
                      value={modalColor}
                      onChange={setModalColor}
                      options={TAG_HEX_COLORS}
                    />
                  </Stack>
                </DialogBody>
                <DialogFooter>
                  <DialogCancel disabled={modalLoading} onClick={() => setCreateModalOpen(false)}>取消</DialogCancel>
                  <DialogAction loading={modalLoading} onClick={() => handleCreateTag(onAutoSaveChange, field.value || [], field.onChange)}>建立</DialogAction>
                </DialogFooter>
              </Dialog>

              {/* Edit Tag Modal */}
              <Dialog open={editModalOpen} onClose={() => { if (!modalLoading) setEditModalOpen(false); }} size="sm">
                <DialogBar>
                  <DialogTitle>編輯標籤</DialogTitle>
                  <DialogClose label="關閉" disabled={modalLoading} />
                </DialogBar>
                <DialogBody>
                  <Stack gap={5}>
                    {modalError && (
                      <Notice
                        tone="danger"
                        title={modalError}
                      />
                    )}
                    <TextInput
                      id="edit-tag-name"
                      label="標籤名稱 *"
                      value={modalName}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setModalName(e.target.value)
                      }
                    />
                    <Select
                      id="edit-tag-color"
                      label="顏色"
                      value={modalColor}
                      onChange={setModalColor}
                      options={TAG_HEX_COLORS}
                    />
                  </Stack>
                </DialogBody>
                <DialogFooter>
                  <DialogCancel disabled={modalLoading} onClick={() => setEditModalOpen(false)}>取消</DialogCancel>
                  <DialogAction loading={modalLoading} onClick={handleEditTag}>儲存</DialogAction>
                </DialogFooter>
              </Dialog>

              {/* Delete Confirm Modal */}
              <Dialog open={deleteConfirmOpen} onClose={() => { if (!modalLoading) setDeleteConfirmOpen(false); }} size="sm">
                <DialogBar>
                  <DialogTitle>確認刪除標籤</DialogTitle>
                  <DialogClose label="關閉" disabled={modalLoading} />
                </DialogBar>
                <DialogBody>
                  {modalError && (
                    <Notice
                      tone="danger"
                      title={modalError}
                    />
                  )}
                  <p>
                    確定要刪除標籤「{modalTag?.name}」嗎？此操作無法復原。
                  </p>
                </DialogBody>
                <DialogFooter>
                  <DialogCancel disabled={modalLoading} onClick={() => setDeleteConfirmOpen(false)}>取消</DialogCancel>
                  <DialogAction kind="danger" loading={modalLoading} onClick={() => handleDeleteTag(onAutoSaveChange, field.value || [], field.onChange)}>刪除</DialogAction>
                </DialogFooter>
              </Dialog>
            </div>
          );
        }}
        </AutoSaveField>
      </FieldRow>}
    </Section>
  );
};

export default BasicInfoSection;
