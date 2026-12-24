import { Dialog, DialogBar, DialogTitle, DialogBody, DialogClose, DialogFooter, DialogAction, DialogCancel } from "@/shared/ui/kit";
import React, { useState, useCallback, useMemo } from "react";
import { useFormContext, useFieldArray } from "react-hook-form";
import { Button, DataTable, Table, TableHead, TableRow, TableHeader, TableBody, TableCell, TableContainer, TableToolbar, TableToolbarContent, IconButton } from "@carbon/react";
import { TextInput, TextArea, Tag, RadioGroup } from "@/shared/ui/kit";
import { Add, Edit, TrashCan, Checkmark, WarningAltFilled as Warning } from "@popcornt/ui";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import { Section } from "@/shared/layout/SettingsPanel";
import styles from "./TestCasesSection.module.scss";

type TestCaseVisibility = "sample" | "public" | "hidden";

/** The two flags are mutually exclusive, so they read as one three-way choice. */
const testCaseVisibility = (tc: { isSample: boolean; isHidden: boolean }): TestCaseVisibility => {
  if (tc.isSample) return "sample";
  if (tc.isHidden) return "hidden";
  return "public";
};

const renderVisibilityLabel = (name: string, hint: string) => (
  <span className={styles.radioLabel}>
    <span>{name}</span>
    <span className={styles.radioLabelHint}>{hint}</span>
  </span>
);

interface TestCaseRow {
  id: string;
  index: number;
  input: string;
  output: string;
  isSample: boolean;
  isHidden: boolean;
  weightPercent: number;
  hasError: boolean;
}

/**
 * TestCasesSection - Clean Carbon-based test case management
 * 
 * Features:
 * - DataTable for list view with status indicators
 * - Modal for adding/editing test cases
 * - Auto-save integration via useProblemEdit
 */
