import { useQuestionTypeLabel, type QuestionKind } from "@/shared/ui/questionType";
import { useEffect, useMemo, useState } from "react";
import { BankFormDialog } from "./BankFormDialog";
import { Button, Choice, Spinner, Tag } from "@/shared/ui/kit";
import { useTranslation } from "react-i18next";
import { useToast } from "@/shared/contexts";
import type { BankCategory, QuestionInboxItem } from "@/core/entities/question-bank.entity";
import {
  ingestInbox,
  listInbox,
} from "@/infrastructure/api/repositories/questionBank.repository";
import {
  getQuestionVisualFromInboxItem,
  type QuestionVisualTone,
} from "@/shared/ui/questionVisual";
import styles from "./ImportInboxModal.module.scss";

const TONE_CLASS: Record<QuestionVisualTone, string> = {
  coding: styles.iconToneCoding,
  single_choice: styles.iconToneSingleChoice,
  multiple_choice: styles.iconToneMultipleChoice,
  true_false: styles.iconToneTrueFalse,
  short_answer: styles.iconToneShortAnswer,
  essay: styles.iconToneEssay,
};

interface ImportInboxModalProps {
  open: boolean;
  onClose: () => void;
  bankId: string;
  bankCategory: BankCategory;
  onIngested: () => void;
}

export const ImportInboxModal = ({
  open,
  onClose,
  bankId,
  bankCategory,
  onIngested,
}: ImportInboxModalProps) => {
  const { t } = useTranslation("common");
  const questionKindLabel = useQuestionTypeLabel();
  const { showToast } = useToast();

  const [items, setItems] = useState<QuestionInboxItem[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [ingesting, setIngesting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const fetch = async () => {
      setLoading(true);
      setLoadError(false);
      setItems([]);
      setSelected(new Set());
      try {
        const summary = await listInbox(bankCategory);
        const rows = bankCategory === "coding" ? summary.coding : summary.exam;
        if (!cancelled) {
          setItems(rows);
          setSelected(new Set());
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetch();
    return () => { cancelled = true; };
  }, [open, bankCategory]);

  const toggleItem = (item: QuestionInboxItem) => {
    const key = `${item.sourceType}-${item.sourceId}`;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const isSelected = (item: QuestionInboxItem) =>
    selected.has(`${item.sourceType}-${item.sourceId}`);

  const handleSelectAll = () => {
    if (selected.size === items.length && items.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((i) => `${i.sourceType}-${i.sourceId}`)));
    }
  };

  const selectedItems = useMemo(
    () => items.filter((i) => selected.has(`${i.sourceType}-${i.sourceId}`)),
    [items, selected],
  );

  const handleIngest = async () => {
    if (selectedItems.length === 0 || ingesting) return;
    try {
      setIngesting(true);
      await ingestInbox({
        targetBankId: bankId,
        items: selectedItems.map((i) => ({
          sourceType: i.sourceType,
          sourceId: i.sourceId,
        })),
      });
      showToast({
        kind: "success",
        title: t("message.success"),
        subtitle: t("questionBank.inbox.ingestSuccess", "已成功收編到題庫"),
      });
      onIngested();
      onClose();
    } catch (err: unknown) {
      showToast({
        kind: "error",
        title: t("message.error"),
        subtitle: err instanceof Error ? err.message : t("message.error"),
      });
    } finally {
      setIngesting(false);
    }
  };

  return (
    <BankFormDialog
      open={open}
      title={t("questionBank.importFromInbox", "匯入草稿")}
      confirmLabel={
        ingesting
          ? t("questionBank.inbox.ingesting", "收編中...")
          : `${t("questionBank.inbox.moveTo", "收錄到題庫")} (${selected.size})`
      }
      onClose={onClose}
      onSubmit={() => void handleIngest()}
      pending={ingesting}
      disabled={loading || selected.size === 0}
      size="md"
    >
      {loadError ? (
        <p role="alert">{t("message.error")}</p>
      ) : loading ? (
        <Spinner label={t("message.loading", "載入草稿")} size="lg" />
      ) : items.length === 0 ? (
        <p className={styles.emptyText}>
          {t("questionBank.inbox.empty", "目前沒有可收編的題目。")}
        </p>
      ) : (
        <>
          <div className={styles.toolbar}>
            <Button kind="ghost" size="sm" onClick={handleSelectAll}>
              {selected.size === items.length
                ? t("questionBank.inbox.clearSelection", "清除選取")
                : t("questionBank.inbox.selectAll", "全選")}
            </Button>
            <span className={styles.selectedText}>
              {t("questionBank.inbox.selectedCount", "已選 {{count}} 題").replace(
                "{{count}}",
                String(selected.size),
              )}
            </span>
          </div>
          <div className={styles.inboxList}>
            {items.map((item) => {
              const key = `${item.sourceType}-${item.sourceId}`;
              const checked = isSelected(item);
              const { Icon, tone } = getQuestionVisualFromInboxItem(item, "colored");
              const toneClass = TONE_CLASS[tone || "coding"];
              const typeLabel =
                item.sourceType === "problem"
                  ? questionKindLabel("coding")
                  : item.questionType
                    ? questionKindLabel(item.questionType as QuestionKind)
                    : t("questionType.exam", "考卷題");

              return (
                <Choice
                  key={key}
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleItem(item)}
                  icon={<span className={toneClass}><Icon size={16} /></span>}
                  description={
                    <span className={styles.inboxCardMeta}>
                      {typeLabel}
                      {item.contestName && <Tag variant="block" title={item.contestName}>{item.contestName}</Tag>}
                      {item.score != null && <span>{item.score} pt</span>}
                    </span>
                  }
                >
                  {item.title}
                </Choice>
              );
            })}
          </div>
        </>
      )}
    </BankFormDialog>
  );
};
