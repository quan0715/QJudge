import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TestCaseData, TestCaseItem } from "@/core/entities/testcase.entity";
import { TestCaseDetail } from "@/shared/ui/testcase/TestCaseDetail";
import {
  TestCaseSidebarList,
  type TestCaseGroup,
} from "@/shared/ui/testcase";
import styles from "./EditTestCasesPanel.module.scss";

interface EditTestCasesPanelProps {
  testCases: TestCaseItem[];
  selectedCaseId: string | null;
  onSelectCase: (id: string) => void;
  onAddTestCase: (input: string, output: string) => void;
  onDeleteTestCase: (id: string) => void;
  onUpdateTestCase?: (id: string, input: string, output: string) => void;
}

const toSidebarItem = (
  testCase: TestCaseItem,
  label: string,
) => ({
  id: testCase.id,
  label,
  isHidden: testCase.isHidden,
});

const toTestCaseData = (testCase: TestCaseItem): TestCaseData => ({
  id: testCase.id,
  input: testCase.input,
  output: testCase.output ?? "",
  source: testCase.isHidden
    ? "hidden"
    : testCase.source === "custom" && !testCase.isSample
      ? "custom"
      : "sample",
  isHidden: testCase.isHidden,
});

export const EditTestCasesPanel = ({
  testCases,
  selectedCaseId,
  onSelectCase,
  onAddTestCase,
  onDeleteTestCase,
  onUpdateTestCase,
}: EditTestCasesPanelProps) => {
  const { t } = useTranslation("contest", { keyPrefix: "studentWorkspace.coding" });
  const previousCount = useRef(testCases.length);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Case ids that existed when 新增測資 was clicked; cleared once the new case has focus.
  const idsBeforeAdd = useRef<Set<string> | null>(null);
  const [selection, setSelection] = useState(() => ({
    externalId: selectedCaseId,
    activeId: selectedCaseId,
  }));

  const sampleCases = useMemo(
    () => testCases.filter((testCase) => testCase.source === "public" || testCase.isSample),
    [testCases],
  );
  const customCases = useMemo(
    () => testCases.filter((testCase) => testCase.source === "custom" && !testCase.isSample),
    [testCases],
  );
  const orderedCases = useMemo(
    () => [...sampleCases, ...customCases],
    [sampleCases, customCases],
  );

  const groupedCases: TestCaseGroup = useMemo(
    () => ({
      sample: sampleCases.map((testCase, index) =>
        toSidebarItem(testCase, t("sampleCase", "範例 {{index}}", { index: index + 1 })),
      ),
      custom: customCases.map((testCase, index) =>
        toSidebarItem(testCase, t("customCase", "自訂 {{index}}", { index: index + 1 })),
      ),
    }),
    [sampleCases, customCases, t],
  );

  useEffect(() => {
    if (testCases.length > previousCount.current) {
      const target = orderedCases.at(-1);
      if (target) {
        onSelectCase(target.id);
      }
    }
    previousCount.current = testCases.length;
  }, [onSelectCase, orderedCases, testCases.length]);

  const effectiveSelectedId =
    selection.externalId === selectedCaseId
      ? selection.activeId
      : selectedCaseId;
  const matchedSelectedIndex = orderedCases.findIndex(
    (testCase) => testCase.id === effectiveSelectedId,
  );
  const selectedIndex = Math.max(0, matchedSelectedIndex);
  const selectedCase = orderedCases[selectedIndex];
  const isCustomCase = selectedCase?.source === "custom";

  const handleSelectCase = useCallback(
    (index: number) => {
      const nextCase = orderedCases[index];
      if (nextCase) {
        setSelection({ externalId: selectedCaseId, activeId: nextCase.id });
        onSelectCase(nextCase.id);
      }
    },
    [onSelectCase, orderedCases, selectedCaseId],
  );

  const handleAddNew = useCallback(() => {
    idsBeforeAdd.current = new Set(testCases.map((testCase) => testCase.id));
    onAddTestCase("", "");
  }, [onAddTestCase, testCases]);

  // Focus only after the new case is rendered and selected, so typing never lands in the previous one.
  useEffect(() => {
    const known = idsBeforeAdd.current;
    if (!known || !selectedCase || known.has(selectedCase.id)) return;
    idsBeforeAdd.current = null;
    inputRef.current?.focus();
  }, [selectedCase]);

  const handleDuplicate = useCallback(() => {
    if (selectedCase) {
      onAddTestCase(selectedCase.input, selectedCase.output ?? "");
    }
  }, [onAddTestCase, selectedCase]);

  const handleDelete = useCallback(() => {
    if (!selectedCase || !isCustomCase) return;
    const remainingCases = orderedCases.filter(
      (testCase) => testCase.id !== selectedCase.id,
    );
    const fallbackCase =
      remainingCases[Math.max(0, selectedIndex - 1)] ?? remainingCases[0];
    onDeleteTestCase(selectedCase.id);
    if (fallbackCase) {
      setSelection({ externalId: selectedCaseId, activeId: fallbackCase.id });
      onSelectCase(fallbackCase.id);
    }
  }, [
    isCustomCase,
    onDeleteTestCase,
    onSelectCase,
    orderedCases,
    selectedCase,
    selectedCaseId,
    selectedIndex,
  ]);

  const handleUpdate = useCallback(
    (field: "input" | "expectedOutput", value: string) => {
      if (!selectedCase || !isCustomCase || !onUpdateTestCase) return;
      onUpdateTestCase(
        selectedCase.id,
        field === "input" ? value : selectedCase.input,
        field === "expectedOutput" ? value : selectedCase.output ?? "",
      );
    },
    [isCustomCase, onUpdateTestCase, selectedCase],
  );

  return (
    <div className={styles.panel}>
      <div className={styles.content}>
        <div className={styles.sidebar}>
          <TestCaseSidebarList
            selectedIndex={selectedIndex}
            onSelect={handleSelectCase}
            groupedCases={groupedCases}
            onAdd={handleAddNew}
            labels={{ addAction: t("add", "新增測資") }}
          />
        </div>

        <div className={styles.detail}>
          <TestCaseDetail
            index={selectedIndex + 1}
            testCase={selectedCase ? toTestCaseData(selectedCase) : null}
            mode={
              selectedCase?.isHidden
                ? "hidden"
                : isCustomCase
                  ? "writable"
                  : "readonly"
            }
            inputRef={inputRef}
            onInputChange={(value) => handleUpdate("input", value)}
            onOutputChange={(value) => handleUpdate("expectedOutput", value)}
            onDelete={handleDelete}
            onDuplicate={handleDuplicate}
          />
        </div>
      </div>
    </div>
  );
};

export default EditTestCasesPanel;
