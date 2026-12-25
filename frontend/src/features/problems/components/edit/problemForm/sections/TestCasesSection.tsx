import { useTranslation } from "react-i18next";
import { Dialog, DialogBar, DialogTitle, DialogBody, DialogClose, DialogFooter, DialogAction, DialogCancel } from "@/shared/ui/kit";
import React, { useState } from "react";
import { useFormContext, useFieldArray } from "react-hook-form";
import { Button, Slider, DataTable, DistributionBar, IconButton, NumberInput, Add, Edit, TrashCan, Document, View, Locked, type TableColumn } from "@popcornt/ui";
import { TextArea, SegmentedChoice } from "@/shared/ui/kit";
import type { ProblemFormSchema } from "@/features/problems/forms/problemFormSchema";
import { useProblemEdit } from "@/features/problems/contexts/ProblemEditContext";
import { Section } from "@/shared/layout/SettingsPanel";
import styles from "./TestCasesSection.module.scss";

type TestCase = ProblemFormSchema["testCases"][number];
type TestCaseRow = TestCase & { key: string; index: number };

const visibility = {
  sample: { color: "chart-1", icon: Document },
  public: { color: "chart-2", icon: View },
  hidden: { color: "chart-3", icon: Locked },
} as const;

type Visibility = keyof typeof visibility;

const testCaseVisibility = (tc: TestCase): Visibility =>
  tc.isSample ? "sample" : tc.isHidden ? "hidden" : "public";

function TypeLabel({ value }: { value: Visibility }) {
  const { t } = useTranslation("problem");
  const { icon: Icon } = visibility[value];
  return (
    <span className={styles.typeLabel} data-visibility={value}>
      <Icon size={16} aria-hidden="true" />
      {t(`cases.${value}`)}
    </span>
  );
}

const types = Object.keys(visibility) as Visibility[];

function WeightDistribution({ weights, total }: { weights: Record<Visibility, number>; total: number }) {
  const { t, i18n } = useTranslation("problem");
  const items = types.map((key) => ({
    key, label: t(`cases.${key}`), count: weights[key], color: visibility[key].color,
  }));
  const remaining = 100 - total;
  const segments = remaining > 0
    ? [...items, { key: "remaining", label: t("cases.remaining"), count: remaining, color: "muted" as const }]
    : items;

  return (
    <div className={styles.distribution}>
      <DistributionBar
        label={t("cases.distribution", {
          values: segments.map(({ label, count }) => `${label} ${count}%`).join(i18n.language === "zh-TW" || i18n.language === "ja" ? "、" : ", "),
        })}
        items={segments}
        showLegend={false}
      />
      <div className={styles.legend} aria-hidden="true">
        {items.map(({ key, label, count }) => (
          <span key={key} data-visibility={key}>{label} {count}%</span>
        ))}
      </div>
    </div>
  );
}

const emptyCase = { input: "", output: "", isSample: false, isHidden: false, weightPercent: 0 };

