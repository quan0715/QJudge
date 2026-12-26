import { useEffect, useState } from "react";
import { BankFormDialog } from "./BankFormDialog";
import { Spinner, Select } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { useToast } from "@/shared/contexts";
import type { QuestionBank, QuestionInboxSourceType } from "@/core/entities/question-bank.entity";
import {
  ingestInbox,
  listMine,
} from "@/infrastructure/api/repositories/questionBank.repository";

interface SaveToBankModalProps {
  open: boolean;
  onClose: () => void;
  sourceType: QuestionInboxSourceType;
  sourceId: string;
  sourceTitle: string;
  onSaved?: () => void;
}

export const SaveToBankModal = ({
  open,
  onClose,
  sourceType,
  sourceId,
  sourceTitle,
  onSaved,
}: SaveToBankModalProps) => {
  const { t } = useTranslation("common");
  const { showToast } = useToast();

  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [targetBankId, setTargetBankId] = useState("");
  const [saving, setSaving] = useState(false);

  const category = sourceType === "problem" ? "coding" : "exam";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const fetch = async () => {
      setLoading(true);
      setLoadError(false);
      setBanks([]);
      setTargetBankId("");
      try {
        const mine = await listMine();
        const filtered = mine.filter((b) => b.category === category);
        if (!cancelled) {
          setBanks(filtered);
          setTargetBankId(filtered[0]?.id || "");
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetch();
    return () => { cancelled = true; };
  }, [open, category]);

  const handleSave = async () => {
    if (!targetBankId || saving) return;
    try {
      setSaving(true);
      await ingestInbox({
        targetBankId,
        items: [{ sourceType, sourceId }],
      });
      showToast({
        kind: "success",
        title: t("message.success"),
        subtitle: t("questionBank.saveToBank.success", "已收錄到題庫"),
      });
      onSaved?.();
      onClose();
    } catch (err: unknown) {
      showToast({
        kind: "error",
        title: t("message.error"),
        subtitle: err instanceof Error ? err.message : t("message.error"),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BankFormDialog
      open={open}
      testId="save-to-bank-modal"
      title={t("questionBank.saveToBank.title", "收錄到題庫")}
      confirmLabel={saving ? t("message.loading", "載入中") : t("button.confirm", "確認")}
      onClose={onClose}
      onSubmit={() => void handleSave()}
      pending={saving}
      disabled={loading || !targetBankId}
      size="sm"
    >
      {loadError ? (
        <p role="alert">{t("message.error")}</p>
      ) : loading ? (
        <Spinner label={t("message.loading", "載入題庫")} size="lg" />
      ) : (
        <>
          <p>{t("questionBank.saveToBank.desc", "將「{{title}}」收錄到題庫：").replace("{{title}}", sourceTitle)}</p>
          <Select
            id="save-to-bank-target"
            label={t("questionBank.selectTargetBank", "選擇目標題庫")}
            value={targetBankId}
            onChange={setTargetBankId}
            options={
              banks.length
                ? banks.map(({ id, name }) => ({ value: id, label: name }))
                : [{ value: "", label: t("questionBank.noBank", "尚無題庫") }]
            }
          />
        </>
      )}
    </BankFormDialog>
  );
};
