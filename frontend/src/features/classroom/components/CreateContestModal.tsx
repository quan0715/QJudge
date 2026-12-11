import { ArrowRight, Calendar, Timer } from "@carbon/icons-react";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { createClassroomContest } from "@/infrastructure/api/repositories/classroom.repository";
import {
  Button,
  Dialog,
  DialogAction,
  DialogBar,
  DialogBody,
  DialogCancel,
  DialogClose,
  DialogFooter,
  DialogMeta,
  DialogTitle,
  ExamTypeIllustration,
  Switch,
  TextInput,
} from "@/shared/ui/kit";
import styles from "./CreateContestModal.module.scss";

interface CreateContestModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (contestId?: string) => void;
  classroomId: string;
}

type ContestCreationType = "coding_test" | "exam";
type CreateContestStep = "select_type" | "basic";

const CreateContestModal: React.FC<CreateContestModalProps> = ({
  open,
  onClose,
  onCreated,
  classroomId,
}) => {
  const { t } = useTranslation("contest");
  const { t: tc } = useTranslation("common");

  const [mode, setMode] = useState<"sync" | "async" | null>(null);
  const [minutes, setMinutes] = useState("120");
  const individual = mode === "async";
  const validDuration = Number.isSafeInteger(Number(minutes)) && Number(minutes) > 0;
  const [name, setName] = useState("");
  const [examModeEnabled, setExamModeEnabled] = useState(false);
  const [creationType, setCreationType] = useState<ContestCreationType | null>(null);
  const [step, setStep] = useState<CreateContestStep>("select_type");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const resetForm = () => {
    setMode(null);
    setMinutes("120");
    setName("");
    setExamModeEnabled(false);
    setCreationType(null);
    setStep("select_type");
    setError("");
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    if (!creationType || (individual && !validDuration)) return;
    if (!name.trim()) {
      setError(t("createModal.validation.nameRequired", "請輸入競賽名稱"));
      return;
    }

    setLoading(true);
    setError("");

    try {
      // Rejoin and QR attendance stay in the settings dialog.
      const createdContest = await createClassroomContest(classroomId, {
        name,
        description: "",
        contest_type: creationType === "exam" ? "paper_exam" : "coding",
        ...(individual && { individual_duration_minutes: Number(minutes) }),
        cheat_detection_enabled: examModeEnabled,
        results_published: false,
      });
      onCreated(createdContest.contestId);
      handleClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : t("error.createFailed");
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const goNext = () => {
    if (!mode) return;
    setCreationType(individual ? "coding_test" : null);
    setStep("basic");
    setError("");
  };

  const goBack = () => {
    setStep("select_type");
    setError("");
  };

  const typeOptions = [
    {
      type: "coding_test" as const,
      illustration: "coding" as const,
      testId: "create-contest-type-coding",
      title: t("createModal.typeCoding"),
      subtitle: t("createModal.typeCodingDesc"),
    },
    {
      type: "exam" as const,
      illustration: "paper_exam" as const,
      testId: "create-contest-type-exam",
      title: t("createModal.typeExam"),
      subtitle: t("createModal.typeExamDesc"),
    },
  ];

  return (
    <Dialog open={open} onClose={handleClose} size="sm" testId="create-contest-modal">
      <DialogBar>
        <DialogMeta>{step === "select_type" ? "1 / 2" : "2 / 2"}</DialogMeta>
        <DialogClose label={tc("button.close")} />
      </DialogBar>
      <DialogBody>
      <DialogTitle display>
        {step === "select_type"
          ? t("createModal.chooseTiming", "考試時間安排")
          : t("createModal.configureBasic", "設定基本資訊")}
      </DialogTitle>
      {step === "select_type" && (
        <div className={styles.typeSelector}>
          {([
            ["sync", Calendar, t("createModal.sync", "固定時段"), t("createModal.syncDesc", "所有學生使用相同的考試開始與結束時間。")],
            ["async", Timer, t("createModal.async", "彈性時段"), t("createModal.asyncDesc", "學生可在開放期間自行開始考試，並於規定時間內完成作答。僅限程式考。")],
          ] as const).map(([key, Icon, title, description]) => (
            <Button key={key} data-testid={`create-contest-${key}`} className={styles.typeOption}
              aria-pressed={mode === key} onClick={() => setMode(key)}>
              <Icon size={24} />
              <span className={styles.typeText}>
                <span className={styles.typeTitle}>{title}</span>
                <span className={styles.typeSubtitle}>{description}</span>
              </span>
            </Button>
          ))}
        </div>
      )}

      {step === "basic" && mode && (
        <form className={styles.stepStack} onSubmit={(event) => {
          event.preventDefault();
          if (!loading) void handleSubmit();
        }}>
          {individual ? (
            <TextInput type="number" min={1} step={1} required
              label={t("createModal.minutes", "每人作答時間（分鐘）")}
              value={minutes} onChange={(e) => setMinutes(e.target.value)}
              error={validDuration ? undefined : t("createModal.invalidMinutes", "請輸入正整數分鐘")} />
          ) : <div className={styles.typeSelector}>
          {typeOptions.map((option) => (
            <Button
              type="button"
              key={option.type}
              data-testid={option.testId}
              className={styles.typeOption}
              aria-pressed={creationType === option.type}
              aria-label={option.title}
              onClick={() => setCreationType(option.type)}
            >
              <ExamTypeIllustration type={option.illustration} size="md" />
              <span className={styles.typeText}>
                <span className={styles.typeTitle}>{option.title}</span>
                <span className={styles.typeSubtitle}>{option.subtitle}</span>
              </span>
            </Button>
          ))}
          </div>}
          <TextInput
            id="contest-name"
            data-testid="create-contest-name"
            label={t("createModal.contestName", "競賽名稱")}
            placeholder={t("createModal.contestNamePlaceholder", "例如：114-2 期中評量")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            error={error || undefined}
          />

          <div className={styles.switchRow}>
            <span id="contest-exam-mode-label">
              {t("createModal.monitoring", "啟用監考")}
            </span>
            <Switch
              id="contest-exam-mode"
              labelledBy="contest-exam-mode-label"
              checked={examModeEnabled}
              onChange={setExamModeEnabled}
            />
          </div>
        </form>
      )}
      </DialogBody>
      {step === "select_type" ? (
        <DialogFooter>
          <DialogCancel onClick={handleClose}>{tc("button.cancel")}</DialogCancel>
          <DialogAction disabled={!mode} trailingIcon={<ArrowRight />} onClick={goNext}>
            {tc("button.next", "下一步")}
          </DialogAction>
        </DialogFooter>
      ) : (
        <DialogFooter>
          <DialogCancel onClick={goBack}>{tc("button.back", "返回")}</DialogCancel>
          <DialogAction disabled={loading || !creationType || (individual && !validDuration)} trailingIcon={<ArrowRight />} onClick={() => void handleSubmit()}>
            {tc("button.create")}
          </DialogAction>
        </DialogFooter>
      )}
    </Dialog>
  );
};

export default CreateContestModal;