const TestCasesSection: React.FC = () => {
  const { t } = useTranslation("problem");
  const { control, watch, getValues } = useFormContext<ProblemFormSchema>();
  const { handleFieldChange } = useProblemEdit();

  const { fields, append, remove, update } = useFieldArray({
    control,
    name: "testCases",
  });

  const testCases = watch("testCases", []);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editForm, setEditForm] = useState(emptyCase);

  const setWeight = (weightPercent: number | null) => {
    if (weightPercent !== null) setEditForm((prev) => ({ ...prev, weightPercent }));
  };

  const rows = fields.map((field, index) => ({ ...testCases[index], key: field.id, index }));
  const weights = { sample: 0, public: 0, hidden: 0 };
  for (const row of rows) weights[testCaseVisibility(row)] += row.weightPercent ?? 0;
  const total = weights.sample + weights.public + weights.hidden;

  const incomplete = rows.some(row => !row.output?.trim());
  const unbalanced = rows.length > 0 && total !== 100;

  const openEditor = (index: number | null) => {
    const tc = index === null ? undefined : testCases[index];
    setEditingIndex(index);
    setEditForm({
      input: tc?.input ?? "",
      output: tc?.output ?? "",
      isSample: tc?.isSample ?? false,
      isHidden: tc?.isHidden ?? false,
      weightPercent: tc?.weightPercent ?? 0,
    });
    setModalOpen(true);
  };

  const handleDelete = (index: number) => {
    remove(index);
    handleFieldChange("testCases", getValues("testCases"));
  };

  const handleModalSave = () => {
    if (!editForm.output.trim()) return;
    if (editingIndex !== null) {
      update(editingIndex, { ...getValues("testCases")[editingIndex], ...editForm });
    } else {
      append(editForm);
    }
    setModalOpen(false);
    handleFieldChange("testCases", getValues("testCases"));
  };

  const columns: TableColumn<TestCaseRow>[] = [
    { key: "number", label: t("cases.number"), cell: (row) => `#${row.index + 1}` },
    {
      key: "type", label: t("cases.type"),
      cell: (row) => (
        <>
          <TypeLabel value={testCaseVisibility(row)} />
          {!row.output?.trim() && <span className={styles.missing}>{t("cases.missing")}</span>}
        </>
      ),
    },
    { key: "weight", label: t("cases.weight"), numeric: true, cell: (row) => `${row.weightPercent ?? 0}%` },
    {
      key: "actions", label: <span className={styles.actionLabel}>{t("cases.actions")}</span>,
      cell: (row) => (
        <div className={styles.actionsCell}>
          <IconButton kind="ghost" label={t("cases.edit", { index: row.index + 1 })} onClick={() => openEditor(row.index)}>
            <Edit size={16} />
          </IconButton>
          <IconButton kind="ghost" label={t("cases.delete", { index: row.index + 1 })} onClick={() => handleDelete(row.index)}>
            <TrashCan size={16} />
          </IconButton>
        </div>
      ),
    },
  ];

  return (
    <Section title={t("cases.title")} description={t("cases.description")}>
      <div className={styles.container}>
        <div className={styles.toolbar}>
          <span role="status" className={styles.total} data-warning={unbalanced || incomplete}>
            <span>{t("cases.total", { value: total })}</span>
            {rows.length > 0 && total < 100 && <span>{t("cases.unassigned", { value: 100 - total })}</span>}
            {total > 100 && <span>{t("cases.excess", { value: total - 100 })}</span>}
            {(unbalanced || incomplete) && <span>{t(incomplete ? "cases.pendingOutput" : "cases.pendingWeight")}</span>}
          </span>
          <Button kind="primary" icon={<Add size={16} />} onClick={() => openEditor(null)}>{t("cases.add")}</Button>
        </div>
        {rows.length > 0 && <WeightDistribution weights={weights} total={total} />}
        <DataTable
          label={t("cases.title")}
          rows={rows}
          columns={columns}
          rowKey={(row) => row.key}
          empty={t("cases.empty")}
          density="compact"
          flush
          className={styles.table}
        />

        {/* Edit Modal */}
        <Dialog open={modalOpen} size="lg" onClose={() => setModalOpen(false)}>
          <DialogBar>
            <DialogTitle>{editingIndex !== null ? t("cases.edit", { index: editingIndex + 1 }) : t("cases.add")}</DialogTitle>
            <DialogClose label={t("cases.close")} />
          </DialogBar>
          <DialogBody>
            <div className={styles.modalContent}>
              <SegmentedChoice
                label={t("cases.visibility")}
                showLabel
                name="tc-visibility"
                value={testCaseVisibility(editForm)}
                onChange={(value) => setEditForm((prev) => ({
                  ...prev,
                  isSample: value === "sample",
                  isHidden: value === "hidden",
                }))}
                options={types.map((value) => {
                  const Icon = visibility[value].icon;
                  return {
                    value,
                    label: t(`cases.${value}`),
                    hint: t(`cases.${value}Hint`),
                    icon: <Icon size={16} />,
                  };
                })}
              />
              <div className={styles.weight}>
                <span>{t("cases.weightLabel")}</span>
                <div className={styles.weightControls}>
                  <Slider
                    id="tc-range"
                    label={t("cases.weightLabel")}
                    hideLabel
                    min={0}
                    max={100}
                    step={1}
                    value={editForm.weightPercent ?? 0}
                    aria-valuetext={`${editForm.weightPercent ?? 0}%`}
                    onChange={setWeight}
                  />
                  <NumberInput
                    id="tc-weightPercent"
                    label={t("cases.weightLabel")}
                    hideLabel
                    unit="%"
                    value={editForm.weightPercent}
                    min={0}
                    max={100}
                    step={1}
                    incrementLabel={t("cases.increase")}
                    decrementLabel={t("cases.decrease")}
                    onChange={setWeight}
                  />
                </div>
              </div>

              <div className={styles.ioGrid}>
                <div>
                  <TextArea
                    id="tc-input"
                    label={t("sample.input")}
                    placeholder={t("cases.inputPlaceholder")}
                    value={editForm.input}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, input: e.target.value }))}
                    rows={5}
                    aria-describedby="tc-input-help"
                  />
                  <small id="tc-input-help">{t("cases.inputHint")}</small>
                </div>
                <div>
                  <TextArea
                    id="tc-output"
                    label={t("cases.output")}
                    placeholder={t("cases.outputPlaceholder")}
                    value={editForm.output}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, output: e.target.value }))}
                    rows={5}
                    error={!editForm.output.trim() ? t("cases.required") : undefined}
                    aria-describedby="tc-output-help"
                  />
                  <small id="tc-output-help">{t("cases.outputHint")}</small>
                </div>
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <DialogCancel onClick={() => setModalOpen(false)}>{t("cases.cancel")}</DialogCancel>
            <DialogAction disabled={!editForm.output.trim()} onClick={handleModalSave}>{t("cases.save")}</DialogAction>
          </DialogFooter>
        </Dialog>
      </div>
    </Section>
  );
};

export default TestCasesSection;