const TestCasesSection: React.FC = () => {
  const { control, watch, getValues } = useFormContext<ProblemFormSchema>();
  const { handleFieldChange } = useProblemEdit();
  
  const { fields, append, remove, update } = useFieldArray({
    control,
    name: "testCases",
  });

  const testCases = watch("testCases") || [];

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    input: "",
    output: "",
    isSample: false,
    isHidden: false,
    weightPercent: 0,
  });

  // Prepare table rows
  const rows: TestCaseRow[] = useMemo(() => {
    return fields.map((field, index) => {
      const tc = testCases[index];
      // Input may legitimately be empty (problems that read no stdin).
      const hasError = !tc?.output?.trim();
      return {
        id: field.id,
        index,
        input: tc?.input || "",
        output: tc?.output || "",
        isSample: tc?.isSample || false,
        isHidden: tc?.isHidden || false,
        weightPercent: tc?.weightPercent || 0,
        hasError,
      };
    });
  }, [fields, testCases]);

  // Table headers
  const headers = [
    { key: "index", header: "#" },
    { key: "type", header: "類型" },
    { key: "weightPercent", header: "佔比 (%)" },
    { key: "status", header: "狀態" },
    { key: "actions", header: "" },
  ];

  // Open modal for new test case
  const handleAdd = useCallback(() => {
    setEditingIndex(null);
    setEditForm({
      input: "",
      output: "",
      isSample: false,
      isHidden: false,
      weightPercent: 0,
    });
    setModalOpen(true);
  }, []);

  // Open modal for editing
  const handleEdit = useCallback((index: number) => {
    const tc = testCases[index];
    setEditingIndex(index);
    setEditForm({
      input: tc?.input || "",
      output: tc?.output || "",
      isSample: tc?.isSample || false,
      isHidden: tc?.isHidden || false,
      weightPercent: tc?.weightPercent || 0,
    });
    setModalOpen(true);
  }, [testCases]);

  // Delete test case
  const handleDelete = useCallback((index: number) => {
    remove(index);
    // Trigger auto-save
    setTimeout(() => {
      const currentTestCases = getValues("testCases");
      handleFieldChange("testCases", currentTestCases);
    }, 0);
  }, [remove, getValues, handleFieldChange]);

  // Save from modal
  const handleModalSave = useCallback(() => {
    if (editingIndex !== null) {
      // Update existing - use `update` from useFieldArray for proper re-render
      update(editingIndex, editForm);
    } else {
      // Add new
      append(editForm);
    }
    setModalOpen(false);
    
    // Trigger auto-save after state update
    setTimeout(() => {
      const currentTestCases = getValues("testCases");
      handleFieldChange("testCases", currentTestCases);
    }, 0);
  }, [editingIndex, editForm, update, append, getValues, handleFieldChange]);

  // Render type tag
  const renderTypeTag = (row: TestCaseRow) => {
    if (row.isSample) {
      return <Tag>範例</Tag>;
    }
    if (row.isHidden) {
      return <Tag>隱藏</Tag>;
    }
    return <Tag>公開</Tag>;
  };

  // Render status
  const renderStatus = (row: TestCaseRow) => {
    if (row.hasError) {
      return (
        <span className={styles.statusError}>
          <Warning size={16} />
          <span>資料不完整</span>
        </span>
      );
    }
    return (
      <span className={styles.statusOk}>
        <Checkmark size={16} />
        <span>完整</span>
      </span>
    );
  };

  return (
    <Section title="測試案例" description="定義判題輸入與預期輸出。範例測資會對學生公開，隱藏測資僅用於後台評分。各測試案例佔比加總應為 100%。">
      <div className={styles.container}>
      <DataTable rows={rows} headers={headers} size="lg">
        {({ headers: tableHeaders, getTableProps, getHeaderProps }) => (
          <TableContainer>
            <TableToolbar>
              <TableToolbarContent>
                <Button
                  renderIcon={Add}
                  kind="primary"
                  onClick={handleAdd}
                >
                  新增測試案例
                </Button>
              </TableToolbarContent>
            </TableToolbar>
            <Table {...getTableProps()}>
              <TableHead>
                <TableRow>
                  {tableHeaders.map((header) => (
                    <TableHeader {...getHeaderProps({ header })} key={header.key}>
                      {header.header}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className={styles.emptyState}>
                      <p>尚無測試案例</p>
                      <p className={styles.emptyHint}>點擊上方按鈕新增第一個測試案例</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((rowData) => (
                    <TableRow key={rowData.id}>
                      <TableCell>{rowData.index + 1}</TableCell>
                      <TableCell>{renderTypeTag(rowData)}</TableCell>
                      <TableCell>
                        <Tag>{rowData.weightPercent}%</Tag>
                      </TableCell>
                      <TableCell>{renderStatus(rowData)}</TableCell>
                      <TableCell>
                        <div className={styles.actionsCell}>
                          <IconButton
                            kind="ghost"
                            size="sm"
                            label="編輯"
                            onClick={() => handleEdit(rowData.index)}
                          >
                            <Edit />
                          </IconButton>
                          <IconButton
                            kind="ghost"
                            size="sm"
                            label="刪除"
                            onClick={() => handleDelete(rowData.index)}
                            className={styles.deleteButton}
                          >
                            <TrashCan />
                          </IconButton>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DataTable>

      {/* Edit Modal */}
      <Dialog open={modalOpen} size="lg" onClose={() => setModalOpen(false)}>
        <DialogBar>
          <DialogTitle>{editingIndex !== null ? `編輯測試案例 #${editingIndex + 1}` : "新增測試案例"}</DialogTitle>
          <DialogClose label="關閉" />
        </DialogBar>
        <DialogBody>
          <div className={styles.modalContent}>
            <div className={styles.ioGrid}>
              <div>
                <TextArea
                  id="tc-input"
                  label="輸入 (Input)"
                  placeholder="輸入測試資料..."
                  value={editForm.input}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, input: e.target.value }))}
                  rows={8}
                  aria-describedby="tc-input-help"
                />
                <small id="tc-input-help">可留空（此題不需要標準輸入）</small>
              </div>
              <div>
                <TextArea
                  id="tc-output"
                  label="預期輸出 (Expected Output)"
                  placeholder="輸入預期輸出..."
                  value={editForm.output}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, output: e.target.value }))}
                  rows={8}
                  error={!editForm.output.trim() ? "Output 為必填欄位" : undefined}
                  aria-describedby="tc-output-help"
                />
                <small id="tc-output-help">逐行比對，行尾空白會被忽略</small>
              </div>
            </div>

            <div className={styles.optionsRow}>
              <div>
                <TextInput type="number"
                  id="tc-weightPercent"
                  label="佔比 (%)"
                  aria-describedby="tc-weightPercent-help"
                  value={editForm.weightPercent}
                  min={0}
                  step={10}
                  onChange={(event) => {
                    const weightPercent = Number(event.currentTarget.value);
                    setEditForm((prev) => ({ ...prev, weightPercent }));
                  }}
                />
                <small id="tc-weightPercent-help">佔題目總分的百分比</small>
              </div>
              <RadioGroup
                name="tc-visibility"
                label="測資類型"
                description="三種都會在正式提交時計分"
                value={testCaseVisibility(editForm)}
                onChange={(value) => {
                  setEditForm((prev) => ({
                    ...prev,
                    isSample: value === "sample",
                    isHidden: value === "hidden",
                  }))
                }}
                options={[
                  {
                    id: "tc-visibility-sample",
                    value: "sample",
                    label: renderVisibilityLabel("範例測資", "顯示在題目敘述，學生按「測試執行」時只跑這些"),
                  },
                  {
                    id: "tc-visibility-public",
                    value: "public",
                    label: renderVisibilityLabel(
                      "公開測資",
                      "只在正式提交時執行，學生可在結果中看到測資內容",
                    ),
                  },
                  {
                    id: "tc-visibility-hidden",
                    value: "hidden",
                    label: renderVisibilityLabel("隱藏測資", "只在正式提交時執行，學生看不到輸入與預期輸出"),
                  },
                ]}
              />
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <DialogCancel onClick={() => setModalOpen(false)}>取消</DialogCancel>
          <DialogAction onClick={handleModalSave}>儲存</DialogAction>
        </DialogFooter>
      </Dialog>
      </div>
    </Section>
  );
};

export default TestCasesSection;
